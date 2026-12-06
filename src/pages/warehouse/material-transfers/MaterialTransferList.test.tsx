import { describe, expect, it } from 'vitest';
import { act } from '@testing-library/react';
import type { MaterialDto, MaterialRollDto } from '@/api/generated/types.gen';
import {
  focusFirstErrorField,
  getMaterialTransferActions,
  getSubtypeDefaults,
  getTransferPreview,
  validateTransferChange,
} from './MaterialTransferList';

const roll: MaterialRollDto = {
  rollNo: 'LPN-20261130-001',
  materialCode: '3M-8015-0.15-R',
  storageCode: 'TW-INV-GEN',
  rollStatus: 'Available',
  currentQtyAux: 100,
  currentAreaSqm: 12,
  widthMm: 120,
  measuredThicknessMm: 0.15,
  costPerSqm: 25,
  ownershipType: 'INTERNAL',
};

const material: MaterialDto = {
  code: '3M-8015-0.15-R',
  name: '測試原料',
  materialForm: 'R',
};

describe('原料轉料單表單規則', () => {
  it('切換類別會套用各自預設，CONVERT 清除目的數量避免沿用原規格', () => {
    expect(getSubtypeDefaults('SPEC', roll)).toMatchObject({
      targetMaterialCode: '3M-8015-0.15-R', targetQtyAux: 100, targetOwnershipType: 'INTERNAL',
    });
    expect(getSubtypeDefaults('OWNER', roll)).toMatchObject({ targetOwnershipType: 'CUSTOMER', targetOwnerCustomerCode: '' });
    expect(getSubtypeDefaults('CONVERT', roll)).toMatchObject({ targetMaterialCode: undefined, targetQtyAux: undefined });
  });

  it('立即試算轉片面積、CostPerSqm 與 CostPerPiece', () => {
    const preview = getTransferPreview(roll, 100, 20, 200, 'S');
    expect(preview.area).toBe(0.4);
    expect(preview.costPerSqm).toBe(750);
    expect(preview.costPerPiece).toBe(15);
  });

  it('SPEC 阻擋跨形態，且阻擋未變更轉料', () => {
    const values = {
      source: roll,
      target: { ...material, code: '3M-8015-0.15-S', materialForm: 'S' },
      sourceMaterialForm: 'R', width: 120, quantity: 100, length: 0, thickness: 0.15,
      ownership: 'INTERNAL', subtype: 'SPEC' as const,
    };
    expect(validateTransferChange(values)).toContain('相同原料形態');
    expect(validateTransferChange({ ...values, target: material })).toContain('完全相同');
    expect(validateTransferChange({ ...values, subtype: 'CONVERT', target: { ...material, code: '3M-8015-0.15-S', materialForm: 'S' } })).toBeNull();
  });

  it('已過帳取消按鈕只對 cancel 權限開放，草稿過帳依 confirm 權限隔離', () => {
    expect(getMaterialTransferActions('Confirmed', { write: true, confirm: true, cancel: false })).toMatchObject({ labels: true, cancel: false });
    expect(getMaterialTransferActions('Confirmed', { write: false, confirm: false, cancel: true }).cancel).toBe(true);
    expect(getMaterialTransferActions('Unconfirmed', { write: true, confirm: false, cancel: true })).toMatchObject({ edit: true, delete: true, confirm: false, cancel: false });
  });

  it('驗證失敗後聚焦第一個錯誤欄位', async () => {
    const input = document.createElement('input');
    input.id = 'sourceRollNo';
    document.body.append(input);
    await act(async () => {
      focusFirstErrorField(['sourceRollNo']);
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });
    expect(document.activeElement).toBe(input);
    input.remove();
  });
});
