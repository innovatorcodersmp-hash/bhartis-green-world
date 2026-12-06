/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/modules/pots/components/PotTableWrapper.tsx
 * 
 * ----------------------------------------------------------------------------
 * ARCHITECTURAL EXPLANATION & ENGINEERING METADATA:
 * ----------------------------------------------------------------------------
 * 
 * 1. WHAT WAS DONE:
 *    - Built `<PotTableWrapper>` with TanStack Table v8 column definitions for Flower Pot Inventory.
 *    - Displays Pot Size, Available Qty, Low-Stock Status, Unit Rate (₹), Total Stock Value (qty * rate),
 *      Min Stock Alert, Location/Batch Ref, and 44px touch-target Restock & Edit actions.
 * 
 * 2. WHY IT WAS DONE:
 *    - Fulfills Specification 03 Section 2.3: Responsive TanStack Data Table Wrapper with horizontal swipe container.
 * 
 * ----------------------------------------------------------------------------
 */

'use client';

import React from 'react';
import Link from 'next/link';
import { ColumnDef } from '@tanstack/react-table';
import { AlertTriangle, CheckCircle2, Edit3, PlusCircle, MapPin } from 'lucide-react';
import { APP_ROUTES } from '@/lib/constants/routes';
import { DataTable } from '@/components/datatable';
import { FlowerPot } from '../types';

export interface PotTableWrapperProps {
  pots: FlowerPot[];
  toolbarActions?: React.ReactNode;
}

export const PotTableWrapper: React.FC<PotTableWrapperProps> = ({
  pots,
  toolbarActions,
}) => {
  const columns: ColumnDef<FlowerPot>[] = [
    {
      accessorKey: 'size',
      header: 'Pot Size',
      cell: ({ row }) => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
          <span style={{ fontWeight: 700, color: '#1B4D3E', fontSize: '0.9375rem' }}>
            {row.original.size}
          </span>
          {(row.original.location || row.original.batchRef) && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: '0.75rem',
                color: '#6B7280',
              }}
            >
              <MapPin size={12} />
              {[row.original.location, row.original.batchRef].filter(Boolean).join(' • ')}
            </span>
          )}
        </div>
      ),
    },
    {
      accessorKey: 'qty',
      header: 'Available Qty',
      cell: ({ row }) => {
        const { qty, minStockAlert } = row.original;
        const isOut = qty <= 0;
        const isLow = qty > 0 && qty <= minStockAlert;

        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontWeight: 700,
                fontSize: '0.9375rem',
                color: isOut ? '#DC2626' : isLow ? '#B45309' : '#111827',
              }}
            >
              {qty.toLocaleString('en-IN')} pots
            </span>

            {isOut ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '0.15rem 0.5rem',
                  borderRadius: '9999px',
                  backgroundColor: '#FEF2F2',
                  color: '#DC2626',
                  border: '1px solid #FECACA',
                }}
              >
                <AlertTriangle size={12} />
                Out of Stock
              </span>
            ) : isLow ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '0.15rem 0.5rem',
                  borderRadius: '9999px',
                  backgroundColor: '#FFFBEB',
                  color: '#B45309',
                  border: '1px solid #FDE68A',
                }}
              >
                <AlertTriangle size={12} />
                Low Stock
              </span>
            ) : (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  padding: '0.15rem 0.5rem',
                  borderRadius: '9999px',
                  backgroundColor: '#ECFDF5',
                  color: '#047857',
                  border: '1px solid #A7F3D0',
                }}
              >
                <CheckCircle2 size={12} />
                In Stock
              </span>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: 'rate',
      header: 'Unit Rate (₹)',
      cell: ({ row }) => (
        <span style={{ fontWeight: 600, color: '#1F2937', fontSize: '0.875rem' }}>
          ₹{row.original.rate.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      id: 'totalValue',
      header: 'Total Stock Value',
      cell: ({ row }) => {
        const total = row.original.qty * row.original.rate;
        return (
          <span style={{ fontWeight: 700, color: '#1B4D3E', fontSize: '0.9375rem' }}>
            ₹{total.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </span>
        );
      },
    },
    {
      accessorKey: 'minStockAlert',
      header: 'Min Alert',
      cell: ({ row }) => (
        <span style={{ fontSize: '0.8125rem', color: '#6B7280' }}>
          {row.original.minStockAlert} pots
        </span>
      ),
    },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ row }) => (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Link
            href={`${APP_ROUTES.POTS_NEW}?size=${encodeURIComponent(row.original.size)}`}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.3rem',
              minHeight: '44px',
              padding: '0 0.75rem',
              borderRadius: '0.5rem',
              border: '1px solid #A7F3D0',
              backgroundColor: '#ECFDF5',
              color: '#065F46',
              fontSize: '0.8125rem',
              fontWeight: 600,
              textDecoration: 'none',
            }}
            title={`Restock ${row.original.size} pots`}
          >
            <PlusCircle size={14} />
            Restock
          </Link>
          <Link
            href={APP_ROUTES.POTS_EDIT(row.original.id)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.3rem',
              minHeight: '44px',
              padding: '0 0.75rem',
              borderRadius: '0.5rem',
              border: '1px solid #E5E7EB',
              backgroundColor: '#FFFFFF',
              color: '#1F2937',
              fontSize: '0.8125rem',
              fontWeight: 600,
              textDecoration: 'none',
            }}
            title={`Edit ${row.original.size} pot stock`}
          >
            <Edit3 size={14} />
            Edit
          </Link>
        </div>
      ),
    },
  ];

  return (
    <DataTable
      data={pots}
      columns={columns}
      searchPlaceholder="Search pot size, location, or batch ref..."
      toolbarActions={toolbarActions}
      emptyMessage="No flower pot inventory recorded yet. Click 'Add / Restock Pots' to record stock for 6 inch to 16 inch flower pots."
    />
  );
};
