import { useEffect, useMemo, useState } from 'react';
import { App, Button, DatePicker, Drawer, Empty, Form, Input, InputNumber, Select, Space, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs, { type Dayjs } from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import { useAuthStore } from '@/stores/useAuthStore';
import { getApiV1Material, getApiV1Storage } from '@/api/generated/sdk.gen';
import type { MaterialDto, MaterialRollDto, StorageDto } from '@/api/generated/types.gen';
import PageCard from '@/components/common/PageCard';
import StandardErpTable from '@/components/Table/StandardErpTable';
import { DEFAULT_PAGE_SIZE, DRAWER_WIDTH_MAIN } from '@/constants';
import {
  cancelMaterialTransfer, confirmMaterialTransfer, createMaterialTransfer, deleteMaterialTransfer,
  getAvailableTransferRolls, getMaterialTransfer, getMaterialTransferLabels, getMaterialTransfers,
  searchTransferRoll, updateMaterialTransfer, updateMaterialTransferItem,
  type CreateMaterialTransferDto, type MaterialTransferDto, type MaterialTransferFilters,
  type MaterialTransferItemDto, type MaterialTransferSubtype,
} from '@/api/materialTransfers';

const typeLabels: Record<MaterialTransferSubtype, string> = { SPEC: '規格／料號更正', CONVERT: '形態／尺寸轉換', OWNER: '產權轉換' };
const fmt = (value?: number | null) => value == null ? '—' : value.toLocaleString('zh-TW', { maximumFractionDigits: 4 });

export function getTransferPreview(source: MaterialRollDto | undefined, width: number, qty: number, length: number, form: 'R' | 'S') {
  if (!source) return { area: 0, costPerSqm: 0, costPerPiece: null as number | null };
  const area = form === 'R' ? qty * width / 1000 : qty * width * length / 1_000_000;
  const total = (source.currentAreaSqm ?? 0) * (source.costPerSqm ?? 0);
  return { area, costPerSqm: area > 0 ? total / area : 0, costPerPiece: form === 'S' && qty > 0 ? total / qty : null };
}

export function getSubtypeDefaults(subtype: MaterialTransferSubtype, source: MaterialRollDto | undefined) {
  if (!source) return {};
  if (subtype === 'SPEC') return {
    targetMaterialCode: source.materialCode,
    targetWidthMm: source.widthMm,
    targetQtyAux: source.currentQtyAux,
    targetLengthMm: source.lengthMm,
    targetMeasuredThicknessMm: source.measuredThicknessMm,
    targetStorageCode: source.storageCode,
    targetOwnershipType: source.ownershipType ?? 'INTERNAL',
    targetOwnerCustomerCode: source.ownerCustomerCode,
  };
  if (subtype === 'OWNER') return {
    targetMaterialCode: source.materialCode,
    targetWidthMm: source.widthMm,
    targetQtyAux: source.currentQtyAux,
    targetLengthMm: source.lengthMm,
    targetMeasuredThicknessMm: source.measuredThicknessMm,
    targetStorageCode: source.storageCode,
    targetOwnershipType: source.ownershipType === 'CUSTOMER' ? 'INTERNAL' : 'CUSTOMER',
    targetOwnerCustomerCode: source.ownershipType === 'CUSTOMER' ? undefined : '',
  };
  return {
    targetMaterialCode: undefined,
    targetWidthMm: source.widthMm,
    targetQtyAux: undefined,
    targetLengthMm: undefined,
    targetMeasuredThicknessMm: source.measuredThicknessMm,
    targetStorageCode: source.storageCode,
    targetOwnershipType: source.ownershipType ?? 'INTERNAL',
    targetOwnerCustomerCode: source.ownerCustomerCode,
  };
}

export function validateTransferChange(input: {
  subtype: MaterialTransferSubtype;
  source: MaterialRollDto;
  sourceMaterialForm?: string | null;
  target: MaterialDto;
  width: number;
  quantity: number;
  length: number;
  thickness: number;
  ownership: string;
  ownerCustomerCode?: string;
}): string | null {
  if (input.subtype === 'SPEC' && input.sourceMaterialForm !== input.target.materialForm) return '規格更正僅允許相同原料形態。';
  const dimensionsChanged = input.source.widthMm !== input.width || input.source.currentQtyAux !== input.quantity ||
    input.source.measuredThicknessMm !== input.thickness ||
    (input.target.materialForm === 'S' && input.source.lengthMm !== input.length);
  const changed = input.source.materialCode !== input.target.code || input.sourceMaterialForm !== input.target.materialForm || dimensionsChanged ||
    input.source.ownershipType !== input.ownership || (input.source.ownerCustomerCode ?? '') !== (input.ownerCustomerCode ?? '');
  return changed ? null : '轉料前後資料完全相同，請調整料號、規格或產權。';
}

export function focusFirstErrorField(fieldPath: Array<string | number>) {
  requestAnimationFrame(() => document.getElementById(fieldPath.join('.'))?.focus());
}

export function getMaterialTransferActions(status: string, permissions: { write: boolean; confirm: boolean; cancel: boolean }) {
  return {
    edit: status === 'Unconfirmed' && permissions.write,
    delete: status === 'Unconfirmed' && permissions.write,
    confirm: status === 'Unconfirmed' && permissions.confirm,
    labels: status === 'Confirmed',
    cancel: status === 'Confirmed' && permissions.cancel,
  };
}

export default function MaterialTransferList() {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const [urlParams, setUrlParams] = useSearchParams();
  const [page, setPage] = useState(Number(urlParams.get('page')) || 1);
  const [filters, setFilters] = useState<MaterialTransferFilters>({ pageNumber: page, pageSize: DEFAULT_PAGE_SIZE });
  const updateFilters = (patch: Partial<MaterialTransferFilters>) => {
    setFilters((current) => ({ ...current, ...patch, pageNumber: 1 }));
    setPage(1);
    setUrlParams((current) => { const next = new URLSearchParams(current); next.set('page', '1'); return next; });
  };
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<MaterialTransferDto | null>(null);
  const [isEditingDraft, setIsEditingDraft] = useState(false);
  const [subType, setSubType] = useState<MaterialTransferSubtype>('SPEC');
  const [selectedRollNo, setSelectedRollNo] = useState<string>();
  const [form] = Form.useForm();
  const canWrite = hasPermission('material-transfer:write');
  const canConfirm = hasPermission('material-transfer:confirm');
  const canCancel = hasPermission('material-transfer:cancel');

  const listQuery = useQuery({
    queryKey: ['material-transfers', filters],
    queryFn: ({ signal }) => getMaterialTransfers(filters, signal),
  });
  const detailQuery = useQuery({
    queryKey: ['material-transfer', editing?.documentNumber],
    queryFn: ({ signal }) => getMaterialTransfer(editing!.documentNumber, signal),
    enabled: drawerOpen && !!editing,
  });
  const rollsQuery = useQuery({
    queryKey: ['material-transfer-available-rolls'],
    queryFn: ({ signal }) => getAvailableTransferRolls(signal),
    enabled: drawerOpen,
  });
  const materialsQuery = useQuery({
    queryKey: ['material-transfer-materials'],
    queryFn: async () => {
      const response = await getApiV1Material({ query: { pageNumber: 1, pageSize: -1 } });
      return response.data?.data?.data ?? [];
    },
    enabled: drawerOpen,
  });
  const storagesQuery = useQuery({
    queryKey: ['material-transfer-storages'],
    queryFn: async () => {
      const response = await getApiV1Storage({ query: { pageNumber: 1, pageSize: -1 } });
      return response.data?.data?.data ?? [];
    },
    enabled: drawerOpen,
  });

  const detail = detailQuery.data?.data;
  const sourceRoll = rollsQuery.data?.find((roll) => roll.rollNo === selectedRollNo);
  const watched = Form.useWatch([], form) as Record<string, unknown> | undefined;
  const targetMaterial = (materialsQuery.data as MaterialDto[] | undefined)?.find((item) => item.code === watched?.targetMaterialCode);
  const targetForm = (targetMaterial?.materialForm === 'S' ? 'S' : 'R') as 'R' | 'S';
  const preview = getTransferPreview(sourceRoll, Number(watched?.targetWidthMm ?? sourceRoll?.widthMm ?? 0), Number(watched?.targetQtyAux ?? sourceRoll?.currentQtyAux ?? 0), Number(watched?.targetLengthMm ?? sourceRoll?.lengthMm ?? 0), targetForm);

  useEffect(() => {
    if (!drawerOpen || (editing && !isEditingDraft)) return;
    const frame = requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('.ant-drawer-body form input:not([disabled]), .ant-drawer-body form .ant-select-selector')?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [drawerOpen, editing, isEditingDraft]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ['material-transfers'] });
    void queryClient.invalidateQueries({ queryKey: ['material-transfer'] });
  };
  const createMutation = useMutation({
    mutationFn: (body: CreateMaterialTransferDto) => createMaterialTransfer(body),
    onSuccess: () => { message.success('原料轉料單草稿已建立'); invalidate(); setDrawerOpen(false); setEditing(null); form.resetFields(); },
    onError: (error) => modal.error({ title: '建立失敗', content: String(error) }),
  });
  const updateMutation = useMutation({
    mutationFn: async (input: { documentNumber: string; lineNumber: string; header: { documentDate: string; subType: MaterialTransferSubtype; referenceNumber?: string; notes?: string }; item: { sourceRollNo: string; targetMaterialCode: string; targetStorageCode?: string; targetWidthMm: number; targetQtyAux: number; targetLengthMm?: number; targetMeasuredThicknessMm: number; targetOwnershipType: 'INTERNAL' | 'CUSTOMER'; targetOwnerCustomerCode?: string } }) => {
      await updateMaterialTransfer(input.documentNumber, input.header);
      return updateMaterialTransferItem(input.documentNumber, input.lineNumber, input.item);
    },
    onSuccess: () => { message.success('轉料草稿已更新'); invalidate(); setIsEditingDraft(false); },
    onError: (error) => modal.error({ title: '更新失敗', content: String(error) }),
  });
  const confirmMutation = useMutation({
    mutationFn: confirmMaterialTransfer,
    onSuccess: () => { message.success('轉料單已確認過帳'); invalidate(); },
    onError: (error) => modal.error({ title: '過帳失敗', content: String(error) }),
  });
  const deleteMutation = useMutation({
    mutationFn: deleteMaterialTransfer,
    onSuccess: () => { message.success('草稿已刪除'); invalidate(); setDrawerOpen(false); setEditing(null); },
    onError: (error) => modal.error({ title: '刪除失敗', content: String(error) }),
  });
  const cancelMutation = useMutation({
    mutationFn: cancelMaterialTransfer,
    onSuccess: () => { message.success('已取消過帳'); invalidate(); },
    onError: (error) => modal.error({ title: '取消過帳失敗', content: String(error) }),
  });

  const openCreate = () => {
    setEditing(null); setSubType('SPEC'); setSelectedRollNo(undefined);
    form.resetFields(); form.setFieldsValue({ documentDate: dayjs(), subType: 'SPEC', targetOwnershipType: 'INTERNAL' });
    setDrawerOpen(true);
  };
  const openDetail = (record: MaterialTransferDto) => { setEditing(record); setIsEditingDraft(false); setDrawerOpen(true); };
  const beginEdit = () => {
    const record = detail;
    const item = record?.items[0];
    if (!record || !item) return;
    setIsEditingDraft(true);
    setSubType(record.subType ?? 'SPEC');
    setSelectedRollNo(item.sourceRollNo ?? undefined);
    form.setFieldsValue({
      documentDate: dayjs(record.documentDate.substring(0, 10)), subType: record.subType ?? 'SPEC',
      referenceNumber: record.referenceNumber, notes: record.notes, sourceRollNo: item.sourceRollNo,
      targetMaterialCode: item.targetMaterialCode, targetStorageCode: item.targetStorageCode,
      targetWidthMm: item.targetWidthMm, targetQtyAux: item.targetQtyAux,
      targetLengthMm: item.targetLengthMm, targetMeasuredThicknessMm: item.targetMeasuredThicknessMm,
      targetOwnershipType: item.targetOwnershipType ?? 'INTERNAL', targetOwnerCustomerCode: item.targetOwnerCustomerCode,
    });
  };
  const submit = async () => {
    try {
      const values = await form.validateFields();
      const source = rollsQuery.data?.find((roll) => roll.rollNo === values.sourceRollNo);
      const material = (materialsQuery.data as MaterialDto[] | undefined)?.find((item) => item.code === values.targetMaterialCode);
      if (!source || !material) throw new Error('請選擇有效的來源 LPN 與目的料號。');
      const sourceMaterial = (materialsQuery.data as MaterialDto[] | undefined)?.find((item) => item.code === source.materialCode);
      if (!sourceMaterial) throw new Error('查無來源原料主檔，請重新整理原料清單。');
      const validationError = validateTransferChange({
        subtype: subType, source, sourceMaterialForm: sourceMaterial.materialForm, target: material, width: Number(values.targetWidthMm), quantity: Number(values.targetQtyAux),
        length: Number(values.targetLengthMm ?? 0), thickness: Number(values.targetMeasuredThicknessMm),
        ownership: String(values.targetOwnershipType), ownerCustomerCode: values.targetOwnerCustomerCode,
      });
      if (validationError) {
        form.setFields([{ name: 'targetMaterialCode', errors: [validationError] }]);
        document.querySelector<HTMLElement>('[id="targetMaterialCode"]')?.focus();
        return;
      }
      if (isEditingDraft && detail?.items[0]) {
        void updateMutation.mutateAsync({
          documentNumber: detail.documentNumber,
          lineNumber: detail.items[0].lineNumber,
          header: {
            documentDate: (values.documentDate as Dayjs).format('YYYY-MM-DD'), subType,
            referenceNumber: values.referenceNumber || undefined, notes: values.notes || undefined,
          },
          item: {
            sourceRollNo: source.rollNo!, targetMaterialCode: material.code!,
            targetStorageCode: values.targetStorageCode || source.storageCode || undefined,
            targetWidthMm: Number(values.targetWidthMm), targetQtyAux: Number(values.targetQtyAux),
            targetLengthMm: targetForm === 'S' ? Number(values.targetLengthMm) : undefined,
            targetMeasuredThicknessMm: Number(values.targetMeasuredThicknessMm),
            targetOwnershipType: values.targetOwnershipType === 'CUSTOMER' ? 'CUSTOMER' : 'INTERNAL',
            targetOwnerCustomerCode: values.targetOwnershipType === 'CUSTOMER' ? values.targetOwnerCustomerCode : undefined,
          },
        }).catch(() => undefined);
        return;
      }
      await createMutation.mutateAsync({
        documentDate: (values.documentDate as Dayjs).format('YYYY-MM-DD'), subType,
        referenceNumber: values.referenceNumber || undefined, notes: values.notes || undefined,
        items: [{
          sourceRollNo: source.rollNo!, targetMaterialCode: material.code!,
          targetStorageCode: values.targetStorageCode || source.storageCode || undefined,
          targetWidthMm: Number(values.targetWidthMm), targetQtyAux: Number(values.targetQtyAux),
          targetLengthMm: targetForm === 'S' ? Number(values.targetLengthMm) : undefined,
          targetMeasuredThicknessMm: Number(values.targetMeasuredThicknessMm),
          targetOwnershipType: values.targetOwnershipType,
          targetOwnerCustomerCode: values.targetOwnershipType === 'CUSTOMER' ? values.targetOwnerCustomerCode : undefined,
        }],
      });
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) {
        const first = (error as { errorFields: Array<{ name: Array<string | number> }> }).errorFields[0];
        if (first) {
        focusFirstErrorField(first.name);
        }
      } else if (error instanceof Error) {
        modal.warning({ title: '資料尚未完成', content: error.message });
      }
    }
  };

  const columns: ColumnsType<MaterialTransferDto> = useMemo(() => [
    { title: '單據號碼', dataIndex: 'documentNumber', width: 180, fixed: 'left', render: (value: string) => <span className="inline-block w-full overflow-hidden text-ellipsis whitespace-nowrap align-middle leading-6" title={value}>{value}</span> },
    { title: '日期', dataIndex: 'documentDate', width: 120, render: (value: string) => <span className="inline-block w-full align-middle leading-6">{value}</span> },
    { title: '轉料類別', dataIndex: 'subType', width: 150, render: (value: MaterialTransferSubtype) => <div className="inline-flex h-6 items-center align-middle"><Tag className="m-0">{typeLabels[value] ?? value}</Tag></div> },
    { title: '來源料號', width: 180, render: (_, row) => <span className="inline-block w-full overflow-hidden text-ellipsis whitespace-nowrap align-middle leading-6">{row.items[0]?.sourceMaterialCode ?? '—'}</span> },
    { title: '目的料號', width: 180, render: (_, row) => <span className="inline-block w-full overflow-hidden text-ellipsis whitespace-nowrap align-middle leading-6">{row.items[0]?.targetMaterialCode ?? '—'}</span> },
    { title: '來源 LPN', width: 180, render: (_, row) => <span className="inline-block w-full overflow-hidden text-ellipsis whitespace-nowrap align-middle leading-6">{row.items[0]?.sourceRollNo ?? '—'}</span> },
    { title: '狀態', dataIndex: 'status', width: 120, render: (value: string) => <div className="inline-flex h-6 items-center align-middle"><Tag className="m-0" color={value === 'Confirmed' ? 'green' : value === 'Unconfirmed' ? 'gold' : 'default'}>{value === 'Unconfirmed' ? '草稿' : value === 'Confirmed' ? '已過帳' : '已結案'}</Tag></div> },
    { title: '操作', key: 'actions', width: 220, fixed: 'right', render: (_, row) => <div className="inline-flex h-6 items-center gap-1 align-middle">
      <Button size="small" type="link" aria-label={`檢視轉料單 ${row.documentNumber}`} onClick={() => openDetail(row)}>檢視</Button>
      {row.status === 'Unconfirmed' && canConfirm && <Button size="small" type="link" aria-label={`確認過帳 ${row.documentNumber}`} onClick={() => modal.confirm({ title: '確認轉料過帳', content: `確定要確認 ${row.documentNumber}？過帳後將建立 B 原料新 LPN。`, okText: '確認過帳', cancelText: '返回', onOk: () => confirmMutation.mutateAsync(row.documentNumber) })}>過帳</Button>}
      {row.status === 'Unconfirmed' && canWrite && <Button size="small" type="link" danger aria-label={`刪除草稿 ${row.documentNumber}`} onClick={() => modal.confirm({ title: '刪除轉料草稿', content: `確定刪除 ${row.documentNumber}？`, okText: '刪除', okButtonProps: { danger: true }, cancelText: '取消', onOk: () => deleteMutation.mutateAsync(row.documentNumber) })}>刪除</Button>}
    </div> },
  ], [canCancel, canConfirm, canWrite, confirmMutation, deleteMutation, modal]);

  const rows = listQuery.data?.data.data ?? [];
  return <PageCard title="原料轉料單" extra={canWrite ? <Button type="primary" onClick={openCreate}>新增轉料單</Button> : null}>
    <Form layout="vertical" className="mb-4">
      <Space wrap align="end">
        <Form.Item label="單據號碼"><Input allowClear aria-label="篩選單據號碼" value={filters.DocumentNumber} onChange={(event) => updateFilters({ DocumentNumber: event.target.value || undefined })} /></Form.Item>
        <Form.Item label="日期區間"><DatePicker.RangePicker onChange={(values) => updateFilters({ DateRange: values?.[0] && values[1] ? [values[0].format('YYYY-MM-DD'), values[1].format('YYYY-MM-DD')] : undefined })} /></Form.Item>
        <Form.Item label="轉料類別"><Select allowClear aria-label="篩選轉料類別" style={{ width: 170 }} options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))} onChange={(value: MaterialTransferSubtype | undefined) => updateFilters({ SubType: value })} /></Form.Item>
        <Form.Item label="來源料號"><Input aria-label="篩選來源料號" value={filters.SourceMaterialCode} onChange={(event) => updateFilters({ SourceMaterialCode: event.target.value || undefined })} /></Form.Item>
        <Form.Item label="目的料號"><Input aria-label="篩選目的料號" value={filters.TargetMaterialCode} onChange={(event) => updateFilters({ TargetMaterialCode: event.target.value || undefined })} /></Form.Item>
        <Form.Item label="狀態"><Select allowClear aria-label="篩選狀態" style={{ width: 130 }} options={[{ value: 'Unconfirmed', label: '草稿' }, { value: 'Confirmed', label: '已過帳' }, { value: 'Closed', label: '已結案' }]} onChange={(value) => updateFilters({ Status: value })} /></Form.Item>
      </Space>
    </Form>
    <StandardErpTable<MaterialTransferDto> rowKey="documentNumber" bordered size="small" loading={listQuery.isFetching} columns={columns} dataSource={rows} scroll={{ x: 'max-content' }} pagination={{ current: filters.pageNumber, pageSize: filters.pageSize, total: listQuery.data?.data.totalRecords ?? 0, onChange: (current, pageSize) => { setPage(current); setUrlParams((params) => { const next = new URLSearchParams(params); next.set('page', String(current)); return next; }); setFilters({ ...filters, pageNumber: current, pageSize }); } }} locale={{ emptyText: <Empty description="目前沒有符合條件的原料轉料單" /> }} />
    <Drawer title={editing ? `原料轉料單 ${editing.documentNumber}` : '新增原料轉料單'} open={drawerOpen} width={DRAWER_WIDTH_MAIN} onClose={() => { setDrawerOpen(false); setEditing(null); }} destroyOnHidden>
      {editing && !isEditingDraft ? <div className="space-y-4" tabIndex={-1}>
        {detailQuery.isLoading ? <Typography.Text>載入單據資料中…</Typography.Text> : detail && <>
          <Typography.Paragraph>狀態：{detail.status === 'Unconfirmed' ? '草稿' : detail.status === 'Confirmed' ? '已過帳' : '已結案'}　類別：{typeLabels[detail.subType ?? 'SPEC']}</Typography.Paragraph>
          {detail.items.map((item: MaterialTransferItemDto) => <section key={item.lineNumber} className="rounded-lg border border-[var(--ant-color-border)] p-4">
            <Typography.Title level={5}>明細 {item.lineNumber}</Typography.Title>
            <Typography.Paragraph>來源 LPN：{item.sourceRollNo}　來源料號：{item.sourceMaterialCode}</Typography.Paragraph>
            <Typography.Paragraph>目的料號：{item.targetMaterialCode}　目的儲位：{item.targetStorageCode}</Typography.Paragraph>
            <Typography.Paragraph>目的面積：{fmt(item.targetAreaSqm)} m²　成本：{fmt(item.targetCostPerSqm)} / m²{item.targetCostPerPiece != null ? `；${fmt(item.targetCostPerPiece)} / 片` : ''}</Typography.Paragraph>
            {item.targetRollNo && <Typography.Paragraph>新 LPN：{item.targetRollNo}</Typography.Paragraph>}
          </section>)}
          <Space wrap>
            {getMaterialTransferActions(detail.status, { write: canWrite, confirm: canConfirm, cancel: canCancel }).edit && detail.items.length === 1 && <Button onClick={beginEdit}>編輯草稿</Button>}
            {getMaterialTransferActions(detail.status, { write: canWrite, confirm: canConfirm, cancel: canCancel }).confirm && <Button type="primary" onClick={() => modal.confirm({ title: '確認轉料過帳', content: '過帳會將來源 LPN 設為 CONSUMED 並建立目的 LPN，是否繼續？', okText: '確認過帳', cancelText: '返回', onOk: () => confirmMutation.mutateAsync(detail.documentNumber) })}>確認過帳</Button>}
            {detail.status === 'Unconfirmed' && canWrite && <Button danger onClick={() => modal.confirm({ title: '刪除草稿', content: '此操作無法復原，確定刪除此草稿？', okText: '刪除', okButtonProps: { danger: true }, cancelText: '取消', onOk: () => deleteMutation.mutateAsync(detail.documentNumber) })}>刪除草稿</Button>}
            {getMaterialTransferActions(detail.status, { write: canWrite, confirm: canConfirm, cancel: canCancel }).labels && <Button onClick={async () => { const result = await getMaterialTransferLabels(detail.documentNumber); const blob = result.data; const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `LABELS-${detail.documentNumber}.pdf`; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000); }}>下載標籤 PDF</Button>}
            {getMaterialTransferActions(detail.status, { write: canWrite, confirm: canConfirm, cancel: canCancel }).cancel && <Button danger onClick={() => modal.confirm({ title: '取消原料轉料過帳', content: '僅當目的 LPN 尚未領用、調撥或再次轉料時可取消。確定要嘗試取消？', okText: '確認取消過帳', okButtonProps: { danger: true }, cancelText: '返回', onOk: () => cancelMutation.mutateAsync(detail.documentNumber) })}>取消過帳</Button>}
          </Space>
        </>}
      </div> : <Form form={form} layout="vertical" onFinish={submit} onFinishFailed={(info) => { const first = info.errorFields[0]; if (first) focusFirstErrorField(first.name); }}>
        <Form.Item name="documentDate" label="單據日期" rules={[{ required: true, message: '請選擇單據日期' }]}><DatePicker className="w-full" /></Form.Item>
        <Form.Item name="subType" label="轉料類別" rules={[{ required: true, message: '請選擇轉料類別' }]}><Select options={Object.entries(typeLabels).map(([value, label]) => ({ value, label }))} onChange={(value: MaterialTransferSubtype) => { setSubType(value); form.setFieldsValue({ subType: value, ...getSubtypeDefaults(value, sourceRoll) }); }} /></Form.Item>
        <Form.Item name="sourceRollNo" label="來源 A 原料 LPN" rules={[{ required: true, message: '請掃描或選擇可用來源 LPN' }]}><Select showSearch optionFilterProp="label" loading={rollsQuery.isLoading} options={(rollsQuery.data ?? []).map((roll) => ({ value: roll.rollNo!, label: `${roll.rollNo} · ${roll.materialCode} · ${roll.storageCode}` }))} onChange={(value: string) => { setSelectedRollNo(value); const roll = rollsQuery.data?.find((item) => item.rollNo === value); if (roll) form.setFieldsValue(getSubtypeDefaults(subType, roll)); }} onSearch={(value) => { if (value.trim()) void searchTransferRoll(value.trim()).then((found) => { if (found[0] && !rollsQuery.data?.some((roll) => roll.rollNo === found[0].rollNo)) void queryClient.setQueryData(['material-transfer-available-rolls'], [...(rollsQuery.data ?? []), found[0]]); }); }} />
        </Form.Item>
        {sourceRoll && <Typography.Paragraph type="secondary">原規格：{sourceRoll.materialCode} · {sourceRoll.widthMm} mm · {sourceRoll.currentQtyAux} {sourceRoll.lengthMm == null ? 'm' : '片'} · {sourceRoll.storageCode} · {sourceRoll.ownershipType === 'CUSTOMER' ? `客供 ${sourceRoll.ownerCustomerCode ?? ''}` : '自有'}<br />來源實際總金額：{fmt((sourceRoll.currentAreaSqm ?? 0) * (sourceRoll.costPerSqm ?? 0))} 元</Typography.Paragraph>}
        <Form.Item name="targetMaterialCode" label="目的 B 原料料號" rules={[{ required: true, message: '請選擇目的料號' }]}><Select id="targetMaterialCode" showSearch optionFilterProp="label" loading={materialsQuery.isLoading} options={(materialsQuery.data as MaterialDto[] | undefined)?.map((material) => ({ value: material.code!, label: `${material.code} · ${material.name ?? ''} · ${material.materialForm ?? ''}` }))} /></Form.Item>
        <Space className="w-full" size="middle" wrap>
          <Form.Item name="targetWidthMm" label="目的寬度 (mm)" rules={[{ required: true, message: '請輸入目的寬度' }, { type: 'number', min: 0.001, message: '寬度需大於 0' }]}><InputNumber min={0.001} precision={3} /></Form.Item>
          <Form.Item name="targetQtyAux" label={targetForm === 'R' ? '目的長度 (m)' : '目的片數'} rules={[{ required: true, message: '請輸入目的數量' }, { type: 'number', min: 0.001, message: '數量需大於 0' }]}><InputNumber min={0.001} precision={3} /></Form.Item>
          {targetForm === 'S' && <Form.Item name="targetLengthMm" label="片長 (mm)" rules={[{ required: true, message: '片料請輸入長度' }, { type: 'number', min: 0.001, message: '長度需大於 0' }]}><InputNumber min={0.001} precision={3} /></Form.Item>}
        </Space>
        <Form.Item name="targetMeasuredThicknessMm" label="目的實測厚度 (mm)" rules={[{ required: true, message: '請輸入實測厚度' }, { type: 'number', min: 0.001, message: '厚度需大於 0' }]}><InputNumber min={0.001} precision={4} className="w-full" /></Form.Item>
        <Form.Item name="targetStorageCode" label="目的儲位"><Select allowClear showSearch optionFilterProp="label" options={(storagesQuery.data as StorageDto[] | undefined)?.map((storage) => ({ value: storage.code!, label: `${storage.code} · ${storage.name ?? ''}` }))} /></Form.Item>
        <Space className="w-full" size="middle">
          <Form.Item name="targetOwnershipType" label="目的產權" rules={[{ required: true, message: '請選擇產權' }]}><Select options={[{ value: 'INTERNAL', label: '自有' }, { value: 'CUSTOMER', label: '客供' }]} /></Form.Item>
          {watched?.targetOwnershipType === 'CUSTOMER' && <Form.Item name="targetOwnerCustomerCode" label="權屬客戶代碼" rules={[{ required: true, message: '客供料需指定客戶' }]}><Input /></Form.Item>}
        </Space>
        <Form.Item label="成本即時試算"><div className="rounded-lg border border-[var(--ant-color-border)] bg-[var(--ant-color-fill-quaternary)] p-3" aria-live="polite">B 原料面積：{fmt(preview.area)} m²<br />CostPerSqm：{fmt(preview.costPerSqm)} 元/m²{preview.costPerPiece != null && <><br />CostPerPiece：{fmt(preview.costPerPiece)} 元/片</>}</div></Form.Item>
        <Form.Item name="referenceNumber" label="參考單號"><Input /></Form.Item><Form.Item name="notes" label="備註"><Input.TextArea rows={3} /></Form.Item>
        <div className="flex justify-end gap-2"><Button onClick={() => { if (isEditingDraft) { setIsEditingDraft(false); form.resetFields(); } else setDrawerOpen(false); }}>取消</Button><Button type="primary" htmlType="submit" loading={createMutation.isPending || updateMutation.isPending}>{isEditingDraft ? '儲存草稿' : '建立草稿'}</Button></div>
      </Form>}
    </Drawer>
  </PageCard>;
}
