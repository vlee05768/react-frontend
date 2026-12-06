import { client } from '@/api/generated/client.gen';
import type { MaterialRollDto } from '@/api/generated/types.gen';

export type MaterialTransferSubtype = 'SPEC' | 'CONVERT' | 'OWNER';
export type MaterialTransferStatus = 'Unconfirmed' | 'Confirmed' | 'Closed';

export interface MaterialTransferItemDto {
  documentNumber: string;
  lineNumber: string;
  subType?: MaterialTransferSubtype | null;
  sourceRollNo?: string | null;
  sourceMaterialCode?: string | null;
  sourceMaterialForm?: 'R' | 'S' | null;
  sourceStorageCode?: string | null;
  sourceWidthMm?: number | null;
  sourceQtyAux?: number | null;
  sourceLengthMm?: number | null;
  sourceMeasuredThicknessMm?: number | null;
  sourceAreaSqm?: number | null;
  sourceOwnershipType?: 'INTERNAL' | 'CUSTOMER' | null;
  sourceOwnerCustomerCode?: string | null;
  sourceCostPerSqm?: number | null;
  sourceTotalCost?: number | null;
  targetMaterialCode?: string | null;
  targetMaterialForm?: 'R' | 'S' | null;
  targetStorageCode?: string | null;
  targetWidthMm?: number | null;
  targetQtyAux?: number | null;
  targetLengthMm?: number | null;
  targetMeasuredThicknessMm?: number | null;
  targetAreaSqm?: number | null;
  targetOwnershipType?: 'INTERNAL' | 'CUSTOMER' | null;
  targetOwnerCustomerCode?: string | null;
  targetRollNo?: string | null;
  targetCostPerSqm?: number | null;
  targetCostPerPiece?: number | null;
  notes?: string | null;
}

export interface MaterialTransferDto {
  documentNumber: string;
  documentDate: string;
  documentType: 'MT';
  subType?: MaterialTransferSubtype | null;
  referenceNumber?: string | null;
  responsibleEmployeeCode?: string | null;
  responsibleUserName?: string | null;
  confirmDate?: string | null;
  confirmedById?: number | null;
  confirmUserName?: string | null;
  closeDate?: string | null;
  closedById?: number | null;
  closeUserName?: string | null;
  notes?: string | null;
  status: MaterialTransferStatus;
  items: MaterialTransferItemDto[];
}

export interface PagedResult<T> {
  pageNumber: number;
  pageSize: number;
  totalPages: number;
  totalRecords: number;
  data: T[];
}

export interface ApiResponse<T> {
  success: boolean;
  message?: string | null;
  data: T;
}

export interface MaterialTransferFilters {
  pageNumber: number;
  pageSize: number;
  DocumentNumber?: string;
  DateRange?: [string, string];
  SubType?: MaterialTransferSubtype;
  SourceMaterialCode?: string;
  TargetMaterialCode?: string;
  Status?: MaterialTransferStatus;
}

export interface CreateMaterialTransferItemDto {
  sourceRollNo: string;
  targetMaterialCode: string;
  targetStorageCode?: string;
  targetWidthMm?: number;
  targetQtyAux?: number;
  targetLengthMm?: number;
  targetMeasuredThicknessMm?: number;
  targetOwnershipType?: 'INTERNAL' | 'CUSTOMER';
  targetOwnerCustomerCode?: string;
}

export interface CreateMaterialTransferDto {
  documentDate: string;
  subType: MaterialTransferSubtype;
  referenceNumber?: string;
  notes?: string;
  items: CreateMaterialTransferItemDto[];
}

export interface UpdateMaterialTransferDto {
  documentDate?: string;
  subType?: MaterialTransferSubtype;
  referenceNumber?: string;
  notes?: string;
}

export interface UpdateMaterialTransferItemDto {
  sourceRollNo?: string;
  targetMaterialCode?: string;
  targetStorageCode?: string;
  targetWidthMm?: number;
  targetQtyAux?: number;
  targetLengthMm?: number;
  targetMeasuredThicknessMm?: number;
  targetOwnershipType?: 'INTERNAL' | 'CUSTOMER';
  targetOwnerCustomerCode?: string;
}

