'use server';

import type { MyWorkView } from '@darnozom/shared-types';
import { createAuthorizedNatsRequest } from '@/lib/utils/createNatsRequest';

/** The caller's live to-do list, one section per role they hold (instructor, supervisor, student). */
export async function getMyWork() {
  return createAuthorizedNatsRequest<MyWorkView>('academics.tasks.myWork', {});
}

/** Hides tasks from the caller's own list, by MyWorkItem.id. */
export async function hideMyWorkItems(itemIds: string[]) {
  return createAuthorizedNatsRequest<{ hidden: number }>('academics.tasks.myWork.hide', {
    itemIds,
  });
}

/** Puts hidden tasks back on the caller's list. */
export async function unhideMyWorkItems(itemIds: string[]) {
  return createAuthorizedNatsRequest<{ restored: number }>('academics.tasks.myWork.unhide', {
    itemIds,
  });
}
