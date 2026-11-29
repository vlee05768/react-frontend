import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { App } from 'antd';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MaterialList from './MaterialList';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  getByCode: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('@/api/generated/sdk.gen', () => ({
  getApiV1Material: api.list,
  getApiV1MaterialByCode: api.getByCode,
  postApiV1Material: api.create,
  putApiV1MaterialByCode: api.update,
  deleteApiV1MaterialByCode: api.remove,
}));

const authState = vi.hoisted(() => ({
  user: { roles: ['Admin'], userName: 'admin' },
  hasPermission: () => true,
}));
vi.mock('@/stores/useAuthStore', () => ({ useAuthStore: () => authState }));

vi.mock('@/stores/purchaseStore', () => ({
  useMaterialQueryStore: () => ({
    params: { pageNumber: 1, pageSize: 20, SortRules: '' },
    setParams: vi.fn(),
    resetParams: vi.fn(),
  }),
}));

vi.mock('@/components/common/PageCard', () => ({
  default: ({ title, extra, children }: { title: ReactNode; extra?: ReactNode; children: ReactNode }) => (
    <div>
      <h1>{title}</h1>
      <div>{extra}</div>
      {children}
    </div>
  ),
}));

vi.mock('@/components/common/ActionBar', () => ({
  ActionBar: ({ actions }: { actions: ReactNode }) => <div>{actions}</div>,
}));

vi.mock('@/components/Table/ActiveQueryAndSortTags', () => ({ default: () => null }));
vi.mock('@/components/Table/StandardErpTable', () => ({ default: () => <div data-testid="material-table" /> }));
vi.mock('@/components/Form/DynamicSearchForm', () => ({ default: () => null }));
vi.mock('@/components/Form/MasterDetailTabs', () => ({
  MasterDetailTabs: ({ masterContent }: { masterContent: ReactNode }) => <div>{masterContent}</div>,
}));
vi.mock('../products/Tabs/ProductBom', () => ({ default: () => null }));
vi.mock('./MaterialConfig', () => ({
  mainFormConfig: () => [],
  mainTableColumns: () => [],
  materialSearchFormConfig: () => [],
}));

vi.mock('@/components/Form/DynamicForm', () => ({
  DynamicForm: ({ onSubmit }: { onSubmit: (values: Record<string, unknown>) => void }) => (
    <button
      type="button"
      onClick={() =>
        onSubmit({
          brand: '3M',
          modelNo: '8015',
          materialForm: 'R',
          code: '3M-8015-0.15-R',
          name: '測試捲材',
        })
      }
    >
      模擬送出新增表單
    </button>
  ),
}));

describe('MaterialList 新增原料防重檢查', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal('ResizeObserver', class {
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    api.list.mockReset();
    api.create.mockReset();
    api.list.mockImplementation((args?: { query?: { Brand?: string } }) => {
      if (args?.query?.Brand) {
        return Promise.reject(new Error('Network Error'));
      }
      return Promise.resolve({
        data: { data: { data: [], totalRecords: 0, pageNumber: 1, pageSize: 20 } },
      });
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('同型號防重查詢 API 失敗時顯示錯誤提示並阻擋呼叫 create API (fail-closed)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <MemoryRouter>
        <QueryClientProvider client={qc}>
          <App>
            <MaterialList />
          </App>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: /新增資料/ }));
    fireEvent.click(await screen.findByRole('button', { name: '模擬送出新增表單' }));

    expect((await screen.findAllByText('無法確認原料型態')).length).toBeGreaterThan(0);
    expect(
      screen.getByText('目前無法完成同廠牌與型號的防重檢查，為避免建立重複原料，請檢查網路後重新儲存。'),
    ).toBeTruthy();
    await waitFor(() => expect(api.list).toHaveBeenCalledWith({
      query: { Brand: '3M', ModelNo: '8015', pageSize: -1 },
    }));
    expect(api.create).not.toHaveBeenCalled();
  });
});
