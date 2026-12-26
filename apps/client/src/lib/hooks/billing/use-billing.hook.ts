'use client';

import { useTranslations } from 'next-intl';
import { GroupPaymentStatus } from '@darnozom/shared-types';
import { useQuery, type QueryClient } from '@/lib/utils';
import {
  patchQueries,
  useOptimisticMutation,
  type OptimisticPatch,
} from '@/lib/utils/query/optimistic-mutation';
import { dropGroupStudent, patchGroupStudent } from '@/lib/hooks/academics/use-academics.hook';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import { unwrap } from '@/lib/utils/academics/unwrap';
import * as billingApi from '@/lib/actions/billing/billing.action';
import type {
  CreateAdjustmentFormValues,
  CreateSubscriptionFormValues,
  IBillingSubscription,
  IGroupPaymentHistoryRow,
  IFamilyPayment,
  IFamilyStatement,
  ISubscriptionOverview,
  ListSubscriptionsQuery,
  InitiatePaymentFormValues,
  IPaymentMethodOption,
  UpdateSubscriptionFormValues,
} from '@/lib/types/billing/billing';
import type {
  IPaymentMethodConfig,
  IPaymentMethodFieldInput,
} from '@/lib/types/billing/payment-method-config';
import type { PaymentProvider } from '@darnozom/shared-types';

const ROOT = 'billing';

export const billingKeys = {
  allSubscriptions: (query: ListSubscriptionsQuery) => [ROOT, 'all-subscriptions', query] as const,
  groupSubscriptions: (groupId: string) => [ROOT, 'group-subscriptions', groupId] as const,
  groupPaymentHistory: (groupId: string) => [ROOT, 'group-payment-history', groupId] as const,
  familySubscriptions: (familyId: string) => [ROOT, 'family-subscriptions', familyId] as const,
  statement: (familyId: string) => [ROOT, 'statement', familyId] as const,
  receiptQueue: (filter?: { status?: string; groupId?: string }) =>
    [ROOT, 'receipt-queue', filter ?? {}] as const,
  methods: [ROOT, 'methods'] as const,
  allMethods: [ROOT, 'all-methods'] as const,
  paymentMethodConfigs: [ROOT, 'payment-method-configs'] as const,
  settings: [ROOT, 'settings'] as const,
  myFamilyPayments: [ROOT, 'my-family-payments'] as const,
};

/** Shared billing mutation: see useOptimisticMutation; `patch` makes the change show at once. */
export function useBillingMutation<TVars, TResult>(
  fn: (vars: TVars) => Promise<TResult>,
  extraInvalidateRoots: string[] = [],
  patch?: OptimisticPatch<TVars>
) {
  const t = useTranslations('Billing');
  const tErrors = useTranslations('errors');
  return useOptimisticMutation({
    mutationFn: fn,
    roots: [ROOT, ...extraInvalidateRoots],
    patch,
    successMessage: t('saved'),
    formatError: (error) => translateApiMessage(error.message, tErrors),
  });
}

const isSubscriptionList = (data: unknown): data is IBillingSubscription[] => Array.isArray(data);
const isPaymentList = (data: unknown): data is IFamilyPayment[] => Array.isArray(data);

/** Every cached subscription with this id, from the group lists. */
const findSubscription = (queryClient: QueryClient, id: string) =>
  queryClient
    .getQueriesData<IBillingSubscription[]>({ queryKey: [ROOT, 'group-subscriptions'] })
    .flatMap(([, subs]) => (Array.isArray(subs) ? subs : []))
    .find((sub) => sub._id === id);

const patchGroupSubscriptions = (
  queryClient: QueryClient,
  update: (subs: IBillingSubscription[]) => IBillingSubscription[]
) => patchQueries(queryClient, [ROOT, 'group-subscriptions'], isSubscriptionList, update);

