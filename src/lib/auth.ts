import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { NextResponse, type NextRequest } from 'next/server';
import { prisma } from './prisma';
import { AUTH_COOKIE_NAME, verifyAuthToken } from './jwt';
import type { UserRole } from './constants';

export function shouldUseSecureCookie(request: NextRequest): boolean {
  const explicit = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (explicit === 'true') return true;
  if (explicit === 'false') return false;

  const forwardedProto = request.headers
    .get('x-forwarded-proto')
    ?.split(',')[0]
    ?.trim()
    .toLowerCase();

  return (
    process.env.NODE_ENV === 'production' &&
    (forwardedProto === 'https' || request.nextUrl.protocol === 'https:')
  );
}

export interface AuthUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  isActive: boolean;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) {
    return null;
  }

  const verified = await verifyAuthToken(token);
  if (!verified) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: verified.sub },
    select: {
      id: true,
      username: true,
      displayName: true,
      role: true,
      isActive: true,
    },
  });

  if (!user || !user.isActive) {
    return null;
  }

  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role as UserRole,
    isActive: user.isActive,
  };
}

export async function requirePageUser(
  allowedRoles?: UserRole[]
): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    redirect('/library');
  }
  return user;
}

export async function requireApiUser(allowedRoles?: UserRole[]): Promise<
  | { user: AuthUser; errorResponse?: never }
  | { user?: never; errorResponse: NextResponse }
> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: '未登录或登录状态已失效，请重新登录' },
        { status: 401 }
      ),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      errorResponse: NextResponse.json(
        { error: '当前账号角色无权执行此操作' },
        { status: 403 }
      ),
    };
  }
  return { user };
}

export function getHomeRouteForRole(role: UserRole): string {
  switch (role) {
    case 'ADMIN':
      return '/admin/submissions';
    case 'COLLEGE':
      return '/college/submissions';
    case 'SENIOR':
      return '/senior';
    default:
      return '/library';
  }
}
