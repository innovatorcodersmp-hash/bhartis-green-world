/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/app/(dashboard)/pots/new/page.tsx
 */

import React from 'react';
import { getFlowerPotsAction } from '@/modules/pots/actions';
import { PotForm } from '@/modules/pots/components';

export const dynamic = 'force-dynamic';

interface NewPotPageProps {
  searchParams: Promise<{ size?: string }>;
}

export default async function NewPotPage({ searchParams }: NewPotPageProps) {
  const [potsResult, resolvedParams] = await Promise.all([
    getFlowerPotsAction(),
    searchParams,
  ]);

  const existingPots = potsResult.success && potsResult.data ? potsResult.data : [];

  return (
    <PotForm
      mode="create"
      existingPots={existingPots}
      defaultSize={resolvedParams?.size}
    />
  );
}
