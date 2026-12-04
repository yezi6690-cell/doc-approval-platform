import React from 'react';
import { requirePageUser } from '@/lib/auth';
import AdminTasksClient from '@/components/admin/AdminTasksClient';

export default async function AdminTasksPage() {
  await requirePageUser(['ADMIN']);
  return <AdminTasksClient />;
}
