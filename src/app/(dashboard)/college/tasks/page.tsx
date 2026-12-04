import React from 'react';
import { requirePageUser } from '@/lib/auth';
import CollegeTasksClient from '@/components/college/CollegeTasksClient';

export default async function CollegeTasksPage() {
  await requirePageUser(['COLLEGE']);
  return <CollegeTasksClient />;
}
