/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/modules/pots/actions/potActions.ts
 * 
 * ----------------------------------------------------------------------------
 * ARCHITECTURAL EXPLANATION & ENGINEERING METADATA:
 * ----------------------------------------------------------------------------
 * 
 * 1. WHAT WAS DONE:
 *    - Implemented Next.js Server Actions for Flower Pot Inventory management (`getFlowerPotsAction`,
 *      `getFlowerPotByIdAction`, `upsertOrRestockFlowerPotAction`, `updateFlowerPotAction`,
 *      `deleteFlowerPotAction`).
 *    - Enforced Zod validation (`FlowerPotInputSchema`), atomic Prisma transactions (`prisma.$transaction`),
 *      automatic sequential batch log generation (`POT-YYYY-XXXX`), and explicit error surfacing.
 * 
 * 2. WHY IT WAS DONE:
 *    - Fulfills Specification 04: "Next.js Server Actions First", "Zero Raw SQL", "Mandatory Try-Catch".
 *    - Surfaces explicit error messages on failure instead of generic masked errors.
 * 
 * 3. WHAT WAS USED:
 *    - Next.js Server Actions (`'use server'`).
 *    - Prisma ORM query builder and interactive transactions.
 *    - Zod validation (`FlowerPotInputSchema`).
 * 
 * ----------------------------------------------------------------------------
 */

'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { ActionResult } from '@/types';
import { APP_ROUTES } from '@/lib/constants/routes';
import {
  FlowerPot,
  FlowerPotWithBatches,
  FlowerPotInput,
  FlowerPotInputSchema,
  POT_SIZES,
} from '../types';

function formatPrismaError(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    return error.message || fallback;
  }
  return fallback;
}

