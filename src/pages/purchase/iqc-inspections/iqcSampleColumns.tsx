import type { Dispatch, SetStateAction } from 'react';
import {
  Badge,
  Button,
  Input,
  InputNumber,
  Radio,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { PrinterOutlined } from '@ant-design/icons';
import MeasuredInput from './IqcMeasuredInput';
import type { IqcDetailViewModel, IqcLotGroupRow, IqcSampleRow } from './iqcDrawerTypes';
import { canRemoveBlankSamples, markNewBlankSample } from './iqcSamplingGuard';
import {
  calculateRollLength,
  normalizeAppearance,
  positiveMeasurement,
  recalculateRollLengthForRoll,
} from './iqcSampleDataHelpers';

const { Text } = Typography;

export interface IqcSampleColumnsParams {
  isReadOnly: boolean;
  isCompletedAndPosted: boolean;
  isRollMaterial: boolean;
  detail: IqcDetailViewModel | undefined;
  sheetLots: IqcLotGroupRow[];
  rolls: IqcSampleRow[];
  standardCoreDia: number | null;
  standardLength: number | null;
  setSheetLots: Dispatch<SetStateAction<IqcLotGroupRow[]>>;
  setRolls: Dispatch<SetStateAction<IqcSampleRow[]>>;
  handleMeasuredItemValueChange: (rollNo: string, itemCode: string, value: string) => void;
  handleStatusChange: (rollNo: string, isOk: boolean) => void;
  handlePrintSingleLabelPdf: (rollNo: string) => void;
}

const APPEARANCE_OPTIONS = [
  {
    value: 'Pass',
    label: (
      <Space size={8}>
        <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#52c41a] shadow" />
        <span>正常</span>
      </Space>
    ),
  },
  {
    value: 'NG',
    label: (
      <Space size={8}>
        <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#ff4d4f] shadow" />
        <span>異常</span>
      </Space>
    ),
  },
];

export function buildIqcSampleColumns({
  isReadOnly,
  isCompletedAndPosted,
  isRollMaterial,
  detail,
  sheetLots,
  rolls,
  standardCoreDia,
  standardLength,
  setSheetLots,
  setRolls,
  handleMeasuredItemValueChange,
  handleStatusChange,
  handlePrintSingleLabelPdf,
}: IqcSampleColumnsParams): ColumnsType<IqcSampleRow> {
  const thicknessSpecText =
    detail?.standardThickness != null &&
    Number.isFinite(detail.standardThickness) &&
    detail.standardThickness > 0
      ? `${detail.standardThickness}±0.002`
      : '未設定';

  const widthSpecText =
    detail?.standardWidth != null &&
    Number.isFinite(detail.standardWidth) &&
    detail.standardWidth > 0
      ? `${detail.standardWidth}±0.5`
      : '未設定';

  const lengthSpecText =
    standardLength != null && Number.isFinite(standardLength) && standardLength > 0
      ? `${standardLength}±5`
      : '未設定';

  const baseCols: ColumnsType<IqcSampleRow> = [
    {
      title: '流水號',
      dataIndex: 'seq',
      key: 'seq',
      width: 80,
      align: 'left',
      render: (seq: number, record: IqcSampleRow) => {
        const isAutoApproved = !!(
          isReadOnly &&
          detail?.sampleSize &&
          record.seq > detail.sampleSize
        );
        return (
          <Space>
            <Badge
              status={
                isAutoApproved || record.isOk == null
                  ? 'default'
                  : record.isOk
                    ? 'success'
                    : 'error'
              }
            />
            <Text
              strong={record.isOk === false}
              className={record.isOk === false ? 'text-red-500 font-bold' : 'text-slate-700'}
            >
              {seq}
            </Text>
            {isAutoApproved && <Tag color="default">免檢</Tag>}
          </Space>
        );
      },
    },
    {
      title: '表面外觀 (無氣泡、髒污、摺皺)',
      key: 'appearance',
      width: 220,
      align: 'left',
      render: (_value: unknown, record: IqcSampleRow) => {
        const rollItem = record.inspectionItems?.find((i) => i.itemCode === 'appearance');
        const rawValue = record.appearance ?? rollItem?.measuredValue ?? null;
        const currentVal = normalizeAppearance(rawValue);

        if (isReadOnly) {
          const option = APPEARANCE_OPTIONS.find((o) => o.value === currentVal);
          return (
            <span className="font-semibold text-xs text-[var(--ant-color-text)]">
              {option ? option.label : String(rawValue || '未填寫')}
            </span>
          );
        }

        return (
          <div className="w-full min-w-[180px]">
            <Select
              aria-label={`第 ${record.seq} 筆樣品表面外觀`}
              size="small"
              value={currentVal}
              onChange={(newVal) => {
                if (newVal) {
                  handleMeasuredItemValueChange(record.rollNo, 'appearance', newVal);
                }
              }}
              options={APPEARANCE_OPTIONS}
              className="w-full"
            />
          </div>
        );
      },
    },
    {
      title: isRollMaterial ? '原廠生產批號 (SupplierLotNo)' : '對應原廠批號 (SupplierLotNo)',
      dataIndex: 'supplierLotNo',
      key: 'supplierLotNo',
      width: 220,
      align: 'left',
      render: (val: string | undefined, record: IqcSampleRow) => {
        if (!isRollMaterial) {
          const displayVal = val === 'NO-LOT' ? '' : val;
          return (
            <Text
              strong
              className={
                displayVal
                  ? 'font-mono text-blue-600'
                  : 'font-mono text-slate-400 font-normal'
              }
            >
              {displayVal || '（空白）'}
            </Text>
          );
        }

        if (isReadOnly) {
          return <span className="font-mono font-bold text-blue-600">{val || '（空白）'}</span>;
        }

        const options = sheetLots.map((l) => ({
          label: `${l.supplierLotNo || '（空白）'}`,
          value: l.id,
        }));
        const currentLot = sheetLots.find((l) => l.id === record._groupId);
        const canAssignLot =
          !record.sampleId &&
          (canRemoveBlankSamples([record]) || record._groupAmbiguous || !record._groupId);

        return (
          <Select
            size="small"
            showSearch
            optionFilterProp="label"
            disabled={!canAssignLot}
            value={currentLot?.id}
            placeholder="選擇分配原廠批"
            onChange={(selectedId) => {
              if (!canAssignLot) return;
              const targetLot = sheetLots.find((l) => l.id === selectedId);
              if (!targetLot) return;

              if (record._groupId && !record._groupAmbiguous && record._groupId !== targetLot.id) {
                setSheetLots((prev) =>
                  prev.map((l) =>
                    l.id === record._groupId
                      ? { ...l, sampleQty: l.sampleQty - 1 }
                      : l.id === targetLot.id
                        ? { ...l, sampleQty: l.sampleQty + 1 }
                        : l,
                  ),
                );
              } else if (!record._groupId || record._groupAmbiguous) {
                const currentInTarget = rolls.filter(
                  (r) => r._groupId === targetLot.id && !r._groupAmbiguous,
                ).length;
                if (currentInTarget >= targetLot.sampleQty) {
                  setSheetLots((prev) =>
                    prev.map((l) =>
                      l.id === targetLot.id ? { ...l, sampleQty: l.sampleQty + 1 } : l,
                    ),
                  );
                }
              }

              setRolls((prevRolls) =>
                prevRolls.map((r) => {
                  if (r.rollNo !== record.rollNo) return r;
                  const { _blankSnapshot, ...sample } = r;
                  void _blankSnapshot;
                  const nextSample: IqcSampleRow = {
                    ...sample,
                    _groupId: targetLot.id,
                    _groupAmbiguous: false,
                    supplierLotNo: targetLot.supplierLotNo,
                  };
                  return canRemoveBlankSamples([r]) ? markNewBlankSample(nextSample) : nextSample;
                }),
              );
            }}
            options={options}
            className="w-full font-mono text-blue-600"
          />
        );
      },
    },
    {
      title: `實測厚度(mm) (${thicknessSpecText})`,
      key: 'thickness',
      width: 130,
      align: 'left',
      render: (_value: unknown, record: IqcSampleRow) => {
        const rollItem = record.inspectionItems?.find((i) => i.itemCode === 'thickness');
        return (
          <MeasuredInput
            rollNo={record.rollNo}
            itemCode="thickness"
            ariaLabel={`第 ${record.seq} 筆樣品實測厚度`}
            initialValue={rollItem?.measuredValue ?? ''}
            isReadOnly={isReadOnly}
            onChange={handleMeasuredItemValueChange}
          />
        );
      },
    },
    {
      title: `實測寬度(mm) (${widthSpecText})`,
      key: 'width',
      width: 130,
      align: 'left',
      render: (_value: unknown, record: IqcSampleRow) => {
        const rollItem = record.inspectionItems?.find((i) => i.itemCode === 'width');
        return (
          <MeasuredInput
            rollNo={record.rollNo}
            itemCode="width"
            ariaLabel={`第 ${record.seq} 筆樣品實測寬度`}
            initialValue={rollItem?.measuredValue ?? ''}
            isReadOnly={isReadOnly}
            onChange={handleMeasuredItemValueChange}
          />
        );
      },
    },
  ];

  if (isRollMaterial) {
    baseCols.push(
      {
        title: '實測外徑 (mm)',
        dataIndex: 'measuredOuterDiaMm',
        key: 'measuredOuterDiaMm',
        width: 150,
        align: 'left',
        render: (val: number | string | null | undefined, record: IqcSampleRow) => (
          <InputNumber
            aria-label={`第 ${record.seq} 筆樣品實測外徑`}
            size="small"
            value={val !== undefined && val !== null ? Number(val) : undefined}
            placeholder="實測外徑"
            disabled={isReadOnly}
            min={0}
            precision={1}
            style={{ width: '100%' }}
            onFocus={(e) => e.target.select()}
            onChange={(num) => {
              setRolls((prevRolls) =>
                prevRolls.map((r) => {
                  if (r.rollNo !== record.rollNo) return r;
                  const updated: IqcSampleRow = { ...r, measuredOuterDiaMm: num };
                  return recalculateRollLengthForRoll({
                    sample: updated,
                    isRollMaterial,
                    standardThickness: detail?.standardThickness,
                  });
                }),
              );
            }}
            className="font-mono text-left pl-2 w-full"
          />
        ),
      },
      {
        title: `實測長度(M) (${lengthSpecText})`,
        key: 'length',
        width: 140,
        align: 'left',
        render: (_value: unknown, record: IqcSampleRow) => {
          const Do = record.measuredOuterDiaMm;
          const Di = Number(
            record.measuredCoreDiaMm ??
              record.inspectionItems?.find((i) => i.itemCode === 'core_dia')?.measuredValue,
          );
          const t = positiveMeasurement(detail?.standardThickness);
          const calculatedMeters = calculateRollLength(Do, Di, t);
          const stdLength =
            standardLength != null && Number.isFinite(standardLength) && standardLength > 0
              ? standardLength
              : null;
          const deviation =
            calculatedMeters > 0 && stdLength != null
              ? Math.round(((calculatedMeters - stdLength) / stdLength) * 1000) / 10
              : null;

          return (
            <div className="font-mono text-left pl-2 font-bold text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded border border-blue-200/50 dark:border-blue-800/50">
              <span>{calculatedMeters > 0 ? `${calculatedMeters} M` : '無法計算'}</span>
              {deviation != null && (
                <span
                  className={`ml-1 text-[9px] font-semibold ${
                    deviation >= 0
                      ? 'text-green-600 dark:text-green-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  ({deviation >= 0 ? '+' : ''}
                  {deviation}%)
                </span>
              )}
            </div>
          );
        },
      },
      {
        title: `內管芯外徑(mm) (${standardCoreDia != null && standardCoreDia > 0 ? `${standardCoreDia}` : '未設定'})`,
        key: 'core_dia',
        width: 130,
        align: 'left',
        render: (_value: unknown, record: IqcSampleRow) => {
          const rollItem = record.inspectionItems?.find((i) => i.itemCode === 'core_dia');
          return (
            <MeasuredInput
              rollNo={record.rollNo}
              itemCode="core_dia"
              ariaLabel={`第 ${record.seq} 筆樣品實測內管芯外徑`}
              initialValue={rollItem?.measuredValue ?? ''}
              isReadOnly={isReadOnly}
              onChange={handleMeasuredItemValueChange}
            />
          );
        },
      },
    );
  } else {
    baseCols.push({
      title: `實測長度(mm) (${lengthSpecText})`,
      key: 'length',
      width: 130,
      align: 'left',
      render: (_value: unknown, record: IqcSampleRow) => {
        const rollItem = record.inspectionItems?.find((i) => i.itemCode === 'length');
        return (
          <MeasuredInput
            rollNo={record.rollNo}
            itemCode="length"
            ariaLabel={`第 ${record.seq} 筆樣品實測長度`}
            initialValue={rollItem?.measuredValue ?? ''}
            isReadOnly={isReadOnly}
            onChange={handleMeasuredItemValueChange}
          />
        );
      },
    });
  }

  baseCols.push(
    {
      title: '檢驗判定',
      key: 'isOk',
      width: 160,
      align: 'center',
      render: (_value: unknown, record: IqcSampleRow) => (
        <Radio.Group
          aria-label={`第 ${record.seq} 筆樣品判定`}
          value={record.isOk}
          disabled={isReadOnly}
          onChange={(e) => handleStatusChange(record.rollNo, Boolean(e.target.value))}
          optionType="button"
          buttonStyle="solid"
          size="small"
        >
          {record.isOk == null && <span>未判定</span>}
          <Radio.Button
            value={true}
            className="px-2"
            style={
              record.isOk === true
                ? {
                    backgroundColor: '#52c41a',
                    borderColor: '#52c41a',
                    color: '#fff',
                    opacity: isReadOnly ? 0.65 : 1,
                  }
                : undefined
            }
          >
            合格
          </Radio.Button>
          <Radio.Button
            value={false}
            className="px-2"
            style={
              record.isOk === false
                ? {
                    backgroundColor: '#ff4d4f',
                    borderColor: '#ff4d4f',
                    color: '#fff',
                    opacity: isReadOnly ? 0.65 : 1,
                  }
                : undefined
            }
          >
            異常
          </Radio.Button>
        </Radio.Group>
      ),
    },
    {
      title: '異常原因',
      key: 'defectReason',
      width: 220,
      render: (_value: unknown, record: IqcSampleRow) => {
        if (isReadOnly) {
          return record.isOk === false ? record.defectReason || '未提供' : '-';
        }
        return (
          <Input
            aria-label={`第 ${record.seq} 筆樣品異常原因`}
            placeholder="請輸入異常原因"
            value={record.defectReason ?? ''}
            disabled={record.isOk !== false}
            onChange={(event) => {
              const value = event.target.value;
              setRolls((prev) =>
                prev.map((r) => (r.rollNo === record.rollNo ? { ...r, defectReason: value } : r)),
              );
            }}
          />
        );
      },
    },
  );

  if (isCompletedAndPosted) {
    baseCols.push({
      title: '標籤補印',
      key: 'print_action',
      width: 90,
      align: 'center',
      render: (_value: unknown, record: IqcSampleRow) => {
        if (record.isOk === false) {
          return <span className="text-slate-400">-</span>;
        }
        return (
          <Tooltip title="單卷補印合格標籤">
            <Button
              type="text"
              size="small"
              icon={<PrinterOutlined style={{ color: '#722ed1' }} />}
              onClick={() => handlePrintSingleLabelPdf(record.rollNo)}
            />
          </Tooltip>
        );
      },
    });
  }

  return baseCols;
}
