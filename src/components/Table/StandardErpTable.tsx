import { useEffect, useRef } from 'react';
import Table from './ErpTable';
import type { TableProps } from 'antd';

export interface StandardErpTableProps<RecordType> extends Omit<TableProps<RecordType>, 'columns'> {
  columns: any[];
  selectedRowId?: string | number | null; // 當前 Drawer 展開檢視的 record ID/Code
  selectedRowKey?: string;                // 用於比對的 key 欄位（預設為 'id'，若為廠商客戶則是 'code'）
  deletingRowId?: string | number | null; // 正在進行刪除的行，用以觸發刪除動畫高亮
}

/**
 * ERP 專用的統一表格元件。
 * 內建 border、標準自適應高度、分頁顯示、檢視選取高亮與刪除高亮。
 */
export default function StandardErpTable<RecordType extends object>({
  columns,
  selectedRowId,
  selectedRowKey = 'id',
  deletingRowId,
  rowClassName,
  ...restProps
}: StandardErpTableProps<RecordType>) {
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const scroller = rootRef.current?.querySelector<HTMLElement>('.ant-table-content, .ant-table-body');
    if (!scroller) return;
    scroller.tabIndex = 0;
    scroller.setAttribute('role', 'region');
    scroller.setAttribute('aria-label', '表格內容；使用左右方向鍵水平捲動');
  }, [columns, restProps.dataSource]);

  const unifiedPagination = restProps.pagination !== false && restProps.pagination !== undefined ? {
    current: restProps.pagination?.current,
    pageSize: restProps.pagination?.pageSize,
    total: restProps.pagination?.total,
    showSizeChanger: true,
    showTotal: (total: number) => `共 ${total} 筆資料`,
    ...restProps.pagination
  } : false;

  return (
    <div ref={rootRef} className="standard-erp-table-root" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* 注入 ERP Table 捲軸與選取高亮的 CSS 設定，避免因外部 flex 排版而高度塌陷 */}
      <Table<RecordType>
        className="standard-erp-table"
        bordered
        tableLayout="fixed"
        scroll={{ x: 'max-content', ...restProps.scroll }}
        rowClassName={(record, index) => {
          const r = record as any;
          // 根據 selectedRowKey 或常見 ERP 主鍵欄位名稱，識別當前 record ID
          const recordId = r[selectedRowKey] || r.id || r.code || r.documentNumber || r.moldCode;
          let cls = '';
          
          if (selectedRowId !== undefined && selectedRowId !== null && String(recordId) === String(selectedRowId)) {
            cls += 'selected-table-row ';
          }
          if (deletingRowId !== undefined && deletingRowId !== null && String(recordId) === String(deletingRowId)) {
            cls += 'deleting-row-highlight ';
          }
          
          if (rowClassName) {
            cls += (typeof rowClassName === 'function' ? rowClassName(record, index, 0) : rowClassName) + ' ';
          }
          
          return cls.trim();
        }}
        columns={columns}
        {...restProps}
        pagination={unifiedPagination}
      />
    </div>
  );
}
