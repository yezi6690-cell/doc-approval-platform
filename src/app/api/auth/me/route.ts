import { NextResponse } from 'next/server';
import { requireApiUser } from '@/lib/auth';

export async function GET() {
  const auth = await requireApiUser();
  if (auth.errorResponse) return auth.errorResponse;

  return NextResponse.json({ user: auth.user });
}
