import React from 'react';
import { requirePageUser } from '@/lib/auth';
import SeniorWorkbenchClient from '@/components/senior/SeniorWorkbenchClient';

export default async function SeniorPage() {
  await requirePageUser(['SENIOR']);
  return <SeniorWorkbenchClient />;
}
