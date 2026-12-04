import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  const colleges = await prisma.user.findMany({
    where: {
      role: 'COLLEGE',
    },
    select: {
      id: true,
      username: true,
      displayName: true,
      isActive: true,
    },
    orderBy: { displayName: 'asc' },
  });

  return NextResponse.json({ colleges });
}
