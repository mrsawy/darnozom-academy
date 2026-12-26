'use client';

import { GroupLink as EntityGroupLink } from '@/components/molecules/entity-link/entity-link';

/** A group's name that opens the group's page. */
export function GroupLink({ groupId, name }: { groupId: string; name: string }) {
  return <EntityGroupLink id={groupId} name={name} />;
}
