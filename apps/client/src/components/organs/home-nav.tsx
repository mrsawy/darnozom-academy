'use client';

import Image from 'next/image';
import { Menu } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/atoms/sheet';
import { ScrollProgress } from '../atoms/scroll-progress';
import { NavUserMenu } from '../molecules/nav-bar';
import useUserStore from '@/lib/store/userStore';
import { LOGO_URL } from '@/lib/data/constants';
import { ROUTE_LOGIN } from '@/lib/data/constants/routes.constants';
import { getDashboardUrl } from '@/lib/utils/routes/getDashboardUrl';

interface NavLink {
  href: string;
  labelKey: string;
}

function HomeNave({ hideAuthButtons = false }: { hideAuthButtons?: boolean } = {}) {
  const user = useUserStore((state) => state.user);
  const t = useTranslations('Navbar.links');
  const tNav = useTranslations('Navbar');

  const links: NavLink[] = user
    ? [{ href: getDashboardUrl(user.roleName), labelKey: 'dashboard' }]
    : [];

  return (
    <>
      <header className="bg-dz-paper/92 border-dz-line sticky top-0 z-20 w-full border-b backdrop-blur-[10px]">
        <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center gap-x-7 gap-y-3 px-6 py-3.5">
          <a
            href="https://islamleadersacademy.com"
            className="text-dz-ink flex shrink-0 items-center gap-2.5">
            <Image
              src={LOGO_URL}
              alt={tNav('logoAlt')}
              width={36}
              height={36}
              className="size-9 rounded-full object-contain"
            />
            <span className="font-display text-xl font-bold sm:text-2xl">{tNav('brandName')}</span>
          </a>

          <nav className="hidden min-w-0 flex-1 flex-wrap gap-x-5.5 gap-y-1.5 text-[15px] font-medium lg:flex">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-dz-ink hover:text-dz-terracotta transition-colors">
                {t(link.labelKey)}
              </Link>
            ))}
          </nav>

          <div className="ms-auto flex shrink-0 items-center gap-2.5">
            {user ? (
              <NavUserMenu user={user} />
            ) : hideAuthButtons ? null : (
              <Link
                href={ROUTE_LOGIN}
                className="text-dz-ink hover:text-dz-terracotta hidden px-3.5 py-2.5 text-[15px] font-semibold whitespace-nowrap transition-colors sm:inline-flex">
                {tNav('signIn')}
              </Link>
            )}

            <Sheet>
              <SheetTrigger
                aria-label={tNav('mobileMenu')}
                className="text-dz-ink hover:text-dz-terracotta cursor-pointer p-1.5 transition-colors lg:hidden">
                <Menu className="size-5" aria-hidden />
              </SheetTrigger>
              <SheetContent side="left" className="bg-dz-paper flex w-72 flex-col p-0">
                <SheetHeader className="border-dz-line border-b p-4">
                  <SheetTitle className="font-display text-xl">{tNav('mobileMenu')}</SheetTitle>
                </SheetHeader>
                <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-3">
                  {links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="text-dz-ink hover:bg-dz-sand rounded-lg px-3 py-2.5 text-sm font-medium transition-colors">
                      {t(link.labelKey)}
                    </Link>
                  ))}
                  {!user && !hideAuthButtons ? (
                    <Link
                      href={ROUTE_LOGIN}
                      className="text-dz-ink hover:bg-dz-sand rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors">
                      {tNav('signIn')}
                    </Link>
                  ) : null}
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <ScrollProgress className="top-16" />
    </>
  );
}

export default HomeNave;
