'use client';

import { Link } from '@/i18n/navigation';
import { ROUTE_ORG_ACADEMICS_GROUP } from '@/lib/data/constants/routes.constants';

/** A group's name that opens the group's page. */
export function GroupLink({ groupId, name }: { groupId: string; name: string }) {
  return (
    <Link
      href={ROUTE_ORG_ACADEMICS_GROUP(groupId)}
      className="text-primary underline-offset-2 hover:underline">
      {name}
    </Link>
  );
}
