// @ts-nocheck
import PageCard from '@/components/common/PageCard';
import { getApiMutationErrorMessage, getMaterialDeleteNotice } from "@/utils/apiErrorDisplay";
import { useParams, useNavigate } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import { Spin, Button, Modal, Space, Divider, Drawer, App } from 'antd';
import { SearchOutlined, PlusOutlined, EditOutlined, ClearOutlined, SaveOutlined, CalculatorOutlined } from '@ant-design/icons';
import { TableActions } from '@/utils/tableActions';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  getApiV1Material, 
  getApiV1MaterialByCode,
  postApiV1Material,
  putApiV1MaterialByCode,
  deleteApiV1MaterialByCode
} from '@/api/generated/sdk.gen';

import { useMaterialQueryStore } from '@/stores/purchaseStore';
import { useAuthStore } from '@/stores/useAuthStore';
import { DynamicForm } from '@/components/Form/DynamicForm';
import { DrawerTitle } from '@/components/Form/DrawerTitle';
import DynamicSearchForm from '@/components/Form/DynamicSearchForm';
import { useErpListQuery } from '@/hooks/useErpListQuery';
import ActiveQueryAndSortTags from '@/components/Table/ActiveQueryAndSortTags';
import StandardErpTable from '@/components/Table/StandardErpTable';
import { mainFormConfig, mainTableColumns, materialSearchFormConfig } from './MaterialConfig';
import { buildTableColumns, formatSorterToRules, buildStandardActionColumn } from '@/utils/tableUtils';
import { MasterDetailTabs } from '@/components/Form/MasterDetailTabs';
import ProductBom from '../products/Tabs/ProductBom';
import { ANIMATION_DELAY_MS, DRAWER_WIDTH_MAIN, MODAL_BODY_MAX_HEIGHT, MODAL_WIDTH_SEARCH } from '@/constants';
import { TABLE_ACTION_ICON_SIZE } from '@/constants/ui';
import { ActionBar } from '@/components/common/ActionBar';
import { logger } from '@/utils/logger';
import { recalculateAllMaterialEstimatedCosts, recalculateMaterialEstimatedCost, getEstimatedCostRecalculationMessage } from './materialEstimatedCost';
import { MaterialEstimatedCostRecalculationAction } from './MaterialEstimatedCostRecalculationAction';

