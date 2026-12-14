import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { getCookie } from '@/lib/utils/serverUtils';
import { AUTH_COOKIE_NAME } from '@/lib/data/constants';
import {
  CustomComponentRenderMode,
  type CustomComponentFieldDef,
  type ICustomComponentItem,
  type IPageAssetItem,
} from '@darnozom/shared-types';

interface AiPageRequestBody {
  mode: 'generate_page' | 'copilot_edit' | 'parameterize_html' | 'sync_links';
  links?: { id: string; href: string; text?: string }[];
  pages?: { slug: string; title?: string }[];
  prompt?: string;
  pageTitle?: string;
  currentData?: {
    content?: { type: string; props: Record<string, unknown> }[];
    root?: Record<string, unknown>;
  };
  html?: string;
  css?: string;
  componentName?: string;
  attachedAssets?: Pick<IPageAssetItem, 'fileName' | 'publicUrl' | 'kind' | 'mimeType'>[];
  customComponents?: Pick<ICustomComponentItem, 'name' | 'slug' | 'fields'>[];
}

const VALID_BUILT_IN_TYPES = new Set([
  'Header',
  'HeroSection',
  'HeroWithVideo',
  'FeatureGrid',
  'FeatureCards',
  'CourseShowcase',
  'StatsSection',
  'TestimonialSection',
  'CTASection',
  'FAQSection',
  'Footer',
  'InstructorSection',
  'BlogSection',
  'Timeline',
  'TeamSection',
  'LogoCloud',
  'Image',
  'NewsLetter',
  'PricingSection',
  'Button',
  'Divider',
  'Spacer',
  'Video',
  'GallerySection',
  'ContactForm',
  'Countdown',
  'Alert',
  'Quote',
  'TextBlock',
  'TwoColumn',
  'CustomHtml',
  'FileBlock',
]);

function makeId(type: string): string {
  return `${type}-${Math.random().toString(36).slice(2, 10)}`;
}

function extractFirstJsonObject(raw: string): Record<string, unknown> | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/**
 * Deterministic HTML parameterizer used both as a fast baseline and fallback:
 * extracts inline <style> blocks and turns headings, paragraphs, buttons/links,
 * and images into Puck-editable `{{fieldKey}}` placeholders.
 */
