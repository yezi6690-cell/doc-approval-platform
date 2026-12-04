import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireApiUser } from '@/lib/auth';

export async function GET() {
  const auth = await requireApiUser(['ADMIN']);
  if (auth.errorResponse) return auth.errorResponse;

  const seniors = await prisma.user.findMany({
    where: {
      role: 'SENIOR',
      isActive: true,
    },
    select: {
      id: true,
      username: true,
      displayName: true,
    },
    orderBy: { createdAt: 'asc' },
  });

  return NextResponse.json({ seniors });
}
