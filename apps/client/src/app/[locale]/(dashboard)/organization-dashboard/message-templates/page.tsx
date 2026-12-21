'use client';

import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { hasAnyRole } from '@darnozom/shared-types';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/atoms/tabs';
import { MessageTemplatesScreen } from '@/components/organs/message-template/message-templates-screen';
import {
  CERTIFICATE_TEMPLATE_ROLES,
  MESSAGE_TEMPLATE_ROLES,
} from '@/lib/data/constants/template-roles.constants';
import { useAuthUser } from '@/lib/hooks/user/use-user.hook';
import useUserStore from '@/lib/store/userStore';
import { CertificateTemplatesManager } from './__components/certificate-templates/certificate-templates-manager';

const TAB_MESSAGES = 'messages';
const TAB_CERTIFICATES = 'certificates';

/** All the templates of the organization in one place: messages and certificates, each for the roles that may manage it. */
export default function TemplatesPage() {
  const t = useTranslations('MessageTemplates');
  const storeUser = useUserStore((state) => state.user);
  const { data: authUser } = useAuthUser();
  const user = storeUser ?? authUser;
  const search = useSearchParams();
  const canMessages = hasAnyRole(user, MESSAGE_TEMPLATE_ROLES);
  const canCertificates = hasAnyRole(user, CERTIFICATE_TEMPLATE_ROLES);
  const requested = search.get('tab');
  const initial =
    requested === TAB_CERTIFICATES && canCertificates
      ? TAB_CERTIFICATES
      : canMessages
        ? TAB_MESSAGES
        : TAB_CERTIFICATES;

  return (
    <Tabs defaultValue={initial} key={initial} className="gap-0">
      <div className="mx-auto w-full max-w-5xl px-4 pt-4 md:px-6 md:pt-6">
        <TabsList>
          {canMessages ? <TabsTrigger value={TAB_MESSAGES}>{t('tabs.messages')}</TabsTrigger> : null}
          {canCertificates ? (
            <TabsTrigger value={TAB_CERTIFICATES}>{t('tabs.certificates')}</TabsTrigger>
          ) : null}
        </TabsList>
      </div>
      {canMessages ? (
        <TabsContent value={TAB_MESSAGES}>
          <MessageTemplatesScreen />
        </TabsContent>
      ) : null}
      {canCertificates ? (
        <TabsContent value={TAB_CERTIFICATES}>
          <CertificateTemplatesManager />
        </TabsContent>
      ) : null}
    </Tabs>
  );
}
