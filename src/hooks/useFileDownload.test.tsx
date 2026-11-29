import { App } from 'antd';
import { render, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { useFileDownload } from './useFileDownload';

function TestHarness({ onReady }: { onReady: (download: ReturnType<typeof useFileDownload>) => void }) {
  const hook = useFileDownload();
  onReady(hook);
  return null;
}

describe('useFileDownload object URL lifecycle', () => {
  let previewWindow: { opener: Window | null; location: { replace: ReturnType<typeof vi.fn> }; close: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    vi.useFakeTimers();
    previewWindow = { opener: window, location: { replace: vi.fn() }, close: vi.fn() };
    vi.stubGlobal('open', vi.fn(() => previewWindow));
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:preview');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('reserves a safe preview window synchronously and delays URL revocation', async () => {
    let hook!: ReturnType<typeof useFileDownload>;
    render(<App><TestHarness onReady={(value) => { hook = value; }} /></App>);
    await act(async () => hook.downloadFile({ apiFunction: async () => new Blob(['pdf']), filename: 'report.pdf' }));
    expect(window.open).toHaveBeenCalledWith('about:blank', '_blank');
    expect(previewWindow.opener).toBeNull();
    expect(previewWindow.location.replace).toHaveBeenCalledWith('blob:preview');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(60_000));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('downloads a file and does not revoke its URL synchronously', async () => {
    let hook!: ReturnType<typeof useFileDownload>;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    render(<App><TestHarness onReady={(value) => { hook = value; }} /></App>);
    await act(async () => hook.downloadFile({ apiFunction: async () => new Blob(['xlsx']), filename: 'report.xlsx', openInNewTab: false }));
    expect(click).toHaveBeenCalled();
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(60_000));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });
});
