'use client';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/atoms/dialog';
import React from 'react';
import { LoginForm } from '@/app/[locale]/(auth)/__components/login-form';
import { usePathname } from '@/i18n/navigation';
import { useTranslations } from 'next-intl';

interface AuthDialogProps {
  open: boolean;
  onClose: () => void;
  /** Overrides default "Authentication Required" */
  title?: string;
  /** Overrides default course-enrollment copy */
  description?: string;
  /** Runs after successful login, before the dialog closes */
  onAuthenticated?: () => void;
}

export const AuthDialog = React.memo<AuthDialogProps>(
  ({ open, onClose, title, description, onAuthenticated }: AuthDialogProps) => {
    const t = useTranslations('AuthDialog');
    const pathname = usePathname();

    const handleAuthSuccess = () => {
      onAuthenticated?.();
      onClose();
    };

    return (
      <Dialog open={open} onOpenChange={onClose}>
        <DialogContent className="container sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{title ?? t('defaultTitle')}</DialogTitle>
            <DialogDescription>{description ?? t('defaultDescription')}</DialogDescription>
          </DialogHeader>
          <LoginForm redirectUrl={pathname} onSuccess={handleAuthSuccess} withImage={false} />
          <DialogFooter />
        </DialogContent>
      </Dialog>
    );
  }
);

export default AuthDialog;
