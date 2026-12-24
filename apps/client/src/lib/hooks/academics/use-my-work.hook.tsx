'use client';

import { toast } from 'react-toastify';
import { useTranslations } from 'next-intl';
import {
  MY_WORK_URGENCY_ORDER,
  type MyWorkItem,
  type MyWorkSection,
  type MyWorkUrgency,
  type MyWorkView,
} from '@darnozom/shared-types';
import { useMutation, useQuery, useQueryClient } from '@/lib/utils';
import { unwrap } from '@/lib/utils/academics/unwrap';
import { translateApiMessage } from '@/lib/utils/errors/translateApiMessage';
import {
  getMyWork,
  hideMyWorkItems,
  unhideMyWorkItems,
} from '@/lib/actions/academics/my-work.action';

/**
 * Lives under the 'academics' root on purpose: every academics mutation (attendance, report, evaluation...) invalidates
 * that root, so a task disappears from the list as soon as the work behind it is saved.
 */
export const myWorkKey = ['academics', 'my-work'] as const;

/** Items move between "later today", "now" and "overdue" as time passes, so the list refreshes every minute. */
const REFRESH_MS = 60_000;

export const useMyWork = (enabled = true) =>
  useQuery({
    queryKey: myWorkKey,
    refetchOnMount: true,
    refetchInterval: REFRESH_MS,
    queryFn: async (): Promise<MyWorkView> => unwrap(await getMyWork()),
    enabled,
  });

const countByUrgency = (items: MyWorkItem[]) =>
  Object.fromEntries(
    MY_WORK_URGENCY_ORDER.map((urgency) => [
      urgency,
      items.filter((entry) => entry.urgency === urgency).length,
    ])
  ) as Record<MyWorkUrgency, number>;

/** Moves the given tasks between a section's list and its hidden list, the way the server will. */
export function moveItems(view: MyWorkView, ids: Set<string>, hide: boolean): MyWorkView {
  return {
    ...view,
    sections: view.sections.map((section): MyWorkSection => {
      const from = hide ? section.items : section.hiddenItems;
      const moving = from.filter((entry) => ids.has(entry.id));
      if (moving.length === 0) return section;
      const rest = from.filter((entry) => !ids.has(entry.id));
      const items = hide ? rest : [...section.items, ...moving];
      const hiddenItems = hide ? [...section.hiddenItems, ...moving] : rest;
      // Restored tasks go back in urgency order, like the server sorts them.
      const ordered = hide
        ? items
        : MY_WORK_URGENCY_ORDER.flatMap((urgency) =>
            items.filter((entry) => entry.urgency === urgency)
          );
      return { ...section, items: ordered, hiddenItems, counts: countByUrgency(ordered) };
    }),
  };
}

/**
 * Hides or restores tasks on the caller's list. The list changes at once; on failure the old list comes back.
 * Hiding shows a toast with an undo button, because one click hides a task.
 */
export function useMyWorkVisibility() {
  const t = useTranslations('MyWork');
  const tErrors = useTranslations('errors');
  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (v: { ids: string[]; hide: boolean }) =>
      unwrap(await (v.hide ? hideMyWorkItems(v.ids) : unhideMyWorkItems(v.ids))),
    onMutate: async (v) => {
      await queryClient.cancelQueries({ queryKey: myWorkKey });
      const previous = queryClient.getQueryData<MyWorkView>(myWorkKey);
      if (previous)
        queryClient.setQueryData(myWorkKey, moveItems(previous, new Set(v.ids), v.hide));
      return { previous };
    },
    onError: (error: Error, _v, context) => {
      if (context?.previous) queryClient.setQueryData(myWorkKey, context.previous);
      toast.error(translateApiMessage(error.message, tErrors));
    },
    onSuccess: (_data, v) => {
      if (!v.hide) return;
      toast.info(({ closeToast }) => (
        <div className="flex items-center justify-between gap-3">
          <span>{t('hiddenToast', { count: v.ids.length })}</span>
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              mutation.mutate({ ids: v.ids, hide: false });
              closeToast?.();
            }}>
            {t('undo')}
          </button>
        </div>
      ));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: myWorkKey }),
  });

  return {
    hide: (ids: string[]) => ids.length > 0 && mutation.mutate({ ids, hide: true }),
    restore: (ids: string[]) => ids.length > 0 && mutation.mutate({ ids, hide: false }),
    isPending: mutation.isPending,
  };
}