const dropFromReceiptQueues = (queryClient: QueryClient, paymentId: string) =>
  patchQueries(queryClient, [ROOT, 'receipt-queue'], isPaymentList, (payments) =>
    payments.filter((p) => p._id !== paymentId)
  );

export const useGroupSubscriptions = (groupId: string, enabled = true) =>
  useQuery({
    queryKey: billingKeys.groupSubscriptions(groupId),
    queryFn: async (): Promise<IBillingSubscription[]> =>
      unwrap(await billingApi.getSubscriptionsForGroup(groupId)),
    enabled: enabled && Boolean(groupId),
  });

export const useFamilySubscriptions = (familyId: string, enabled = true) =>
  useQuery({
    queryKey: billingKeys.familySubscriptions(familyId),
    queryFn: async (): Promise<IBillingSubscription[]> =>
      unwrap(await billingApi.getSubscriptionsForFamily(familyId)),
    enabled: enabled && Boolean(familyId),
  });

export const useStatement = (familyId: string, enabled = true) =>
  useQuery({
    queryKey: billingKeys.statement(familyId),
    queryFn: async (): Promise<IFamilyStatement> =>
      unwrap(await billingApi.getFamilyStatement(familyId)),
    enabled: enabled && Boolean(familyId),
  });

export const useReceiptQueue = (filter?: { status?: string; groupId?: string }, enabled = true) =>
  useQuery({
    queryKey: billingKeys.receiptQueue(filter),
    queryFn: async (): Promise<IFamilyPayment[]> =>
      unwrap(await billingApi.getReceiptQueue(filter)),
    enabled,
  });

export const useGroupPaymentHistory = (groupId: string, enabled = true) =>
  useQuery({
    queryKey: billingKeys.groupPaymentHistory(groupId),
    queryFn: async (): Promise<IGroupPaymentHistoryRow[]> =>
      unwrap(await billingApi.getGroupPaymentHistory(groupId)),
    enabled: enabled && Boolean(groupId),
  });

export const usePaymentMethods = (enabled = true) =>
  useQuery({
    queryKey: billingKeys.methods,
    queryFn: async (): Promise<IPaymentMethodOption[]> =>
      unwrap(await billingApi.getPaymentMethods()),
    enabled,
  });

export const useMethods = usePaymentMethods;

export const useAllPaymentMethods = (enabled = true) =>
  useQuery({
    queryKey: billingKeys.allMethods,
    queryFn: async (): Promise<IPaymentMethodOption[]> =>
      unwrap(await billingApi.getAllPaymentMethods()),
    enabled,
  });

export const useCreateSubscription = () =>
  useBillingMutation(async (data: CreateSubscriptionFormValues) =>
    unwrap(await billingApi.createSubscription(data))
  );

export const useEndSubscription = () =>
  useBillingMutation(async (id: string) => unwrap(await billingApi.endSubscription(id)));

export const useUpdateSubscription = () =>
  useBillingMutation(
    async (data: UpdateSubscriptionFormValues) => unwrap(await billingApi.updateSubscription(data)),
    ['academics'],
    (qc, { id, ...change }) =>
      patchGroupSubscriptions(qc, (subs) =>
        subs.map((sub) => (sub._id === id ? { ...sub, ...change } : sub))
      )
  );

/** Removing a subscription also takes its students out of their groups (server-side listener). */
export const useDeleteSubscription = () =>
  useBillingMutation(
    async (id: string) => unwrap(await billingApi.deleteSubscription(id)),
    ['academics'],
    (qc, id) => {
      const sub = findSubscription(qc, id);
      patchGroupSubscriptions(qc, (subs) => subs.filter((s) => s._id !== id));
      for (const item of sub?.items ?? []) dropGroupStudent(qc, item.groupId, item.studentId);
    }
  );

export const useAdjustLedger = () =>
  useBillingMutation(async (data: CreateAdjustmentFormValues) =>
    unwrap(await billingApi.adjustLedger(data))
  );

