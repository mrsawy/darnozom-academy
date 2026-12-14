import { createHash } from 'node:crypto';
import { Render } from '@puckeditor/core';
import { act, render, screen } from '@testing-library/react';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CustomComponentRenderMode, type ICustomComponentItem } from '@darnozom/shared-types';
import ImportedHtmlSection, { ImportedHtmlRoot } from '../__sections/imported-html';
import { expandLegacyHtmlPage } from './expand-legacy-html-page';
import { appendHtmlSections, importHtmlSections } from './import-html-sections';
import { renderHtmlFields, type ImportedHtmlContent } from './imported-html-fields';

vi.mock('@/components/molecules/video-player/magic-player', () => ({ VideoModal: () => null }));

vi.hoisted(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {
        /* no-op test double */
      }

      unobserve() {
        /* no-op test double */
      }

      disconnect() {
        /* no-op test double */
      }
    }
  );
});

afterAll(() => vi.unstubAllGlobals());

describe('section-based HTML import', () => {
  it('splits semantic sections in source order while retaining their layout and shared styles', () => {
    const data = importHtmlSections(
      `<!doctype html><html dir="rtl" lang="ar">
        <head><style>.reveal.in { opacity: 1; }</style></head>
        <body class="website">
          <header id="nav"><nav><a href="#programs">البرامج</a></nav></header>
          <main id="top" class="layout">
            <!-- Hero -->
            <section id="hero"><h1 class="reveal">الأكاديمية</h1></section>
            <section id="programs"><h2>البرامج</h2><article>Course card</article></section>
          </main>
          <footer id="contacts">Contact</footer>
          <script>window.importedScriptRan = true;</script>
        </body>
      </html>`,
      '.website { color: #333; }',
      'Imported'
    );

    expect(data.content.map(({ props }) => props.label)).toEqual([
      'nav',
      'الأكاديمية',
      'البرامج',
      'contacts',
    ]);
    expect(new Set(data.content.map(({ props }) => props.id)).size).toBe(4);
    expect(data.content[1].props.html).toContain('<main id="top" class="layout">');
    expect(data.content[1].props.html).toContain('class="reveal in"');
    expect(data.content[2].props.html).toContain('<main class="layout">');
    expect(
      renderHtmlFields(data.content[2].props.html, data.content[2].props as ImportedHtmlContent)
    ).toContain('<article>Course card</article>');
    expect(JSON.stringify(data)).not.toContain('importedScriptRan');

    render(
      <Render
        data={data}
        config={{
          root: { render: ImportedHtmlRoot },
          components: { ImportedHtml: ImportedHtmlSection() },
        }}
      />
    );

    const preview = screen.getByTitle('البرامج');
    const srcDoc = preview.getAttribute('srcdoc') ?? '';
    expect(preview).toHaveAttribute(
      'sandbox',
      'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-top-navigation-by-user-activation'
    );
    expect(srcDoc).toContain('<html lang="ar" dir="rtl">');
    expect(srcDoc).toContain('.website { color: #333; }');
    expect(srcDoc).toContain('Course card');
    // eslint-disable-next-line testing-library/no-node-access -- parsing generated HTML, not rendered output
    const script = new DOMParser().parseFromString(srcDoc, 'text/html').querySelector('script');
    const hash = createHash('sha256')
      .update(script?.textContent ?? '')
      .digest('base64');
    expect(srcDoc).toContain(`script-src 'sha256-${hash}'`);

    const source = (preview as HTMLIFrameElement).contentWindow;
    act(() => {
      globalThis.dispatchEvent(
        new MessageEvent('message', {
          source,
          data: { type: 'puck-import-height', height: 1250 },
        })
      );
      globalThis.dispatchEvent(
        new MessageEvent('message', {
          source,
          data: { type: 'puck-import-height', height: 0 },
        })
      );
    });
    expect(preview).toHaveStyle({ height: '1250px' });
  });

  it('keeps a section that overlaps the one above it (negative top margin) in the same block', () => {
    const data = importHtmlSections(
      `<html><head><style>.hero{padding:120px 0}.facts{margin-top:-40px;position:relative;z-index:3}</style></head>
        <body><header id="nav">Nav</header>
          <main>
            <section class="hero"><h1>Hero</h1></section>
            <div class="wrap"><div class="facts">Facts</div></div>
            <section id="next"><h2>Next</h2></section>
          </main>
        </body></html>`,
      '',
      'Imported'
    );

    expect(data.content).toHaveLength(3);
    expect(data.content[1].props.html).toContain('class="hero"');
    expect(data.content[1].props.html).toContain('class="facts"');
    expect(data.content[2].props.html).not.toContain('facts');
  });

  it('creates native blocks for plain text and dividers and keeps richer content intact', () => {
    const data = importHtmlSections(
      '<h1>Intro</h1><p>Welcome</p><hr><section><h2>Features</h2><ul><li>One</li></ul></section>',
      '',
      'Imported'
    );

    expect(data.content.map(({ type }) => type)).toEqual(['TextBlock', 'Divider', 'ImportedHtml']);
    expect(data.content[0].props).toMatchObject({ heading: 'Intro', body: 'Welcome' });
    expect(
      renderHtmlFields(data.content[2].props.html, data.content[2].props as ImportedHtmlContent)
    ).toContain('<ul><li>One</li></ul>');
  });

  it('recognizes heading-led sections inside a div-based layout', () => {
    const data = importHtmlSections(
      '<div class="page"><div><h1>Welcome</h1></div><div><h2>About us</h2></div></div>',
      '',
      'Imported'
    );

    expect(data.content.map(({ props }) => props.label)).toEqual(['Welcome', 'About us']);
  });

  it('expands an existing full-page custom component and preserves its edited values', () => {
    const component: ICustomComponentItem = {
      _id: 'component',
      organizationId: 'organization',
      createdBy: 'user',
      name: 'Legacy HTML',
      slug: 'legacy-html',
      category: 'Custom',
      renderMode: CustomComponentRenderMode.SANDBOXED_IFRAME,
      htmlTemplate:
        '<!doctype html><html lang="ar" dir="rtl"><main><section><h1>{{heading}}</h1></section><section><h2>Second</h2><p>Full content</p></section></main><footer>End</footer></html>',
      cssTemplate: '.content { color: red; }',
      fields: [{ key: 'heading', label: 'Heading', type: 'text', defaultValue: 'Original' }],
    };
    const data = {
      root: { props: { title: 'Saved page' } },
      content: [{ type: 'CustomComp_legacy-html', props: { id: 'legacy', heading: 'Edited' } }],
    };
    const expanded = expandLegacyHtmlPage(data, [component]);

    expect(expanded.root.props?.title).toBe('Saved page');
    expect(expanded.content.map(({ props }) => props.label)).toEqual([
      'Edited',
      'Second',
      'footer',
    ]);
    expect(renderHtmlFields(expanded.content[1].props.html, expanded.content[1].props)).toContain(
      'Full content'
    );
    expect(expandLegacyHtmlPage(expanded, [component])).toBe(expanded);
    const rootProps = { title: 'Saved page', keepHtmlTogether: true };
    const singleBlock = { ...data, root: { props: rootProps } };
    expect(expandLegacyHtmlPage(singleBlock, [component])).toBe(singleBlock);
  });

  it('appends independent sections without replacing styles from other imports', () => {
    const existing = importHtmlSections(
      '<section><h1>Existing</h1></section>',
      'h1 { color: red; }',
      'Page'
    );
    const html =
      '<style>h2 { color: blue; }</style><section><h2>A</h2></section><section><h2>B</h2></section>';
    const once = appendHtmlSections(existing, html, 'New');
    const twice = appendHtmlSections(once, html, 'New again');
    expect(twice.content).toHaveLength(5);
    expect(twice.content[0]).toBe(existing.content[0]);
    expect(twice.content[1].props.stylesKey).toBe(twice.content[2].props.stylesKey);
    expect(twice.content[1].props.stylesKey).not.toBe(twice.content[3].props.stylesKey);
    expect(new Set(twice.content.map(({ props }) => props.id)).size).toBe(5);
  });

  it('makes text, link URLs, image URLs and descriptions editable without changing layout', () => {
    const {
      content: [block],
    } = importHtmlSections(
      '<section class="intro"><h1>Hello <em>world</em></h1><a href="#old">Read more</a><img src="old.png" alt="Old photo"></section>',
      '',
      'Imported'
    );
    const { props } = block;
    const heading = props.editFields.find((field: { label: string }) =>
      field.label.startsWith('h1')
    );
    const [link] = Object.keys(props.links);
    const [src, alt] = Object.keys(props.media);
    props.text[heading.key] = '<New>';
    props.links[link] = '#new';
    props.media[src] = 'new.png';
    props.media[alt] = 'New photo';

    // eslint-disable-next-line testing-library/render-result-naming-convention -- not a Testing Library render result
    const html = renderHtmlFields(props.html, props as ImportedHtmlContent);
    expect(html).toContain('<h1>&lt;New&gt; <em>world</em></h1>');
    expect(html).toContain('href="#new"');
    expect(html).toContain('src="new.png" alt="New photo"');
    expect(html).toContain('class="intro"');
  });
});

