/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/modules/pots/types/index.ts
 * 
 * ----------------------------------------------------------------------------
 * ARCHITECTURAL EXPLANATION & ENGINEERING METADATA:
 * ----------------------------------------------------------------------------
 * 
 * 1. WHAT WAS DONE:
 *    - Defined TypeScript interfaces, allowed pot size constants (`POT_SIZES`),
 *      and Zod validation schemas (`FlowerPotInputSchema`, `PotRestockInputSchema`)
 *      for Flower Pot Inventory management.
 *    - Supports pot sizes: 6 inch, 8 inch, 10 inch, 12 inch, 14 inch, and 16 inch.
 * 
 * 2. WHY IT WAS DONE:
 *    - Fulfills Specification 04 Section 1 (Zod validation) and Specification 05 (Database Schema).
 *    - Enables size-wise tracking of flower pot stock, unit rate (₹), cost price, batch references,
 *      low-stock alerts, and total inventory valuation.
 * 
 * 3. WHAT WAS USED:
 *    - `zod` runtime validation schema builder.
 *    - `@prisma/client` domain models (`FlowerPot`, `PotBatch`, `RecordStatus`).
 * 
 * 4. HOW IT WORKS:
 *    - Validates form inputs before executing Prisma transactions in server actions.
 * 
 * ----------------------------------------------------------------------------
 */

import { z } from 'zod';
import type {
  FlowerPot as PrismaFlowerPot,
  PotBatch as PrismaPotBatch,
  RecordStatus,
} from '@prisma/client';

export type { RecordStatus };
export type FlowerPot = PrismaFlowerPot;
export type PotBatch = PrismaPotBatch;

export type FlowerPotWithBatches = FlowerPot & {
  batches?: PotBatch[];
};

export const POT_SIZES = [
  '6 inch',
  '8 inch',
  '10 inch',
  '12 inch',
  '14 inch',
  '16 inch',
] as const;

export type PotSize = (typeof POT_SIZES)[number];

// ============================================================================
// 1. ZOD VALIDATION SCHEMAS FOR FLOWER POT INVENTORY
// ============================================================================

export const FlowerPotInputSchema = z.object({
  size: z.enum(POT_SIZES, {
    message: 'Please select a valid pot size (6 inch to 16 inch).',
  }),
  qty: z.coerce
    .number()
    .int({ message: 'Quantity must be a whole number.' })
    .min(0, { message: 'Quantity cannot be negative.' }),
  rate: z.coerce
    .number()
    .min(0, { message: 'Unit rate (₹) cannot be negative.' }),
  costPrice: z.coerce
    .number()
    .min(0, { message: 'Cost price cannot be negative.' })
    .optional()
    .nullable(),
  batchRef: z
    .string()
    .trim()
    .max(80, { message: 'Batch reference cannot exceed 80 characters.' })
    .optional()
    .nullable()
    .or(z.literal('')),
  minStockAlert: z.coerce
    .number()
    .int({ message: 'Min stock alert must be a whole number.' })
    .min(0, { message: 'Min stock alert cannot be negative.' })
    .default(10),
  location: z
    .string()
    .trim()
    .max(100, { message: 'Location cannot exceed 100 characters.' })
    .optional()
    .nullable()
    .or(z.literal('')),
  notes: z
    .string()
    .trim()
    .max(250, { message: 'Notes cannot exceed 250 characters.' })
    .optional()
    .nullable()
    .or(z.literal('')),
  mode: z.enum(['restock', 'set']).optional().default('restock'),
});

export type FlowerPotInput = z.infer<typeof FlowerPotInputSchema>;

// ============================================================================
// 2. SUMMARY METRICS INTERFACE FOR POT INVENTORY
// ============================================================================

export interface PotInventoryMetrics {
  totalSizesTracked: number;
  totalPotsInStock: number;
  totalStockValuation: number;
  lowStockCount: number;
}