export async function getMaterialTransfers(query: MaterialTransferFilters, signal?: AbortSignal) {
  const response = await client.get<ApiResponse<PagedResult<MaterialTransferDto>>, unknown, true>({
    url: '/api/v1/MaterialTransfer',
    query: {
      pageNumber: 1,
      pageSize: -1,
      DocumentNumber: query.DocumentNumber,
      DateRange: query.DateRange,
      SubType: query.SubType,
      MaterialCode: query.SourceMaterialCode && !query.TargetMaterialCode ? query.SourceMaterialCode : query.TargetMaterialCode && !query.SourceMaterialCode ? query.TargetMaterialCode : undefined,
      Status: query.Status,
    },
    signal,
    throwOnError: true,
  });
  const result = response.data.data;
  const filtered = result.data.filter((item) =>
    (!query.SourceMaterialCode || item.items.some((line) => line.sourceMaterialCode?.includes(query.SourceMaterialCode!))) &&
    (!query.TargetMaterialCode || item.items.some((line) => line.targetMaterialCode?.includes(query.TargetMaterialCode!)))
  );
  const start = (query.pageNumber - 1) * query.pageSize;
  const data = filtered.slice(start, start + query.pageSize);
  return { ...response.data, data: { pageNumber: query.pageNumber, pageSize: query.pageSize, totalRecords: filtered.length, totalPages: Math.ceil(filtered.length / query.pageSize), data } };
}

export async function getMaterialTransfer(documentNumber: string, signal?: AbortSignal) {
  const response = await client.get<ApiResponse<MaterialTransferDto>, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}`,
    signal,
    throwOnError: true,
  });
  return response.data;
}

export async function createMaterialTransfer(body: CreateMaterialTransferDto) {
  const response = await client.post<ApiResponse<MaterialTransferDto>, unknown, true>({
    url: '/api/v1/MaterialTransfer', body, throwOnError: true,
  });
  return response.data;
}

export async function updateMaterialTransfer(documentNumber: string, body: UpdateMaterialTransferDto) {
  const response = await client.put<ApiResponse<MaterialTransferDto>, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}`, body, throwOnError: true,
  });
  return response.data;
}

export async function updateMaterialTransferItem(documentNumber: string, lineNumber: string, body: UpdateMaterialTransferItemDto) {
  const response = await client.put<ApiResponse<MaterialTransferItemDto>, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}/items/${encodeURIComponent(lineNumber)}`,
    body, throwOnError: true,
  });
  return response.data;
}

export async function deleteMaterialTransfer(documentNumber: string) {
  const response = await client.delete<ApiResponse<null>, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}`, throwOnError: true,
  });
  return response.data;
}

export async function confirmMaterialTransfer(documentNumber: string) {
  const response = await client.post<ApiResponse<MaterialTransferDto>, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}/confirm`, throwOnError: true,
  });
  return response.data;
}

export async function cancelMaterialTransfer(documentNumber: string) {
  const response = await client.post<ApiResponse<MaterialTransferDto>, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}/cancel`, throwOnError: true,
  });
  return response.data;
}

export async function getMaterialTransferLabels(documentNumber: string) {
  return client.get<Blob, unknown, true>({
    url: `/api/v1/MaterialTransfer/${encodeURIComponent(documentNumber)}/labels`,
    responseType: 'blob', throwOnError: true,
  });
}

export async function getAvailableTransferRolls(signal?: AbortSignal) {
  const response = await client.get<ApiResponse<PagedResult<MaterialRollDto>>, unknown, true>({
    url: '/api/v1/MaterialInventory/rolls',
    query: { RollStatus: 'Available', pageNumber: 1, pageSize: -1 },
    signal, throwOnError: true,
  });
  return response.data.data.data.filter((roll) => roll.rollNo && roll.materialCode && roll.storageCode);
}

export async function searchTransferRoll(rollNo: string, signal?: AbortSignal) {
  const response = await client.get<ApiResponse<PagedResult<MaterialRollDto>>, unknown, true>({
    url: '/api/v1/MaterialInventory/rolls',
    query: { RollNo: rollNo, RollStatus: 'Available', pageNumber: 1, pageSize: -1 },
    signal, throwOnError: true,
  });
  return response.data.data.data.filter((roll) => roll.rollNo === rollNo && roll.rollStatus === 'Available');
}
