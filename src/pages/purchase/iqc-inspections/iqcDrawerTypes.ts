import type {
  IqcDetailDto,
  IqcGroupDto,
  IqcInspectionValueDto,
  IqcSampleDetailDto,
} from '@/api/generated';

/** 畫面編輯期的檢驗項目；保留 API DTO 欄位並允許輸入框字串緩衝。 */
export interface IqcDetailViewModel extends IqcDetailDto {
  semiFinishedInspectionSpec?: {
    materialForm: 'R' | 'S' | null;
    standardThicknessMm: number | null;
    standardWidthMm: number | null;
    standardLength: number | null;
    items: Array<{
      itemCode: string;
      itemName: string;
      specification: string;
      standardValue: number | null;
      tolerance: number | null;
      unit: string | null;
    }>;
  } | null;
  productionTotalQuantity?: number | null;
  productionGoodQuantity?: number | null;
  productionDefectQuantity?: number | null;
  productionQuantityUnit?: 'm' | 'PCS' | null;
}

export interface IqcInspectionItemViewModel extends IqcInspectionValueDto {
  itemCode: string;
  measuredValue?: string | null;
}

/** Drawer 本機樣品狀態；比 API DTO 多出草稿分組與字串編輯緩衝。 */
export interface IqcSampleRow extends Omit<IqcSampleDetailDto, 'rollNo' | 'inspectionItems' | 'supplierLotNo' | 'actualQtyAux' | 'measuredCoreDiaMm' | 'measuredOuterDiaMm' | 'measuredLengthMm' | 'measuredSampleThicknessMm' | 'measuredWidthMm' | 'lengthMm'> {
  rollNo: string;
  seq: number;
  supplierLotNo?: string;
  actualQtyAux?: number | null;
  _groupId?: string;
  _groupAmbiguous?: boolean;
  _blankSnapshot?: unknown;
  measuredOuterDiaMm?: number | string | null;
  measuredCoreDiaMm?: number | string | null;
  measuredLengthMm?: number | string | null;
  lengthMm?: number | string | null;
  measuredSampleThicknessMm?: number | string | null;
  measuredWidthMm?: number | string | null;
  inspectionItems: IqcInspectionItemViewModel[];
}

/** 分組 UI 資料列，id 為畫面穩定鍵，不等同正式 API 群組鍵。 */
export interface IqcLotGroupRow extends Omit<IqcGroupDto, 'id' | 'samples'> {
  id: string;
  supplierLotNo: string;
  qty: number;
  sampleQty: number;
  inspectionItems?: IqcInspectionItemViewModel[];
}

export type IqcOverallResult = 'AllPass' | 'Concession' | 'Reject' | 'Partial';

export type IqcInspectionRecord = IqcDetailViewModel & {
  rolls?: IqcSampleRow[] | null;
  groups?: Array<IqcGroupDto & { samples?: IqcSampleRow[] | null }> | null;
};
