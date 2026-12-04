import React from 'react';
import { requirePageUser } from '@/lib/auth';
import AdminSubmissionsClient from '@/components/admin/AdminSubmissionsClient';

export default async function AdminSubmissionsPage() {
  await requirePageUser(['ADMIN']);
  return <AdminSubmissionsClient />;
}
