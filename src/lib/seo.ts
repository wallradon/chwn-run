import { useEffect } from 'react';

export const SITE_NAME = 'ชวนวิ่ง';
export const SITE_URL = 'https://chwn-run.vercel.app';
export const SITE_IMAGE_URL = `${SITE_URL}/og-image.png`;
export const SITE_TITLE = 'ชวนวิ่ง | หาคนวิ่ง หาที่วิ่ง กิจกรรมวิ่งทั่วประเทศ';
export const SITE_DESCRIPTION =
  'ชวนวิ่ง คอมมูนิตี้ชวนเพื่อนออกวิ่ง ใช้แผนที่ค้นหาที่วิ่ง กิจกรรมวิ่ง และหาคนวิ่งทั่วประเทศ ดูจุดนัดพบ จังหวะการวิ่ง แล้วชวนกันไปออกกำลังกายแบบไม่ทิ้งกัน';
export const SITE_KEYWORDS =
  'ชวนวิ่ง, หาที่วิ่ง, กิจกรรมวิ่ง, หาคนวิ่ง, ชวนเพื่อนวิ่ง, แผนที่วิ่ง, เส้นทางวิ่ง, สถานที่วิ่ง, วิ่งออกกำลังกาย, วิ่งกลุ่ม';

function setMeta(attribute: 'name' | 'property', key: string, content: string): void {
  let element = document.head.querySelector<HTMLMetaElement>(
    `meta[${attribute}="${key}"]`,
  );
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function setCanonical(href: string): void {
  let element = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

interface PageSeoOptions {
  title?: string;
  description?: string;
  path?: string;
  noindex?: boolean;
  jsonLd?: Record<string, unknown> | null;
}

/**
 * Keep the document head accurate for the current client-side route. The
 * static index.html carries the same defaults so crawlers that do not execute
 * JavaScript still see the core title, description, Open Graph and Twitter tags.
 */
export function usePageSeo({
  title = SITE_TITLE,
  description = SITE_DESCRIPTION,
  path = '/',
  noindex = false,
  jsonLd = null,
}: PageSeoOptions = {}): void {
  const canonical = `${SITE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const json = jsonLd ? JSON.stringify(jsonLd) : '';

  useEffect(() => {
    document.title = title;
    setMeta('name', 'description', description);
    setMeta('name', 'keywords', SITE_KEYWORDS);
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    setCanonical(canonical);
    setMeta('property', 'og:title', SITE_NAME);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:url', canonical);
    setMeta('property', 'og:image', SITE_IMAGE_URL);
    setMeta('name', 'twitter:title', SITE_NAME);
    setMeta('name', 'twitter:description', description);
    setMeta('name', 'twitter:image', SITE_IMAGE_URL);

    let script: HTMLScriptElement | null = null;
    if (json) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.dataset.seo = 'page';
      script.text = json;
      document.head.appendChild(script);
    }
    return () => {
      script?.remove();
    };
  }, [title, description, path, canonical, noindex, json]);
}
