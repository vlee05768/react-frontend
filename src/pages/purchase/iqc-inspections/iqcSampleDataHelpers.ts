import type { Dispatch, SetStateAction } from 'react';
import type { IqcSampleRow, IqcLotGroupRow } from './iqcDrawerTypes';

export function positiveMeasurement(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value.trim())) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function normalizeAppearance(value: unknown): 'Pass' | 'NG' | null {
  if (value == null || value === '') return null;
  return value === 'Pass' || value === '正常' ? 'Pass' : 'NG';
}

export function calculateRollLength(
  DoInput: unknown,
  DiInput: unknown,
  tInput: unknown,
  positiveMeasurementFn: (value: unknown) => number | null = positiveMeasurement,
): number {
  const Do = Number(DoInput);
  const Di = Number(DiInput);
  const t = Number(tInput);
  if (positiveMeasurementFn(DoInput) == null || positiveMeasurementFn(DiInput) == null || positiveMeasurementFn(tInput) == null) return 0;
  if (Do <= Di || t <= 0) return 0;
  const length = (Math.PI * (Math.pow(Do, 2) - Math.pow(Di, 2))) / (4000 * t);
  return Number.isFinite(length) ? Math.round(length * 10) / 10 : 0;
}

export function recalculateRollLengthForRoll(params: {
  sample: IqcSampleRow;
  isRollMaterial: boolean;
  standardThickness?: number | null;
  preserveExisting?: boolean;
  positiveMeasurement?: (value: unknown) => number | null;
}): IqcSampleRow {
  const { sample: r, isRollMaterial, standardThickness, preserveExisting = false, positiveMeasurement: positiveMeasurementFn = positiveMeasurement } = params;
  if (!isRollMaterial) return r;
  const Do = Number(r.measuredOuterDiaMm);
  const Di = Number(r.measuredCoreDiaMm ?? r.inspectionItems?.find(i => i.itemCode === 'core_dia')?.measuredValue);
  const t = positiveMeasurementFn(standardThickness);
  const calculatedMeters = calculateRollLength(Do, Di, t, positiveMeasurementFn);
  if (!calculatedMeters) return preserveExisting ? r : { ...r, measuredLengthMm: null, lengthMm: null, inspectionItems: r.inspectionItems.map(i => i.itemCode === 'length' ? { ...i, measuredValue: '' } : i) };
  const updatedItems = r.inspectionItems.map(i => i.itemCode === 'length' ? { ...i, measuredValue: String(calculatedMeters) } : i);
  return { ...r, inspectionItems: updatedItems, measuredLengthMm: calculatedMeters, lengthMm: calculatedMeters };
}

export function createRollSamples(params: {
  groupId: string;
  count: number;
  detail: { supplierCode?: string | null; lotNo?: string | null; standardLength?: number | null };
  isRollMaterial: boolean;
  sheetLots: IqcLotGroupRow[];
  markNewBlankSample: <T extends object>(sample: T) => T;
  setRolls: Dispatch<SetStateAction<IqcSampleRow[]>>;
}): void {
  const { groupId, count, detail, isRollMaterial, sheetLots, markNewBlankSample, setRolls } = params;
  if (!Number.isSafeInteger(count) || count <= 0) return;
  setRolls(prev => {
    const template = prev[0] || { disposition: 'Concession', responsibleParty: detail.supplierCode, inspectionItems: [] };
    const next = [...prev];
    const used = new Set(prev.map(r => r.rollNo));
    let seq = Math.max(0, ...prev.map(r => Number.isSafeInteger(r.seq) ? r.seq : 0)) + 1;
    for (let i = 0; i < count; i++) {
      let rollNo: string;
      do { rollNo = `${detail.lotNo}-${isRollMaterial ? 'R' : 'S'}${String(seq++).padStart(2, '0')}`; } while (used.has(rollNo));
      used.add(rollNo);
      next.push(markNewBlankSample({ seq: seq - 1, rollNo, _groupId: groupId, _groupAmbiguous: false, actualQtyAux: isRollMaterial ? detail.standardLength : 0, supplierLotNo: sheetLots.find(l => l.id === groupId)?.supplierLotNo || '', isOk: null, measuredCoreDiaMm: null, lengthMm: null, disposition: template.disposition, responsibleParty: template.responsibleParty, inspectionItems: (template.inspectionItems || []).map(item => ({ ...item, inspectionItemId: undefined, judgmentChangeReason: undefined, measuredValue: '', isOk: null })) }));
    }
    return next;
  });
}

export function resolveSampleGroups(params: { samples: IqcSampleRow[]; lots: IqcLotGroupRow[]; validateGroupSubmission: (samples: IqcSampleRow[], lots: IqcLotGroupRow[]) => string | null; onError: (message: string) => void }): IqcSampleRow[] | null {
  const error = params.validateGroupSubmission(params.samples, params.lots);
  if (error) { params.onError(error); return null; }
  return params.samples;
}

export function currentAppearanceFor(sample: IqcSampleRow, normalizeAppearance: (value: unknown) => 'Pass' | 'NG' | null): 'Pass' | 'NG' | null {
  return normalizeAppearance(sample.appearance ?? sample.inspectionItems?.find(item => item.itemCode === 'appearance')?.measuredValue);
}

export function serializeSample(params: { sample: IqcSampleRow; overrides?: Partial<IqcSampleRow>; isRollMaterial: boolean; supplierCode?: string | null; currentAppearanceFor: (sample: IqcSampleRow) => 'Pass' | 'NG' | null }): Record<string, unknown> {
  const { sample, overrides = {}, isRollMaterial, supplierCode, currentAppearanceFor } = params;
  return { sampleId: sample.sampleId, seq: sample.seq, sampleNo: sample.sampleNo, rollNo: sample.rollNo, actualQtyAux: sample.actualQtyAux, isOk: sample.isOk ?? null, defectReason: sample.isOk === false ? (String(sample.defectReason || '').trim() || null) : null, appearance: currentAppearanceFor(sample), measuredSampleThicknessMm: sample.measuredSampleThicknessMm ?? null, measuredWidthMm: sample.measuredWidthMm ?? null, measuredCoreDiaMm: isRollMaterial ? (sample.measuredCoreDiaMm ?? null) : null, measuredOuterDiaMm: isRollMaterial ? (sample.measuredOuterDiaMm ?? null) : null, measuredLengthMm: sample.measuredLengthMm ?? null, lengthMm: sample.lengthMm ?? null, disposition: sample.isOk === false ? (sample.disposition || 'Concession') : undefined, responsibleParty: sample.isOk === false ? (sample.responsibleParty || supplierCode) : undefined, supplierLotNo: sample.supplierLotNo, inspectionItems: (sample.inspectionItems || []).filter(item => item.itemCode !== 'appearance_desc').map(item => ({ inspectionItemId: item.inspectionItemId, itemCode: item.itemCode, itemName: item.itemName, specification: item.specification, measuredValue: item.itemCode === 'appearance' ? (currentAppearanceFor(sample) || '') : (item.measuredValue || ''), isOk: null })), ...overrides };
}
