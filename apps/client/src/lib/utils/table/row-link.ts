import type { KeyboardEvent, MouseEvent } from 'react';

const INTERACTIVE = 'a,button,input,select,textarea,label,[role="menuitem"],[data-row-ignore]';

/**
 * Props that make a whole table row act as a link or an "edit" button.
 * Clicks that start on a link, button or form control inside the row are ignored,
 * so cells can still hold their own actions.
 */
export function rowActionProps(action: (row: HTMLElement) => void, label?: string) {
  const fromInteractive = (target: EventTarget | null) =>
    target instanceof Element && target.closest(INTERACTIVE) !== null;

  return {
    role: 'button' as const,
    tabIndex: 0,
    'aria-label': label,
    className: 'hover:bg-muted/50 cursor-pointer transition-colors',
    onClick: (event: MouseEvent) => {
      if (fromInteractive(event.target)) return;
      action(event.currentTarget as HTMLElement);
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (event.target !== event.currentTarget) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        action(event.currentTarget as HTMLElement);
      }
    },
  };
}

/** Opens a row's edit dialog by activating its trigger button (marked `data-row-edit`). */
export function openRowEdit(row: HTMLElement) {
  row.querySelector<HTMLElement>('[data-row-edit]')?.click();
}
