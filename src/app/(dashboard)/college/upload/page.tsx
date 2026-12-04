import React, { Suspense } from 'react';
import { Card } from 'antd';
import { requirePageUser } from '@/lib/auth';
import CollegeUploadClient from '@/components/college/CollegeUploadClient';

export default async function CollegeUploadPage() {
  await requirePageUser(['COLLEGE']);
  return (
    <Suspense fallback={<Card loading />}>
      <CollegeUploadClient />
    </Suspense>
  );
}
