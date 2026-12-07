import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from './generated/client.gen';
import { getMaterialTransfers, type ApiResponse, type MaterialTransferDto, type PagedResult } from './materialTransfers';

const originalConfig = client.getConfig();
afterEach(() => { client.setConfig(originalConfig); });

describe('原料轉料單清單伺服器分頁', () => {
  it('原樣傳回第 2 頁資料與後端分頁統計，不再於前端重篩或切片', async () => {
    const body: ApiResponse<PagedResult<MaterialTransferDto>> = {
      success: true,
      data: {
        pageNumber: 2, pageSize: 1, totalRecords: 7, totalPages: 7,
        data: [{ documentNumber: 'MT-002', documentDate: '2026-12-01', documentType: 'MT', status: 'Unconfirmed', items: [] }],
      },
    };
    const adapter = vi.fn(async (config) => ({ data: body, status: 200, statusText: 'OK', headers: {}, config }));
    client.setConfig({ adapter, baseURL: '' });

    const result = await getMaterialTransfers({ pageNumber: 2, pageSize: 1, SourceMaterialCode: '3M-8015', TargetMaterialCode: '3m-8015' });

    expect(result).toEqual(body);
    expect(result.data).toMatchObject({ pageNumber: 2, pageSize: 1, totalRecords: 7, totalPages: 7 });
    expect(result.data.data.map((item) => item.documentNumber)).toEqual(['MT-002']);
    expect(adapter).toHaveBeenCalledTimes(1);
    expect(adapter.mock.calls[0][0].url).toContain('pageNumber=2');
    expect(adapter.mock.calls[0][0].url).toContain('SourceMaterialCode=3M-8015');
    expect(adapter.mock.calls[0][0].url).toContain('TargetMaterialCode=3m-8015');
  });
});
