import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as billingApi from '@/lib/actions/billing/billing.action';
import {
  billingKeys,
  useApprovePayment,
  useAttachReceipt,
  useRejectPayment,
} from './use-billing.hook';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- vi.mock factories are hoisted
  useTranslations: () => (key: string) => key,
}));

vi.mock('react-toastify', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/lib/actions/billing/billing.action', () => ({
  approvePayment: vi.fn(async () => ({})),
  rejectPayment: vi.fn(async () => ({})),
  attachReceipt: vi.fn(async () => ({})),
}));

vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  dropGroupStudent: vi.fn(),
  patchGroupStudent: vi.fn(),
}));

function setup() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidateQueries = vi.spyOn(queryClient, 'invalidateQueries');
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return { queryClient, invalidateQueries, wrapper };
}

describe('billingKeys', () => {
  it('namespaces every key under billing, so one payment refreshes the ledger and the queue', () => {
    expect(billingKeys.statement('f1')[0]).toBe('billing');
    expect(billingKeys.receiptQueue()[0]).toBe('billing');
    expect(billingKeys.groupSubscriptions('g1')[0]).toBe('billing');
  });

  it('keys the statement by family and the subscriptions by group', () => {
    expect(billingKeys.statement('f1')).not.toEqual(billingKeys.statement('f2'));
    expect(billingKeys.groupSubscriptions('g1')).not.toEqual(billingKeys.groupSubscriptions('g2'));
  });

  it('namespaces the new payment method config and settings keys under billing too', () => {
    expect(billingKeys.paymentMethodConfigs[0]).toBe('billing');
    expect(billingKeys.settings[0]).toBe('billing');
  });

  it('namespaces the my-family-payments key under billing too', () => {
    expect(billingKeys.myFamilyPayments[0]).toBe('billing');
  });
});

describe('payment review mutations invalidate academics, not just billing', () => {
  it('useApprovePayment invalidates the academics query root, so group readiness refreshes', async () => {
    const { invalidateQueries, wrapper } = setup();
    const { result } = renderHook(() => useApprovePayment(), { wrapper });

    result.current.mutate('payment-1');

    await waitFor(() =>
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['academics'] })
    );
    expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['billing'] });
  });

  it('useRejectPayment invalidates the academics query root too', async () => {
    const { invalidateQueries, wrapper } = setup();
    const { result } = renderHook(() => useRejectPayment(), { wrapper });

    result.current.mutate({ paymentId: 'payment-1', reason: 'blurry' });

    await waitFor(() =>
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['academics'] })
    );
  });

  it('useAttachReceipt invalidates academics, so the roster shows "under review" immediately', async () => {
    const { invalidateQueries, wrapper } = setup();
    const { result } = renderHook(() => useAttachReceipt(), { wrapper });

    result.current.mutate({ paymentId: 'payment-1', fileKey: 'receipts/p1.png' });

    await waitFor(() =>
      expect(invalidateQueries).toHaveBeenCalledWith({ queryKey: ['academics'] })
    );
  });
});

describe('optimistic updates', () => {
  const queueKey = billingKeys.receiptQueue({ status: 'PENDING_REVIEW' });
  const queue = [{ _id: 'payment-1' }, { _id: 'payment-2' }];

  it('removes a rejected payment from the queue before the server answers', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(queueKey, queue);
    let answer!: () => void;
    vi.mocked(billingApi.rejectPayment).mockImplementationOnce(
      () => new Promise((resolve) => (answer = () => resolve({} as never)))
    );
    const { result } = renderHook(() => useRejectPayment(), { wrapper });

    result.current.mutate({ paymentId: 'payment-1', reason: 'blurry' });

    await waitFor(() => expect(queryClient.getQueryData(queueKey)).toEqual([queue[1]]));
    answer();
  });

  it('puts the payment back when the server refuses', async () => {
    const { queryClient, wrapper } = setup();
    queryClient.setQueryData(queueKey, queue);
    vi.mocked(billingApi.approvePayment).mockRejectedValueOnce(new Error('nope'));
    const { result } = renderHook(() => useApprovePayment(), { wrapper });

    result.current.mutate('payment-1');

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryClient.getQueryData(queueKey)).toEqual(queue);
  });
});
