/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/app/(dashboard)/pots/[id]/edit/page.tsx
 */

import React from 'react';
import { notFound } from 'next/navigation';
import { getFlowerPotByIdAction, getFlowerPotsAction } from '@/modules/pots/actions';
import { PotForm } from '@/modules/pots/components';

export const dynamic = 'force-dynamic';

interface EditPotPageProps {
  params: Promise<{ id: string }>;
}

export default async function EditPotPage({ params }: EditPotPageProps) {
  const { id } = await params;

  const [potResult, allPotsResult] = await Promise.all([
    getFlowerPotByIdAction(id),
    getFlowerPotsAction(),
  ]);

  if (!potResult.success || !potResult.data) {
    notFound();
  }

  const existingPots =
    allPotsResult.success && allPotsResult.data ? allPotsResult.data : [];

  return (
    <PotForm
      mode="edit"
      initialData={potResult.data}
      existingPots={existingPots}
    />
  );
}
