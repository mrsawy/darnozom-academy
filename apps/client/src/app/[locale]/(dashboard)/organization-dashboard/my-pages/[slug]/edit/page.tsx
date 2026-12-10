import PageEditorClient from '../../__components/page-editor-client';
import { getAuthUser } from '@/lib/actions/user/user.action';

export default async function SinglePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const user = await getAuthUser();
  return (
    <PageEditorClient
      slug={slug}
      organizationSlug={user?.organization?.slug}
      organization={user?.organization}
    />
  );
}