describe('floating actions', () => {
  const html = `<!doctype html><html><head><style>.wa-float{position:fixed}</style></head><body>
    <section><h2>Hi</h2></section>
    <a class="wa-float" href="https://wa.me/1?text=a" target="_blank"><svg viewBox="0 0 1 1"></svg>Ask us</a>
    <div class="mbar"><a class="btn" href="https://wa.me/1">Book</a><a class="btn-ask" href="https://wa.me/2"><svg></svg>Ask</a></div>
  </body></html>`;

  it('lifts the WhatsApp pill and mobile bar into root props', () => {
    const { root } = importHtmlSections(html, '', 'Home');
    expect(root.props.floatingActions).toEqual({
      whatsapp: { href: 'https://wa.me/1?text=a', label: 'Ask us' },
      bar: [
        { href: 'https://wa.me/1', label: 'Book' },
        { href: 'https://wa.me/2', label: 'Ask', whatsapp: true },
      ],
    });
  });

  it('turns click-to-play videos into editable video fields', () => {
    const { content } = importHtmlSections(
      '<body><section><button data-video="media/a.mp4" aria-label="Play"><b>Clip</b></button></section></body>',
      '',
      'Home'
    );
    const props = content[0].props as unknown as {
      editFields: { kind?: string }[];
      media: Record<string, string>;
    };
    expect(props.editFields.some((field) => field.kind === 'video')).toBe(true);
    expect(Object.values(props.media)).toContain('media/a.mp4');
  });
});

describe('floating actions rendering', () => {
  const actions = {
    whatsapp: { href: 'https://wa.me/1', label: 'Ask us' },
    bar: [{ href: 'https://wa.me/2', label: 'Book' }],
  };

  it('draws the WhatsApp pill and mobile bar on the live page', () => {
    render(
      <ImportedHtmlRoot floatingActions={actions}>
        <div />
      </ImportedHtmlRoot>
    );
    expect(screen.getByLabelText('Ask us')).toHaveAttribute('href', 'https://wa.me/1');
    expect(screen.getByText('Book')).toHaveAttribute('href', 'https://wa.me/2');
  });
});
