/**
 * @author Saniya Patil
 * @project Bharti's Green World ERP (Kolhapur)
 * @file src/modules/pots/components/PotForm.tsx
 * 
 * ----------------------------------------------------------------------------
 * ARCHITECTURAL EXPLANATION & ENGINEERING METADATA:
 * ----------------------------------------------------------------------------
 * 
 * 1. WHAT WAS DONE:
 *    - Built `<PotForm>` for adding, restocking, and editing Flower Pot Inventory
 *      across standard sizes (`6 inch` through `16 inch`).
 *    - Implemented `number | ''` controlled inputs for `qty`, `rate`, `costPrice`, and `minStockAlert`,
 *      with `onFocus` auto-select and `onWheel` blur protection.
 *    - Added real-time line/total value calculation (`qty * rate`) and projected post-restock total.
 *    - Surfaces explicit server action error messages and field-level validation errors.
 * 
 * 2. WHY IT WAS DONE:
 *    - Provides frictionless keyboard/mobile entry for nursery counter staff and supervisors.
 *    - Ensures accurate stock and valuation tracking for flower pots.
 * 
 * ----------------------------------------------------------------------------
 */

'use client';

import React, { useState, useTransition, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Info, Save, Trash2, X } from 'lucide-react';
import { Input, Button, SearchableSelect } from '@/components/ui';
import { useSetPageHeader } from '@/components/layout';
import { APP_ROUTES } from '@/lib/constants/routes';
import {
  FlowerPot,
  FlowerPotInput,
  POT_SIZES,
  PotSize,
} from '../types';
import {
  upsertOrRestockFlowerPotAction,
  updateFlowerPotAction,
  deleteFlowerPotAction,
} from '../actions';
import styles from './PotForm.module.scss';

export interface PotFormProps {
  initialData?: FlowerPot | null;
  existingPots?: FlowerPot[];
  defaultSize?: string;
  mode?: 'create' | 'edit';
}

interface PotFormState {
  size: PotSize;
  qty: number | '';
  rate: number | '';
  costPrice: number | '';
  minStockAlert: number | '';
}

const isValidPotSize = (val?: string): val is PotSize =>
  Boolean(val && (POT_SIZES as readonly string[]).includes(val));

