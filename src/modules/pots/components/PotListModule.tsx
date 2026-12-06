/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/modules/pots/components/PotListModule.tsx
 * 
 * ----------------------------------------------------------------------------
 * ARCHITECTURAL EXPLANATION & ENGINEERING METADATA:
 * ----------------------------------------------------------------------------
 * 
 * 1. WHAT WAS DONE:
 *    - Built `<PotListModule>` with ultra-compact KPI `<MetricCard>` summary counters,
 *      quick-add chips for unconfigured standard pot sizes (`6 inch` – `16 inch`),
 *      and `<PotTableWrapper>` data table.
 * 
 * 2. WHY IT WAS DONE:
 *    - Gives nursery staff immediate visibility into pot inventory by size, quantity,
 *      unit rate (₹), total stock valuation, and low-stock alerts.
 * 
 * ----------------------------------------------------------------------------
 */

'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import {
  Layers,
  PackageCheck,
  IndianRupee,
  AlertTriangle,
  Plus,
} from 'lucide-react';
import { MetricCard, Button } from '@/components/ui';
import { useSetPageHeader } from '@/components/layout';
import { APP_ROUTES } from '@/lib/constants/routes';
import { FlowerPot, POT_SIZES, PotInventoryMetrics } from '../types';
import { PotTableWrapper } from './PotTableWrapper';

export interface PotListModuleProps {
  pots: FlowerPot[];
}

export const PotListModule: React.FC<PotListModuleProps> = ({ pots }) => {
  useSetPageHeader({
    title: 'Flower Pot Inventory',
    subtitle: 'Track pot stock by size (6" to 16"), unit rate (₹), and valuation.',
  });

  const metrics: PotInventoryMetrics = useMemo(() => {
    let totalPots = 0;
    let totalValuation = 0;
    let lowStock = 0;

    for (const pot of pots) {
      totalPots += pot.qty;
      totalValuation += pot.qty * pot.rate;
      if (pot.qty <= pot.minStockAlert) {
        lowStock += 1;
      }
    }

    return {
      totalSizesTracked: pots.length,
      totalPotsInStock: totalPots,
      totalStockValuation: totalValuation,
      lowStockCount: lowStock,
    };
  }, [pots]);

  const missingSizes = useMemo(() => {
    const tracked = new Set(pots.map((p) => p.size));
    return POT_SIZES.filter((size) => !tracked.has(size));
  }, [pots]);

  const addButton = (
    <Link href={APP_ROUTES.POTS_NEW} style={{ textDecoration: 'none' }}>
      <Button variant="primary" leftIcon={<Plus size={15} />}>
        Add / Restock Pots
      </Button>
    </Link>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '100%' }}>
      {/* Top KPI Metrics Grid */}
      <section
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
          gap: '0.5rem',
        }}
        aria-label="Flower Pot Inventory Summary"
      >
        <MetricCard
          label="Pot Sizes Tracked"
          value={`${metrics.totalSizesTracked} / ${POT_SIZES.length}`}
          icon={<Layers size={14} />}
          variant="cornflower"
        />

        <MetricCard
          label="Total Pots Available"
          value={`${metrics.totalPotsInStock.toLocaleString('en-IN')} pots`}
          icon={<PackageCheck size={14} />}
          variant="success"
        />

        <MetricCard
          label="Total Stock Value"
          value={`₹${metrics.totalStockValuation.toLocaleString('en-IN', {
            maximumFractionDigits: 0,
          })}`}
          icon={<IndianRupee size={14} />}
          variant="lavender"
        />

        <MetricCard
          label="Low Stock Alerts"
          value={`${metrics.lowStockCount} sizes`}
          icon={<AlertTriangle size={14} />}
          variant={metrics.lowStockCount > 0 ? 'rose' : 'default'}
        />
      </section>

      {/* Quick-add strip for unconfigured standard pot sizes */}
      {missingSizes.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.45rem',
            padding: '0.55rem 0.85rem',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E5E7EB',
            borderRadius: '0.5rem',
            fontSize: '0.75rem',
            color: '#4B5563',
          }}
        >
          <span style={{ fontWeight: 600, color: '#1B4D3E' }}>Quick Add Size:</span>
          {missingSizes.map((size) => (
            <Link
              key={size}
              href={`${APP_ROUTES.POTS_NEW}?size=${encodeURIComponent(size)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                padding: '0.25rem 0.6rem',
                borderRadius: '9999px',
                border: '1px solid #D1D5DB',
                backgroundColor: '#F9FAFB',
                color: '#1F2937',
                fontWeight: 600,
                textDecoration: 'none',
              }}
            >
              <Plus size={12} />
              {size}
            </Link>
          ))}
        </div>
      )}

      {/* Main TanStack Data Table */}
      <PotTableWrapper pots={pots} toolbarActions={addButton} />
    </div>
  );
};
