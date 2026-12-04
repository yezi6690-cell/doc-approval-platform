import React from 'react';
import { requirePageUser } from '@/lib/auth';
import CategoriesManager from '@/components/admin/CategoriesManager';

export default async function AdminCategoriesPage() {
  await requirePageUser(['ADMIN']);
  return <CategoriesManager />;
}
