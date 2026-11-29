import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RouteErrorBoundary } from './index';

describe('RouteErrorBoundary', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('路由元件拋出一般錯誤時顯示載入失敗與重試／返回操作', () => {
    const reloadMock = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload: reloadMock });

    function Boom(): never {
      throw new Error('unexpected render failure');
    }

    const router = createMemoryRouter(
      [
        { path: '/prev', element: <div>上一頁</div> },
        {
          path: '/fail',
          element: <Boom />,
          errorElement: <RouteErrorBoundary />,
        },
      ],
      { initialEntries: ['/prev', '/fail'], initialIndex: 1 },
    );

    render(<RouterProvider router={router} />);

    expect(screen.getByText('頁面載入失敗')).toBeTruthy();
    expect(screen.getByText('頁面發生非預期錯誤，請重新載入或返回上一頁。')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '重新載入' }));
    expect(reloadMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '返回上一頁' }));
    expect(screen.getByText('上一頁')).toBeTruthy();
  });

  it('HTTP RouteErrorResponse 時顯示狀態碼與操作按鈕', async () => {
    const router = createMemoryRouter(
      [
        {
          path: '/not-found',
          loader: () => {
            throw new Response('Not Found', { status: 404, statusText: 'Not Found' });
          },
          HydrateFallback: () => null,
          element: <div>內容</div>,
          errorElement: <RouteErrorBoundary />,
        },
      ],
      { initialEntries: ['/not-found'] },
    );

    render(<RouterProvider router={router} />);

    expect(await screen.findByText('頁面載入失敗')).toBeTruthy();
    expect(screen.getByText('404 Not Found')).toBeTruthy();
    expect(screen.getByRole('button', { name: '重新載入' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '返回上一頁' })).toBeTruthy();
  });
});
