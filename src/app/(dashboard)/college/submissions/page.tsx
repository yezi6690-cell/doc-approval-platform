import React from 'react';
import { requirePageUser } from '@/lib/auth';
import CollegeSubmissionsClient from '@/components/college/CollegeSubmissionsClient';

export default async function CollegeSubmissionsPage() {
  await requirePageUser(['COLLEGE']);
  return <CollegeSubmissionsClient />;
}