export const useInitiatePayment = () =>
  useBillingMutation(async (data: InitiatePaymentFormValues) =>
    unwrap(await billingApi.initiatePayment(data))
  );

export const useAttachReceipt = () =>
  useBillingMutation(
    async (vars: { paymentId: string; fileKey: string }) =>
      unwrap(await billingApi.attachReceipt(vars.paymentId, vars.fileKey)),
    ['academics']
  );

export const useApprovePayment = () =>
  useBillingMutation(
    async (paymentId: string) => unwrap(await billingApi.approvePayment(paymentId)),
    ['academics'],
    (qc, paymentId) => dropFromReceiptQueues(qc, paymentId)
  );

/** Settles the subscription's whole balance, so its students show as paid right away. */
export const useRecordOfflinePayment = () =>
  useBillingMutation(
    async (vars: { subscriptionId: string; amountMinor?: number; note?: string }) =>
      unwrap(await billingApi.recordOfflinePayment(vars)),
    ['academics'],
    (qc, vars) => {
      const sub = findSubscription(qc, vars.subscriptionId);
      for (const item of sub?.items ?? []) {
        patchGroupStudent(qc, item.groupId, item.studentId, {
          paymentStatus: GroupPaymentStatus.PAID,
        });
      }
    }
  );

export const useRejectPayment = () =>
  useBillingMutation(
    async (vars: { paymentId: string; reason: string }) =>
      unwrap(await billingApi.rejectPayment(vars.paymentId, vars.reason)),
    ['academics'],
    (qc, vars) => dropFromReceiptQueues(qc, vars.paymentId)
  );

export const useBillingSettings = (enabled = true) =>
  useQuery({
    queryKey: billingKeys.settings,
    queryFn: async (): Promise<{
      enabledFamilyPaymentMethods: string[];
      academyFeeGatewayProvider: PaymentProvider | null;
    }> => unwrap(await billingApi.getBillingSettings()),
    enabled,
  });

export const useUpdateBillingSettings = () =>
  useBillingMutation(
    async (data: {
      enabledFamilyPaymentMethods: string[];
      academyFeeGatewayProvider: PaymentProvider | null;
    }) => unwrap(await billingApi.updateBillingSettings(data))
  );

export const usePaymentMethodConfigs = (enabled = true) =>
  useQuery({
    queryKey: billingKeys.paymentMethodConfigs,
    queryFn: async (): Promise<IPaymentMethodConfig[]> =>
      unwrap(await billingApi.listPaymentMethodConfigs()),
    enabled,
  });

export const useUpsertPaymentMethodConfigFields = () =>
  useBillingMutation(async (vars: { configId: string; fields: IPaymentMethodFieldInput[] }) =>
    unwrap(await billingApi.upsertPaymentMethodConfigFields(vars.configId, vars.fields))
  );

export const useSetPaymentMethodConfigEnabled = () =>
  useBillingMutation(async (vars: { configId: string; enabled: boolean }) =>
    unwrap(await billingApi.setPaymentMethodConfigEnabled(vars.configId, vars.enabled))
  );

export const useCreateCustomPaymentMethodConfig = () =>
  useBillingMutation(async (vars: { label: string; fields: IPaymentMethodFieldInput[] }) =>
    unwrap(await billingApi.createCustomPaymentMethodConfig(vars.label, vars.fields))
  );

export const useMyFamilyPayments = (enabled = true) =>
  useQuery({
    queryKey: billingKeys.myFamilyPayments,
    queryFn: async (): Promise<IFamilyPayment[]> => unwrap(await billingApi.getMyFamilyPayments()),
    enabled,
  });

export const useAllSubscriptions = (query: ListSubscriptionsQuery = {}, enabled = true) =>
  useQuery({
    queryKey: billingKeys.allSubscriptions(query),
    queryFn: async (): Promise<ISubscriptionOverview> =>
      unwrap(await billingApi.listAllSubscriptions(query)),
    enabled,
  });
