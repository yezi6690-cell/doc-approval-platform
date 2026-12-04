import React from 'react';
import { requirePageUser } from '@/lib/auth';
import AdminTaskDetailClient from '@/components/admin/AdminTaskDetailClient';

export default async function AdminTaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requirePageUser(['ADMIN']);
  const { id } = await params;
  return <AdminTaskDetailClient taskId={id} />;
}
