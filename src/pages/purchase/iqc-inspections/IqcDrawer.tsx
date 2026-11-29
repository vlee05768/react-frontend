import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import type {
  IqcDetailViewModel,
  IqcInspectionItemViewModel,
  IqcLotGroupRow,
  IqcOverallResult,
  IqcSampleRow,
} from "./iqcDrawerTypes";
import { markNewBlankSample } from "./iqcSamplingGuard";
import { validateGroupSubmission } from "./iqcGroupSubmissionGuard";
import {
  createRollSamples as createRollSamplesHelper,
  currentAppearanceFor as currentAppearanceForHelper,
  normalizeAppearance,
  positiveMeasurement,
  recalculateRollLengthForRoll as recalculateRollLengthForRollHelper,
  resolveSampleGroups as resolveSampleGroupsHelper,
  serializeSample as serializeSampleHelper,
} from "./iqcSampleDataHelpers";
import { buildIqcGroupColumns, type EditingLotRollsRefValue } from "./iqcGroupColumns";
import { buildIqcSampleColumns } from "./iqcSampleColumns";
import { IqcDispositionModals, type IqcDispositionAction } from "./IqcDispositionModals";
import { parseProductionQuantity } from "./productionQuantity";
import { isProductionPostingPaused } from "./productionPostingPolicy";
import { allocateSheetGroupQuantities } from "./iqcSheetQuantityAllocation";
import {
  Drawer,
  Card,
  InputNumber,
  Button,
  Tag,
  Space,
  Input,
  Typography,
  Divider,
  Badge,
  Alert,
  App,
  Spin,
} from "antd";
import Table from '@/components/Table/ErpTable';
import {
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  SaveOutlined,
  WarningOutlined,
  FilePdfOutlined,
  AuditOutlined,
  EditOutlined,
  PrinterOutlined,
  PlusOutlined,
} from "@ant-design/icons";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getApiV1IqcInspectionByIqcRecordId,
  postApiV1IqcInspectionByIqcRecordIdEscalate,
  postApiV1IqcInspectionByIqcRecordIdComplete,
  getApiV1IqcInspectionByIqcRecordIdPdf,
} from "@/api/generated";
import { useFileDownload } from "@/hooks/useFileDownload";
import { useAuthStore } from "@/stores/useAuthStore";
import { client } from "@/api/generated/client.gen";
import { getApiMutationErrorMessage } from "@/utils/apiErrorDisplay";
import { getIqcFormFields } from "./IqcConfig";
import { DynamicForm } from "@/components/Form/DynamicForm";
import { ActionBar } from "@/components/common/ActionBar";

const { Text } = Typography;

