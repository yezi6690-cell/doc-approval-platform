import React from 'react';
import { requirePageUser } from '@/lib/auth';
import AdminSubmissionDetailClient from '@/components/admin/AdminSubmissionDetailClient';

export default async function AdminSubmissionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageUser(['ADMIN']);
  const { id } = await params;
  return <AdminSubmissionDetailClient submissionId={id} />;
}
