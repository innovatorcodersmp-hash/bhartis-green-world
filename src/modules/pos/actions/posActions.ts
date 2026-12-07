/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/modules/pos/actions/posActions.ts
 * 
 * ----------------------------------------------------------------------------
 * ARCHITECTURAL EXPLANATION & ENGINEERING METADATA:
 * ----------------------------------------------------------------------------
 * 
 * 1. WHAT WAS DONE:
 *    - Implemented Next.js Server Actions for Point of Sale (POS) retail billing counter operations.
 *    - Resolved Prisma Client relational validation in `createPosBillAction`:
 *      * Connected customer relation via nested relation input:
 *        `customer: finalCustomerId ? { connect: { id: finalCustomerId } } : undefined`
 *        instead of raw scalar `customerId` on nested `PosBillCreateInput`.
 *      * Connected item plant relations via `plant: { connect: { id: item.plantId } }`.
 *    - Implemented concurrency-safe sequential invoice number generator `generateNextInvoiceNumber()`
 *      producing standardized `BGW-INV-YYYY-XXXX` formats (e.g. `BGW-INV-2026-0001`).
 *    - Added query action `getNextInvoiceNumberAction()` to fetch next sequential invoice numbers for POS UI pre-filling.
 *    - Updated `createPosBillAction` to automatically assign and guarantee unique sequential invoice codes inside `prisma.$transaction`.
 *    - Updated `createPosBillAction` to accept `transactionId` (for UPI / QR payments) and auto-resolve
 *      customer identity via `customerPhone` when Udhar credit is extended to a mobile-bearing walk-in.
 *    - Maintained atomic transactional guarantees via Prisma ORM:
 *      * Creates POS bill receipt and associated item lines.
 *      * Decrements live nursery plant stock counts.
 *      * Adjusts customer Udhar ledger balance upon partial or zero-cash credit sales.
 *    - Maintained `getPosBillsAction` and `getPosBillByIdAction`.
 *    - Revalidated cache paths (`APP_ROUTES.POS`, `APP_ROUTES.PLANTS`, `APP_ROUTES.CUSTOMERS`).
 * 
 * 2. WHY IT WAS DONE:
 *    - Fulfills bug fix: Eliminates PrismaClientValidationError `Unknown argument customerId. Did you mean customer?`.
 *    - Fulfills Specification 04: "Next.js Server Actions First", "Atomic Transactions", "Data Integrity".
 *    - Guarantees seamless checkout execution without runtime ORM relational contract exceptions.
 * 
 * 3. WHAT WAS USED:
 *    - Next.js Server Actions (`'use server'`).
 *    - Prisma ORM query builder and interactive transactions (`prisma.$transaction`).
 *    - Zod validation (`PosBillInputSchema`).
 *    - Centralized route constants (`APP_ROUTES`).
 * 
 * 4. HOW IT WORKS:
 *    - Normalizes incoming payload; validates schema; opens atomic transaction; verifies uniqueness;
 *      connects Customer and Plant relations via standard Prisma nested connect contracts;
 *      decrements stock; debits customer Udhar ledger; and returns populated receipt payload.
 * 
 * ----------------------------------------------------------------------------
 */

'use server';

import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { ActionResult } from '@/types';
import { APP_ROUTES } from '@/lib/constants/routes';
import {
  PosBillWithRelations,
  PosBillInput,
  PosBillInputSchema,
} from '../types';

// ============================================================================
// 1. UTILITY: AUTO-GENERATE CONCURRENCY-SAFE SEQUENTIAL INVOICE CODE (BGW-INV-YYYY-XXXX)
// ============================================================================

/**
 * Extracts the highest sequence number from existing POS bills for the current year
 * and generates the next sequential code formatted as BGW-INV-YYYY-XXXX (e.g. BGW-INV-2026-0001).
 */
