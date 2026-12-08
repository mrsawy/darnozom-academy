import { describe, expect, it } from 'vitest';
import type { Data } from '@puckeditor/core';
import { linkPagesByFileName, matchLinkToPage, resolvePageLink } from './page-links';

const pages = [
  { slug: 'program-sharia', title: 'Sharia', aliases: ['program-sharia'] },
  { slug: 'home', aliases: ['index'] },
];

describe('page links', () => {
  it('matches file names, ignoring folders, extension and query, and keeps the hash', () => {
    expect(matchLinkToPage('program-sharia.html', pages)).toBe('page:program-sharia');
    expect(matchLinkToPage('./pages/Program-Sharia.htm?x=1#top', pages)).toBe(
      'page:program-sharia#top'
    );
    expect(matchLinkToPage('index.html', pages)).toBe('page:home');
  });

  it('ignores anchors, external and mail links', () => {
    for (const href of ['#about', 'https://x.com/program-sharia.html', 'mailto:a@b.c', '']) {
      expect(matchLinkToPage(href, pages)).toBeNull();
    }
  });

  it('rewrites link fields of imported sections', () => {
    const data = {
      root: { props: {} },
      content: [
        {
          type: 'ImportedHtml',
          props: {
            id: 'a',
            editFields: [{ key: 'field1', group: 'links', label: 'Sharia → program-sharia.html' }],
            links: { field1: 'program-sharia.html' },
          },
        },
      ],
    } as unknown as Data;
    const out = linkPagesByFileName(data, pages, 'eslam');
    expect((out.content[0].props as { links: Record<string, string> }).links.field1).toBe(
      'page:program-sharia'
    );
    expect(out.root.props).toMatchObject({ organizationSlug: 'eslam' });
  });

  it('resolves to a root path on custom domains and /x/<org> on the platform', () => {
    expect(
      resolvePageLink('page:a#b', 'eslam', { hostname: 'islamleadersacademy.com', pathname: '/' })
    ).toBe('/a#b');
    expect(
      resolvePageLink('page:a', 'eslam', {
        hostname: 'nozom.darnozom.com',
        pathname: '/x/eslam/home',
      })
    ).toBe('/x/eslam/a');
  });
});
