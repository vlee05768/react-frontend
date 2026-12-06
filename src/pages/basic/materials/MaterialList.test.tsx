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
    api.list.mockResolvedValue({
      data: { data: { data: [], totalRecords: 0, pageNumber: 1, pageSize: 20 } },
    });
    api.create.mockResolvedValue({ data: { data: { code: '3M-8015-0.15-R' } } });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('新增原料時直接送出 create API，不再執行同廠牌型號型態防重查詢', async () => {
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

    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith({
        body: {
          brand: '3M',
          modelNo: '8015',
          materialForm: 'R',
          code: '3M-8015-0.15-R',
          name: '測試捲材',
        },
      }),
    );
    expect(api.list).not.toHaveBeenCalledWith({
      query: { Brand: '3M', ModelNo: '8015', pageSize: -1 },
    });
  });
});
