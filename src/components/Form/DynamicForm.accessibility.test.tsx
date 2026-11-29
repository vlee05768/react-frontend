import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DynamicForm } from './DynamicForm';
import type { FieldConfig } from './types';

beforeAll(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn() }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  Element.prototype.scrollIntoView = vi.fn();
});

const fields = [
  { name: 'first', label: '名稱', componentType: 'Input', required: true, group: '基本資訊' },
  { name: 'dueDate', label: '日期', componentType: 'DatePicker', required: true, group: '其他資訊' },
] as FieldConfig<any>[];

function renderForm(onSubmit = vi.fn()) {
  return render(<App><DynamicForm fields={fields} defaultValues={{ first: '', dueDate: null }} onSubmit={onSubmit} layoutType="tabs" /></App>);
}

describe('DynamicForm accessibility and focus behavior', () => {
  it('associates labels and validation help with the invalid input', async () => {
    renderForm();
    const input = screen.getByLabelText('名稱');
    fireEvent.click(screen.getByRole('button', { name: /儲\s*存/ }));
    await waitFor(() => expect(input).toHaveAttribute('aria-invalid', 'true'));
    const errorId = input.getAttribute('aria-describedby');
    expect(errorId).toBeTruthy();
    expect(document.getElementById(errorId!)).toHaveTextContent('此欄位為必填');
    await waitFor(() => expect(input).toHaveFocus());
  });

  it('switches to the tab containing the first invalid field before focusing it', async () => {
    renderForm();
    fireEvent.change(screen.getByLabelText('名稱'), { target: { value: '有效' } });
    fireEvent.click(screen.getByRole('button', { name: /儲\s*存/ }));
    const dateTab = screen.getByRole('tab', { name: '其他資訊' });
    await waitFor(() => expect(dateTab).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(document.querySelector('#dueDate')).toHaveFocus());
  });

  it('does not steal focus from an already focused field on rerender', async () => {
    const { rerender } = renderForm();
    const input = screen.getByLabelText('名稱');
    input.focus();
    rerender(<App><DynamicForm fields={fields} defaultValues={{ first: '有效', dueDate: null }} onSubmit={() => {}} layoutType="tabs" /></App>);
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(input).toHaveFocus();
  });
});
