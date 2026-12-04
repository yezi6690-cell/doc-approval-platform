import React from 'react';
import { requirePageUser } from '@/lib/auth';
import LibraryClient from '@/components/library/LibraryClient';

export default async function LibraryPage() {
  const user = await requirePageUser();
  return <LibraryClient userRole={user.role} />;
}
