import type { Dispatch, RefObject, SetStateAction } from 'react';
import { Button, Input, InputNumber } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DeleteOutlined } from '@ant-design/icons';
import type { IqcLotGroupRow, IqcSampleRow } from './iqcDrawerTypes';
import { updateSampleGroupLot } from './iqcSamplingGuard';

export interface EditingLotRollsRefValue {
  id: string;
  rollNos: Set<string>;
}

export interface IqcGroupColumnsParams {
  isRollMaterial: boolean;
  isReadOnly: boolean;
  sheetLots: IqcLotGroupRow[];
  rolls: IqcSampleRow[];
  editingLotRollsRef: RefObject<EditingLotRollsRefValue | null>;
  setSheetLots: Dispatch<SetStateAction<IqcLotGroupRow[]>>;
  setRolls: Dispatch<SetStateAction<IqcSampleRow[]>>;
  setSampleSize: Dispatch<SetStateAction<number>>;
  createRollSamples: (groupId: string, count: number) => void;
  notifyWarning: (content: string) => void;
  confirmDeleteLot: (onConfirm: () => void) => void;
}

export function buildIqcGroupColumns({
  isRollMaterial,
  isReadOnly,
  sheetLots,
  rolls,
  editingLotRollsRef,
  setSheetLots,
  setRolls,
  setSampleSize,
  createRollSamples,
  notifyWarning,
  confirmDeleteLot,
}: IqcGroupColumnsParams): ColumnsType<IqcLotGroupRow> {
  const columns: ColumnsType<IqcLotGroupRow> = [
    {
      title: '#',
      key: 'index',
      width: 50,
      align: 'center',
      render: (_value: unknown, _record: IqcLotGroupRow, index: number) => index + 1,
    },
    {
      title: '原廠生產批號 (SupplierLotNo)',
      dataIndex: 'supplierLotNo',
      key: 'supplierLotNo',
      render: (val: string, record: IqcLotGroupRow) => {
        if (isReadOnly) {
          return (
            <span className="font-mono font-bold text-[var(--ant-color-text)]">
              {val || <span className="text-slate-500">（空白）</span>}
            </span>
          );
        }

        return (
          <Input
            value={val}
            size="small"
            placeholder="請輸入或掃描原廠生產批號"
            className="font-mono uppercase text-xs"
            onFocus={(e) => {
              e.target.select();
              editingLotRollsRef.current = {
                id: record.id,
                rollNos: new Set(rolls.filter((r) => r._groupId === record.id).map((r) => r.rollNo)),
              };
            }}
            onChange={(e) => {
              const cleanVal = e.target.value.replace(/[\u4e00-\u9fa5]/g, '').toUpperCase();
              setSheetLots((prev) =>
                prev.map((l) => (l.id === record.id ? { ...l, supplierLotNo: cleanVal } : l)),
              );
              const members = editingLotRollsRef.current;
              if (members && members.id === record.id) {
                setRolls((prev) =>
                  prev.map((r) =>
                    members.rollNos.has(r.rollNo) ? updateSampleGroupLot(r, cleanVal) : r,
                  ),
                );
              }
            }}
            onBlur={(e) => {
              const cleanVal = e.target.value.trim().toUpperCase();
              setSheetLots((prev) =>
                prev.map((l) => (l.id === record.id ? { ...l, supplierLotNo: cleanVal } : l)),
              );
              const members = editingLotRollsRef.current;
              if (members && members.id === record.id) {
                setRolls((prev) =>
                  prev.map((r) =>
                    members.rollNos.has(r.rollNo) ? updateSampleGroupLot(r, cleanVal) : r,
                  ),
                );
              }
              editingLotRollsRef.current = null;
            }}
          />
        );
      },
    },
    {
      title: isRollMaterial ? '到貨卷數 (卷)' : '到貨數量 (PCS)',
      dataIndex: 'qty',
      key: 'qty',
      align: 'right',
      width: 160,
      render: (val: number, record: IqcLotGroupRow) => {
        if (isReadOnly) {
          return (
            <span className="font-mono font-bold text-[var(--ant-color-primary)]">
              {val?.toLocaleString()} {isRollMaterial ? '卷' : 'PCS'}
            </span>
          );
        }

        return (
          <InputNumber
            aria-label={`第 ${sheetLots.findIndex((lot) => lot.id === record.id) + 1} 組到貨數量`}
            value={val}
            size="small"
            min={1}
            className="w-full text-xs font-mono"
            onFocus={(e) => e.target.select()}
            onChange={(num) => {
              setSheetLots((prev) =>
                prev.map((l) => (l.id === record.id ? { ...l, qty: num || 0 } : l)),
              );
            }}
          />
        );
      },
    },
    {
      title: isRollMaterial ? '抽樣卷數 (卷)' : '抽檢數 (PCS)',
      dataIndex: 'sampleQty',
      key: 'sampleQty',
      align: 'right',
      width: 140,
      render: (_value: number, record: IqcLotGroupRow) => {
        const numVal = record.sampleQty ?? 0;
        if (isReadOnly) {
          return (
            <span className="font-mono font-bold text-[#52c41a]">
              {numVal} {isRollMaterial ? '卷' : 'PCS'}
            </span>
          );
        }

        return (
          <InputNumber
            aria-label={`第 ${sheetLots.findIndex((lot) => lot.id === record.id) + 1} 組抽樣數`}
            value={numVal}
            size="small"
            min={0}
            className="w-full text-xs font-mono"
            onFocus={(e) => e.target.select()}
            onChange={(num) => {
              const newSampleQty = num || 0;
              if (newSampleQty > numVal) {
                createRollSamples(record.id, newSampleQty - numVal);
              } else if (newSampleQty < numVal) {
                const members = rolls.filter((r) => r._groupId === record.id && !r._groupAmbiguous);
                if (members.length !== numVal || rolls.some((r) => r._groupAmbiguous || !r._groupId)) {
                  notifyWarning('無法安全選擇要移除的尾端樣品，請確認樣品分組身分。');
                  return;
                }
                const removed = new Set(members.slice(newSampleQty));
                setRolls((prev) => prev.filter((r) => !removed.has(r)));
              }
              setSheetLots((prev) => {
                const nextLots = prev.map((l) =>
                  l.id === record.id ? { ...l, sampleQty: newSampleQty } : l,
                );
                const totalSampleCount = nextLots.reduce((sum, l) => sum + (l.sampleQty || 0), 0);
                setSampleSize(totalSampleCount);
                return nextLots;
              });
            }}
          />
        );
      },
    },
  ];

  if (!isReadOnly) {
    columns.push({
      title: '操作',
      key: 'action',
      width: 70,
      align: 'center',
      render: (_value: unknown, record: IqcLotGroupRow) => (
        <Button
          type="text"
          danger
          size="small"
          icon={<DeleteOutlined />}
          onClick={() => {
            const members = rolls.filter((r) => r._groupId === record.id && !r._groupAmbiguous);
            if (
              rolls.some((r) => r._groupAmbiguous || !r._groupId) ||
              members.length !== (record.sampleQty ?? 0)
            ) {
              notifyWarning('無法安全移除分組不明的樣品，請先確認樣品資料。');
              return;
            }
            if (sheetLots.length <= 1) {
              notifyWarning('至少必須保留一組原廠批號！');
              return;
            }
            confirmDeleteLot(() => {
              setRolls((prev) => prev.filter((r) => !members.includes(r)));
              setSheetLots((prev) => {
                const nextLots = prev.filter((l) => l.id !== record.id);
                const totalSampleCount = nextLots.reduce((sum, l) => sum + (l.sampleQty || 0), 0);
                setSampleSize(totalSampleCount);
                return nextLots;
              });
            });
          }}
        />
      ),
    });
  }

  return columns;
}
