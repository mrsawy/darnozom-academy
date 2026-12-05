'use client';

import React from 'react';
import type { ComponentConfig, Config, Fields } from '@puckeditor/core';
import {
  CustomComponentRenderMode,
  type ICustomComponentItem,
  buildSandboxedIframeSrcDoc,
  renderParameterizedComponentHtml,
  sanitizeCssString,
} from '@darnozom/shared-types';
import { HeroSection, HeroWithVideo } from '../__sections/hero';
import FeaturedGridSection from '../__sections/featured-grid/featuredGrid.sections';
import FeatureCardsSection from '../__sections/featured-grid/featureCards.section';
import CourseShowcase from '../__sections/courseShowcase';
import StatsSection from '../__sections/stats';
import TestimonialSection from '../__sections/testimonial';
import CTASection from '../__sections/cta';
import FAQSection from '../__sections/faq';
import FooterSection from '../__sections/footer';
import InstructorSection from '../__sections/instructor';
import BlogSection from '../__sections/blog';
import TimelineSection from '../__sections/timeline';
import TeamSection from '../__sections/team';
import LogoCloudSection from '../__sections/logoCloud';
import HeaderSection from '../__sections/header';
import ImageSection from '../__sections/image';
import NewsLetterSection from '../__sections/newsLetter';
import PricingSection from '../__sections/pricing';
import ButtonSection from '../__sections/button';
import DividerSection from '../__sections/divider';
import SpacerSection from '../__sections/spacer';
import VideoSection from '../__sections/video';
import GallerySection from '../__sections/gallery';
import ContactFormSection from '../__sections/contact-form';
import CountdownSection from '../__sections/countdown';
import AlertSection from '../__sections/alert';
import QuoteSection from '../__sections/quote';
import TextBlockSection from '../__sections/text-block';
import TwoColumnSection from '../__sections/two-column';
import CustomHtmlSection from '../__sections/custom-html';
import ImportedHtmlSection, { ImportedHtmlRoot } from '../__sections/imported-html';
import FileBlockSection from '../__sections/file-block';

export function getCustomComponentTypeKey(slug: string): string {
  return `CustomComp_${slug.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

function toPuckComponentFromSaved(item: ICustomComponentItem): ComponentConfig<Record<string, unknown>> {
  const fields: Fields<Record<string, unknown>> = {};
  const defaultProps: Record<string, unknown> = {};

  for (const f of item.fields ?? []) {
    defaultProps[f.key] = f.defaultValue ?? '';
    if (f.type === 'textarea') {
      fields[f.key] = { type: 'textarea', label: f.label };
    } else if (f.type === 'number') {
      fields[f.key] = {
        type: 'number',
        label: f.label,
        defaultValue: typeof f.defaultValue === 'number' ? f.defaultValue : 0,
      } as Fields<Record<string, unknown>>[string];
    } else if (f.type === 'select' && Array.isArray(f.options) && f.options.length > 0) {
      fields[f.key] = {
        type: 'select',
        label: f.label,
        options: f.options,
      };
    } else {
      fields[f.key] = { type: 'text', label: f.label };
    }
  }

  return {
    label: item.name,
    fields,
    defaultProps,
    render: (props) => {
      const renderedHtml = renderParameterizedComponentHtml(
        item.htmlTemplate,
        item.fields ?? [],
        props as Record<string, unknown>,
        item.renderMode
      );

      if (item.renderMode === CustomComponentRenderMode.SANDBOXED_IFRAME) {
        const srcDoc = buildSandboxedIframeSrcDoc(renderedHtml, item.cssTemplate);
        return (
          <div className="w-full overflow-hidden">
            <iframe
              title={item.name}
              sandbox="allow-scripts allow-forms allow-popups"
              srcDoc={srcDoc}
              style={{
                width: '100%',
                height: `${item.iframeHeight ?? 420}px`,
                border: 'none',
              }}
            />
          </div>
        );
      }

      const safeCss = item.cssTemplate ? sanitizeCssString(item.cssTemplate) : '';
      return (
        <div className="w-full">
          {safeCss ? <style dangerouslySetInnerHTML={{ __html: safeCss }} /> : null}
          <div dangerouslySetInnerHTML={{ __html: renderedHtml }} />
        </div>
      );
    },
  };
}

export function buildPuckConfig(customComponents: ICustomComponentItem[] = []): Config {
  const customTypeKeys: string[] = [];
  const dynamicComponents: Record<string, ComponentConfig<Record<string, unknown>>> = {};

  for (const item of customComponents) {
    const typeKey = getCustomComponentTypeKey(item.slug);
    customTypeKeys.push(typeKey);
    dynamicComponents[typeKey] = toPuckComponentFromSaved(item);
  }

  return {
    root: { render: ImportedHtmlRoot },
    categories: {
      CustomAndFiles: {
        title: 'Custom HTML, Files & Saved Blocks',
        components: ['CustomHtml', 'ImportedHtml', 'FileBlock', ...customTypeKeys],
      },
      Header: {
        title: 'Layout',
        components: ['Header', 'Footer', 'Divider', 'Spacer'],
      },
      Hero: {
        title: 'Hero Sections',
        components: ['HeroSection', 'HeroWithVideo'],
      },
      Content: {
        title: 'Content',
        components: ['TextBlock', 'TwoColumn', 'Quote', 'Image', 'GallerySection', 'Video'],
      },
      Features: {
        title: 'Features & Stats',
        components: ['FeatureGrid', 'FeatureCards', 'StatsSection', 'LogoCloud'],
      },
      Courses: {
        title: 'Courses & Team',
        components: ['CourseShowcase', 'InstructorSection', 'TeamSection', 'Timeline'],
      },
      Conversion: {
        title: 'Conversion',
        components: [
          'CTASection',
          'PricingSection',
          'Countdown',
          'NewsLetter',
          'ContactForm',
          'Button',
        ],
      },
      Misc: {
        title: 'Social Proof & Misc',
        components: ['TestimonialSection', 'FAQSection', 'BlogSection', 'Alert'],
      },
    },
    components: {
      Header: HeaderSection(),
      HeroSection: HeroSection(),
      HeroWithVideo: HeroWithVideo(),
      FeatureGrid: FeaturedGridSection(),
      FeatureCards: FeatureCardsSection(),
      CourseShowcase: CourseShowcase(),
      StatsSection: StatsSection(),
      TestimonialSection: TestimonialSection(),
      CTASection: CTASection(),
      FAQSection: FAQSection(),
      Footer: FooterSection(),
      InstructorSection: InstructorSection(),
      BlogSection: BlogSection(),
      Timeline: TimelineSection(),
      TeamSection: TeamSection(),
      LogoCloud: LogoCloudSection(),
      Image: ImageSection(),
      NewsLetter: NewsLetterSection(),
      PricingSection: PricingSection(),
      Button: ButtonSection(),
      Divider: DividerSection(),
      Spacer: SpacerSection(),
      Video: VideoSection(),
      GallerySection: GallerySection(),
      ContactForm: ContactFormSection(),
      Countdown: CountdownSection(),
      Alert: AlertSection(),
      Quote: QuoteSection(),
      TextBlock: TextBlockSection(),
      TwoColumn: TwoColumnSection(),
      CustomHtml: CustomHtmlSection(),
      ImportedHtml: ImportedHtmlSection(),
      FileBlock: FileBlockSection(),
      ...dynamicComponents,
    } as unknown as Config['components'],
  };
}
