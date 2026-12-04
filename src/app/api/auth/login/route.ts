import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { AUTH_COOKIE_NAME, signAuthToken } from '@/lib/jwt';
import { getHomeRouteForRole, shouldUseSecureCookie } from '@/lib/auth';
import type { UserRole } from '@/lib/constants';
import {
  buildLoginRateLimitKey,
  checkLoginRateLimit,
  clearLoginRateLimit,
  getClientIp,
  recordLoginFailure,
} from '@/lib/rate-limit';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const username = typeof body?.username === 'string' ? body.username.trim() : '';
    const password = typeof body?.password === 'string' ? body.password : '';

    if (!username || !password) {
      return NextResponse.json(
        { error: '请输入登录账号和密码' },
        { status: 400 }
      );
    }

    const clientIp = getClientIp(request);
    const rateKey = buildLoginRateLimitKey(clientIp, username);
    const rateStatus = checkLoginRateLimit(rateKey);
    if (!rateStatus.allowed) {
      const remainMin = Math.max(1, Math.ceil(rateStatus.retryAfterSeconds / 60));
      return NextResponse.json(
        {
          error: `密码连续错误次数过多，当前 IP 与账号组合已临时锁定，请 ${remainMin} 分钟后再试`,
          retryAfterSeconds: rateStatus.retryAfterSeconds,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateStatus.retryAfterSeconds) },
        }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
    });

    if (!user) {
      const fail = recordLoginFailure(rateKey);
      if (fail.locked) {
        return NextResponse.json(
          {
            error: '连续登录失败次数已达上限，当前账号与 IP 已临时锁定 10 分钟后再试',
            retryAfterSeconds: fail.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(fail.retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        { error: '账号或密码错误' },
        { status: 401 }
      );
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      const fail = recordLoginFailure(rateKey);
      if (fail.locked) {
        return NextResponse.json(
          {
            error: '连续密码错误达到 8 次，已临时锁定 10 分钟，请稍后再试',
            retryAfterSeconds: fail.retryAfterSeconds,
          },
          {
            status: 429,
            headers: { 'Retry-After': String(fail.retryAfterSeconds) },
          }
        );
      }
      return NextResponse.json(
        {
          error: `账号或密码错误（连续错误 ${fail.attempts} 次，剩余 ${fail.remainingAttempts} 次机会）`,
        },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { error: '该账号已被停用，请联系行政老师处理' },
        { status: 403 }
      );
    }

    clearLoginRateLimit(rateKey);

    const role = user.role as UserRole;
    const token = await signAuthToken({
      sub: user.id,
      username: user.username,
      role,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
        role,
      },
      homeRoute: getHomeRouteForRole(role),
    });

    response.cookies.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      secure: shouldUseSecureCookie(request),
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: '登录处理失败' }, { status: 500 });
  }
}
