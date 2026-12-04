import React from 'react';
import { notFound } from 'next/navigation';
import { requirePageUser } from '@/lib/auth';
import { getLibrarySubmissionDetail } from '@/lib/submissions';
import LibraryDetailClient from '@/components/library/LibraryDetailClient';

export default async function LibraryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await requirePageUser();
  const { id } = await params;

  const dto = await getLibrarySubmissionDetail(id, viewer);

  if (!dto) {
    notFound();
  }

  return <LibraryDetailClient item={dto} />;
}
