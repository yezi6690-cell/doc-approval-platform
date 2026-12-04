import React from 'react';
import { requirePageUser } from '@/lib/auth';
import UsersManager from '@/components/admin/UsersManager';

export default async function AdminUsersPage() {
  await requirePageUser(['ADMIN']);
  return <UsersManager />;
}
