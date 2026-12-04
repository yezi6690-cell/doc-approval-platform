import React from 'react';
import { requirePageUser } from '@/lib/auth';
import CollegeSubmissionDetailClient from '@/components/college/CollegeSubmissionDetailClient';

export default async function CollegeSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageUser(['COLLEGE']);
  const { id } = await params;
  return <CollegeSubmissionDetailClient submissionId={id} />;
}
