import React, { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getCurrentUser, getHomeRouteForRole } from '@/lib/auth';
import LoginForm from '@/components/LoginForm';

export default async function LoginPage() {
  const user = await getCurrentUser();
  if (user) {
    redirect(getHomeRouteForRole(user.role));
  }

  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-100" />}>
      <LoginForm />
    </Suspense>
  );
}