// A pure helper function to distribute sample count to lots proportionally
// Helper to distribute total sample size to lots proportionally and return the updated lots
interface IqcDrawerProps {
  iqcRecordId: string | null;
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function IqcDrawer({
  iqcRecordId,
  open,
  onClose,
}: IqcDrawerProps) {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const { user, hasPermission } = useAuthStore();
  const canReviewConcession = hasPermission?.("Purchase.IqcInspections.ConcessionReview") ?? false;
  const canCancelConfirm = hasPermission?.("Purchase.IqcInspections.CancelConfirm") ?? false;
  const [rolls, setRolls] = useState<IqcSampleRow[]>([]);
  const [overallResult, setOverallResult] = useState<IqcOverallResult>("AllPass");
  const [productionGoodQuantity, setProductionGoodQuantity] = useState<string | null>(null);
  const [productionDefectQuantity, setProductionDefectQuantity] = useState<string | null>(null);
  const [inspectorId, setInspectorId] = useState("");
  const [notes, setNotes] = useState("");
  const [responsibleParty, setResponsibleParty] = useState("");
  const [incomingStorageCode, setIncomingStorageCode] = useState("");
  const [standardCoreDia, setStandardCoreDia] = useState<number | null>(null);
  const [headerSupplierLot, setHeaderSupplierLot] = useState<string>("");
  const [sampleSize, setSampleSize] = useState<number>(1); // 💡 自訂抽樣數量 SampleSize
  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [sheetLots, setSheetLots] = useState<IqcLotGroupRow[]>([]);
  // Capture group membership before editing: intermediate lot strings can match another group.
  const editingLotRolls = useRef<EditingLotRollsRefValue | null>(null);

  // 💡 UX控制彈窗狀態
  const [isDecisionModalOpen, setIsDecisionModalOpen] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [standardLength, setStandardLength] = useState<number | null>(null);

  const { downloadFile, isDownloading } = useFileDownload();

  const handlePrintPdf = () => {
    if (!iqcRecordId) return;
    downloadFile({
      apiFunction: () =>
        getApiV1IqcInspectionByIqcRecordIdPdf({
          path: { iqcRecordId },
          responseType: "blob",
        }),
      successMessage: "品質檢驗報告 PDF 導出成功！",
      filename: `IQC-${iqcRecordId}.pdf`,
      openInNewTab: true,
    });
  };

  const handlePrintConcessionPdf = () => {
    if (!iqcRecordId) return;
    downloadFile({
      apiFunction: () =>
        client.get({
          url: `/api/v1/IqcInspection/${iqcRecordId}/concession-pdf`,
          responseType: "blob",
        }),
      successMessage: "特採申請單 PDF 導出成功！",
      filename: `CONCESSION-${iqcRecordId}.pdf`,
      openInNewTab: true,
    });
  };

  const handlePrintLabelsPdf = () => {
    if (!iqcRecordId) return;
    downloadFile({
      apiFunction: () =>
        client.get({
          url: `/api/v1/IqcInspection/${iqcRecordId}/labels-pdf`,
          responseType: "blob",
        }),
      successMessage: "LPN 卷卡合格標籤 PDF 導出成功！",
      filename: `LABELS-${iqcRecordId}.pdf`,
      openInNewTab: true,
    });
  };

  const handlePrintSingleLabelPdf = useCallback(
    (rollNo: string) => {
      downloadFile({
        apiFunction: () =>
          client.get({
            url: `/api/v1/IqcInspection/rolls/${rollNo}/label-pdf`,
            responseType: "blob",
          }),
        successMessage: `LPN ${rollNo} 標籤補印 PDF 導出成功！`,
        filename: `LABEL-${rollNo}.pdf`,
        openInNewTab: true,
      });
    },
    [downloadFile],
  );

  const [localStatus, setLocalStatus] = useState<string | null>(null);
  const focusValidationTarget = (messageText: string) => {
    requestAnimationFrame(() => {
      const sampleMatch = messageText.match(/第\s*(\d+)\s*(?:卷|包\/片)/);
      let target: HTMLElement | null = null;
      if (sampleMatch) {
        const sample = displayedRolls.find((roll) => roll.seq === Number(sampleMatch[1]));
        const row = sample ? document.querySelector<HTMLElement>(`tr[data-row-key="${CSS.escape(sample.rollNo)}"]`) : null;
        target = row?.querySelector<HTMLElement>(
          messageText.includes("表面外觀") ? '[aria-label$="表面外觀"]' :
          messageText.includes("判定") ? '[aria-label$="樣品判定"]' :
          messageText.includes("異常原因") ? '[aria-label$="異常原因"]' :
          messageText.includes("實測外徑") ? '[aria-label$="實測外徑"]' :
          messageText.includes("內管芯外徑") ? '[aria-label$="實測內管芯外徑"]' :
          messageText.includes("厚度") ? '[aria-label$="實測厚度"]' :
          messageText.includes("寬度") ? '[aria-label$="實測寬度"]' :
          messageText.includes("內管芯") ? '[aria-label$="實測內管芯外徑"]' :
          messageText.includes("外徑") ? '[aria-label$="實測外徑"]' :
          messageText.includes("長度") ? '[aria-label$="實測長度"]' :
          '[tabindex="0"], input:not(:disabled), button:not(:disabled)'
        ) ?? null;
      }
      const groupMatch = messageText.match(/第\s*(\d+)\s*組/);
      if (!target && groupMatch) {
        const group = sheetLots[Number(groupMatch[1]) - 1];
        const row = group ? document.querySelector<HTMLElement>(`tr[data-row-key="${CSS.escape(group.id)}"]`) : null;
        target = row?.querySelector<HTMLElement>(
          messageText.includes("抽樣") ? '[aria-label$="組抽樣數"]' : '[aria-label$="組到貨數量"]'
        ) ?? null;
      }
      if (!target && messageText.includes("品檢人員")) {
        const field = [...document.querySelectorAll<HTMLElement>(".ant-form-item")]
          .find((item) => item.textContent?.includes("品檢人員工代碼"));
        target = field?.querySelector<HTMLElement>("input, [role='combobox'], button") ?? null;
      }
      if (!target && messageText.includes("儲位")) {
        const field = [...document.querySelectorAll<HTMLElement>(".ant-form-item")]
          .find((item) => item.textContent?.includes("入庫儲位"));
        target = field?.querySelector<HTMLElement>("input, [role='combobox'], button") ?? null;
      }
      if (!target) return;
      target.scrollIntoView?.({ behavior: "smooth", block: "center", inline: "nearest" });
      target.focus({ preventScroll: true });
    });
  };

  // 1. 取得品檢單詳情
  const {
    data: response,
    isLoading,
    refetch,
  } = useQuery({
    queryKey: ["iqc-detail", iqcRecordId],
    queryFn: () =>
      getApiV1IqcInspectionByIqcRecordId({
        path: { iqcRecordId: iqcRecordId! },
      }),
    enabled: !!iqcRecordId && open,
    gcTime: 0, // 💡 不在記憶體中快取詳情，關閉即毀棄，確保每次開啟 100% 讀取最新後端資料，絕不顯示過期快取
    refetchOnMount: "always",
  });

  // 生產來源的標準只信任製令保存的快照，不採用其他欄位的推測值。
  const rawDetail = response?.data?.data as IqcDetailViewModel | undefined;
  const detail = useMemo(() => rawDetail?.inspectionType === "Production"
    ? { ...rawDetail, standardThickness: rawDetail.semiFinishedInspectionSpec?.standardThicknessMm ?? undefined, standardWidth: rawDetail.semiFinishedInspectionSpec?.standardWidthMm ?? undefined, standardLength: rawDetail.semiFinishedInspectionSpec?.standardLength ?? undefined }
    : rawDetail, [rawDetail]);

  const currentStatus = localStatus || detail?.inspectionStatus || "Pending";
  const isReadOnlyPermanent =
    currentStatus !== "Pending" && currentStatus !== "FullInspecting";
  const isReadOnly = isReadOnlyPermanent || !isEditing;
  const isRollMaterial = detail?.materialForm === "R"; // R=捲材, S=片材
  const isCompletedAndPosted =
    currentStatus === "AllPass" ||
    currentStatus === "ConcessionApproved" ||
    currentStatus === "Partial";

  // ==========================================
  // 💡 捲料物理長度即時逆算公式與狀態連動 (Caliper Length Calculation Helpers)
  // ==========================================
  const recalculateRollLengthForRoll = useCallback(
    (sample: IqcSampleRow, _standardThickness?: number | null, preserveExisting = false) =>
      recalculateRollLengthForRollHelper({
        sample,
        isRollMaterial,
        standardThickness: _standardThickness ?? detail?.standardThickness,
        preserveExisting,
        positiveMeasurement,
      }),
    [isRollMaterial, detail?.standardThickness],
  );

  const sampleCount = isReadOnlyPermanent
    ? detail?.sampleSize || rolls.length
    : sampleSize;

  const unitLabel = isRollMaterial ? "卷" : "pcs";

  const resetFormStates = useCallback(() => {
    if (detail?.rolls) {
      setLocalStatus(null); // 💡 清除本地 overrides 狀態
      setIsEditing(false); // 💡 回到唯讀檢視模式
      const dbStandardCoreDia = detail.standardCoreDiaMm ?? null;
      setStandardCoreDia(dbStandardCoreDia);

      const dbSupplierLot = detail.rolls?.[0]?.supplierLotNo || "";
      setHeaderSupplierLot(dbSupplierLot);

      // Only a completely blank inspection creates a new group and its own sample.
      // Existing groups or samples are never matched by lot number or position.
      const blankInspection = detail.rolls.length === 0 && !(detail.groups?.length);
      const sourceRolls: IqcSampleRow[] = blankInspection
        ? [{
            seq: 1,
            rollNo: `${detail.lotNo}-${isRollMaterial ? "R" : "S"}01`,
            supplierLotNo: "",
            isOk: null,
            inspectionItems: [],
            actualQtyAux: isRollMaterial ? detail.standardLength : 0,
          }]
        : (detail.rolls as IqcSampleRow[]);

      // 💡 優先從資料庫已存的 groups 中讀取原廠批號數量分配 (sheetLots)；若無則由 sourceRolls 還原
      const initialLots: IqcLotGroupRow[] = [];

      if (detail.groups && detail.groups.length > 0) {
        detail.groups.forEach((g, index: number) => {
          initialLots.push({
            id: g.id || `lot-${index + 1}`,
            supplierLotNo: g.supplierLotNo || "",
            qty: g.allocatedQty || 0,
            sampleQty: g.sampleQty || 0
          });
        });
      } else if (sourceRolls && sourceRolls.length > 0) {
        const lotSampleMap = new Map<string, number>();

        sourceRolls.forEach((r) => {
          const lotNo = (r.supplierLotNo || "").trim().toUpperCase() || "NO-LOT";
          lotSampleMap.set(lotNo, (lotSampleMap.get(lotNo) || 0) + 1);
        });

        let idx = 1;
        lotSampleMap.forEach((sampleQty, lotNo) => {
          const groupRolls = sourceRolls.filter((r) =>
            ((r.supplierLotNo || "").trim().toUpperCase() || "NO-LOT") === lotNo
          );

          const qty = isRollMaterial 
            ? (detail.rollCount || groupRolls.length)
            : groupRolls.reduce((sum: number, r) => sum + (r.actualQtyAux || 0), 0);

          initialLots.push({ 
            id: `lot-${idx++}`, 
            supplierLotNo: lotNo === "NO-LOT" ? "" : lotNo,
            qty,
            sampleQty: (detail.inspectionStatus === "Pending" && isRollMaterial) ? 1 : sampleQty
          });
        });
      }

      if (initialLots.length === 0) {
        initialLots.push({ 
          id: "lot-1", 
          supplierLotNo: "", 
          qty: detail.rollCount || 0, 
          sampleQty: 1
        });
      }

      const effectiveSourceRolls = (isRollMaterial && detail.inspectionStatus === "Pending" && !detail.groups?.length && sourceRolls.every((r) => !r.sampleId) && initialLots.length === 1 && sourceRolls.length > (initialLots[0]?.sampleQty ?? 1))
        ? sourceRolls.slice(0, initialLots[0].sampleQty)
        : sourceRolls;

      const initialRolls = effectiveSourceRolls.map((r): IqcSampleRow => {
        // 💡 實測外徑 (Do) 採用 measuredOuterDiaMm
        const outerDiaVal = r.measuredOuterDiaMm ?? null;
        // 💡 內管芯外徑 (Di) 採用 measuredCoreDiaMm
        const coreDiaVal = r.measuredCoreDiaMm ?? null;
        
        // 💡 確保 inspectionItems 中一定包含 thickness, width, core_dia, length, appearance_desc 等基礎量測項
        const rawItems: IqcInspectionItemViewModel[] = r.inspectionItems || [];
        const requiredCodes = ["thickness", "width", isRollMaterial ? "core_dia" : "length"];
        const finalItems: IqcInspectionItemViewModel[] = [...rawItems];

        requiredCodes.forEach((code) => {
          if (!finalItems.some((item) => item.itemCode === code)) {
            let valStr = "";
            if (code === "thickness") valStr = String(r.measuredSampleThicknessMm ?? "");
            else if (code === "width") valStr = String(r.measuredWidthMm ?? "");
            else if (code === "core_dia") valStr = String(r.measuredCoreDiaMm ?? "");
            else if (code === "length") valStr = String(r.measuredLengthMm ?? "");

            finalItems.push({
              itemCode: code,
              itemName: code === "thickness" ? "厚度(mm)" : code === "width" ? "寬度(mm)" : code === "core_dia" ? "內管芯外徑(mm)" : "長度(mm)",
              specification: "",
              measuredValue: valStr,
              isOk: null,
            });
          }
        });

        // 既存細項的空值必須保留，不能用規格或預設值冒充實測。
        const mappedItems: IqcInspectionItemViewModel[] = finalItems.map((item) => ({
          ...item,
          measuredValue: item.itemCode === "appearance"
            ? normalizeAppearance(r.appearance ?? item.measuredValue)
            : item.measuredValue,
        }));
        const currentAppearance = normalizeAppearance(r.appearance ?? mappedItems.find((item) => item.itemCode === "appearance")?.measuredValue);

        const groups = detail.groups || [];
        const explicitGroups = groups.flatMap((g) => (g.samples || []).filter((s) => r.sampleId && s.sampleId === r.sampleId).map(() => g));
        const group = explicitGroups.length === 1 ? explicitGroups[0] : undefined;

        let groupId: string | undefined;
        let groupAmbiguous: boolean;

        if (r.sampleId) {
          // 既存持久化樣品：嚴格以 sampleId 匹配群組
          groupId = group?.id || undefined;
          groupAmbiguous = explicitGroups.length !== 1 || !group?.id;
        } else if (blankInspection || initialLots.length === 1) {
          // 全新檢驗單或單一分組：樣品明確關聯至該分組
          groupId = initialLots[0]?.id || "lot-1";
          groupAmbiguous = false;
        } else {
          // 多分組且無 sampleId：依批號匹配
          const rLot = (r.supplierLotNo || "").trim().toUpperCase();
          if (rLot !== "") {
            const matchingLots = initialLots.filter(l => (l.supplierLotNo || "").trim().toUpperCase() === rLot);
            groupId = matchingLots.length === 1 ? matchingLots[0].id : undefined;
            groupAmbiguous = matchingLots.length !== 1;
          } else {
            const emptyLots = initialLots.filter(l => !(l.supplierLotNo || "").trim());
            groupId = emptyLots.length === 1 ? emptyLots[0].id : undefined;
            groupAmbiguous = emptyLots.length !== 1;
          }
        }

        const assignedLot = initialLots.find(l => l.id === groupId);
        const resolvedSupplierLotNo = r.supplierLotNo || (groupId && assignedLot?.supplierLotNo ? assignedLot.supplierLotNo : "");

        const rollObj = {
          ...r,
          supplierLotNo: resolvedSupplierLotNo,
          _groupId: groupId,
          _groupAmbiguous: groupAmbiguous,
          actualQtyAux: r.actualQtyAux,
          isOk: r.isOk,
          defectReason: r.defectReason ?? null,
          appearance: currentAppearance,
          ...(r.measuredSampleThicknessMm !== undefined ? { measuredSampleThicknessMm: r.measuredSampleThicknessMm } : {}),
          measuredWidthMm: r.measuredWidthMm ?? null,
          measuredOuterDiaMm: outerDiaVal, // 💡 實測外徑獨立
          measuredCoreDiaMm: coreDiaVal, // 💡 內管芯外徑獨立
          lengthMm: r.lengthMm ?? null,
          measuredLengthMm: r.measuredLengthMm ?? null,
          disposition: r.disposition || "Concession",
          responsibleParty: r.responsibleParty || detail.supplierCode,
          inspectionItems: mappedItems,
        };

        // 💡 開氣或重置品檢單時，立刻自動即時計算出實測長度並同步到 DTO 狀態
        const initialized = recalculateRollLengthForRoll(rollObj, detail.standardThickness, true);
        const isNewBlank = !r.sampleId && r.isOk == null;
        return isNewBlank ? markNewBlankSample(initialized) : initialized;
      });

      setSheetLots(initialLots);
      setRolls(initialRolls);
      const totalSampleCount = initialLots.reduce((sum, l) => sum + (l.sampleQty || 0), 0);
      setSampleSize(totalSampleCount);

      const defaultInspector =
        detail.inspectorId === "PENDING" || !detail.inspectorId
          ? user?.employeeCode || ""
          : detail.inspectorId;
      setInspectorId(defaultInspector);

      // 💡 樣品量初始化：若資料庫已有存檔明細，則以存檔明細的總樣品數（各組 sampleQty 總和）為準；否則依公式初始化
      const hasExistingRolls = detail.rolls && detail.rolls.length > 0;
      if (hasExistingRolls) {
        const totalLoadedSampleSize = initialLots.reduce((sum, l) => sum + (l.sampleQty || 0), 0);
        setSampleSize(totalLoadedSampleSize || detail.sampleSize || detail.rolls.length || 1);
      } else {
        const defaultSize = 1;
        setSampleSize(defaultSize);
      }

      setNotes(detail.notes || "");
      setResponsibleParty(detail.responsibleParty || "");
      setIncomingStorageCode(detail.incomingStorageCode || "");
      setStandardLength(detail.standardLength ?? null);
      setProductionGoodQuantity(detail.productionGoodQuantity?.toString() ?? null);
      setProductionDefectQuantity(detail.productionDefectQuantity?.toString() ?? null);

      const hasNgRoll = detail.rolls?.some((r) => r.isOk === false);
      const isCustReceipt = Boolean(detail.sourceDocNumber?.startsWith("CR") && detail.inspectionType !== "Production");
      const defaultNgDisposition = isCustReceipt ? "Reject" : "Concession";

      const defResult =
        detail.inspectionStatus === "Pending"
          ? (hasNgRoll && detail.inspectionType !== "Production" ? defaultNgDisposition : "AllPass")
          : detail.inspectionStatus === "FullInspecting"
            ? (hasNgRoll && detail.inspectionType !== "Production" ? defaultNgDisposition : "AllPass")
            : detail.inspectionStatus === "Partial"
              ? "Partial"
            : detail.inspectionStatus === "Reject"
              ? "Reject"
              : detail.inspectionStatus?.startsWith("Concession")
                ? "Concession"
                : "AllPass";
      setOverallResult(defResult);
    }
  }, [detail, isRollMaterial, user]);

  // 當資料載入時，初始化 rolls
  useEffect(() => {
    resetFormStates();
  }, [resetFormStates]);

  // Only an explicit group action may create a roll with known membership.
  const createRollSamples = useCallback(
    (groupId: string, count: number) => {
      if (!detail) return;
      createRollSamplesHelper({
        groupId,
        count,
        detail,
        isRollMaterial,
        sheetLots,
        markNewBlankSample,
        setRolls,
      });
    },
    [detail, isRollMaterial, sheetLots],
  );

  // Production 完成過帳的呈現與 handler 共用政策 seam；草稿編輯不受影響，全檢與特採另維持 fail-closed。
  const isProductionDispositionPaused = () =>
    detail?.inspectionType === "Production" && isProductionPostingPaused();

  // 僅沿用既有路由檢視權限，不代表後端授權；未知權限一律拒絕。
  // 延遲確認可能保留舊 closure，故送出時讀取 query cache 與 store 的即時值。
  const getDispositionBlockReason = (action: IqcDispositionAction = "complete") => {
    const latest = queryClient.getQueryData<typeof response>(["iqc-detail", iqcRecordId])?.data?.data;
    if (!open || !iqcRecordId || !latest ||
        !["Pending", "FullInspecting"].includes(latest.inspectionStatus ?? "") ||
        (localStatus && !["Pending", "FullInspecting"].includes(localStatus)) ||
        (action === "escalate" && latest.inspectionStatus !== "Pending")) {
      return "品檢單狀態已變更，目前無法進行此處置，請重新確認。";
    }
    if (!hasPermission?.("Purchase.IqcInspections.View")) {
      return "目前已無此品檢單的操作權限，請重新確認權限。";
    }
    if (latest.inspectionType === "Production") {
      if (action !== "complete") {
        return "Production 全檢與特採目前暫停，請保留草稿並等待後端支援。";
      }
      if (isProductionPostingPaused()) {
        return "Production 過帳目前暫停，請保留草稿並等待後端支援。";
      }
    }
    return null;
  };

  const guardDisposition = (action: IqcDispositionAction = "complete") => {
    const reason = getDispositionBlockReason(action);
    if (!reason) return false;
    message.warning(reason);
    if (!isProductionDispositionPaused()) setIsDecisionModalOpen(false);
    return true;
  };

  type CompleteIqcPayload = NonNullable<Parameters<typeof postApiV1IqcInspectionByIqcRecordIdComplete>[0]['body']>;

  // 2. 升級加嚴 100% 全檢之 Mutation
  const escalateMutation = useMutation({
    mutationFn: () =>
      postApiV1IqcInspectionByIqcRecordIdEscalate({
        path: { iqcRecordId: iqcRecordId! },
      }),
    onSuccess: () => {
      message.success(
        "已成功將品檢單解鎖並升級為加嚴 100% 全檢狀態！請務必填寫所有卷卡數據！",
      );
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) =>
      message.error(getApiMutationErrorMessage(err, "升級全檢失敗")),
  });

  // 3. 品檢結案最終過帳之 Mutation
  const completeMutation = useMutation({
    mutationFn: (payload: CompleteIqcPayload) =>
      postApiV1IqcInspectionByIqcRecordIdComplete({
        path: { iqcRecordId: iqcRecordId! },
        body: payload,
      }),
    onSuccess: () => {
      setIsDecisionModalOpen(false);
      if (overallResult === "Concession") {
        message.success(
          "已成功提交特採申請並送交會簽中！狀態已更新為【特採審核中】。",
        );
      } else if (overallResult === "AllPass") {
        modal.confirm({
          title: "🎉 品質判定過帳成功！",
          icon: <CheckCircleOutlined style={{ color: "#52c41a" }} />,
          content: "良品已正式產生 LPN 卷卡並過帳至儲位。是否立刻列印所有卷卡的合格綠色標籤？",
          okText: "一鍵列印合格標籤 (Labels PDF)",
          cancelText: "暫不列印",
          okButtonProps: { type: "primary", style: { backgroundColor: "#52c41a", borderColor: "#52c41a" } },
          onOk: () => {
            handlePrintLabelsPdf();
          }
        });
      } else if (detail?.inspectionType === "Production") {
        message.success("生產品質判定已過帳。");
      } else {
        message.success("品質檢驗判定已整批拒收過帳。已自動回彈採購單已到貨量。");
      }
      setIsEditing(false); // 💡 結案後回到唯讀狀態
      setLocalStatus(overallResult === "Concession" ? "Concession" : overallResult); // 💡 立即變更本地狀態
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) =>
      message.error(getApiMutationErrorMessage(err, "過帳失敗，請重試")),
  });

  // 4. 特採審核主管核准/拒絕 Mutations
  const approveConcessionMutation = useMutation({
    mutationFn: (notes: string) =>
      client.post({
        url: `/api/v1/IqcInspection/${iqcRecordId}/concession/approve`,
        body: { notes },
      }),
    onSuccess: () => {
      setIsReviewModalOpen(false);
      modal.confirm({
        title: "🎉 特採審核核准過帳成功！",
        icon: <CheckCircleOutlined style={{ color: "#52c41a" }} />,
        content: "全數特採物料已正式建立 LPN 庫存卡並過帳。是否立刻列印合格綠色標籤？",
        okText: "一鍵列印合格標籤 (Labels PDF)",
        cancelText: "暫不列印",
        okButtonProps: { type: "primary", style: { backgroundColor: "#52c41a", borderColor: "#52c41a" } },
        onOk: () => {
          handlePrintLabelsPdf();
        }
      });
      setIsEditing(false); // 💡 回到唯讀狀態
      setLocalStatus("AllPass"); // 💡 特採核准過帳後狀態變為 AllPass
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) =>
      message.error(getApiMutationErrorMessage(err, "核准特採失敗")),
  });

  const rejectConcessionMutation = useMutation({
    mutationFn: (notes: string) =>
      client.post({
        url: `/api/v1/IqcInspection/${iqcRecordId}/concession/reject`,
        body: { notes },
      }),
    onSuccess: () => {
      setIsReviewModalOpen(false);
      message.success(
        "特採申請已被拒絕！此批到貨全數退回拒收，採購量已完成全額回彈扣減。",
      );
      setIsEditing(false); // 💡 回到唯讀狀態
      setLocalStatus("Reject"); // 💡 特採拒絕後狀態變為 Reject
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) =>
      message.error(getApiMutationErrorMessage(err, "拒絕特採失敗")),
  });

  // 💡 儲存品檢單草稿之 Mutation
  const saveDraftMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      client.post({
        url: `/api/v1/IqcInspection/${iqcRecordId}/draft`,
        body: payload,
      }),
    onSuccess: () => {
      message.success("品檢草稿儲存成功！");
      setIsEditing(false); // 儲存完後回到唯讀狀態
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) =>
      message.error(getApiMutationErrorMessage(err, "儲存草稿失敗，請重試")),
  });

  const validateRevisionAndReasons = () => {
    if (!Number.isSafeInteger(detail?.revision)) {
      message.warning("缺少資料版本，請重新載入後再試。");
      return false;
    }
    return true;
  };

  const resolveSampleGroups = (samples: IqcSampleRow[], lots: IqcLotGroupRow[]) =>
    resolveSampleGroupsHelper({
      samples,
      lots,
      validateGroupSubmission,
      onError: (errMsg) => message.error(errMsg),
    });

  const currentAppearanceFor = (sample: IqcSampleRow): "Pass" | "NG" | null =>
    currentAppearanceForHelper(sample, normalizeAppearance);

  const serializeSample = (sample: IqcSampleRow, overrides: Partial<IqcSampleRow> = {}) =>
    serializeSampleHelper({
      sample,
      overrides,
      isRollMaterial,
      supplierCode: detail?.supplierCode,
      currentAppearanceFor,
    });

  const handleSaveDraft = () => {
    if (!detail) return;
    if (!validateRevisionAndReasons()) return;
    if (!resolveSampleGroups(rolls, sheetLots)) return;
    // 草稿允許自由調整抽樣數；縮減時仍由各分組的穩定身分與尾端安全移除規則保護。
    if (!inspectorId) {
      message.warning("請輸入品檢人員員工工號");
      return;
    }

    // 卷料保留既有批號／管芯組合檢核；片料以可信群組身分隔離，批號不作為身分。
    const uniqueKeys = new Set<string>();
    for (let idx = 0; idx < sheetLots.length; idx++) {
      const lot = sheetLots[idx];
      const cleanLotNo = (lot.supplierLotNo || "").trim().toUpperCase();
      const uniqueKey = isRollMaterial ? cleanLotNo : lot.id;
      
      if (uniqueKeys.has(uniqueKey)) {
        const errorMsg = isRollMaterial
          ? `【第一步防呆】存在重複的原廠批號「${cleanLotNo || "空白"}」！每個卷料分組必須使用唯一批號。`
          : "分組識別碼缺失或重複，請重新載入並確認分組。";
        message.error(errorMsg);
        return;
      }
      uniqueKeys.add(uniqueKey);
    }

    if (detail.inspectionType === "Production" && [productionGoodQuantity, productionDefectQuantity].some(v => v != null && parseProductionQuantity(v, detail.productionQuantityUnit) === null)) {
      message.warning("生產數量須為非負 decimal(18,4)，且不可失真；PCS 須為整數。");
      return;
    }
    const tempSheetLots = sheetLots.map(l => ({
          ...l,
          supplierLotNo: (!l.supplierLotNo || l.supplierLotNo.trim() === "") ? "" : l.supplierLotNo.trim().toUpperCase()
        }));

    const targetRolls = rolls;

    const balancedRolls = isRollMaterial
      ? targetRolls.map(r => ({
          ...r,
          supplierLotNo: (r.supplierLotNo || "").trim().toUpperCase()
        }))
      : allocateSheetGroupQuantities(targetRolls, tempSheetLots);

    const resolvedRolls = resolveSampleGroups(balancedRolls, tempSheetLots);
    if (!resolvedRolls) return;
    const groupsPayload = tempSheetLots.map((lot, idx) => {
      const cleanLotNo = (lot.supplierLotNo || "").trim().toUpperCase();
      const lotRolls = resolvedRolls.filter((r) => r._groupId === lot.id);

      return {
        groupSeq: idx + 1,
        supplierLotNo: cleanLotNo,
        allocatedQty: Number(lot.qty) || 0,
        sampleQty: Number(lot.sampleQty) || 0,
        samples: lotRolls.map((r, rIdx: number) => serializeSample(r, {
          seq: rIdx + 1,
          sampleNo: r.sampleNo || String(rIdx + 1).padStart(2, "0"),
          rollNo: r.rollNo || `S-${String(rIdx + 1).padStart(2, "0")}`,
          supplierLotNo: cleanLotNo,
        }))
      };
    });

    const payload = {
      expectedRevision: detail.revision,
      inspectorId,
      incomingStorageCode: incomingStorageCode || null,
      standardCoreDiaMm: isRollMaterial ? (standardCoreDia ?? null) : null,
      measuredCoreDiaMm: null,
      ...(detail.inspectionType === "Production" ? {
        ...(productionGoodQuantity !== (detail.productionGoodQuantity?.toString() ?? null) ? { productionGoodQuantity: productionGoodQuantity === null ? null : parseProductionQuantity(productionGoodQuantity, detail.productionQuantityUnit) } : {}),
        ...(productionDefectQuantity !== (detail.productionDefectQuantity?.toString() ?? null) ? { productionDefectQuantity: productionDefectQuantity === null ? null : parseProductionQuantity(productionDefectQuantity, detail.productionQuantityUnit) } : {}),
      } : { standardLength: standardLength || null }),
      rolls: balancedRolls.map((r) => serializeSample(r)),
      groups: groupsPayload, // 💡 補上缺失的品檢分群列表，完美儲存 Step 1 的所有修改！
    };

    saveDraftMutation.mutate(payload);
  };

  // 5. 事件處理器 (智慧項目連動，整卷只有一個 OK/NG 判定按鈕)
  const handleMeasuredItemValueChange = useCallback(
    (rollNo: string, itemCode: string, value: string) => {
      if (isReadOnly) return;
      setRolls((prevRolls) =>
        prevRolls.map((r) => {
          if (r.rollNo === rollNo) {
            const exists = r.inspectionItems.some((i) => i.itemCode === itemCode);
            const updatedItems = exists
              ? r.inspectionItems.map((i) => {
                  if (i.itemCode === itemCode) {
                    return { ...i, measuredValue: value };
                  }
                  return i;
                })
              : [
                  ...r.inspectionItems,
                  {
                    itemCode,
                    itemName: itemCode === "appearance_desc" ? "外觀自訂描述" : itemCode,
                    specification: "",
                    measuredValue: value,
                    isOk: null
                  }
                ];

            // 💡 同步更新最上端實體屬性，確保 DTO/API 儲存與物理卷卡建立之屬性 100% 正確
            const extraUpdates: Partial<IqcSampleRow> = {};
            if (itemCode === "appearance") {
              extraUpdates.appearance = normalizeAppearance(value);
            } else if (itemCode === "core_dia") {
              extraUpdates.measuredCoreDiaMm = positiveMeasurement(value);
            } else if (itemCode === "thickness") {
              const numVal = positiveMeasurement(value);
              extraUpdates.measuredSampleThicknessMm = numVal;
            } else if (itemCode === "width") {
              const numVal = positiveMeasurement(value);
              extraUpdates.measuredWidthMm = numVal;
            } else if (itemCode === "length") {
              const numVal = positiveMeasurement(value);
              extraUpdates.measuredLengthMm = numVal;
              extraUpdates.lengthMm = numVal;
            }

            let finalRoll = { ...r, inspectionItems: updatedItems, ...extraUpdates };
            if (itemCode === "core_dia") {
              finalRoll = recalculateRollLengthForRoll(finalRoll, detail?.standardThickness);
            }
            return finalRoll;
          }
          return r;
        }),
      );
    },
    [isReadOnly, recalculateRollLengthForRoll, detail?.standardThickness],
  );

  const handleStatusChange = useCallback(
    (rollNo: string, isOk: boolean) => {
      if (isReadOnly) return;
      setRolls((prevRolls) => {
        const updated = prevRolls.map((r) => {
          if (r.rollNo === rollNo) {
            return {
              ...r,
              isOk,
              defectReason: isOk ? null : r.defectReason ?? null,
              disposition: isOk ? undefined : "Concession",
              responsibleParty: isOk ? undefined : detail?.supplierCode,
              // 樣品與細項是獨立判定，不能連動覆寫既有細項結果。
            };
          }
          return r;
        });

        const hasNg = updated.some((r) => r.isOk === false);
        const isCustReceipt = Boolean(detail?.sourceDocNumber?.startsWith("CR") && detail?.inspectionType !== "Production");
        if (detail?.inspectionType !== "Production") {
          setOverallResult(hasNg ? (isCustReceipt ? "Reject" : "Concession") : "AllPass");
        }
        return updated;
      });
    },
    [isReadOnly, detail?.supplierCode, detail?.sourceDocNumber, detail?.inspectionType],
  );


  // 3.5 重置為待檢驗狀態之 Mutation (真正呼叫後端 API 進行資料庫清空重置)
  const resetMutation = useMutation({
    mutationFn: () =>
      client.post({
        url: `/api/v1/IqcInspection/${iqcRecordId}/reset`,
      }),
    onSuccess: () => {
      message.success("已成功將此品檢單恢復為全新的待檢驗狀態！");
      setLocalStatus("Pending");
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) =>
      message.error(getApiMutationErrorMessage(err, "重置待檢驗失敗")),
  });

  const handleResetToPending = () => {
    if (!detail) return;
    modal.confirm({
      title: "確認恢復為待檢驗狀態",
      icon: <ExclamationCircleOutlined className="text-amber-500" />,
      content:
        "確定要清除當前填寫的所有實測數據，並呼叫 API 將資料庫中此品檢單恢復為全新的【待檢驗】狀態（同時解鎖並重設抽樣比例為預設 30%）嗎？",
      okText: "確認恢復",
      cancelText: "取消",
      onOk: () => {
        resetMutation.mutate();
      },
    });
  };

  // 💡 取消過帳並還原庫存之 Mutation (呼叫後端 API 撤銷判定與沖銷庫存)
  const cancelMutation = useMutation({
    mutationFn: (notes: string) =>
      client.post({
        url: `/api/v1/IqcInspection/${iqcRecordId}/cancel`,
        body: { notes },
      }),
    onSuccess: () => {
      message.success(
        "已成功取消此品檢單過帳判定，並順利註銷 LPN 與還原庫存量！",
      );
      setLocalStatus("Pending");
      setIsEditing(true); // 💡 取消過帳後，直接轉為編輯模式，免去手動再次點擊「編輯」
      queryClient.invalidateQueries({ queryKey: ["iqc-detail", iqcRecordId] });
      queryClient.invalidateQueries({ queryKey: ["iqc-inspections"] });
      refetch();
    },
    onError: (err: unknown) => {
      const errMsg = getApiMutationErrorMessage(err, "取消過帳失敗");
      modal.error({
        title: "撤銷過帳失敗 (ERP 剛性業務鎖定)",
        content: errMsg,
        okText: "確認",
      });
    },
  });

  const handleCancelPosting = () => {
    if (!detail) return;

    let notesValue = "";

    modal.confirm({
      title: "⚠️ 確認取消品檢單過帳？",
      icon: <WarningOutlined className="text-red-500" />,
      content: (
        <div className="space-y-2 mt-2">
          <p className="text-red-500 font-bold text-sm">
            此為 ERP 庫存與帳務沖銷之高風險操作！
          </p>
          <div className="text-xs text-slate-500 space-y-1">
            <p>系統將執行以下剛性沖銷：</p>
            <p>1. 註銷這批單據產生的全部實物 LPN 卷卡。</p>
            <p>2. 扣減已增加的可用邏輯庫存量。</p>
            <p>3. 刪除相關庫存交易流水帳。</p>
            <p>4. 若為不合格退貨，將還原（累加回）採購單已到貨量。</p>
            <p>5. 將單據狀態重置回 Pending（待檢驗）。</p>
          </div>
          <p className="text-xs text-red-500 font-semibold mt-2">
            ※
            注意：若此批中任何卷卡已在車間投產（WIP）或被消耗，系統將自動拒絕此操作！
          </p>
          <div className="mt-4">
            <span className="text-xs text-slate-600 block mb-1">
              取消過帳原因（選填）：
            </span>
            <Input.TextArea
              placeholder="請輸入取消理由，如：輸入數據錯誤，需退回重新檢驗錄入..."
              onChange={(e) => {
                notesValue = e.target.value;
              }}
              rows={3}
            />
          </div>
        </div>
      ),
      okText: "確認取消過帳",
      okButtonProps: { danger: true },
      cancelText: "放棄",
      onOk: () => {
        cancelMutation.mutate(notesValue);
      },
    });
  };

  const handleClose = () => {
    if (isEditing) {
      modal.confirm({
        title: "確認關閉",
        content:
          "您當前正在編輯模式中，確定要關閉並離開嗎？未儲存的編輯將會遺失！",
        okText: "確定離開",
        cancelText: "取消",
        onOk: () => {
          setIsEditing(false);
          onClose();
        },
      });
    } else {
      onClose();
    }
  };

  const handleProceedToPosting = () => {
    // 💡 獨立於編輯狀態外，直接執行剛性全域欄位與品檢項目的完整檢核，並開啟判定彈窗
    if (validateIqcFields()) {
      if (displayedRolls.some(r => r.isOk === false) && overallResult === "AllPass") {
        const isCustReceipt = Boolean(detail?.sourceDocNumber?.startsWith("CR") && detail?.inspectionType !== "Production");
        setOverallResult(isCustReceipt ? "Reject" : "Concession");
      }
      setIsDecisionModalOpen(true);
    }
  };

  const getActionBarActions = () => {
    return (
      <Space>
        {/* 💡 編輯按鈕：只有在可編輯狀態（未結案）且當前為唯讀狀態時顯示 */}
        {!isReadOnlyPermanent && !isEditing && (
          <Button
            key="edit"
            type="primary"
            size="large"
            icon={<EditOutlined />}
            className="bg-blue-600 hover:bg-blue-500 rounded-md text-white"
            onClick={() => setIsEditing(true)}
          >
            編輯
          </Button>
        )}

        {/* 💡 儲存草稿按鈕：僅在編輯狀態下顯示 */}
        {isEditing && (
          <Button
            key="save-draft"
            type="primary"
            size="large"
            icon={<SaveOutlined />}
            className="bg-blue-600 hover:bg-blue-500 rounded-md text-white"
            loading={saveDraftMutation.isPending}
            onClick={handleSaveDraft}
          >
            儲存
          </Button>
        )}

        {/* 💡 取消編輯按鈕：進入編輯狀態時顯示 */}
        {isEditing && (
          <Button
            key="cancel-edit"
            size="large"
            onClick={() => {
              resetFormStates();
            }}
            className="rounded-md"
          >
            取消編輯
          </Button>
        )}

        {/* 💡 進行品質判定與過帳（儲存並過帳）：只要單據未結案，且當前不在編輯模式時（防呆機制），直接點擊進行判定與過帳 */}
        {!isReadOnlyPermanent && !isEditing && (
          <Button
            key="save-post"
            type="primary"
            size="large"
            icon={<CheckCircleOutlined />}
            className="bg-green-600 hover:bg-green-500 rounded-md text-white px-6 border-none font-bold"
            onClick={handleProceedToPosting}
          >
            進行品質判定與過帳
          </Button>
        )}

        {canReviewConcession && detail?.inspectionStatus === "ConcessionPending" && (
          <Button
            key="concession-post"
            type="primary"
            size="large"
            icon={<AuditOutlined />}
            className="bg-amber-600 hover:bg-amber-500 rounded-md text-white px-6 border-none font-bold"
            onClick={() => setIsReviewModalOpen(true)}
          >
            進行特採會簽與過帳
          </Button>
        )}

        {canCancelConfirm && isReadOnly &&
          (detail?.inspectionStatus === "AllPass" ||
            detail?.inspectionStatus === "Partial" ||
            detail?.inspectionStatus === "Reject" ||
            (detail?.inspectionType !== "Production" &&
              (detail?.inspectionStatus === "ConcessionApproved" ||
                detail?.inspectionStatus === "ConcessionPending"))) && (
            <Button
              key="cancel-posting"
              danger
              type="primary"
              size="large"
              icon={<WarningOutlined />}
              onClick={handleCancelPosting}
              loading={cancelMutation.isPending}
              className="rounded-md font-bold"
            >
              取消過帳 (還原庫存並重置)
            </Button>
          )}
      </Space>
    );
  };

  const displayedRolls = rolls;

  const validateIqcFields = (): boolean => {
    const rejectValidation = (text: string): false => {
      message.warning(text);
      setIsEditing(true);
      focusValidationTarget(text);
      return false;
    };
    if (!detail) return rejectValidation("品檢資料尚未載入，請重新確認。");
    if (!inspectorId) {
      return rejectValidation("請輸入品檢人員員工工號");
    }

    if (!incomingStorageCode) {
      return rejectValidation("請選擇入庫儲位");
    }

    if (isRollMaterial && !(standardCoreDia != null && standardCoreDia > 0)) {
      return rejectValidation("卷料完成品檢前必須填寫標準內管芯外徑");
    }

    // 卷料分組僅依原廠批號檢核；片料以可信群組身分隔離。
    const uniqueKeys = new Set<string>();
    for (let idx = 0; idx < sheetLots.length; idx++) {
      const lot = sheetLots[idx];
      const cleanLotNo = (lot.supplierLotNo || "").trim().toUpperCase();
      const uniqueKey = isRollMaterial ? cleanLotNo : lot.id;
      
      if (uniqueKeys.has(uniqueKey)) {
        const errorMsg = isRollMaterial
          ? `【第一步防呆】存在重複的原廠批號「${cleanLotNo || "空白"}」！每個卷料分組必須使用唯一批號。`
          : "分組識別碼缺失或重複，請重新載入並確認分組。";
        return rejectValidation(errorMsg);
      }
      uniqueKeys.add(uniqueKey);
    }

    // 💡 自動將空白批號同步為大寫，空白不強行寫入 NO-LOT
    const tempSheetLots = sheetLots.map(l => ({
          ...l,
          supplierLotNo: (!l.supplierLotNo || l.supplierLotNo.trim() === "") ? "" : l.supplierLotNo.trim().toUpperCase()
        }));

    const hasChanges = sheetLots.some(l => l.supplierLotNo && l.supplierLotNo !== l.supplierLotNo.trim().toUpperCase());
    if (hasChanges) {
      setSheetLots(tempSheetLots);
    }

    // 剛性檢核：判定與過帳時，必須每個欄位與品檢項目都有填入值
    for (let i = 0; i < displayedRolls.length; i++) {
      const r = displayedRolls[i];
      const nameLabel = isRollMaterial ? `第 ${r.seq} 卷` : `第 ${r.seq} 包/片`;

      const appearanceVal = currentAppearanceFor(r);
      if (appearanceVal !== "Pass" && appearanceVal !== "NG") {
        return rejectValidation(`請選擇 ${nameLabel} 的「表面外觀」`);
      }
      {
        // 每個抽樣實測數據都不可為空且必須大於 0

        // 1. 實測厚度 (Roll / Sheet 皆有)
        if (
          r.measuredSampleThicknessMm === null ||
          r.measuredSampleThicknessMm === undefined ||
          r.measuredSampleThicknessMm === ""
        ) {
          return rejectValidation(`請輸入 ${nameLabel} 的「實測厚度」`);
        }
        if (positiveMeasurement(r.measuredSampleThicknessMm) == null || positiveMeasurement(r.inspectionItems?.find((itm) => itm.itemCode === "thickness")?.measuredValue) == null) {
          return rejectValidation(`${nameLabel} 的「實測厚度」必須大於 0`);
        }

        // 2. 實測寬度 (Roll / Sheet 皆有)
        const widthItem = r.inspectionItems?.find((itm) => itm.itemCode === "width");
        const widthVal = widthItem?.measuredValue;
        if (widthVal === null || widthVal === undefined || String(widthVal).trim() === "") {
          return rejectValidation(`請輸入 ${nameLabel} 的「實測寬度」`);
        }
        if (positiveMeasurement(widthVal) == null) {
          return rejectValidation(`${nameLabel} 的「實測寬度」必須大於 0`);
        }

        if (isRollMaterial) {
          // 3. 實測數量 (Roll 專屬)
          if (
            r.actualQtyAux === null ||
            r.actualQtyAux === undefined ||
            String(r.actualQtyAux).trim() === ""
          ) {
            return rejectValidation(`請輸入 ${nameLabel} 的「實測數量」`);
          }
          if (positiveMeasurement(r.actualQtyAux) == null) {
            return rejectValidation(`${nameLabel} 的「實測數量」必須大於 0`);
          }

          // 4. 內管芯外徑 (Roll 專屬)
          if (
            r.measuredCoreDiaMm === null ||
            r.measuredCoreDiaMm === undefined ||
            r.measuredCoreDiaMm === ""
          ) {
            return rejectValidation(`請輸入 ${nameLabel} 的「內管芯外徑」`);
          }
          if (positiveMeasurement(r.measuredCoreDiaMm) == null) {
            return rejectValidation(`${nameLabel} 的「內管芯外徑」必須大於 0`);
          }

          // 5. 實測外徑 (Roll 專屬)
          if (
            r.measuredOuterDiaMm === null ||
            r.measuredOuterDiaMm === undefined ||
            r.measuredOuterDiaMm === ""
          ) {
            return rejectValidation(`請輸入 ${nameLabel} 的「實測外徑」`);
          }
          if (positiveMeasurement(r.measuredOuterDiaMm) == null) {
            return rejectValidation(`${nameLabel} 的「實測外徑」必須大於 0`);
          }
          if (Number(r.measuredOuterDiaMm) <= Number(r.measuredCoreDiaMm)) {
            return rejectValidation(`第 ${r.seq} 卷的實測外徑必須大於內管芯外徑`);
          }
        } else {
          // 6. 實測長度 (Sheet 專屬)
          const lengthItem = r.inspectionItems?.find((itm) => itm.itemCode === "length");
          const lengthVal = lengthItem?.measuredValue;
          if (lengthVal === null || lengthVal === undefined || String(lengthVal).trim() === "") {
            return rejectValidation(`請輸入 ${nameLabel} 的「實測長度」`);
          }
          if (positiveMeasurement(lengthVal) == null) {
            return rejectValidation(`${nameLabel} 的「實測長度」必須大於 0`);
          }
        }
      }

      // 檢核仍需輸入的實測細項；判定統一由樣品層級處理。
      for (let j = 0; j < r.inspectionItems.length; j++) {
        const item = r.inspectionItems[j];
        if (item.itemCode === "appearance_desc") continue;

        const measuredVal = item.itemCode === "appearance" ? appearanceVal : item.measuredValue;
        if (measuredVal == null || String(measuredVal).trim() === "") {
          return rejectValidation(`請填寫 ${nameLabel} 檢驗項目【${item.itemName || item.itemCode}】的「實測值」`);
        }
        if (["thickness", "width", "length", "core_dia"].includes(item.itemCode) && positiveMeasurement(measuredVal) == null) {
          return rejectValidation(`${nameLabel} 的「${item.itemName || item.itemCode}」必須為有效數字且大於 0`);
        }
      }
      if (r.isOk !== true && r.isOk !== false) {
        return rejectValidation(`請為 ${nameLabel} 樣品選擇合格或異常判定`);
      }
      if (r.isOk === false && !String(r.defectReason || "").trim()) {
        return rejectValidation(`請輸入 ${nameLabel} 的「異常原因」`);
      }
    }

    // 1. 檢核 sheetLots 中的每一組批號 (使用已更正之 tempSheetLots)
    for (let k = 0; k < tempSheetLots.length; k++) {
      const lot = tempSheetLots[k];
      if (lot.qty === null || lot.qty === undefined || lot.qty <= 0) {
        return rejectValidation(`請輸入第 ${k + 1} 組原廠批號的到貨${isRollMaterial ? "卷" : "數量"}，且必須大於 0！`);
      }
    }

    // 2. 檢核總量是否配平
    const totalAllocated = tempSheetLots.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
    if (totalAllocated !== (detail?.rollCount ?? 0)) {
      return rejectValidation(`${isRollMaterial ? "卷料" : "片料"}入庫數量分配不平衡！進貨總量: ${(detail?.rollCount ?? 0).toLocaleString()} ${isRollMaterial ? "卷" : "PCS"}，目前分配總量: ${totalAllocated.toLocaleString()} ${isRollMaterial ? "卷" : "PCS"}`);
    }

    return true;
  };

  const handleEscalate = () => {
    if (guardDisposition("escalate")) return;
    escalateMutation.mutate(undefined, {
      onSuccess: () => setIsDecisionModalOpen(false),
    });
  };

  const handleSubmit = () => {
    if (!detail) return;
    const action = overallResult === "Concession" ? "concession" : "complete";
    if (guardDisposition(action)) return;
    if (!validateRevisionAndReasons()) return;
    if (!resolveSampleGroups(rolls, sheetLots)) return;
    if (!validateIqcFields()) {
      return;
    }

    const tempSheetLots = sheetLots.map(l => ({
          ...l,
          supplierLotNo: (!l.supplierLotNo || l.supplierLotNo.trim() === "") ? "" : l.supplierLotNo.trim().toUpperCase()
        }));

    if (detail.inspectionType === "Production") {
      const good = productionGoodQuantity === null ? null : parseProductionQuantity(productionGoodQuantity, detail.productionQuantityUnit), defect = productionDefectQuantity === null ? null : parseProductionQuantity(productionDefectQuantity, detail.productionQuantityUnit), total = detail.productionTotalQuantity;
      if (good == null || defect == null || total == null || !Number.isFinite(good) || !Number.isFinite(defect) || good < 0 || defect < 0 || (detail.productionQuantityUnit === "PCS" && (!Number.isInteger(good) || !Number.isInteger(defect))) || Math.abs(good + defect - total) > 1e-9 || (overallResult === "AllPass" && (good !== total || defect !== 0)) || (overallResult === "Reject" && (good !== 0 || defect !== total)) || (overallResult === "Partial" && (good <= 0 || defect <= 0)) || overallResult === "Concession") {
        message.warning("請確認良品及不良數量與來源總量及判定結果一致。");
        return;
      }
    }
    const hasNg = displayedRolls.some((r) => r.isOk === false);
    if (hasNg && overallResult === "AllPass") {
      message.warning(
        "明細中存有不合格項目，依「任一不良即整批退貨」規定，判定結果不可為 AllPass (全部通過)！請選擇全部退回 (Reject) 或申請特採 (Concession)。",
      );
      return;
    }

    if (!hasNg && overallResult === "Concession") {
      message.warning(
        "明細中無不合格項目，不可申請特採！請選擇 AllPass (全部通過)。",
      );
      return;
    }

    // 💡 片材與捲材資料平衡處理
    const balancedRolls = isRollMaterial
      ? displayedRolls.map(r => ({
          ...r,
          supplierLotNo: (r.supplierLotNo || "").trim().toUpperCase() // 使用品檢員在行內輸入的原廠批號
        }))
      : allocateSheetGroupQuantities(displayedRolls, tempSheetLots);

    const executeSubmit = (finalRolls: IqcSampleRow[], finalLots: IqcLotGroupRow[]) => {
      if (guardDisposition(action)) return;
      const resolved = resolveSampleGroups(finalRolls, finalLots);
      if (!resolved) return;
      const groupsPayload = finalLots.map((lot, idx) => {
        const cleanLotNo = (lot.supplierLotNo || "").trim().toUpperCase();
        const lotRolls = resolved.filter((r) => r._groupId === lot.id);

        return {
          groupSeq: idx + 1,
          supplierLotNo: cleanLotNo,
          allocatedQty: Number(lot.qty) || 0,
          sampleQty: Number(lot.sampleQty) || 0,
          samples: lotRolls.map((r, rIdx: number) => serializeSample(r, {
            seq: rIdx + 1,
            sampleNo: r.sampleNo || String(rIdx + 1).padStart(2, "0"),
            rollNo: r.rollNo || `S-${String(rIdx + 1).padStart(2, "0")}`,
            supplierLotNo: cleanLotNo,
          }))
        };
      });

      // 組裝過帳 Payloads
      const payload = {
        expectedRevision: detail.revision,
        overallResult,
        inspectorId: inspectorId.toUpperCase(),
        responsibleParty:
          overallResult !== "AllPass"
            ? responsibleParty || detail?.supplierCode
            : undefined,
        notes,
        incomingStorageCode: incomingStorageCode || undefined,
        sampleSize: sampleCount, // 💡 同步將計算出的抽樣數回寫至資料庫
        standardCoreDiaMm: isRollMaterial ? (standardCoreDia ?? null) : null,
        measuredCoreDiaMm: null,
        ...(detail.inspectionType === "Production" ? { productionGoodQuantity: productionGoodQuantity === null ? null : parseProductionQuantity(productionGoodQuantity, detail.productionQuantityUnit), productionDefectQuantity: productionDefectQuantity === null ? null : parseProductionQuantity(productionDefectQuantity, detail.productionQuantityUnit) } : { standardLength: standardLength || undefined }),
        rolls: finalRolls.map((r) => serializeSample(r)),
        groups: groupsPayload, // 💡 補上品質過帳分群列表
      } as CompleteIqcPayload;

      completeMutation.mutate(payload);
    };

    // 剛性檢核：若為特採 Concession，但未達 100% 全檢，彈出二次確認，不硬性封死
    if (
      isRollMaterial &&
      overallResult === "Concession" &&
      displayedRolls.length < (detail.rollCount ?? 0)
    ) {
      modal.confirm({
        title: "品質特採安全提示",
        content: "依標準流程，若有不良品欲申請特採，建議先對剩下未檢驗的卷料執行 100% 全檢。是否確認直接以目前的抽樣量提交特採會簽申請？",
        okText: "確認直接提交特採",
        cancelText: "取消並返回全檢",
        onOk: () => {
          executeSubmit(balancedRolls, tempSheetLots);
        }
      });
      return;
    }

    // 常規提交
    executeSubmit(balancedRolls, tempSheetLots);
  };

  // 5. 數據與看板計算
  const inspectedRolls = displayedRolls;

  const totalInspected = inspectedRolls.filter(
    (r) => r.isOk !== null && r.isOk !== undefined,
  ).length;
  const okCount = inspectedRolls.filter((r) => r.isOk === true).length;
  const ngCount = inspectedRolls.filter((r) => r.isOk === false).length;

  // ==========================================
  // 💡 批號分配表格欄位 Memo 緩存 (防止 inline columns 重新建立導致輸入框 Focus 遺失)
  // ==========================================
  const sheetLotsColumns = useMemo(
    () =>
      buildIqcGroupColumns({
        isRollMaterial,
        isReadOnly,
        sheetLots,
        rolls,
        editingLotRollsRef: editingLotRolls,
        setSheetLots,
        setRolls,
        setSampleSize,
        createRollSamples,
        notifyWarning: (content) => message.warning(content),
        confirmDeleteLot: (onConfirm) => {
          modal.confirm({
            title: "確定要刪除此原廠批號嗎？",
            content: "此操作會移除本組尚未填寫的新樣品。",
            onOk: onConfirm,
          });
        },
      }),
    [isRollMaterial, isReadOnly, sheetLots, rolls, createRollSamples, message, modal],
  );

  const columns = useMemo(
    () =>
      buildIqcSampleColumns({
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
      }),
    [
      isReadOnly,
      isCompletedAndPosted,
      isRollMaterial,
      detail,
      sheetLots,
      rolls,
      standardCoreDia,
      standardLength,
      handleMeasuredItemValueChange,
      handleStatusChange,
      handlePrintSingleLabelPdf,
    ],
  );

  const totalLength = useMemo(() => {
    if (!detail) return 0;
    if (isRollMaterial && detail.inspectionType === "Production") return null;
    return isRollMaterial
      ? (detail.rollCount || 0) * (detail.standardLength || 0)
      : (detail.rollCount || 0);
  }, [detail, isRollMaterial]);

  const totalAllocatedPcs = useMemo(() => {
    if (isRollMaterial) return 0;
    return sheetLots.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  }, [isRollMaterial, sheetLots]);

  const isSheetTotalMismatched = !isRollMaterial && totalAllocatedPcs !== (detail?.rollCount ?? 0);

  const fields = getIqcFormFields({
    isRollMaterial,
    isReadOnly,
    setRolls,
    detail,
    inspectorId,
    setInspectorId,
    standardCoreDia,
    setStandardCoreDia,
    incomingStorageCode,
    setIncomingStorageCode,
    totalLength
  });

  const defaultValues = useMemo(() => ({
    iqcRecordId: detail?.iqcRecordId,
    sourceDocNumber: detail?.sourceDocNumber,
    supplierLotNo: detail?.rolls?.[0]?.supplierLotNo || "",
    supplierCode: detail?.supplierCode,
    materialCode: detail?.materialCode,
    materialName: detail?.materialName,
    rollCount: detail?.rollCount,
    inspectorId: inspectorId,
    materialForm: detail?.materialForm,
    standardThickness: detail?.standardThickness ?? null,
    standardWidth: detail?.standardWidth,
    standardLength: detail?.standardLength,
    poLineNumber: detail?.poLineNumber,
    incomingStorageCode: incomingStorageCode,
    standardCoreDiaMm: isRollMaterial ? standardCoreDia : null,
    measuredCoreDiaMm: null,
  }), [detail, inspectorId, incomingStorageCode, standardCoreDia, isRollMaterial, headerSupplierLot]);

  return (
    <Drawer
      title={
        <div className="flex justify-between items-center w-full pr-8">
          <span>
            {isReadOnly ? "品質檢驗記錄單備查" : "IQC 抽樣進料檢驗錄入"}
          </span>
          {detail?.inspectionStatus && (
            <Tag
              color={
                detail.inspectionStatus === "AllPass"
                  ? "success"
                  : detail.inspectionStatus === "ConcessionApproved"
                    ? "cyan"
                    : detail.inspectionStatus === "ConcessionPending"
                      ? "gold"
                      : detail.inspectionStatus === "Reject"
                        ? "error"
                        : "warning"
              }
            >
              目前狀態：
              {detail.inspectionStatus === "AllPass"
                ? "全部通過已入庫"
                : detail.inspectionStatus === "ConcessionApproved"
                  ? "特採核准全數入庫"
                  : detail.inspectionStatus === "ConcessionPending"
                    ? "特採會簽審核中"
                    : detail.inspectionStatus === "Reject"
                      ? "全部拒收退回"
                      : "待檢驗"}
            </Tag>
          )}
        </div>
      }
      size="85%"
      onClose={handleClose}
      open={open}
      destroyOnClose
      maskClosable={isReadOnly} // 💡 UX規範：編輯或錄入狀態下禁止點擊背景關閉（防數據遺失），唯讀/備查模式下允許點擊背景自動關閉
      styles={{
        body: {
          padding: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        },
      }}
      footer={
        <div className="flex justify-between items-center p-2 bg-[var(--ant-color-bg-container)]">
          <div>
            {iqcRecordId && !isEditing && (
              <Space>
                <Button
                  type="dashed"
                  size="large"
                  loading={isDownloading}
                  className="border-blue-500 text-blue-600 rounded-md hover:bg-blue-50/20"
                  onClick={handlePrintPdf}
                >
                  下載品檢報告 (PDF)
                </Button>
                {detail?.inspectionStatus &&
                  ["AllPass", "ConcessionApproved", "Partial"].includes(
                    detail.inspectionStatus,
                  ) && (
                    <Button
                      type="dashed"
                      size="large"
                      loading={isDownloading}
                      className="border-purple-500 text-purple-600 rounded-md hover:bg-purple-50/20"
                      onClick={handlePrintLabelsPdf}
                      icon={<PrinterOutlined />}
                    >
                      列印合格標籤 (PDF)
                    </Button>
                  )}
                {(overallResult === "Concession" ||
                  detail?.inspectionStatus?.startsWith("Concession")) && (
                  <Button
                    type="dashed"
                    size="large"
                    loading={isDownloading}
                    className="border-amber-500 text-amber-600 rounded-md hover:bg-amber-50/20"
                    onClick={handlePrintConcessionPdf}
                    icon={<FilePdfOutlined />}
                  >
                    列印特採申請單 (PDF)
                  </Button>
                )}
              </Space>
            )}
          </div>
          <div className="flex gap-3">
            {/* 💡 返回列表：僅在非編輯模式下顯示 */}
            {!isEditing && (
              <Button onClick={handleClose} size="large" className="rounded-md">
                返回列表
              </Button>
            )}

            {/* 💡 恢復為待檢驗狀態：僅在非編輯模式且未結案時顯示 */}
            {!isReadOnlyPermanent && !isEditing && (
              <Button
                onClick={handleResetToPending}
                size="large"
                className="rounded-md border-slate-300"
              >
                恢復為待檢驗狀態
              </Button>
            )}


          </div>
        </div>
      }
    >
      <Spin spinning={isLoading}>
        {isProductionDispositionPaused() && <Alert type="warning" showIcon title="Production 過帳目前暫停" description="後端尚未開放生產檢驗過帳；草稿欄位是否保存須重新讀回確認。" />}
        {detail?.inspectionType === "Production" && <Card title="製令檢驗規格快照" size="small">
          {detail.semiFinishedInspectionSpec ? <Table bordered size="small" pagination={false} scroll={{ x: "max-content" }} rowKey="itemCode" dataSource={detail.semiFinishedInspectionSpec.items} columns={[
            { title: "檢驗項目", dataIndex: "itemName" },
            { title: "規格", dataIndex: "specification" },
            { title: "標準值", dataIndex: "standardValue", render: (v: number | null) => v ?? "未設定" },
            { title: "容差", dataIndex: "tolerance", render: (v: number | null) => v ?? "未設定" },
            { title: "單位", dataIndex: "unit", render: (v: string | null) => v ?? "—" },
          ]} /> : <Text type="secondary">未提供製令檢驗規格快照</Text>}
        </Card>}
        {detail?.inspectionType === "Production" && <Card title="生產整批數量" size="small">
          <Space wrap>
            <span>來源總量：{detail.productionTotalQuantity ?? "未提供"} {detail.productionQuantityUnit ?? ""}</span>
            <label>良品數量 <InputNumber stringMode aria-label="良品數量" value={productionGoodQuantity} disabled={isReadOnly} onChange={setProductionGoodQuantity} /></label>
            <label>不良數量 <InputNumber stringMode aria-label="不良數量" value={productionDefectQuantity} disabled={isReadOnly} onChange={setProductionDefectQuantity} /></label>
          </Space>
        </Card>}
        <ActionBar
          createdBy={detail?.createdBy ?? undefined}
          createdAt={detail?.createdAt ?? undefined}
          updatedBy={detail?.updatedBy ?? undefined}
          updatedAt={detail?.updatedAt ?? undefined}
          actions={getActionBarActions()}
        />
        {detail && (
          <div
            className="p-4 overflow-y-auto flex-1 bg-[var(--ant-color-bg-container)]"
            style={{ height: "calc(100vh - 180px)" }}
          >
            <div className="space-y-4">
              {/* 上半部：基本資料單頭 */}
              <Card
                variant="borderless"
                className="bg-[var(--ant-color-bg-container)] border border-[var(--ant-color-border-secondary)] rounded-lg shadow-sm"
              >
                <DynamicForm
                  formId="iqcBasicForm"
                  fields={fields}
                  defaultValues={defaultValues}
                  isViewMode={isReadOnly}
                  isUpdateMode={!isReadOnly}
                  hideDefaultFooter={true}
                  onValuesChange={(values: Record<string, unknown>) => {
                    if (detail.inspectionType !== "Production" && typeof values.standardLength === "number" && values.standardLength !== standardLength) {
                      setStandardLength(values.standardLength);
                    }
                  }}
                  onSubmit={() => {
                    // 💡 只有當表單驗證完全與實物明細欄位剛性驗證通過後，才開啟品質判定與過帳彈窗
                    if (validateIqcFields()) {
                      setIsDecisionModalOpen(true);
                    }
                  }}
                />
              </Card>

              {/* [IQC-04] 第一步 到貨原廠批號與入庫數量分配 */}
              {true && (
                <Card
                  title={
                    <div className="flex items-center space-x-2">
                      <Tag color="blue" className="rounded-full font-bold">第一步</Tag>
                      <span className="text-sm font-bold">到貨原廠批號與入庫數量分配</span>
                    </div>
                  }
                  extra={
                    <Space size="middle">
                      <span className="text-xs text-slate-500">
                        進貨總量：<strong className="font-mono text-[var(--ant-color-text)]">{(detail?.rollCount ?? 0).toLocaleString()} {isRollMaterial ? "卷" : "PCS"}</strong>
                      </span>
                      {!isReadOnly && (
                        <Button
                          type="primary"
                          size="small"
                          icon={<PlusOutlined />}
                          onClick={() => {
                            const totalAllocated = sheetLots.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
                            const remaining = Math.max(0, (detail?.rollCount ?? 0) - totalAllocated);
                            const groupId = `lot-${crypto.randomUUID()}`;
                            createRollSamples(groupId, 1);
                            setSheetLots(prev => {
                              const nextLots = [
                                ...prev,
                                { 
                                  id: groupId,
                                  supplierLotNo: "", 
                                  qty: remaining,
                                  sampleQty: 1
                                }
                              ];
                              const totalSampleCount = nextLots.reduce((sum, l) => sum + (l.sampleQty || 0), 0);
                              setSampleSize(totalSampleCount);
                              return nextLots;
                            });
                          }}
                        >
                          新增批號
                        </Button>
                      )}
                    </Space>
                  }
                  variant="borderless"
                  className="bg-[var(--ant-color-bg-container)] border border-[var(--ant-color-border-secondary)] rounded-lg shadow-sm mb-4"
                  size="small"
                >
                  {/* 批號表格 */}
                  <Table
                    dataSource={sheetLots}
                    rowKey="id"
                    pagination={false}
                    size="small"
                    columns={sheetLotsColumns}
                  />
                </Card>
              )}

              {/* 下半部：品質檢驗抽樣與實測量表 (24 滿欄顯示，提供最寬敞流暢的輸入視界) */}
              <Card
                variant="borderless"
                className="bg-[var(--ant-color-bg-container)] border border-[var(--ant-color-border-secondary)] rounded-lg shadow-sm"
              >
                <div className="mb-3 flex justify-between items-center bg-[var(--ant-color-bg-layout)] px-3 py-2 rounded border border-[var(--ant-color-border-secondary)]">
                  <Space size="middle">
                    <Text strong className="text-sm">
                      品質檢驗抽樣與實測量表
                    </Text>
                    <Divider vertical className="border-slate-300" />
                    <Text type="secondary" className="text-xs font-bold text-blue-500 bg-blue-500/10 dark:bg-blue-950/40 px-2 py-0.5 rounded border border-blue-200/50 dark:border-blue-800/50">
                      抽檢數量: {sampleCount} {unitLabel}
                    </Text>
                  </Space>

                  <Space size="middle" className="text-xs">

                    <Badge
                      status="default"
                      text={isRollMaterial ? `總數: ${detail.rollCount} 卷` : `進貨總片數: ${detail.rollCount?.toLocaleString()} PCS`}
                    />
                    {isRollMaterial && (
                      <Badge
                        status="processing"
                        text={`抽檢: ${totalInspected} 卷`}
                      />
                    )}
                    <Badge status="success" text={`合格: ${isRollMaterial ? `${okCount} 卷` : `${okCount} 組`}`} />
                    <Badge status="error" text={`異常: ${isRollMaterial ? `${ngCount} 卷` : `${ngCount} 組`}`} />
                  </Space>
                </div>

                {isSheetTotalMismatched && !isReadOnly && (
                  <Alert
                    title={
                      <span className="font-bold">
                        ⚠️ 片料入庫數量分配不平衡！進貨總量: <span className="underline">{(detail?.rollCount ?? 0).toLocaleString()} PCS</span>，目前分配加總: <span className="underline text-orange-500 font-mono">{totalAllocatedPcs.toLocaleString()} PCS</span>，尚差 <span className="font-mono text-red-500 font-bold">{Math.abs((detail?.rollCount ?? 0) - totalAllocatedPcs).toLocaleString()} PCS</span>。請調整各組數量以符合帳實一致原則。
                      </span>
                    }
                    type="warning"
                    showIcon
                    className="mb-3 border-amber-300 bg-amber-50 dark:bg-amber-950/20 text-xs"
                  />
                )}

                <Table
                  dataSource={displayedRolls}
                  columns={columns}
                  rowKey="rollNo"
                  pagination={false}
                  size="small"
                  scroll={{ y: "calc(100vh - 530px)" }}
                  className="border border-[var(--ant-color-border-secondary)] rounded-md overflow-hidden"
                  rowClassName={(record) =>
                    record.isOk === false
                      ? "bg-red-500/10 dark:bg-red-950/20 text-red-500"
                      : ""
                  }
                />
              </Card>

              <IqcDispositionModals
                detail={detail}
                isRollMaterial={isRollMaterial}
                ngCount={ngCount}
                overallResult={overallResult}
                setOverallResult={setOverallResult}
                responsibleParty={responsibleParty}
                setResponsibleParty={setResponsibleParty}
                notes={notes}
                setNotes={setNotes}
                isDecisionModalOpen={isDecisionModalOpen}
                onCloseDecisionModal={() => setIsDecisionModalOpen(false)}
                isReviewModalOpen={isReviewModalOpen}
                onCloseReviewModal={() => setIsReviewModalOpen(false)}
                getDispositionBlockReason={getDispositionBlockReason}
                onEscalate={handleEscalate}
                onSubmitDecision={handleSubmit}
                escalatePending={escalateMutation.isPending}
                completePending={completeMutation.isPending}
                isDownloading={isDownloading}
                onPrintConcessionPdf={handlePrintConcessionPdf}
                approvePending={approveConcessionMutation.isPending}
                rejectPending={rejectConcessionMutation.isPending}
                onApproveConcession={(reviewNotes) => approveConcessionMutation.mutate(reviewNotes)}
                onRejectConcession={(reviewNotes) => rejectConcessionMutation.mutate(reviewNotes)}
              />
            </div>
          </div>
        )}
      </Spin>
    </Drawer>
  );
}