export default function MaterialList() {
  const { modal, message } = App.useApp();
  const queryClient = useQueryClient();
  const { viewId } = useParams<{ viewId: string }>();
  const navigate = useNavigate();
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const { params, setParams, resetParams } = useMaterialQueryStore();
  const { hasPermission, user } = useAuthStore();
  const [isCreateDrawerOpen, setIsCreateDrawerOpen] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const focusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isBomEditing, setIsBomEditing] = useState(false);

  const isAdminOrFinance = user?.roles?.includes('Admin') || user?.roles?.includes('Finance') || user?.userName === 'admin';

  useEffect(() => {
    setIsUnlocked(false);
  }, [viewId, isCreateDrawerOpen]);

  const handleUnlock = () => {
    modal.confirm({
      title: '⚠️ 財務一致性警告',
      content: (
        <div>
          <p>本原物料在系統中已有實際的進貨過帳紀錄。手動強制調整「最後進貨成本」將導致其與實際交易明細產生財務落差。</p>
          <strong style={{ color: '#ff4d4f' }}>您確定要強制手動調整嗎？</strong>
        </div>
      ),
      okText: '確定解鎖',
      cancelText: '取消',
      centered: true,
      onOk: () => {
        setIsUnlocked(true);
        message.success('已解除欄位鎖定，現在可以手動編輯最後進貨成本');
      }
    });
  };

  const listQuery = useErpListQuery({
    params,
    setParams,
    searchConfig: materialSearchFormConfig(),
    tableColumns: mainTableColumns(),
  });

  const [formDefaultValues, setFormDefaultValues] = useState<any>({});
  const [isDrawerEditing, setIsDrawerEditing] = useState(false);
  const isViewMode = !isDrawerEditing && !isCreateDrawerOpen;
  const [activeTab, setActiveTab] = useState('master_info');

  useEffect(() => {
    if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
    if (isCreateDrawerOpen || isDrawerEditing) {
      focusTimerRef.current = setTimeout(() => {
        const firstInput = drawerRef.current?.querySelector('form input:not([disabled]), form textarea:not([disabled]), form span.ant-select-selection-search-input:not([disabled])') as HTMLElement | null;
        firstInput?.focus();
        focusTimerRef.current = null;
      }, ANIMATION_DELAY_MS);
    }
    return () => {
      if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    };
  }, [isCreateDrawerOpen, isDrawerEditing]);

  useEffect(() => {
    if (isDrawerEditing || isCreateDrawerOpen) {
      setActiveTab('master_info');
    }
  }, [isDrawerEditing, isCreateDrawerOpen]);

  // 單筆資料查詢 (Drawer)
  const { data: viewRes, isFetching: isFetchingView } = useQuery({
    queryKey: ['materialDetail', viewId],
    queryFn: () => getApiV1MaterialByCode({ path: { code: viewId as any } }),
    enabled: !!viewId,
  });
  const viewData = (viewRes?.data?.data || viewRes?.data) as any;

  // 當獲取到單筆資料時，更新表單內容 (為了 View Mode 能看到資料)
  useEffect(() => {
    if (viewData) {
      const formattedData = { ...viewData };
      Object.keys(formattedData).forEach(key => {
        if (key.toLowerCase().includes('date') && formattedData[key] && typeof formattedData[key] === 'string') {
          formattedData[key] = formattedData[key].substring(0, 10);
        }
      });
      setFormDefaultValues(formattedData);
    }
  }, [viewData]);

  // API 查詢
  const { data, isFetching } = useQuery({
    queryKey: ['materialList', params],
    queryFn: () =>
      getApiV1Material({
        query: params as any,
      }),
  });

  const listData = (data?.data as any)?.data?.data || (data?.data as any)?.data || [];
  const totalRecords = (data?.data as any)?.data?.totalRecords || (data?.data as any)?.totalRecords || 0;
  const currentPage = (data?.data as any)?.data?.pageNumber || params.pageNumber;
  const currentPageSize = (data?.data as any)?.data?.pageSize || params.pageSize;

  // Mutations
  const createMutation = useMutation({
    mutationFn: (values: any) => postApiV1Material({ body: values }),
    onSuccess: () => {
      message.success('新增成功');
      setIsCreateDrawerOpen(false);
      setFormDefaultValues({});
      queryClient.invalidateQueries({ queryKey: ['materialList'] });
    },
    onError: (error: any) => {
      modal.error({ centered: true, title: '錯誤提示', content: getApiMutationErrorMessage(error, '新增失敗') });
    }
  });

  const updateMutation = useMutation({
    mutationFn: ({ code, values }: { code: string | number, values: any }) => 
      putApiV1MaterialByCode({ path: { code: code as any }, body: values }),
    onSuccess: () => {
      message.success('更新成功');
      setIsDrawerEditing(false);
      setFormDefaultValues({});
      queryClient.invalidateQueries({ queryKey: ['materialList'] });
      queryClient.invalidateQueries({ queryKey: ['materialDetail'] });
    },
    onError: (error: any) => {
      modal.error({ centered: true, title: '錯誤提示', content: getApiMutationErrorMessage(error, '更新失敗') });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (code: string | number) => deleteApiV1MaterialByCode({ path: { code: code as any } }),
    onSuccess: () => {
      message.success('刪除成功');
      queryClient.invalidateQueries({ queryKey: ['materialList'] });
      queryClient.invalidateQueries({ queryKey: ['materialDetail'] });
    },
    onError: (error: any) => {
      const notice = getMaterialDeleteNotice(error);
      if (notice.isBlocked) {
        modal.warning({ centered: true, title: notice.title, content: notice.content });
      } else {
        modal.error({ centered: true, title: notice.title, content: notice.content });
      }
    }
  });

  const openViewDrawer = (record: any) => {
    setActiveTab('master_info');
    navigate(`/basic/materials/${record.code}`);
  };

  const closeViewDrawer = () => {
    setIsCreateDrawerOpen(false);
    setIsDrawerEditing(false);
    if (viewId) {
      navigate('/basic/materials');
    }
  };

  const handleCancel = () => {
    if (isDrawerEditing) {
      setIsDrawerEditing(false);
      if (viewData) {
        const formattedData = { ...viewData };
        Object.keys(formattedData).forEach(key => {
          if (key.toLowerCase().includes('date') && formattedData[key] && typeof formattedData[key] === 'string') {
            formattedData[key] = formattedData[key].substring(0, 10);
          }
        });
        setFormDefaultValues(formattedData);
      }
    } else if (isCreateDrawerOpen) {
      closeViewDrawer();
    }
  };

  const openCreateDrawer = () => {
    setActiveTab('master_info');
    setFormDefaultValues({ 
      isActive: true, 
      materialType: 'RAW',
      materialForm: 'R', 
      baseUOM: 'SQM', 
      auxUOM: 'M' 
    });
    setIsCreateDrawerOpen(true);
  };

  const startEditMode = () => {
    setIsDrawerEditing(true);
  };

  const handleCrudSubmit = async (values: any) => {
    if (isCreateDrawerOpen) {
      try {
        const brand = (values.brand || "").trim().toUpperCase();
        const modelNo = (values.modelNo || "").trim().toUpperCase();
        const currentForm = values.materialForm; // 'R' or 'S'

        // 呼叫 API 查詢同廠牌、型號的原料
        const res = await getApiV1Material({
          query: {
            Brand: brand,
            ModelNo: modelNo,
            pageSize: -1, // 透過 -1 取得所有符合條件的原料，避免分頁限制漏檢
          },
        });

        // 取得已存在的原料列表
        const existingItems = (res?.data as any)?.data?.data || (res?.data as any)?.data || [];

        // 嚴格比對廠牌與型號（排除模糊查詢結果）
        const conflictItem = existingItems.find((item: any) => {
          const isSameBrand = (item.brand || "").trim().toUpperCase() === brand;
          const isSameModel = (item.modelNo || "").trim().toUpperCase() === modelNo;
          return isSameBrand && isSameModel && item.materialForm !== currentForm;
        });

        if (conflictItem) {
          const existingFormText = conflictItem.materialForm === "R" ? "捲材" : "片材";
          const currentFormText = currentForm === "R" ? "捲材" : "片材";
          modal.error({
            centered: true,
            title: "防呆提示",
            content: `廠牌「${brand}」與型號「${modelNo}」在系統中已設定為「${existingFormText}」，不允許同時新增為「${currentFormText}」！`,
          });
          return;
        }
      } catch (err) {
        logger.error('material.brand-model.conflict-check.failed');
        modal.error({
          centered: true,
          title: '無法確認原料型態',
          content: '目前無法完成同廠牌與型號的防重檢查，為避免建立重複原料，請檢查網路後重新儲存。',
        });
        return;
      }

      createMutation.mutate(values);
    } else if (viewId) {
      updateMutation.mutate({ code: viewId as any, values });
    }
  };

  const recalculateMutation = useMutation({
    mutationFn: (code?: string) => code
      ? recalculateMaterialEstimatedCost(code)
      : recalculateAllMaterialEstimatedCosts(),
    onSuccess: async (response) => {
      const result = response.data?.data;
      await queryClient.invalidateQueries({ queryKey: ['materialList'] });
      await queryClient.invalidateQueries({ queryKey: ['materialDetail'] });
      if (result) message.success(getEstimatedCostRecalculationMessage(result));
      else message.success('原料估算成本重算完成，列表已更新。');
    },
    onError: (error: unknown) => message.error(getApiMutationErrorMessage(error, '原料估算成本重算失敗')),
  });

  const confirmRecalculation = (code?: string) => modal.confirm({
    title: code ? '重算此原料估算成本' : '重算全部原料估算成本',
    content: code ? `將依近 30 天已完成進貨資料重算「${code}」的估算成本。` : '將依近 30 天已完成進貨資料重算全部原料的估算成本。',
    okText: '開始重算',
    cancelText: '取消',
    onOk: () => recalculateMutation.mutateAsync(code),
  });

  const columns = buildTableColumns(
    mainTableColumns(),
    buildStandardActionColumn({
      onView: hasPermission('BasicData.Materials.View') ? openViewDrawer : undefined,
      onDelete: hasPermission('BasicData.Materials.Delete') ? (record) => deleteMutation.mutate(record.code) : undefined,
      getRecordName: (record) => record.name || record.code,
      deleteConfirmType: 'popconfirm'
    }),
    params.SortRules
  );

  return (
    <div className="p-4 pb-0 flex flex-col h-[calc(100vh-64px)]">
      <PageCard title="原料管理" extra={
          <Space separator={<Divider orientation="vertical" />}>
            <MaterialEstimatedCostRecalculationAction
              hasPermission={hasPermission}
              onClick={() => confirmRecalculation()}
              loading={recalculateMutation.isPending}
            >
              重算全部估算成本
            </MaterialEstimatedCostRecalculationAction>
            <Button
              type="default"
              icon={<SearchOutlined />}
              onClick={listQuery.openSearchModal}
              className="font-medium"
            >
              查詢
            </Button>
            {hasPermission('BasicData.Materials.Create') && (
              <Button 
                type="primary" 
                icon={<PlusOutlined />} 
                onClick={openCreateDrawer}
                className="font-medium"
              >
                新增資料
              </Button>
            )}
          </Space>
        }>
        <ActiveQueryAndSortTags {...listQuery.queryTagProps} />
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <StandardErpTable {...listQuery.getTableProps({
            columns,
            dataSource: listData,
            total: totalRecords,
            loading: isFetching,
            selectedId: viewId,
            deletingId: deletingRecordId
          })} />
        </div>
      </PageCard>

      <Modal
        title={
          <div className="font-semibold pb-3 mb-2 text-[18px] border-b border-[var(--ant-color-border-secondary)]">
            查詢條件設定
          </div>
        }
        open={listQuery.isSearchModalOpen}
        mask={{ closable: isViewMode }}
        keyboard={isViewMode}
        onCancel={() => listQuery.setIsSearchModalOpen(false)}
        footer={
          <div className="pt-4 flex justify-end gap-2 border-t border-[var(--ant-color-border-secondary)]">
            <Button icon={<ClearOutlined />} onClick={listQuery.handleClear}>
              清除條件
            </Button>
            <Button type="primary" icon={<SearchOutlined />} htmlType="submit" form="search-form">
              執行查詢
            </Button>
          </div>
        }
        width={MODAL_WIDTH_SEARCH}
        className="top-[10vh]"
        styles={{
          body: {
            maxHeight: MODAL_BODY_MAX_HEIGHT,
            overflowY: 'auto',
            padding: '24px 24px 0 24px'
          }
        }}
        closeIcon={true}
      >
        <DynamicSearchForm
          config={materialSearchFormConfig()}
          form={listQuery.searchForm}
          onSearch={listQuery.handleSearch}
        />
      </Modal>

      <Drawer
        styles={{ body: { padding: 0, overflow: 'hidden' } }}
        title={
          <DrawerTitle
            moduleName="原料管理"
            isCreate={isCreateDrawerOpen}
            isEdit={isDrawerEditing}
            record={viewData}
            displayField={(record) => `${record.code || ''} - ${record.name || ''}`.replace(/^ - | - $/g, '')}
          />
        }
        placement="right"
        size={DRAWER_WIDTH_MAIN}
        onClose={closeViewDrawer}
        open={!!viewId || isCreateDrawerOpen}
        rootClassName="material-drawer-focus-root"
        afterOpenChange={(open) => {
          if (open) drawerRef.current = document.querySelector('.material-drawer-focus-root') as HTMLDivElement | null;
          else {
            if (focusTimerRef.current) clearTimeout(focusTimerRef.current);
            focusTimerRef.current = null;
            drawerRef.current = null;
          }
        }}
        mask={{ closable: isViewMode }}
        keyboard={isViewMode}
      >
        <Spin spinning={isFetchingView && !isCreateDrawerOpen}>
          <ActionBar 
            createdBy={viewData?.createdBy}
            createdAt={viewData?.createdAt}
            updatedBy={viewData?.updatedBy}
            updatedAt={viewData?.updatedAt}
            actions={
              <Space>
                {(!isDrawerEditing && !isCreateDrawerOpen && hasPermission('BasicData.Materials.Update')) && (
                  <Button type="primary" icon={<EditOutlined style={{ fontSize: TABLE_ACTION_ICON_SIZE }} />} onClick={startEditMode}>編輯</Button>
                )}
                {viewId && !isDrawerEditing && !isCreateDrawerOpen && hasPermission('BasicData.Materials.Update') && (
                  <Button icon={<CalculatorOutlined />} loading={recalculateMutation.isPending} onClick={() => confirmRecalculation(viewId)}>重算估算成本</Button>
                )}
                {(isDrawerEditing || isCreateDrawerOpen) && (
                  <>
                    <Button 
                      type="primary" 
                      htmlType="submit"
                      form="materialForm"
                      icon={<SaveOutlined />} 
                      loading={isCreateDrawerOpen ? createMutation.isPending : updateMutation.isPending}
                    >
                      儲存
                    </Button>
                    <Button onClick={handleCancel}>取消</Button>
                  </>
                )}
              </Space>
            }
          />
          <div className="p-6">
            <MasterDetailTabs
              heightOffset={160}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              isCreateMode={isCreateDrawerOpen}
              isEditMode={isDrawerEditing}
              disableTabSwitching={isBomEditing}
              viewId={viewId}
              entityType="Material"
              showAttachments={true}
              detailTabs={
                (viewData?.materialType === 'SEMI' || viewData?.type === 'SEMI') ? [
                  {
                    key: 'bom',
                    label: 'BOM 配方',
                    children: (
                      <ProductBom
                        outputType="M"
                        outputCode={viewData?.code}
                        isViewMode={isViewMode}
                        onEditingChange={setIsBomEditing}
                      />
                    )
                  }
                ] : undefined
              }
              masterContent={
                <DynamicForm
                  formId="materialForm"
                  fields={mainFormConfig(viewData?.isCostLocked, isAdminOrFinance, isUnlocked, handleUnlock)}
                  defaultValues={formDefaultValues}
                  onSubmit={handleCrudSubmit}
                  isUpdateMode={isDrawerEditing}
                  isViewMode={!isDrawerEditing && !isCreateDrawerOpen}
                  hideDefaultFooter={true}
                />
              }
            />
          </div>
        </Spin>
      </Drawer>
    </div>
  );
}
