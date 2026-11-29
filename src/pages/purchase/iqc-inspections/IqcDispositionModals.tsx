import type { Dispatch, SetStateAction } from 'react';
import {
  Alert,
  Button,
  Col,
  Divider,
  Input,
  Modal,
  Radio,
  Row,
  Select,
  Space,
  Typography,
} from 'antd';
import {
  AuditOutlined,
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  FilePdfOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import type { IqcDetailViewModel, IqcOverallResult } from './iqcDrawerTypes';

const { Text } = Typography;

export type IqcDispositionAction = 'complete' | 'escalate' | 'concession';

export interface IqcDispositionModalsProps {
  detail: IqcDetailViewModel;
  isRollMaterial: boolean;
  ngCount: number;
  overallResult: IqcOverallResult;
  setOverallResult: Dispatch<SetStateAction<IqcOverallResult>>;
  responsibleParty: string;
  setResponsibleParty: Dispatch<SetStateAction<string>>;
  notes: string;
  setNotes: Dispatch<SetStateAction<string>>;
  isDecisionModalOpen: boolean;
  onCloseDecisionModal: () => void;
  isReviewModalOpen: boolean;
  onCloseReviewModal: () => void;
  getDispositionBlockReason: (action?: IqcDispositionAction) => string | null;
  onEscalate: () => void;
  onSubmitDecision: () => void;
  escalatePending: boolean;
  completePending: boolean;
  isDownloading: boolean;
  onPrintConcessionPdf: () => void;
  approvePending: boolean;
  rejectPending: boolean;
  onApproveConcession: (notes: string) => void;
  onRejectConcession: (notes: string) => void;
}

export function IqcDispositionModals({
  detail,
  isRollMaterial,
  ngCount,
  overallResult,
  setOverallResult,
  responsibleParty,
  setResponsibleParty,
  notes,
  setNotes,
  isDecisionModalOpen,
  onCloseDecisionModal,
  isReviewModalOpen,
  onCloseReviewModal,
  getDispositionBlockReason,
  onEscalate,
  onSubmitDecision,
  escalatePending,
  completePending,
  isDownloading,
  onPrintConcessionPdf,
  approvePending,
  rejectPending,
  onApproveConcession,
  onRejectConcession,
}: IqcDispositionModalsProps) {
  const isPendingRollConcession =
    overallResult === 'Concession' &&
    detail.inspectionStatus === 'Pending' &&
    isRollMaterial;

  const decisionOkAction: IqcDispositionAction =
    overallResult === 'Concession'
      ? isPendingRollConcession
        ? 'escalate'
        : 'concession'
      : 'complete';

  return (
    <>
      {/* 1. 最終品質判定 Dialog Modal */}
      <Modal
        title={
          <Space>
            <ExclamationCircleOutlined
              className={ngCount > 0 ? 'text-amber-500' : 'text-green-500'}
            />
            <span>最終品質判定與過帳 (QE Disposition & Post)</span>
          </Space>
        }
        open={isDecisionModalOpen}
        onCancel={onCloseDecisionModal}
        okText={
          isPendingRollConcession
            ? '確認並啟動 100% 全檢'
            : overallResult === 'Concession'
              ? '確認並提交特採申請'
              : '確認過帳'
        }
        cancelText="取消"
        okButtonProps={{
          disabled: !!getDispositionBlockReason(decisionOkAction),
        }}
        onOk={isPendingRollConcession ? onEscalate : onSubmitDecision}
        confirmLoading={isPendingRollConcession ? escalatePending : completePending}
        footer={
          isPendingRollConcession ? (
            <div className="flex justify-end gap-2">
              <Button onClick={onCloseDecisionModal}>取消</Button>
              <Button
                type="dashed"
                className="border-amber-500 text-amber-600 hover:bg-amber-50/10 font-bold"
                loading={escalatePending}
                disabled={!!getDispositionBlockReason('escalate')}
                onClick={onEscalate}
              >
                啟動 100% 全檢
              </Button>
              <Button
                type="primary"
                className="bg-blue-600 hover:bg-blue-500 text-white border-none font-bold"
                loading={completePending}
                disabled={!!getDispositionBlockReason('concession')}
                onClick={onSubmitDecision}
              >
                直接提交特採申請
              </Button>
            </div>
          ) : undefined
        }
        width={550}
        destroyOnHidden
      >
        <div className="space-y-4 py-3">
          <div>
            <Text type="secondary" className="block mb-2">
              請選擇此批品質檢驗最終判定結果：
            </Text>
            <Radio.Group
              value={overallResult}
              onChange={(e) => {
                const nextResult = e.target.value as IqcOverallResult;
                setOverallResult(nextResult);
                if (nextResult === 'Reject') {
                  setResponsibleParty(detail.supplierCode ?? '');
                }
              }}
              className="w-full flex flex-col gap-3"
            >
              <Radio.Button
                value="AllPass"
                disabled={ngCount > 0}
                className="w-full py-2 h-auto flex flex-col items-center"
              >
                <CheckCircleOutlined className="text-green-500 text-lg mb-1" />
                <Text strong className="text-green-700">
                  AllPass (全部通過)
                </Text>
                <Text type="secondary" className="text-xs">
                  整批無異常，全數建卡並正式入庫。
                </Text>
              </Radio.Button>

              {detail.inspectionType === 'Production' && (
                <Radio.Button value="Partial">
                  Partial (部分合格，部分報廢)
                </Radio.Button>
              )}

              {detail.inspectionType !== 'Production' &&
                !detail.sourceDocNumber?.startsWith('CR') && (
                  <Radio.Button
                    value="Concession"
                    disabled={ngCount === 0}
                    className="w-full py-2 h-auto flex flex-col items-center"
                  >
                    <ExclamationCircleOutlined className="text-amber-500 text-lg mb-1" />
                    <Text strong className="text-amber-700">
                      Concession (申請特採)
                    </Text>
                    <Text type="secondary" className="text-xs">
                      有瑕疵但急需/客戶允收，走會簽流程，核准後全數入庫。
                    </Text>
                  </Radio.Button>
                )}

              <Radio.Button
                value="Reject"
                className="w-full py-2 h-auto flex flex-col items-center"
              >
                <CloseCircleOutlined className="text-red-500 text-lg mb-1" />
                <Text strong className="text-red-700">
                  {detail.inspectionType === 'Production'
                    ? 'Reject (全部報廢)'
                    : 'Reject (全部退回)'}
                </Text>
                <Text type="secondary" className="text-xs">
                  {detail.inspectionType === 'Production'
                    ? '整批報廢，不建立可用庫存。'
                    : '整批拒收退回，全數不建卡入庫，採購量全額扣回。'}
                </Text>
              </Radio.Button>
            </Radio.Group>
          </div>

          {/* 當有 NG 卷判定退貨時，彈出剛性對帳與扣款警告 */}
          {detail.inspectionType !== 'Production' &&
            ngCount > 0 &&
            overallResult === 'Reject' && (
              <Alert
                type="warning"
                showIcon
                icon={<WarningOutlined className="text-amber-600 text-lg" />}
                title={
                  <Text strong className="text-amber-800">
                    採購對帳與扣款安全防護
                  </Text>
                }
                description={
                  <Text type="secondary" className="text-xs block mt-1">
                    系統偵測到此批到貨判定不合格退貨。過帳後將自動扣減採購單{' '}
                    <Text code>{detail.purchaseOrderNumber}</Text>
                    已到貨量，未交量自動釋放，財務將自動扣款，避免企業資產流失。
                  </Text>
                }
              />
            )}

          {/* 特採申請前置警示與列印指引 */}
          {overallResult === 'Concession' && (
            <Alert
              type="info"
              showIcon
              title={
                <Text strong className="text-blue-800">
                  特採過帳防護與列印說明
                </Text>
              }
              description={
                <Text type="secondary" className="text-xs block mt-1">
                  選擇特採後，系統會
                  <strong>自動帶入全部 QC 實測明細數據</strong>
                  產生「特採申請會簽單」。過帳後單據狀態將進入「特採審核中」，請於列表或本單左下方
                  <strong>列印特採申請單（PDF）</strong>
                  進行各部門主管線下會簽。
                </Text>
              }
            />
          )}

          <div>
            <Text type="secondary" className="block mb-1">
              品質異常判定責任歸屬 (若有):
            </Text>
            <Select
              className="w-full"
              value={responsibleParty}
              disabled={overallResult === 'AllPass'}
              onChange={setResponsibleParty}
              options={[
                {
                  value: detail.supplierCode,
                  label: `供應商: ${detail.supplierName}`,
                },
                { value: 'LOG-EXPRESS', label: '物流商責任' },
                { value: 'INTERNAL-OP', label: '內部責任' },
              ]}
            />
          </div>

          <div>
            <Text type="secondary" className="block mb-1">
              品檢判定說明 / NCR 處置備註:
            </Text>
            <Input.TextArea
              placeholder="請輸入判定與備註"
              value={notes}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>
        </div>
      </Modal>

      {/* 2. 主管特採會簽核定審查 Dialog Modal */}
      <Modal
        title={
          <Space>
            <AuditOutlined className="text-amber-500" />
            <span>特採會簽決策審查 (Concession Review)</span>
          </Space>
        }
        open={isReviewModalOpen}
        onCancel={onCloseReviewModal}
        footer={null}
        width={500}
        destroyOnHidden
      >
        <div className="space-y-4 py-3">
          <Alert
            type="info"
            showIcon
            title="目前此單處於【特採會簽審核中】"
            description="請點擊下方下載/列印帶入全部 QC 實測數據的紙本會簽單。完成線下跨部門會簽後，主管請在下方輸入核定意見並點擊「核准」或「拒絕」。"
          />

          <Button
            type="dashed"
            size="large"
            loading={isDownloading}
            className="w-full border-amber-500 text-amber-600 rounded-md hover:bg-amber-50/20 font-bold"
            onClick={onPrintConcessionPdf}
            icon={<FilePdfOutlined />}
          >
            下載/列印 A4 特採申請會簽單 (PDF)
          </Button>

          <Divider className="my-2" />

          <div>
            <Text type="secondary" className="block mb-1">
              跨部門主管審查與核定意見：
            </Text>
            <Input.TextArea
              placeholder="請輸入審查核定意見與備註（例如：已取得客戶限度書同意，特採放行）..."
              value={notes}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setNotes(e.target.value)}
              rows={4}
            />
          </div>

          <Row gutter={12} className="pt-2">
            <Col span={12}>
              <Button
                type="primary"
                size="large"
                className="w-full bg-green-600 hover:bg-green-500 rounded-md text-white font-bold border-none"
                loading={approvePending}
                onClick={() => onApproveConcession(notes)}
              >
                核准特採全數入庫
              </Button>
            </Col>
            <Col span={12}>
              <Button
                danger
                type="primary"
                size="large"
                className="w-full rounded-md font-bold"
                loading={rejectPending}
                onClick={() => onRejectConcession(notes)}
              >
                拒絕特採退回
              </Button>
            </Col>
          </Row>
        </div>
      </Modal>
    </>
  );
}
