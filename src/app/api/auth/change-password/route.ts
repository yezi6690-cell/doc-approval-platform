import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';

export async function POST(request: NextRequest) {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  // 学院共享账号严禁自主修改密码，仅由行政老师在后台统一重置
  if (auth.user.role === 'COLLEGE') {
    return NextResponse.json(
      { error: '学院共享账号不支持自主修改密码，请联系行政老师在后台统一重置' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const currentPassword =
      typeof body?.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword =
      typeof body?.newPassword === 'string' ? body.newPassword : '';
    const confirmPassword =
      typeof body?.confirmPassword === 'string' ? body.confirmPassword : undefined;

    if (!currentPassword || !newPassword) {
      return NextResponse.json(
        { error: '请填写原密码及新密码' },
        { status: 400 }
      );
    }

    if (newPassword.length < 6) {
      return NextResponse.json(
        { error: '新密码长度不能少于 6 位字符' },
        { status: 400 }
      );
    }

    if (newPassword.length > 72) {
      return NextResponse.json(
        { error: '新密码长度不能超过 72 位字符' },
        { status: 400 }
      );
    }

    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: '两次输入的新密码不一致' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: auth.user.id },
      select: { id: true, passwordHash: true, isActive: true },
    });

    if (!dbUser || !dbUser.isActive) {
      return NextResponse.json({ error: '账号状态异常' }, { status: 403 });
    }

    const matched = await bcrypt.compare(currentPassword, dbUser.passwordHash);
    if (!matched) {
      return NextResponse.json({ error: '原密码校验失败' }, { status: 400 });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: dbUser.id },
      data: { passwordHash: newHash },
    });

    return NextResponse.json({ ok: true, message: '密码修改成功' });
  } catch (err) {
    console.error('Change password error:', err);
    return NextResponse.json({ error: '密码修改失败' }, { status: 500 });
  }
}