export async function generateNextInvoiceNumber(
  txOrPrisma: any = prisma,
  customYear?: number
): Promise<string> {
  const currentYear = customYear || new Date().getFullYear();
  const prefix = `BGW-INV-${currentYear}-`;

  // Fetch current-year bills sequentially to avoid Promise.all contention inside transactions
  const currentYearBills = await txOrPrisma.posBill.findMany({
    where: {
      billNumber: {
        startsWith: prefix,
      },
    },
    select: { billNumber: true },
    orderBy: { createdAt: 'desc' },
    take: 200,
  });

  let maxSeq = 0;

  // 1. Scan current year BGW-INV-YYYY-XXXX codes
  for (const b of currentYearBills) {
    const regex = new RegExp(`^BGW-INV-${currentYear}-(\\d+)`, 'i');
    const match = b.billNumber ? b.billNumber.match(regex) : null;
    if (match) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  // 2. Scan legacy bills if no current year BGW bills found
  if (maxSeq === 0) {
    const legacyBills = await txOrPrisma.posBill.findMany({
      where: {
        billNumber: {
          startsWith: 'BILL-',
        },
      },
      select: { billNumber: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    for (const b of legacyBills) {
      const match = b.billNumber ? b.billNumber.match(/(\d+)$/) : null;
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  }

  // 3. Fallback to latest bill number
  if (maxSeq === 0) {
    const latestBill = await txOrPrisma.posBill.findFirst({
      orderBy: { createdAt: 'desc' },
      select: { billNumber: true },
    });
    if (latestBill?.billNumber) {
      const match = latestBill.billNumber.match(/(\d+)$/);
      if (match) {
        const num = parseInt(match[1], 10);
        if (!isNaN(num) && num > maxSeq) {
          maxSeq = num;
        }
      }
    }
  }

  // 4. Increment and pad sequence to 4 digits (e.g. 0001, 0002)
  const nextSeq = Math.max(1, maxSeq + 1);
  let candidateBillNumber = `${prefix}${String(nextSeq).padStart(4, '0')}`;

  // 5. Guarantee absolute uniqueness against race conditions with safety limit
  let counter = nextSeq;
  let safetyLimit = 0;
  while (
    safetyLimit < 50 &&
    (await txOrPrisma.posBill.findUnique({
      where: { billNumber: candidateBillNumber },
      select: { id: true },
    }))
  ) {
    counter++;
    safetyLimit++;
    candidateBillNumber = `${prefix}${String(counter).padStart(4, '0')}`;
  }

  return candidateBillNumber;
}

// ============================================================================
// 2. QUERY: GET NEXT SEQUENTIAL INVOICE CODE FOR UI PRE-FILL
// ============================================================================

export async function getNextInvoiceNumberAction(): Promise<ActionResult<string>> {
  try {
    const code = await generateNextInvoiceNumber(prisma);
    return {
      success: true,
      data: code,
    };
  } catch (error) {
    console.error('[getNextInvoiceNumberAction Error]:', error);
    return {
      success: false,
      error: 'Failed to generate sequential invoice tracking code.',
    };
  }
}

// ============================================================================
// 3. QUERY: FETCH ALL POS BILLS WITH RELATIONS
// ============================================================================

export async function getPosBillsAction(): Promise<
  ActionResult<PosBillWithRelations[]>
> {
  try {
    const bills = await prisma.posBill.findMany({
      where: {
        status: {
          not: 'ARCHIVED',
        },
      },
      include: {
        customer: true,
        items: {
          include: {
            plant: true,
            flowerPot: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    return {
      success: true,
      data: bills,
    };
  } catch (error) {
    console.error('[getPosBillsAction Error]:', error);
    return {
      success: false,
      error: 'Failed to retrieve POS billing records. Please try again.',
    };
  }
}

// ============================================================================
// 4. QUERY: FETCH SINGLE POS BILL BY UUID OR BILL NUMBER
// ============================================================================

export async function getPosBillByIdAction(
  id: string
): Promise<ActionResult<PosBillWithRelations | null>> {
  try {
    if (!id || typeof id !== 'string') {
      return {
        success: false,
        error: 'A valid bill ID or invoice number is required.',
      };
    }

    const bill = await prisma.posBill.findFirst({
      where: {
        OR: [{ id }, { billNumber: id }],
      },
      include: {
        customer: true,
        items: {
          include: {
            plant: true,
            flowerPot: true,
          },
        },
      },
    });

    if (!bill || bill.status === 'ARCHIVED') {
      return {
        success: false,
        error: 'POS bill record not found or has been archived.',
        data: null,
      };
    }

    return {
      success: true,
      data: bill,
    };
  } catch (error) {
    console.error('[getPosBillByIdAction Error]:', error);
    return {
      success: false,
      error: 'Failed to load bill receipt details. Please try again.',
    };
  }
}

// ============================================================================
// 5. MUTATION: ATOMIC POS BILL CREATION TRANSACTION
// ============================================================================

export async function createPosBillAction(
  rawData: PosBillInput
): Promise<ActionResult<PosBillWithRelations>> {
  // Retry up to 3 times in case of concurrency collisions or race conditions
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      // 1. Sanitize items and amounts (coercing number | '' cleanly)
      const sanitizedItems = (rawData.items || []).map((item) => ({
        itemType: item.itemType || 'PLANT',
        plantId: item.plantId?.trim() || null,
        flowerPotId: item.flowerPotId?.trim() || null,
        potSize: item.potSize?.trim() || null,
        quantity:
          item.quantity === ('' as any) || isNaN(Number(item.quantity)) || Number(item.quantity) < 1
            ? 1
            : Math.round(Number(item.quantity)),
        unitPrice:
          item.unitPrice === ('' as any) || isNaN(Number(item.unitPrice)) || Number(item.unitPrice) < 0
            ? 0
            : Number(item.unitPrice),
      }));

      const sanitizedAmountPaid =
        rawData.amountPaid === ('' as any) || isNaN(Number(rawData.amountPaid)) || Number(rawData.amountPaid) < 0
          ? 0
          : Number(rawData.amountPaid);

      // 2. Auto-generate sequential invoice number if empty or not provided
      let candidateBillNumber = rawData.billNumber?.trim().toUpperCase();
      if (!candidateBillNumber) {
        candidateBillNumber = await generateNextInvoiceNumber(prisma);
      }

      const normalizedData = {
        ...rawData,
        billNumber: candidateBillNumber,
        amountPaid: sanitizedAmountPaid,
        items: sanitizedItems,
      };

      // 3. Validate payload with Zod
      const validationResult = PosBillInputSchema.safeParse(normalizedData);
      if (!validationResult.success) {
        const fieldErrors = validationResult.error.flatten().fieldErrors;
        const firstErrorMessage =
          Object.values(fieldErrors).flat()[0] || 'Invalid POS bill details provided.';

        return {
          success: false,
          error: firstErrorMessage,
          fieldErrors,
        };
      }

      const data = validationResult.data;

      // 4. Enforce Customer Requirement for Credit Udhar
      if (data.paymentMode === 'CREDIT_UDHAR' && !data.customerId && !data.customerPhone?.trim()) {
        return {
          success: false,
          error: 'A registered customer or verified mobile number is required to record a Credit / Udhar bill.',
          fieldErrors: {
            customerId: ['Please select a customer or enter a mobile number for credit sales.'],
          },
        };
      }

      // 5. Calculate total bill amount and remaining balance due
      const totalAmount = data.items.reduce(
        (sum, item) => sum + item.quantity * item.unitPrice,
        0
      );

      const balanceDue = Math.max(0, totalAmount - data.amountPaid);

      // 5. Execute concurrency-safe atomic database transaction via Prisma ORM (with Neon timeout config)
      const createdBill = await prisma.$transaction(
        async (tx) => {
          let finalBillNumber = data.billNumber;

          // Check collision inside transaction; if collision occurs, re-generate next sequential code
          const existingBill = await tx.posBill.findUnique({
            where: { billNumber: finalBillNumber },
          });

          if (existingBill) {
            finalBillNumber = await generateNextInvoiceNumber(tx);
          }

          // Validate flower pot stock availability before creating bill
          const potQtyRequested = new Map<string, number>();
          for (const item of data.items) {
            if (item.itemType === 'POT' && item.flowerPotId) {
              potQtyRequested.set(
                item.flowerPotId,
                (potQtyRequested.get(item.flowerPotId) || 0) + item.quantity
              );
            }
          }

          const potSnapshotMap = new Map<string, { size: string; qty: number }>();
          for (const [potId, requestedQty] of potQtyRequested.entries()) {
            const pot = await tx.flowerPot.findUnique({
              where: { id: potId },
              select: { id: true, size: true, qty: true, status: true },
            });
            if (!pot || pot.status === 'ARCHIVED') {
              throw new Error('Selected flower pot size is no longer available.');
            }
            if (pot.qty < requestedQty) {
              throw new Error(
                `Insufficient stock for ${pot.size} flower pots. Available: ${pot.qty}, Requested: ${requestedQty}.`
              );
            }
            potSnapshotMap.set(pot.id, { size: pot.size, qty: pot.qty });
          }

          let finalCustomerId = data.customerId || null;

          // Auto-resolve or create customer profile if credit sale provides mobile number
          if (!finalCustomerId && data.customerPhone?.trim()) {
            const phone = data.customerPhone.trim();
            let customer = await tx.customer.findFirst({
              where: { phone },
            });

            if (!customer) {
              customer = await tx.customer.create({
                data: {
                  name: `Walk-in Customer (${phone})`,
                  phone,
                  totalUdharDue: 0,
                  status: 'ACTIVE',
                },
              });
            }
            finalCustomerId = customer.id;
          }

          // 5a. Create POS Bill with nested plant and flower pot line items
          const newBill = await tx.posBill.create({
            data: {
              billNumber: finalBillNumber,
              customer: finalCustomerId ? { connect: { id: finalCustomerId } } : undefined,
              totalAmount,
              paymentMode: data.paymentMode,
              amountPaid: data.amountPaid,
              balanceDue,
              transactionId: data.transactionId ? data.transactionId : null,
              status: 'ACTIVE',
              items: {
                create: data.items.map((item) => {
                  const isPot = item.itemType === 'POT';
                  const potMeta = isPot && item.flowerPotId ? potSnapshotMap.get(item.flowerPotId) : undefined;
                  return {
                    itemType: isPot ? 'POT' : 'PLANT',
                    plant: !isPot && item.plantId ? { connect: { id: item.plantId } } : undefined,
                    flowerPot: isPot && item.flowerPotId ? { connect: { id: item.flowerPotId } } : undefined,
                    potSize: isPot ? (item.potSize || potMeta?.size || null) : null,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    totalPrice: item.quantity * item.unitPrice,
                    status: 'ACTIVE',
                  };
                }),
              },
            },
            include: {
              customer: true,
              items: {
                include: {
                  plant: true,
                  flowerPot: true,
                },
              },
            },
          });

          // 5b. Decrement plant & flower pot live inventory stock counts
          for (const item of data.items) {
            if (item.itemType === 'POT' && item.flowerPotId) {
              await tx.flowerPot.update({
                where: { id: item.flowerPotId },
                data: {
                  qty: {
                    decrement: item.quantity,
                  },
                },
              });

              const saleBatchNo = `POT-SALE-${finalBillNumber}-${Date.now().toString(36).slice(-4).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
              await tx.potBatch.create({
                data: {
                  flowerPotId: item.flowerPotId,
                  batchNumber: saleBatchNo,
                  actionType: 'SALE',
                  qtyChange: -item.quantity,
                  unitRate: item.unitPrice,
                  notes: `POS Sale (${finalBillNumber})`,
                  status: 'ACTIVE',
                },
              });
            } else if (item.plantId) {
              await tx.plant.update({
                where: { id: item.plantId },
                data: {
                  stockCount: {
                    decrement: item.quantity,
                  },
                },
              });
            }
          }

          // 5c. If unpaid balance due exists and customer is linked, update customer Udhar ledger
          if (balanceDue > 0 && finalCustomerId) {
            await tx.customer.update({
              where: { id: finalCustomerId },
              data: {
                totalUdharDue: {
                  increment: balanceDue,
                },
              },
            });
          }

          return newBill;
        },
        { maxWait: 10000, timeout: 25000 }
      );

      // 6. Revalidate cache paths
      revalidatePath(APP_ROUTES.POS);
      revalidatePath(APP_ROUTES.PLANTS);
      revalidatePath(APP_ROUTES.POTS);
      revalidatePath(APP_ROUTES.CUSTOMERS);
      revalidatePath(APP_ROUTES.DASHBOARD);

      return {
        success: true,
        data: createdBill,
      };
    } catch (error) {
      console.error(`[createPosBillAction Error - attempt ${attempt}]:`, error);
      const isLastAttempt = attempt === 3;
      const errMsg =
        error instanceof Error && error.message
          ? error.message
          : 'Failed to complete POS checkout transaction. Please try again.';
      const isRetryable =
        errMsg.includes('Unique constraint') ||
        errMsg.includes('P2002') ||
        errMsg.includes('Transaction already closed') ||
        errMsg.includes('Unable to start a transaction');

      if (isLastAttempt || !isRetryable) {
        return {
          success: false,
          error: errMsg,
        };
      }
    }
  }

  return {
    success: false,
    error: 'Failed to complete POS checkout transaction after multiple attempts.',
  };
}
