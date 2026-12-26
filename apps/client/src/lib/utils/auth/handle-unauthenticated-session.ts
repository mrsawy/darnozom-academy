'use client';

import { logout } from '@/lib/actions/auth/auth.action';
import useUserStore from '@/lib/store/userStore';
import { ROUTE_LOGIN } from '@/lib/data/constants/routes.constants';
import { useAuthDialogStore, type OpenAuthDialogOptions } from '@/lib/store/auth-dialog.store';

/** Prevents concurrent logout + dialog floods when many queries fail at once. */
let clearingSession: Promise<void> | null = null;

/**
 * Clears stale client/server auth state and opens the global sign-in dialog.
 * Call when an action/query returns an unauthenticated NATS/auth error
 * (e.g. session replaced on another device).
 */
export function handleUnauthenticatedSession(options?: OpenAuthDialogOptions): void {
  if (globalThis.window === undefined) return;

  // Inside a dashboard the session is required, so go to the login page (a dialog would sit on a
  // page that can no longer load data). Public pages keep the lighter sign-in dialog.
  const [, locale, section] = globalThis.location.pathname.split('/');
  const inDashboard = section?.endsWith('-dashboard') ?? false;
  if (inDashboard) {
    if (clearingSession) return;
    useUserStore.getState().clearUser();
    clearingSession = logout(false)
      .catch(() => undefined)
      .then(() => {
        globalThis.location.assign(`/${locale}${ROUTE_LOGIN}`);
      })
      .finally(() => {
        clearingSession = null;
      }) as Promise<void>;
    return;
  }

  useAuthDialogStore.getState().openAuthDialog(options);

  if (clearingSession) return;

  useUserStore.getState().clearUser();

  clearingSession = (async () => {
    try {
      await logout(false);
    } catch {
      // logout(false) should not redirect; ignore unexpected failures
    }
  })().finally(() => {
    clearingSession = null;
  });
}
