'use client';

import { createPortal } from 'react-dom';
import { IconBrandWhatsapp } from '@tabler/icons-react';
import type { FloatingActions } from '../../__utils/import-html-sections';

const GRADIENT = 'linear-gradient(120deg,#0f5c7a 0%,#1a8aa6 45%,#3f9b3a 100%)';

/**
 * Imported sections cannot float (each one lives in an auto-height sandboxed iframe), so the
 * page's WhatsApp pill and mobile action bar are drawn by the page itself.
 */
export function FloatingActionsView({ actions, dir }: { actions: FloatingActions; dir?: string }) {
  if (typeof document === 'undefined') return null;
  const { whatsapp, bar } = actions;
  if (!whatsapp && !bar?.length) return null;

  return createPortal(
    <>
      {whatsapp ? (
        <a
          href={whatsapp.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={whatsapp.label}
          className="fixed bottom-6 left-6 z-[8000] hidden items-center gap-2.5 rounded-full bg-[#25d366] py-3 ps-3.5 pe-5 text-[0.92rem] font-semibold text-white shadow-[0_14px_30px_-10px_rgba(37,211,102,0.85)] transition-transform hover:-translate-y-0.5 sm:flex">
          <IconBrandWhatsapp size={26} stroke={1.8} />
          {whatsapp.label}
        </a>
      ) : null}
      {bar?.length ? (
        <div
          dir={dir === 'rtl' ? 'rtl' : 'ltr'}
          className="fixed inset-x-0 bottom-0 z-[8000] grid grid-cols-2 gap-2 bg-white/95 px-3 pt-2.5 shadow-[0_-8px_24px_-12px_rgba(13,43,54,0.35)] backdrop-blur-md sm:hidden"
          style={{ paddingBottom: 'calc(10px + env(safe-area-inset-bottom))' }}>
          {bar.map((item) => (
            <a
              key={item.href + item.label}
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              className={
                item.whatsapp
                  ? 'inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] border-[#3f9b3a]/35 bg-white px-2.5 py-3 text-[0.88rem] font-semibold whitespace-nowrap text-[#2f7a2b]'
                  : 'inline-flex items-center justify-center gap-2 rounded-full px-2.5 py-3 text-[0.88rem] font-semibold whitespace-nowrap text-white shadow-[0_12px_26px_-12px_rgba(15,92,122,0.75)]'
              }
              style={item.whatsapp ? undefined : { background: GRADIENT }}>
              {item.whatsapp ? <IconBrandWhatsapp size={20} stroke={1.8} /> : null}
              {item.label}
            </a>
          ))}
        </div>
      ) : null}
    </>,
    document.body
  );
}