function deterministicParameterizeHtml(
  rawHtml: string,
  explicitCss = '',
  suggestedName = 'Imported Block'
) {
  let extractedCss = explicitCss;
  let workingHtml = rawHtml.replaceAll(
    /<style\b[^>]*>([\s\S]*?)<\/style>/gi,
    (_m, cssBody: string) => {
      extractedCss += `\n${cssBody}`;
      return '';
    }
  );

  // Extract body innerHTML if a full document was uploaded
  const bodyMatch = workingHtml.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) {
    workingHtml = bodyMatch[1];
  }

  const hasScript = /<script\b/i.test(rawHtml);
  const fields: CustomComponentFieldDef[] = [];
  let counter = 1;

  // Parameterize up to 8 text elements (h1-h3, p, button)
  workingHtml = workingHtml.replaceAll(
    /<(h1|h2|h3|p|button)(\s[^>]*?)?>([^<>]{2,240})<\/\1>/gi,
    (full, tag: string, attrs: string | undefined, innerText: string) => {
      if (fields.length >= 10) return full;
      const trimmed = innerText.trim();
      if (!trimmed || trimmed.includes('{{')) return full;
      const lowerTag = tag.toLowerCase();
      const key = `${lowerTag}_${counter++}`;
      fields.push({
        key,
        label: `${tag.toUpperCase()} Text ${fields.length + 1}`,
        type: trimmed.length > 70 ? 'textarea' : 'text',
        defaultValue: trimmed,
      });
      return `<${tag}${attrs ?? ''}>{{${key}}}</${tag}>`;
    }
  );

  // Parameterize up to 4 image src attributes
  let imgIdx = 1;
  workingHtml = workingHtml.replaceAll(
    /(<img\b[^>]*?\bsrc=)(["'])([^"']+)\2/gi,
    (full, prefix: string, quote: string, srcVal: string) => {
      if (imgIdx > 4 || srcVal.includes('{{')) return full;
      const key = `image_${imgIdx++}`;
      fields.push({
        key,
        label: `Image URL ${imgIdx - 1}`,
        type: 'image',
        defaultValue: srcVal,
      });
      return `${prefix}${quote}{{${key}}}${quote}`;
    }
  );

  const slug =
    suggestedName
      .toLowerCase()
      .replaceAll(/[^a-z0-9-]+/g, '-')
      .replaceAll(/^-+|-+$/g, '') || `imported-${Date.now().toString(36)}`;

  return {
    name: suggestedName,
    slug: `${slug}-${Math.random().toString(36).slice(2, 6)}`,
    renderMode: hasScript
      ? CustomComponentRenderMode.SANDBOXED_IFRAME
      : CustomComponentRenderMode.INLINE_SANITIZED,
    htmlTemplate: workingHtml.trim(),
    cssTemplate: extractedCss.trim(),
    fields,
  };
}

function buildFallbackGeneratedPage(
  prompt: string,
  pageTitle: string,
  attachedAssets: NonNullable<AiPageRequestBody['attachedAssets']>
) {
  const isArabic = /[\u0600-\u06FF]/.test(prompt) || /arabic|عربي/i.test(prompt);
  const content: { type: string; props: Record<string, unknown> }[] = [
    { type: 'Header', props: { id: makeId('Header') } },
    {
      type: 'HeroSection',
      props: {
        id: makeId('HeroSection'),
        title: pageTitle || (isArabic ? 'مرحباً بكم في أكاديميتنا' : 'Welcome to Our Academy'),
        subtitle:
          prompt.slice(0, 180) ||
          (isArabic
            ? 'تعليم متميز وبرامج متكاملة بإشراف نخبة من المعلمين.'
            : 'Structured programs led by expert instructors.'),
        ctaText: isArabic ? 'سجّل الآن' : 'Enroll Now',
        secondaryCtaText: isArabic ? 'تعرّف على البرامج' : 'Explore Programs',
      },
    },
    { type: 'StatsSection', props: { id: makeId('StatsSection') } },
    { type: 'FeatureCards', props: { id: makeId('FeatureCards') } },
    { type: 'CourseShowcase', props: { id: makeId('CourseShowcase') } },
  ];

  for (const asset of attachedAssets) {
    content.push({
      type: 'FileBlock',
      props: {
        id: makeId('FileBlock'),
        title: asset.fileName,
        description: isArabic ? 'ملف مرفق من الأكاديمية' : 'Attached academy resource',
        fileUrl: asset.publicUrl,
        fileName: asset.fileName,
        displayMode:
          asset.kind === 'html'
            ? 'embed_html_file'
            : asset.mimeType === 'application/pdf'
              ? 'inline_pdf_preview'
              : asset.kind === 'image' || asset.kind === 'video'
                ? 'media_player'
                : 'download_card',
        buttonLabel: isArabic ? 'تحميل الملف' : 'Download File',
        embedHeight: 520,
      },
    });
  }

  content.push(
    { type: 'PricingSection', props: { id: makeId('PricingSection') } },
    { type: 'FAQSection', props: { id: makeId('FAQSection') } },
    {
      type: 'CTASection',
      props: {
        id: makeId('CTASection'),
        title: isArabic ? 'ابدأ رحلتك التعليمية اليوم' : 'Start Your Learning Journey Today',
        description: isArabic
          ? 'انضم إلى مئات الطلاب واحصل على متابعة مستمرة.'
          : 'Join hundreds of learners with personalized mentorship.',
      },
    },
    { type: 'Footer', props: { id: makeId('Footer') } }
  );

  return {
    content,
    root: { props: { title: pageTitle || 'Academy Page' } },
  };
}

const SYSTEM_CATALOG_PROMPT = `You are an expert landing-page architect for the Darnozom Academy Puck visual editor.
Available built-in Puck component types and their main props:
- Header: {}
- HeroSection: { title, subtitle, ctaText, secondaryCtaText, height }
- HeroWithVideo: { title, subtitle, videoUrl, ctaText }
- TextBlock: { eyebrow, heading, body }
- TwoColumn: { eyebrow, title, description }
- FeatureGrid: {}
- FeatureCards: {}
- StatsSection: {}
- CourseShowcase: {}
- InstructorSection: {}
- TeamSection: {}
- Timeline: {}
- LogoCloud: {}
- TestimonialSection: {}
- PricingSection: {}
- FAQSection: {}
- CTASection: { title, description }
- ContactForm: {}
- NewsLetter: {}
- Countdown: {}
- Quote: { quote, author }
- Alert: {}
- Image: { src, alt }
- Video: { url }
- GallerySection: {}
- Button: { label, href }
- Divider: {}
- Spacer: {}
- CustomHtml: { label, renderMode: "inline_sanitized" | "sandboxed_iframe", html, css, iframeHeight }
- FileBlock: { title, description, fileUrl, fileName, displayMode: "download_card" | "inline_pdf_preview" | "embed_html_file" | "media_player", buttonLabel, embedHeight }
- Footer: {}

Rules:
1. Always respond with ONLY a single valid JSON object (no markdown commentary outside JSON).
2. Match the language of the user's request (Arabic or English).
3. Every item in content[] MUST have { "type": "<ComponentType>", "props": { "id": "<unique-string>", ... } }.
4. When custom visuals, bespoke interactive calculators/tables, or HTML snippets are requested, either use "CustomHtml" OR return a reusable parameterized "newCustomComponent" with {{fieldKey}} placeholders so every text/color/image is editable in Puck!`;

export async function POST(request: Request) {
  const token = await getCookie(AUTH_COOKIE_NAME);
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = (await request.json()) as AiPageRequestBody;
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  const attachedAssets = body.attachedAssets ?? [];
  const customComponents = body.customComponents ?? [];

  const allowedCustomTypes = new Set(
    customComponents.map((c) => `CustomComp_${c.slug.replaceAll(/[^a-zA-Z0-9_-]/g, '_')}`)
  );

  // ── Sync links: map relative hrefs to the academy's other pages ─────────
  if (body.mode === 'sync_links') {
    const links = (body.links ?? []).slice(0, 120);
    const pages = body.pages ?? [];
    if (!apiKey || links.length === 0 || pages.length === 0) {
      return NextResponse.json({ mapping: {} });
    }
    try {
      const openai = createOpenAI({ apiKey });
      const { text } = await generateText({
        model: openai('gpt-4o-mini'),
        system: `You connect the links of imported website pages to the other pages of the same site.
Given a list of links (id, href, visible text) and the available pages (slug, title), decide for each link which page it points to.
Use the href file name, the link text and the page titles (Arabic or English) to decide. Only return a slug when you are confident; otherwise null.
Respond ONLY with JSON: {"mapping": {"<link id>": "<page slug or null>"}}`,
        prompt: JSON.stringify({ links, pages }),
      });
      const parsed = extractFirstJsonObject(text);
      const raw = (parsed?.mapping ?? {}) as Record<string, unknown>;
      const mapping: Record<string, string | null> = {};
      for (const [id, slug] of Object.entries(raw)) {
        mapping[id] = typeof slug === 'string' ? slug : null;
      }
      return NextResponse.json({ mapping });
    } catch {
      return NextResponse.json({ mapping: {} });
    }
  }

  // ── Mode 1: Parameterize HTML into an editable Puck CustomComponent ──
  if (body.mode === 'parameterize_html') {
    const rawHtml = body.html ?? '';
    const rawCss = body.css ?? '';
    const baseName = body.componentName?.trim() || 'Imported HTML Block';

    if (!apiKey) {
      return NextResponse.json({
        component: deterministicParameterizeHtml(rawHtml, rawCss, baseName),
      });
    }

    try {
      const openai = createOpenAI({ apiKey });
      const { text } = await generateText({
        model: openai('gpt-4o-mini'),
        system: `Convert raw HTML/CSS into a reusable parameterized Puck component JSON:
{
  "name": string,
  "slug": string (kebab-case),
  "renderMode": "inline_sanitized" | "sandboxed_iframe" (use sandboxed_iframe ONLY if <script> is needed),
  "htmlTemplate": string (replace key headings, texts, image URLs, CTA labels with {{fieldKey}} placeholders),
  "cssTemplate": string (clean CSS extracted from <style> or provided CSS),
  "fields": [{ "key": string, "label": string, "type": "text" | "textarea" | "image" | "url" | "color", "defaultValue": string }]
}
Respond ONLY with valid JSON.`,
        prompt: `Component Name: ${baseName}\nCSS:\n${rawCss}\n\nHTML:\n${rawHtml.slice(0, 18_000)}`,
      });

      const parsed = extractFirstJsonObject(text);
      if (parsed && typeof parsed.htmlTemplate === 'string') {
        const rawSlug = String(parsed.slug || baseName)
          .toLowerCase()
          .replaceAll(/[^a-z0-9-]+/g, '-')
          .replaceAll(/^-+|-+$/g, '');
        return NextResponse.json({
          component: {
            name: String(parsed.name || baseName),
            slug: `${rawSlug || 'custom'}-${Math.random().toString(36).slice(2, 6)}`,
            renderMode:
              parsed.renderMode === CustomComponentRenderMode.SANDBOXED_IFRAME
                ? CustomComponentRenderMode.SANDBOXED_IFRAME
                : CustomComponentRenderMode.INLINE_SANITIZED,
            htmlTemplate: parsed.htmlTemplate,
            cssTemplate: typeof parsed.cssTemplate === 'string' ? parsed.cssTemplate : rawCss,
            fields: Array.isArray(parsed.fields) ? parsed.fields : [],
          },
        });
      }
    } catch {
      // Fall back to deterministic parameterizer
    }

    return NextResponse.json({
      component: deterministicParameterizeHtml(rawHtml, rawCss, baseName),
    });
  }

  // ── Mode 2: Generate a full Puck page from prompt + files ────────────
  if (body.mode === 'generate_page') {
    const prompt = body.prompt?.trim() ?? '';
    const pageTitle = body.pageTitle?.trim() || 'Academy Page';

    if (!apiKey) {
      return NextResponse.json({
        pageData: buildFallbackGeneratedPage(prompt, pageTitle, attachedAssets),
      });
    }

    try {
      const openai = createOpenAI({ apiKey });
      const { text } = await generateText({
        model: openai('gpt-4o-mini'),
        system: SYSTEM_CATALOG_PROMPT,
        prompt: `Generate a complete Puck page JSON of shape:
{ "root": { "props": { "title": "${pageTitle}" } }, "content": [ { "type": "...", "props": { "id": "...", ... } } ] }

Page Title: ${pageTitle}
User Prompt: ${prompt}
Uploaded Academy Files to include if relevant: ${JSON.stringify(attachedAssets)}
Saved Academy Custom Components: ${JSON.stringify(
          customComponents.map((c) => ({
            type: `CustomComp_${c.slug.replaceAll(/[^a-zA-Z0-9_-]/g, '_')}`,
            name: c.name,
            fields: c.fields,
          }))
        )}`,
      });

      const parsed = extractFirstJsonObject(text);
      if (parsed && Array.isArray(parsed.content)) {
        const sanitizedContent = (parsed.content as { type?: unknown; props?: unknown }[])
          .filter(
            (item) =>
              typeof item?.type === 'string' &&
              (VALID_BUILT_IN_TYPES.has(item.type) || allowedCustomTypes.has(item.type))
          )
          .map((item) => {
            const type = item.type as string;
            const rawProps =
              item.props && typeof item.props === 'object' && !Array.isArray(item.props)
                ? (item.props as Record<string, unknown>)
                : {};
            return {
              type,
              props: {
                ...rawProps,
                id: typeof rawProps.id === 'string' && rawProps.id ? rawProps.id : makeId(type),
              },
            };
          });

        if (sanitizedContent.length > 0) {
          return NextResponse.json({
            pageData: {
              root: { props: { title: pageTitle } },
              content: sanitizedContent,
            },
          });
        }
      }
    } catch {
      // Fall back below
    }

    return NextResponse.json({
      pageData: buildFallbackGeneratedPage(prompt, pageTitle, attachedAssets),
    });
  }

  // ── Mode 3: In-Editor AI Copilot (edits Puck canvas & builds components) ──
  const prompt = body.prompt?.trim() ?? '';
  const currentContent = body.currentData?.content ?? [];
  const currentRoot = body.currentData?.root ?? { props: { title: 'Page' } };

  if (!apiKey) {
    const newBlock = {
      type: 'CustomHtml',
      props: {
        id: makeId('CustomHtml'),
        label: 'AI Generated Section',
        renderMode: CustomComponentRenderMode.INLINE_SANITIZED,
        html: `<section class="ai-gen-block"><h2>${prompt.slice(0, 80) || 'New Section'}</h2><p>Customize this block directly in Puck.</p></section>`,
        css: '.ai-gen-block { padding: 3rem 1.5rem; text-align: center; background: #f8fafc; border-radius: 1rem; margin: 1rem auto; max-width: 64rem; }',
        iframeHeight: 320,
      },
    };
    return NextResponse.json({
      message: 'Added a new editable Custom HTML section to your page.',
      updatedData: {
        root: currentRoot,
        content: [...currentContent, newBlock],
      },
    });
  }

  try {
    const openai = createOpenAI({ apiKey });
    const { text } = await generateText({
      model: openai('gpt-4o-mini'),
      system: `${SYSTEM_CATALOG_PROMPT}

You are editing an existing Puck page in real time. Respond ONLY with a JSON object of shape:
{
  "message": "Short summary of changes made",
  "newCustomComponent": null | {
    "name": string,
    "slug": string,
    "renderMode": "inline_sanitized" | "sandboxed_iframe",
    "htmlTemplate": string (with {{fieldKey}} placeholders),
    "cssTemplate": string,
    "fields": [{ "key": string, "label": string, "type": "text" | "textarea" | "image" | "url" | "color", "defaultValue": string }]
  },
  "content": [ ...full updated Puck content[] array... ]
}
If you create "newCustomComponent" with slug "my-widget", you may also include an item in "content" with "type": "CustomComp_my_widget" and default prop values!`,
      prompt: `User Instruction: ${prompt}
Attached Files: ${JSON.stringify(attachedAssets)}
Existing Custom Components: ${JSON.stringify(
        customComponents.map((c) => ({
          type: `CustomComp_${c.slug.replaceAll(/[^a-zA-Z0-9_-]/g, '_')}`,
          name: c.name,
          fields: c.fields,
        }))
      )}
Current Page Content JSON:
${JSON.stringify(currentContent).slice(0, 24_000)}`,
    });

    const parsed = extractFirstJsonObject(text);
    if (parsed && Array.isArray(parsed.content)) {
      let createdComp: Record<string, unknown> | null = null;
      let dynamicNewType: string | null = null;

      if (parsed.newCustomComponent && typeof parsed.newCustomComponent === 'object') {
        const nc = parsed.newCustomComponent as Record<string, unknown>;
        if (typeof nc.htmlTemplate === 'string' && typeof nc.name === 'string') {
          const cleanSlug =
            String(nc.slug || nc.name)
              .toLowerCase()
              .replaceAll(/[^a-z0-9-]+/g, '-')
              .replaceAll(/^-+|-+$/g, '') || `ai-comp-${Date.now().toString(36)}`;
          const uniqueSlug = `${cleanSlug}-${Math.random().toString(36).slice(2, 5)}`;
          const oldTypeKey = `CustomComp_${String(nc.slug || cleanSlug).replaceAll(/[^a-zA-Z0-9_-]/g, '_')}`;
          dynamicNewType = `CustomComp_${uniqueSlug.replaceAll(/[^a-zA-Z0-9_-]/g, '_')}`;

          createdComp = {
            name: nc.name,
            slug: uniqueSlug,
            renderMode:
              nc.renderMode === CustomComponentRenderMode.SANDBOXED_IFRAME
                ? CustomComponentRenderMode.SANDBOXED_IFRAME
                : CustomComponentRenderMode.INLINE_SANITIZED,
            htmlTemplate: nc.htmlTemplate,
            cssTemplate: typeof nc.cssTemplate === 'string' ? nc.cssTemplate : '',
            fields: Array.isArray(nc.fields) ? nc.fields : [],
          };

          // Rewrite any reference to oldTypeKey in content[] to dynamicNewType
          for (const item of parsed.content as { type?: string }[]) {
            if (item && item.type === oldTypeKey) {
              item.type = dynamicNewType;
            }
          }
        }
      }

      const validContent = (parsed.content as { type?: unknown; props?: unknown }[])
        .filter(
          (item) =>
            typeof item?.type === 'string' &&
            (VALID_BUILT_IN_TYPES.has(item.type) ||
              allowedCustomTypes.has(item.type) ||
              item.type === dynamicNewType)
        )
        .map((item) => {
          const type = item.type as string;
          const rawProps =
            item.props && typeof item.props === 'object' && !Array.isArray(item.props)
              ? (item.props as Record<string, unknown>)
              : {};
          return {
            type,
            props: {
              ...rawProps,
              id: typeof rawProps.id === 'string' && rawProps.id ? rawProps.id : makeId(type),
            },
          };
        });

      return NextResponse.json({
        message:
          typeof parsed.message === 'string' ? parsed.message : 'Updated page content with AI.',
        newCustomComponent: createdComp,
        updatedData: {
          root: currentRoot,
          content: validContent,
        },
      });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ error: 'Could not generate valid Puck edits' }, { status: 422 });
}
