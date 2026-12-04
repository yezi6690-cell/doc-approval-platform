import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, status: 'healthy' });
  } catch (err) {
    console.error('Health check failed:', err);
    return NextResponse.json({ ok: false, error: 'Database unavailable' }, { status: 500 });
  }
}
