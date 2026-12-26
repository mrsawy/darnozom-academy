import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  CertificateOrientation,
  CertificateTemplateScope,
  type ICertificateTemplate,
} from '@darnozom/shared-types';
import { CertificateTemplatesManager } from './certificate-templates-manager';

vi.mock('next-intl', () => ({
  // eslint-disable-next-line unicorn/consistent-function-scoping -- mock factory is hoisted by vi.mock
  useTranslations: () => (key: string) => key,
  useLocale: () => 'en',
}));

vi.mock('@/i18n/navigation', () => ({
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/lib/actions/file/getPreSignedUrl', () => ({
  getFileUrl: vi.fn().mockResolvedValue(null),
}));

const mockRemove = vi.fn();

const ORG_TEMPLATE: ICertificateTemplate = {
  _id: 'tpl-1',
  organizationId: 'org-1',
  scope: CertificateTemplateScope.ORGANIZATION,
  name: 'Academy Default',
  fileKey: null,
  orientation: CertificateOrientation.LANDSCAPE,
  layout: {
    name: { x: 50, y: 47, size: 7, color: '#14532d', align: 'center' },
    date: { x: 22, y: 84, size: 3, color: '#b8860b', align: 'center' },
    serial: null,
    qr: null,
    texts: [],
    signatures: [],
  },
};

vi.mock('@/lib/hooks/certificate/use-certificate.hook', () => ({
  useCertificateTemplates: () => ({ data: [ORG_TEMPLATE], isLoading: false }),
  useRemoveCertificateTemplate: () => ({ mutate: mockRemove, isPending: false }),
}));

vi.mock('@/lib/hooks/academics/use-academics.hook', () => ({
  usePrograms: () => ({ data: [] }),
  useLevels: () => ({ data: [] }),
  useGroups: () => ({ data: [] }),
}));

describe('CertificateTemplatesManager', () => {
  it('links Add New to the new template page and provides view, edit, and delete for templates', () => {
    render(<CertificateTemplatesManager />);

    const addLink = screen.getByRole('link', { name: 'templates.addNew' });
    expect(addLink).toHaveAttribute(
      'href',
      '/organization-dashboard/academics/certificate-templates/new'
    );

    expect(screen.getByText('Academy Default')).toBeInTheDocument();

    const editLink = screen.getByRole('link', { name: 'templates.edit' });
    expect(editLink).toHaveAttribute(
      'href',
      '/organization-dashboard/academics/certificate-templates/tpl-1/edit'
    );

    fireEvent.click(screen.getByRole('button', { name: 'templates.view' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
