'use client';

import { toast } from 'react-toastify';
import { useMutation, useQueryClient, type QueryClient, type QueryKey } from './index';

/** Applies the expected result of a mutation to the cache before the server answers. */
export type OptimisticPatch<TVars> = (queryClient: QueryClient, vars: TVars) => void;

/**
 * A mutation that shows its result at once: `onMutate` patches the cache and shows the success
 * toast, an error puts the snapshot back, and the affected roots are refetched when it settles.
 * Without a patch it falls back to toasting and refetching on success.
 */
export function useOptimisticMutation<TVars, TResult>({
  mutationFn,
  roots,
  patch,
  successMessage,
  formatError,
}: {
  mutationFn: (vars: TVars) => Promise<TResult>;
  /** Query-key roots the mutation touches: snapshotted, patched and refetched. */
  roots: string[];
  patch?: OptimisticPatch<TVars>;
  /** Omit to skip the success toast. */
  successMessage?: string;
  formatError: (error: Error) => string;
}) {
  const queryClient = useQueryClient();
  const refetch = () => {
    for (const root of roots) void queryClient.invalidateQueries({ queryKey: [root] });
  };
  return useMutation({
    mutationFn,
    onMutate: async (vars: TVars) => {
      if (!patch) return { previous: [] as [QueryKey, unknown][] };
      await Promise.all(roots.map((root) => queryClient.cancelQueries({ queryKey: [root] })));
      const previous = roots.flatMap((root) => queryClient.getQueriesData({ queryKey: [root] }));
      patch(queryClient, vars);
      if (successMessage) toast.success(successMessage);
      return { previous };
    },
    onSuccess: () => {
      if (patch) return;
      if (successMessage) toast.success(successMessage);
      refetch();
    },
    onError: (error: Error, _vars, context) => {
      context?.previous.forEach(([key, data]) => queryClient.setQueryData(key, data));
      toast.error(formatError(error));
    },
    onSettled: () => {
      if (patch) refetch();
    },
  });
}

/** Updates every cached query under `key` whose data passes `isShape`, leaving the rest alone. */
export function patchQueries<T>(
  queryClient: QueryClient,
  key: QueryKey,
  isShape: (data: unknown) => data is T,
  update: (data: T) => T
) {
  queryClient.setQueriesData({ queryKey: key }, (old: unknown) =>
    isShape(old) ? update(old) : old
  );
}

export const isArray = (data: unknown): data is { _id: string }[] => Array.isArray(data);
