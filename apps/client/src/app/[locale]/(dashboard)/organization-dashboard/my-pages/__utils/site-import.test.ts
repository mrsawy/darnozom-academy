import { describe, expect, it } from 'vitest';
import type { Data } from '@puckeditor/core';
import {
  collectMediaRefs,
  isIgnoredSitePath,
  linkPagesByPath,
  pageIndex,
  resolveRef,
  rewriteMediaRefs,
  sitePath,
  slugForPath,
} from './site-import';

describe('site import paths', () => {
  it('drops the picked folder name', () => {
    expect(sitePath({ name: 'a.html', webkitRelativePath: 'site/en/a.html' })).toBe('en/a.html');
    expect(sitePath({ name: 'a.html' })).toBe('a.html');
  });

  it('ignores drafts, old versions and tooling folders', () => {
    expect(isIgnoredSitePath('قديم/index.html')).toBe(true);
    expect(isIgnoredSitePath('مواد التصميم/x.png')).toBe(true);
    expect(isIgnoredSitePath('en/index.html')).toBe(false);
  });

  it('builds one slug per file, keeping language home pages short', () => {
    expect(slugForPath('index.html')).toBe('index');
    expect(slugForPath('stage-ashbal.html')).toBe('stage-ashbal');
    expect(slugForPath('en/index.html')).toBe('en');
    expect(slugForPath('en/stage-ashbal.html')).toBe('en-stage-ashbal');
  });

  it('resolves relative references against the page folder', () => {
    expect(resolveRef('en/index.html', '../media/img/a.jpg')).toBe('media/img/a.jpg');
    expect(resolveRef('index.html', 'media/a.jpg?x=1')).toBe('media/a.jpg');
    expect(resolveRef('index.html', 'https://x.com/a.jpg')).toBeNull();
    expect(resolveRef('index.html', '../escape.jpg')).toBeNull();
  });
});

describe('media references', () => {
  const html =
    '<img src="../media/img/a.jpg"><button data-video="../media/video/v.mp4"><img src="../media/posters/v.jpg"></button><a href="about.html">x</a><div style="background:url(\'../media/img/b.webp\')"></div>';

  it('collects media only', () => {
    expect([...collectMediaRefs(html, '', 'en/index.html')].toSorted()).toEqual([
      'media/img/a.jpg',
      'media/img/b.webp',
      'media/posters/v.jpg',
      'media/video/v.mp4',
    ]);
  });

  it('rewrites them to uploaded URLs and leaves links alone', () => {
    const urls = new Map([
      ['media/img/a.jpg', 'https://cdn/a.jpg'],
      ['media/video/v.mp4', 'https://cdn/v.mp4'],
      ['media/img/b.webp', 'https://cdn/b.webp'],
    ]);
    const out = rewriteMediaRefs(html, '', 'en/index.html', urls).html;
    expect(out).toContain('src="https://cdn/a.jpg"');
    expect(out).toContain('data-video="https://cdn/v.mp4"');
    expect(out).toContain('url("https://cdn/b.webp")');
    expect(out).toContain('src="../media/posters/v.jpg"');
    expect(out).toContain('href="about.html"');
  });
});

describe('links between pages', () => {
  const pages = pageIndex([
    { path: 'index.html', slug: 'index' },
    { path: 'about.html', slug: 'about' },
    { path: 'en/index.html', slug: 'en' },
    { path: 'en/about.html', slug: 'en-about' },
  ]);
  const data = {
    root: { props: {} },
    content: [
      {
        type: 'ImportedHtml',
        props: {
          id: 'a',
          links: {
            f1: 'about.html',
            f2: '../index.html#top',
            f3: '../en/',
            f4: 'https://x.com',
            f5: '../en/about.html',
          },
        },
      },
    ],
  } as unknown as Data;

  it('points each link at the page of the same folder', () => {
    const out = linkPagesByPath(data, 'en/index.html', pages, 'acad');
    const links = (out.content[0].props as { links: Record<string, string> }).links;
    expect(links).toEqual({
      f1: 'page:en-about',
      f2: 'page:index#top',
      f3: 'page:en',
      f4: 'https://x.com',
      f5: 'page:en-about',
    });
  });
});