export const PotForm: React.FC<PotFormProps> = ({
  initialData,
  existingPots = [],
  defaultSize,
  mode = initialData ? 'edit' : 'create',
}) => {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  useSetPageHeader({
    title:
      mode === 'edit'
        ? `Edit ${initialData?.size || ''} Pots`
        : 'Add / Restock Flower Pots',
    subtitle:
      mode === 'edit'
        ? `Update stock quantity, unit rate, and alert thresholds for ${initialData?.size || ''} pots.`
        : 'Add new pot sizes or restock existing flower pot inventory with unit rate tracking.',
  });

  const resolvedInitialSize: PotSize = isValidPotSize(initialData?.size)
    ? initialData.size
    : isValidPotSize(defaultSize)
      ? defaultSize
      : '6 inch';

  const matchedExistingOnInit = useMemo(
    () => existingPots.find((p) => p.size === resolvedInitialSize),
    [existingPots, resolvedInitialSize]
  );

  const [formData, setFormData] = useState<PotFormState>({
    size: resolvedInitialSize,
    qty: initialData ? initialData.qty : '',
    rate: initialData
      ? initialData.rate
      : matchedExistingOnInit
        ? matchedExistingOnInit.rate
        : '',
    costPrice: initialData?.costPrice ?? '',
    minStockAlert: initialData ? initialData.minStockAlert : 10,
  });

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const sizeOptions = useMemo(
    () =>
      POT_SIZES.map((s) => {
        const existing = existingPots.find((p) => p.size === s);
        return {
          value: s,
          label: s,
          subLabel: existing ? `Current: ${existing.qty} pots @ ₹${existing.rate}` : 'Not yet in stock',
        };
      }),
    [existingPots]
  );

  const activeExistingPot = useMemo(
    () => existingPots.find((p) => p.size === formData.size),
    [existingPots, formData.size]
  );

  const clearFieldError = (field: string) => {
    if (fieldErrors[field]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const handleSizeChange = (newSize: string) => {
    if (!isValidPotSize(newSize)) return;
    const existing = existingPots.find((p) => p.size === newSize);
    setFormData((prev) => ({
      ...prev,
      size: newSize,
      rate: mode === 'create' && existing ? existing.rate : prev.rate,
      minStockAlert: mode === 'create' && existing ? existing.minStockAlert : prev.minStockAlert,
    }));
    clearFieldError('size');
  };

  const handleIntChange = (field: 'qty' | 'minStockAlert', valStr: string) => {
    if (valStr === '') {
      setFormData((prev) => ({ ...prev, [field]: '' }));
      clearFieldError(field);
      return;
    }
    const parsed = parseInt(valStr, 10);
    if (!isNaN(parsed)) {
      setFormData((prev) => ({ ...prev, [field]: parsed }));
      clearFieldError(field);
    }
  };

  const handleFloatChange = (field: 'rate' | 'costPrice', valStr: string) => {
    if (valStr === '') {
      setFormData((prev) => ({ ...prev, [field]: '' }));
      clearFieldError(field);
      return;
    }
    const parsed = parseFloat(valStr);
    if (!isNaN(parsed)) {
      setFormData((prev) => ({ ...prev, [field]: parsed }));
      clearFieldError(field);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    if (formData.qty === '' || isNaN(Number(formData.qty)) || Number(formData.qty) < 0) {
      setErrorMessage('Please enter a valid pot quantity (0 or greater).');
      setFieldErrors({ qty: ['Please enter a valid whole number quantity.'] });
      return;
    }

    if (mode === 'create' && Number(formData.qty) < 1) {
      setErrorMessage('Restock / initial quantity must be at least 1 pot.');
      setFieldErrors({ qty: ['Quantity must be at least 1 pot when adding or restocking.'] });
      return;
    }

    if (formData.rate === '' || isNaN(Number(formData.rate)) || Number(formData.rate) < 0) {
      setErrorMessage('Please enter a valid unit rate (₹).');
      setFieldErrors({ rate: ['Unit rate (₹) is required and cannot be negative.'] });
      return;
    }

    const payload: FlowerPotInput = {
      size: formData.size,
      qty: Number(formData.qty),
      rate: Number(formData.rate),
      costPrice: formData.costPrice === '' ? null : Number(formData.costPrice),
      minStockAlert: formData.minStockAlert === '' ? 10 : Number(formData.minStockAlert),
      mode: mode === 'edit' ? 'set' : 'restock',
    };

    startTransition(async () => {
      const result =
        mode === 'edit' && initialData
          ? await updateFlowerPotAction(initialData.id, payload)
          : await upsertOrRestockFlowerPotAction(payload);

      if (result.success) {
        router.push(APP_ROUTES.POTS);
        router.refresh();
      } else {
        setErrorMessage(result.error || 'Server action failed without a detailed error message.');
        if (result.fieldErrors) {
          setFieldErrors(result.fieldErrors);
        }
      }
    });
  };

  const handleDelete = async () => {
    if (!initialData) return;
    const confirmed = window.confirm(
      `Archive ${initialData.size} pot inventory record?`
    );
    if (!confirmed) return;

    startTransition(async () => {
      const result = await deleteFlowerPotAction(initialData.id);
      if (result.success) {
        router.push(APP_ROUTES.POTS);
        router.refresh();
      } else {
        setErrorMessage(result.error || 'Failed to archive pot inventory record.');
      }
    });
  };

  const qtyNum = typeof formData.qty === 'number' ? formData.qty : 0;
  const rateNum = typeof formData.rate === 'number' ? formData.rate : 0;
  const lineValue = qtyNum * rateNum;
  const projectedTotalQty =
    mode === 'create' && activeExistingPot ? activeExistingPot.qty + qtyNum : qtyNum;
  const projectedTotalValue = projectedTotalQty * rateNum;

  return (
    <form onSubmit={handleSubmit} className={styles.formContainer} noValidate>
      {errorMessage && (
        <div className={styles.errorBanner} role="alert">
          <AlertCircle size={18} />
          <span>{errorMessage}</span>
        </div>
      )}

      {mode === 'create' && activeExistingPot && (
        <div className={styles.infoBanner}>
          <Info size={16} />
          <span>
            <strong>{activeExistingPot.size}</strong> already has{' '}
            <strong>{activeExistingPot.qty.toLocaleString('en-IN')} pots</strong> in stock (₹
            {activeExistingPot.rate.toLocaleString('en-IN')}/pot). Saving will add this restock
            quantity to existing stock.
          </span>
        </div>
      )}

      <div className={styles.card}>
        <div className={styles.header}>
          <h2 className={styles.title}>
            {mode === 'edit' ? `Update ${formData.size} Pot Stock` : 'Add / Restock Flower Pots'}
          </h2>
          <p className={styles.description}>
            {mode === 'edit'
              ? 'Adjust exact available quantity, unit selling rate, and low-stock alert threshold.'
              : 'Select pot size (6 inch – 16 inch), enter quantity and unit rate (₹) to add or restock.'}
          </p>
        </div>

        <div className={styles.grid2}>
          <SearchableSelect
            label="Pot Size"
            required
            options={sizeOptions}
            value={formData.size}
            onChange={handleSizeChange}
            disabled={mode === 'edit'}
            errorMessage={fieldErrors.size?.[0]}
            placeholder="Select pot size"
          />

          <Input
            label={mode === 'edit' ? 'Available Quantity (Pots)' : 'Quantity to Add (Pots)'}
            type="number"
            min={0}
            step={1}
            required
            placeholder="e.g. 100"
            value={formData.qty}
            onChange={(e) => handleIntChange('qty', e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            onWheel={(e) => e.currentTarget.blur()}
            errorMessage={fieldErrors.qty?.[0]}
          />

          <Input
            label="Unit Rate (₹ per pot)"
            type="number"
            min={0}
            step="0.5"
            required
            placeholder="e.g. 45"
            value={formData.rate}
            onChange={(e) => handleFloatChange('rate', e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            onWheel={(e) => e.currentTarget.blur()}
            errorMessage={fieldErrors.rate?.[0]}
          />

          <Input
            label="Purchase Cost (₹ per pot, optional)"
            type="number"
            min={0}
            step="0.5"
            placeholder="e.g. 30"
            value={formData.costPrice}
            onChange={(e) => handleFloatChange('costPrice', e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            onWheel={(e) => e.currentTarget.blur()}
            errorMessage={fieldErrors.costPrice?.[0]}
          />

          <Input
            label="Low-Stock Alert Threshold"
            type="number"
            min={0}
            step={1}
            placeholder="10"
            value={formData.minStockAlert}
            onChange={(e) => handleIntChange('minStockAlert', e.target.value)}
            onFocus={(e) => e.currentTarget.select()}
            onWheel={(e) => e.currentTarget.blur()}
            errorMessage={fieldErrors.minStockAlert?.[0]}
          />

          <div className={styles.summaryRibbon}>
            <span className={styles.ribbonItem}>
              <span className={styles.ribbonLabel}>
                {mode === 'edit' ? 'Stock Value:' : 'Entry Value:'}
              </span>
              <span className={styles.ribbonValue}>
                ₹{lineValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
            </span>
            <span className={styles.ribbonDivider}>|</span>
            <span className={styles.ribbonItem}>
              <span className={styles.ribbonLabel}>
                {mode === 'edit' ? 'Stock Qty:' : 'New Total Qty:'}
              </span>
              <span className={styles.ribbonValue}>
                {projectedTotalQty.toLocaleString('en-IN')} pots
              </span>
            </span>
            <span className={styles.ribbonDivider}>|</span>
            <span className={styles.ribbonItem}>
              <span className={styles.ribbonLabel}>Total Valuation:</span>
              <span className={styles.ribbonValue}>
                ₹{projectedTotalValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
              </span>
            </span>
          </div>
        </div>

        <div className={styles.footer}>
          <div>
            {mode === 'edit' && initialData && (
              <Button
                type="button"
                variant="danger"
                onClick={handleDelete}
                disabled={isPending}
                leftIcon={<Trash2 size={15} />}
              >
                Archive
              </Button>
            )}
          </div>

          <div className={styles.primaryActions}>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push(APP_ROUTES.POTS)}
              disabled={isPending}
              leftIcon={<X size={15} />}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              disabled={isPending}
              leftIcon={<Save size={15} />}
            >
              {isPending
                ? 'Saving...'
                : mode === 'edit'
                  ? 'Update Pot Stock'
                  : activeExistingPot
                    ? 'Save Restock'
                    : 'Save Pot Stock'}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
};
