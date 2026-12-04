import React from 'react';
import { requirePageUser } from '@/lib/auth';
import SeniorSubmissionDetailClient from '@/components/senior/SeniorSubmissionDetailClient';

export default async function SeniorSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageUser(['SENIOR']);
  const { id } = await params;
  return <SeniorSubmissionDetailClient submissionId={id} />;
}
