import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) {
    return NextResponse.json({ error: '账号不存在' }, { status: 404 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: '请求参数无效' }, { status: 400 });
    }

    const updateData: {
      displayName?: string;
      isActive?: boolean;
      role?: string;
      passwordHash?: string;
    } = {};

    if (body.displayName !== undefined) {
      const name = typeof body.displayName === 'string' ? body.displayName.trim() : '';
      if (!name) {
        return NextResponse.json({ error: '显示名称不能为空' }, { status: 400 });
      }
      updateData.displayName = name;
    }

    if (body.role !== undefined) {
      if (target.role === 'ADMIN' && body.role !== 'ADMIN') {
        return NextResponse.json(
          { error: '系统保护：禁止降权或修改唯一行政老师账号角色' },
          { status: 400 }
        );
      }
      if (target.role !== 'ADMIN' && body.role === 'ADMIN') {
        return NextResponse.json(
          { error: '系统保护：禁止将其他账号提升为 ADMIN 角色' },
          { status: 400 }
        );
      }
      if (body.role !== 'ADMIN' && body.role !== 'COLLEGE' && body.role !== 'SENIOR') {
        return NextResponse.json({ error: '无效的账号角色' }, { status: 400 });
      }
      updateData.role = body.role;
    }

    if (body.isActive !== undefined) {
      if (typeof body.isActive !== 'boolean') {
        return NextResponse.json({ error: '启用状态参数格式错误' }, { status: 400 });
      }
      if (target.role === 'ADMIN' && body.isActive === false) {
        return NextResponse.json(
          { error: '系统保护：禁止停用全局唯一的行政老师账号' },
          { status: 400 }
        );
      }
      updateData.isActive = body.isActive;
    }

    if (body.newPassword !== undefined && body.newPassword !== '') {
      if (typeof body.newPassword !== 'string' || body.newPassword.length < 6) {
        return NextResponse.json(
          { error: '重置密码长度不能少于 6 位' },
          { status: 400 }
        );
      }
      updateData.passwordHash = await bcrypt.hash(body.newPassword, 10);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        username: true,
        displayName: true,
        role: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    console.error('Update user error:', err);
    return NextResponse.json({ error: '更新账号信息失败' }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  const target = await prisma.user.findUnique({
    where: { id },
    include: {
      _count: {
        select: {
          submissions: true,
          approvalLogs: true,
          leaderAssignments: true,
        },
      },
    },
  });

  if (!target) {
    return NextResponse.json({ error: '账号不存在' }, { status: 404 });
  }

  if (target.role === 'ADMIN') {
    return NextResponse.json(
      { error: '系统保护：禁止删除全局唯一的行政老师账号' },
      { status: 403 }
    );
  }

  if (
    target._count.submissions > 0 ||
    target._count.approvalLogs > 0 ||
    target._count.leaderAssignments > 0
  ) {
    return NextResponse.json(
      { error: '该账号已存在申报或审批记录，请使用“停用账号”代替删除' },
      { status: 400 }
    );
  }

  await prisma.user.delete({ where: { id } });
  return NextResponse.json({ ok: true });
}
