'use client';

import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import {
  ROUTE_ORG_ACADEMICS_GROUP,
  ROUTE_ORG_ACADEMICS_LEVEL,
  ROUTE_ORG_ACADEMICS_PROGRAM,
  ROUTE_ORG_SESSION,
  ROUTE_ORG_TEACHER,
  ROUTE_ORG_USER_EDIT,
} from '@/lib/data/constants/routes.constants';
import { cn } from '@/lib/utils';

interface EntityLinkProps {
  href: string;
  children: ReactNode;
  className?: string;
  title?: string;
}

/**
 * A name shown inside a table cell that opens the record it refers to.
 * It stops the click from reaching a clickable table row, so the row's own
 * action (open / edit) does not fire as well.
 */
export function EntityLink({ href, children, className, title }: EntityLinkProps) {
  return (
    <Link
      href={href}
      title={title}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      className={cn('text-primary underline-offset-2 hover:underline', className)}>
      {children}
    </Link>
  );
}

type NamedLinkProps = { id: string; name: string; className?: string };

/** A group's name that opens the group's page. */
export function GroupLink({ id, name, className }: NamedLinkProps) {
  return (
    <EntityLink href={ROUTE_ORG_ACADEMICS_GROUP(id)} className={className} title={name}>
      {name}
    </EntityLink>
  );
}

/** A teacher's name that opens the teacher's page. */
export function TeacherLink({ id, name, className }: NamedLinkProps) {
  return (
    <EntityLink href={ROUTE_ORG_TEACHER(id)} className={className} title={name}>
      {name}
    </EntityLink>
  );
}

/** A student's (or any user's) name that opens their profile editor. */
export function UserLink({ id, name, className }: NamedLinkProps) {
  return (
    <EntityLink href={ROUTE_ORG_USER_EDIT(id)} className={className} title={name}>
      {name}
    </EntityLink>
  );
}

/** A program's name that opens the program page. */
export function ProgramLink({ id, name, className }: NamedLinkProps) {
  return (
    <EntityLink href={ROUTE_ORG_ACADEMICS_PROGRAM(id)} className={className} title={name}>
      {name}
    </EntityLink>
  );
}

/** A level's name that opens the level (its edit dialog on the levels page). */
export function LevelLink({ id, name, className }: NamedLinkProps) {
  return (
    <EntityLink href={ROUTE_ORG_ACADEMICS_LEVEL(id)} className={className} title={name}>
      {name}
    </EntityLink>
  );
}

/** A session's label that opens the session page. */
export function SessionLink({ id, name, className }: NamedLinkProps) {
  return (
    <EntityLink href={ROUTE_ORG_SESSION(id)} className={className} title={name}>
      {name}
    </EntityLink>
  );
}
