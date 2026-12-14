import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/actions/gallery/gallery.actions', () => ({
  createGalleryItem: vi.fn(),
  generateGalleryPresignedUrl: vi.fn(),
}));
vi.mock('@/lib/hooks/gallery/useGallery', () => ({ uploadToS3: vi.fn() }));

import { externalizeEmbeddedImages } from './externalize-embedded-images';

const PNG = `data:image/png;base64,${'A'.repeat(400)}`;
const WEBP = `data:image/webp;base64,${'B'.repeat(400)}`;

describe('externalizeEmbeddedImages', () => {
  it('uploads each distinct embedded image once and rewrites html and css', async () => {
    const upload = vi.fn(async (file: File) => `https://cdn.test/${file.name}`);
    const html = `<link rel="icon" href="${WEBP}"><img src="${PNG}"><img src="${PNG}"><div style="x:url('${WEBP}')"></div>`;
    const result = await externalizeEmbeddedImages(
      html,
      `.a{background:url(${PNG})}`,
      upload,
      'My Page'
    );
    expect(upload).toHaveBeenCalledTimes(2);
    expect(result.html).not.toContain('base64');
    expect(result.css).toBe('.a{background:url(https://cdn.test/My-Page-1.png)}');
    expect(result.count).toBe(2);
  });

  it('ignores icons and scripts and leaves html without embedded images untouched', async () => {
    const upload = vi.fn();
    const html = `<link rel="icon" href="${PNG}"><script>var x="${WEBP}"</script><p>hi</p>`;
    const result = await externalizeEmbeddedImages(html, '', upload);
    expect(upload).not.toHaveBeenCalled();
    expect(result.html).toBe(html);
  });
});
