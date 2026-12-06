/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/app/(dashboard)/pots/page.tsx
 */

import React from 'react';
import { getFlowerPotsAction } from '@/modules/pots/actions';
import { PotListModule } from '@/modules/pots/components';

export const dynamic = 'force-dynamic';

export default async function PotsPage() {
  const result = await getFlowerPotsAction();
  const pots = result.success && result.data ? result.data : [];

  return <PotListModule pots={pots} />;
}
