/** Top-level sidebar entries that start hidden until the user turns them on in Settings → Sidebar. */
export const SIDEBAR_HIDDEN_BY_DEFAULT: readonly string[] = [
  'message-templates',
  'courses',
  'enrollments',
  'chat',
  'categories',
  'verification',
  'getHelp',
];

/** Never hideable, so users can always get back to Settings → Sidebar. Other settings sub-items can be hidden. */
export const SIDEBAR_ALWAYS_VISIBLE: readonly string[] = ['settings', 'sidebar'];

export const SIDEBAR_VISIBILITY_STORAGE_PREFIX = 'org-sidebar-visibility';
export const SIDEBAR_VISIBILITY_EVENT = 'org-sidebar-visibility-change';
