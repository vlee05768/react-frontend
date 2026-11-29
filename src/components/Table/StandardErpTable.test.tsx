import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import StandardErpTable from './StandardErpTable';

beforeAll(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

describe('StandardErpTable keyboard scrolling', () => {
  it('exposes the table scroller as a named keyboard-focusable region', () => {
    render(<StandardErpTable rowKey="id" columns={[{ title: '代碼', dataIndex: 'code' }]} dataSource={[{ id: 1, code: 'A' }]} pagination={false} />);
    const region = screen.getByRole('region', { name: '表格內容；使用左右方向鍵水平捲動' });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});