async function generateNextPotBatchNumber(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  txOrPrisma: any = prisma
): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `POT-${year}-`;

  const recentBatches = await txOrPrisma.potBatch.findMany({
    where: {
      batchNumber: { startsWith: prefix },
    },
    select: { batchNumber: true },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  let maxSeq = 0;
  for (const batch of recentBatches) {
    const match = batch.batchNumber.match(new RegExp(`^POT-${year}-(\\d+)`, 'i'));
    if (match) {
      const seq = parseInt(match[1], 10);
      if (!isNaN(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }

  let nextSeq = maxSeq + 1;
  let candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  while (await txOrPrisma.potBatch.findUnique({ where: { batchNumber: candidate } })) {
    nextSeq += 1;
    candidate = `${prefix}${String(nextSeq).padStart(4, '0')}`;
  }
  return candidate;
}

// ============================================================================
// 1. QUERY: FETCH ALL ACTIVE FLOWER POTS SORTED BY SIZE
// ============================================================================

export async function getFlowerPotsAction(): Promise<ActionResult<FlowerPot[]>> {
  try {
    const pots = await prisma.flowerPot.findMany({
      where: {
        status: { not: 'ARCHIVED' },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });

    const sizeOrder = new Map<string, number>(
      POT_SIZES.map((s, idx) => [s, idx])
    );

    const sorted = [...pots].sort((a, b) => {
      const orderA = sizeOrder.get(a.size) ?? 999;
      const orderB = sizeOrder.get(b.size) ?? 999;
      if (orderA !== orderB) return orderA - orderB;
      return a.size.localeCompare(b.size);
    });

    return {
      success: true,
      data: sorted,
    };
  } catch (error) {
    console.error('Failed to retrieve flower pot inventory:', error);
    return {
      success: false,
      error: `Unable to load flower pot inventory: ${formatPrismaError(error, 'Database query failed.')}`,
    };
  }
}

// ============================================================================
// 2. QUERY: FETCH SINGLE FLOWER POT BY ID (WITH RECENT BATCHES)
// ============================================================================

export async function getFlowerPotByIdAction(
  id: string
): Promise<ActionResult<FlowerPotWithBatches>> {
  try {
    if (!id || typeof id !== 'string') {
      return {
        success: false,
        error: 'Invalid flower pot identifier supplied.',
      };
    }

    const pot = await prisma.flowerPot.findUnique({
      where: { id },
      include: {
        batches: {
          where: { status: { not: 'ARCHIVED' } },
          orderBy: { createdAt: 'desc' },
          take: 15,
        },
      },
    });

    if (!pot || pot.status === 'ARCHIVED') {
      return {
        success: false,
        error: 'The requested flower pot inventory record was not found.',
      };
    }

    return {
      success: true,
      data: pot,
    };
  } catch (error) {
    console.error(`Failed to retrieve flower pot [ID: ${id}]:`, error);
    return {
      success: false,
      error: `Unable to load flower pot record: ${formatPrismaError(error, 'Database query failed.')}`,
    };
  }
}

// ============================================================================
// 3. MUTATION: ADD OR RESTOCK FLOWER POT INVENTORY
// ============================================================================

export async function upsertOrRestockFlowerPotAction(
  input: FlowerPotInput
): Promise<ActionResult<FlowerPot>> {
  try {
    const parsed = FlowerPotInputSchema.safeParse(input);
    if (!parsed.success) {
      return {
        success: false,
        error: 'Validation failed. Please check pot size, quantity, and unit rate.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const {
      size,
      qty,
      rate,
      costPrice,
      batchRef,
      minStockAlert,
      location,
      notes,
      mode,
    } = parsed.data;

    const savedPot = await prisma.$transaction(async (tx) => {
      const existing = await tx.flowerPot.findUnique({
        where: { size },
      });

      const batchNumber =
        batchRef && batchRef.trim().length > 0
          ? batchRef.trim().toUpperCase()
          : await generateNextPotBatchNumber(tx);

      if (existing) {
        const isArchived = existing.status === 'ARCHIVED';
        const baseQty = isArchived ? 0 : existing.qty;
        const nextQty = mode === 'set' ? qty : baseQty + qty;
        const qtyDelta = mode === 'set' ? qty - baseQty : qty;

        const updated = await tx.flowerPot.update({
          where: { id: existing.id },
          data: {
            qty: Math.max(0, nextQty),
            rate,
            costPrice: costPrice ?? existing.costPrice,
            batchRef: batchNumber,
            minStockAlert,
            location: location || existing.location,
            notes: notes || existing.notes,
            status: 'ACTIVE',
          },
        });

        await tx.potBatch.create({
          data: {
            flowerPotId: updated.id,
            batchNumber: await generateNextPotBatchNumber(tx),
            actionType: isArchived ? 'INITIAL' : mode === 'set' ? 'ADJUSTMENT' : 'RESTOCK',
            qtyChange: qtyDelta,
            unitRate: rate,
            unitCostPrice: costPrice ?? null,
            notes:
              notes ||
              (batchRef ? `Ref: ${batchRef}` : `${mode === 'set' ? 'Stock set' : 'Restocked'} ${qty} pots`),
          },
        });

        return updated;
      }

      const created = await tx.flowerPot.create({
        data: {
          size,
          qty,
          rate,
          costPrice: costPrice ?? null,
          batchRef: batchNumber,
          minStockAlert,
          location: location || null,
          notes: notes || null,
          status: 'ACTIVE',
        },
      });

      await tx.potBatch.create({
        data: {
          flowerPotId: created.id,
          batchNumber: await generateNextPotBatchNumber(tx),
          actionType: 'INITIAL',
          qtyChange: qty,
          unitRate: rate,
          unitCostPrice: costPrice ?? null,
          notes: notes || (batchRef ? `Ref: ${batchRef}` : `Initial stock of ${qty} pots`),
        },
      });

      return created;
    });

    revalidatePath(APP_ROUTES.POTS);
    revalidatePath(APP_ROUTES.DASHBOARD);

    return {
      success: true,
      data: savedPot,
    };
  } catch (error) {
    console.error('Failed to add/restock flower pot inventory:', error);
    return {
      success: false,
      error: `Failed to save pot inventory: ${formatPrismaError(error, 'Database transaction failed.')}`,
    };
  }
}

// ============================================================================
// 4. MUTATION: UPDATE EXISTING FLOWER POT ENTRY
// ============================================================================

export async function updateFlowerPotAction(
  id: string,
  input: FlowerPotInput
): Promise<ActionResult<FlowerPot>> {
  try {
    if (!id || typeof id !== 'string') {
      return {
        success: false,
        error: 'Invalid flower pot identifier.',
      };
    }

    const parsed = FlowerPotInputSchema.safeParse({ ...input, mode: 'set' });
    if (!parsed.success) {
      return {
        success: false,
        error: 'Validation failed. Please verify the pot stock and rate fields.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      };
    }

    const { qty, rate, costPrice, batchRef, minStockAlert, location, notes } = parsed.data;

    const updatedPot = await prisma.$transaction(async (tx) => {
      const existing = await tx.flowerPot.findUnique({ where: { id } });
      if (!existing || existing.status === 'ARCHIVED') {
        throw new Error('Flower pot record not found or has been archived.');
      }

      const qtyDelta = qty - existing.qty;

      const updated = await tx.flowerPot.update({
        where: { id },
        data: {
          qty,
          rate,
          costPrice: costPrice ?? null,
          batchRef: batchRef || null,
          minStockAlert,
          location: location || null,
          notes: notes || null,
        },
      });

      if (qtyDelta !== 0 || rate !== existing.rate) {
        await tx.potBatch.create({
          data: {
            flowerPotId: updated.id,
            batchNumber: await generateNextPotBatchNumber(tx),
            actionType: 'ADJUSTMENT',
            qtyChange: qtyDelta,
            unitRate: rate,
            unitCostPrice: costPrice ?? null,
            notes: notes || `Updated stock from ${existing.qty} to ${qty} pots (Rate: ₹${rate})`,
          },
        });
      }

      return updated;
    });

    revalidatePath(APP_ROUTES.POTS);
    revalidatePath(APP_ROUTES.POTS_EDIT(id));
    revalidatePath(APP_ROUTES.DASHBOARD);

    return {
      success: true,
      data: updatedPot,
    };
  } catch (error) {
    console.error(`Failed to update flower pot [ID: ${id}]:`, error);
    return {
      success: false,
      error: `Failed to update pot inventory: ${formatPrismaError(error, 'Database transaction failed.')}`,
    };
  }
}

// ============================================================================
// 5. MUTATION: ARCHIVE FLOWER POT RECORD
// ============================================================================

export async function deleteFlowerPotAction(id: string): Promise<ActionResult<null>> {
  try {
    if (!id || typeof id !== 'string') {
      return {
        success: false,
        error: 'Invalid flower pot identifier.',
      };
    }

    await prisma.flowerPot.update({
      where: { id },
      data: { status: 'ARCHIVED' },
    });

    revalidatePath(APP_ROUTES.POTS);
    revalidatePath(APP_ROUTES.DASHBOARD);

    return {
      success: true,
      data: null,
    };
  } catch (error) {
    console.error(`Failed to archive flower pot [ID: ${id}]:`, error);
    return {
      success: false,
      error: `Failed to archive pot record: ${formatPrismaError(error, 'Database transaction failed.')}`,
    };
  }
}
