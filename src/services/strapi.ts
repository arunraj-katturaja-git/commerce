const STRAPI_URL = process.env.STRAPI_URL || 'http://localhost:1337';
const STRAPI_API_TOKEN = process.env.STRAPI_API_TOKEN;

export type AppLocale = 'en' | 'ta';

type UnknownRecord = Record<string, unknown>;

interface StrapiCollectionResponse<T> {
  data?: T[];
}

interface StrapiSingleResponse<T> {
  data?: T | null;
}

export interface CommerceProductVariant {
  id: string;
  label: string;
  price: number;
  compareAtPrice?: number;
  stockQuantity: number;
}

export interface CommerceProduct {
  id: string;
  slug: string;
  name: string;
  description: string;
  longDescription?: string;
  imageUrl?: string;
  inStock: boolean;
  startingPrice: number;
  variants: CommerceProductVariant[];
}

export interface CommerceSiteSettings {
  siteName?: string;
  tagline?: string;
  supportPhone?: string;
  mobile?: string;
  addressLines?: string[];
  footerNote?: string;
  logoUrl?: string;
}

export interface CommerceHomePageContent {
  home: {
    eyebrow?: string;
    title?: string;
    subtitle?: string;
    primaryCta?: string;
    secondaryCta?: string;
    featuredTitle?: string;
    featuredSubtitle?: string;
    supportTitle?: string;
    supportBody?: string;
  };
  qualityPoints?: string[];
  storyboardTitle?: string;
  storyboardSubtitle?: string;
  heroBannerImageUrl?: string;
  featuredBackgroundImageUrl?: string;
  supportBackgroundImageUrl?: string;
}

export interface CommerceBanner {
  id: string;
  title: string;
  subtitle?: string;
  ctaText?: string;
  ctaLink?: string;
  imageUrl?: string;
  sortOrder: number;
}

export interface CommerceFaq {
  id: string;
  question: string;
  answer: string;
  topic: string;
  sortOrder: number;
}

type InternalVariant = CommerceProductVariant & {
  sku?: string;
  productId?: string;
};

export function normalizeLocale(value: unknown): AppLocale {
  return value === 'ta' ? 'ta' : 'en';
}

function asRecord(value: unknown): UnknownRecord | null {
  if (!value || typeof value !== 'object') {
    return null;
  }

  return value as UnknownRecord;
}

function unwrapEntity(value: unknown): UnknownRecord | null {
  const record = asRecord(value);
  if (!record) {
    return null;
  }

  const wrappedData = record.data;
  if (wrappedData && !Array.isArray(wrappedData)) {
    return unwrapEntity(wrappedData);
  }

  const attributes = asRecord(record.attributes);
  if (!attributes) {
    return record;
  }

  return {
    ...attributes,
    id: record.id ?? attributes.id,
    documentId: record.documentId ?? attributes.documentId,
  };
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) {
    return value;
  }

  const wrappedData = asRecord(value)?.data;
  if (Array.isArray(wrappedData)) {
    return wrappedData;
  }

  return [];
}

function asNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function makeAbsoluteUrl(pathOrUrl?: string): string | undefined {
  if (!pathOrUrl) {
    return undefined;
  }

  if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) {
    return pathOrUrl;
  }

  return `${STRAPI_URL}${pathOrUrl}`;
}

async function fetchFromStrapi<T>(path: string): Promise<T> {
  const normalizedPath = path.startsWith('/') ? path.slice(1) : path;
  const url = new URL(normalizedPath, `${STRAPI_URL}/api/`);

  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...(STRAPI_API_TOKEN ? { Authorization: `Bearer ${STRAPI_API_TOKEN}` } : {}),
    },
  });

  if (!response.ok) {
    throw new Error(`Strapi request failed: ${response.status} ${response.statusText}`);
  }

  return (await response.json()) as T;
}

function getLocalizedValue(record: UnknownRecord, locale: AppLocale, field: string): string {
  const preferred = record[`${field}_${locale}`];
  const english = record[`${field}_en`];
  const tamil = record[`${field}_ta`];
  const raw = preferred ?? (locale === 'ta' ? tamil : english) ?? english ?? tamil ?? record[field];
  return typeof raw === 'string' ? raw : '';
}

function getLocalizedOptionalValue(
  record: UnknownRecord,
  locale: AppLocale,
  field: string,
): string | undefined {
  const value = getLocalizedValue(record, locale, field).trim();
  return value || undefined;
}

function getImageUrl(record: UnknownRecord): string | undefined {
  const mediaCandidates = [
    record.cover_image,
    record.coverImage,
    record.image,
    asArray(record.gallery)[0],
    asArray(record.images)[0],
  ];

  for (const candidate of mediaCandidates) {
    const entity = unwrapEntity(candidate);
    if (!entity) {
      continue;
    }

    const url = entity.url;
    if (typeof url === 'string') {
      return makeAbsoluteUrl(url);
    }
  }

  return undefined;
}

function getMediaUrl(record: UnknownRecord, field: string): string | undefined {
  const media = unwrapEntity(record[field]);
  const url = media?.url;
  return typeof url === 'string' ? makeAbsoluteUrl(url) : undefined;
}

function toAddressLines(value?: string): string[] | undefined {
  if (!value) {
    return undefined;
  }

  const byLine = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (byLine.length > 1) {
    return byLine;
  }

  const byComma = value
    .split(',')
    .map((segment) => segment.trim())
    .filter(Boolean);

  if (byComma.length > 1) {
    return byComma.map((segment, index) =>
      index === byComma.length - 1 ? segment : `${segment},`,
    );
  }

  return byLine.length > 0 ? byLine : undefined;
}

function toList(value?: string): string[] | undefined {
  if (!value) {
    return undefined;
  }

  const rows = value
    .split(/\r?\n|\|/)
    .map((item) => item.trim())
    .filter(Boolean);

  return rows.length > 0 ? rows : undefined;
}

function slugToSkuPrefix(slug: string): string | undefined {
  const parts = slug
    .split(/[^a-zA-Z0-9]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return undefined;
  }

  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('') || undefined;
}

function mapVariant(value: unknown, locale: AppLocale): InternalVariant | null {
  const variant = unwrapEntity(value);
  if (!variant) {
    return null;
  }

  if (variant.active === false) {
    return null;
  }

  const id = String(variant.documentId ?? variant.id ?? '');
  if (!id) {
    return null;
  }

  const label =
    getLocalizedValue(variant, locale, 'pack_label') ||
    getLocalizedValue(variant, locale, 'name') ||
    `Pack ${id}`;

  const price = asNumber(variant.selling_price ?? variant.price, 0);
  const stockQuantity = asNumber(variant.stock_quantity ?? variant.stock, 0);
  const relatedProduct = unwrapEntity(variant.product);
  const productId = String(relatedProduct?.documentId ?? relatedProduct?.id ?? '').trim() || undefined;
  const sku = (typeof variant.sku === 'string' && variant.sku.trim()) || undefined;

  return {
    id,
    label,
    price,
    compareAtPrice: asNumber(variant.mrp, 0) || undefined,
    stockQuantity,
    sku,
    productId,
  };
}

function variantMatchesProduct(variant: InternalVariant, productId: string, slug: string): boolean {
  if (variant.productId) {
    return variant.productId === productId;
  }

  const variantPrefix = variant.sku?.split('-')[0]?.trim().toUpperCase();
  const productPrefix = slugToSkuPrefix(slug);
  return Boolean(variantPrefix && productPrefix && variantPrefix === productPrefix);
}

function mapProduct(value: unknown, locale: AppLocale, fallbackVariants: InternalVariant[] = []): CommerceProduct | null {
  const product = unwrapEntity(value);
  if (!product) {
    return null;
  }

  if (product.active === false || product.is_active === false) {
    return null;
  }

  const id = String(product.documentId ?? product.id ?? '');
  if (!id) {
    return null;
  }

  const slug = String(product.slug ?? `product-${id}`);

  let variants = asArray(product.variants)
    .map((variant) => mapVariant(variant, locale))
    .filter((variant): variant is InternalVariant => Boolean(variant));

  if (variants.length === 0 && fallbackVariants.length > 0) {
    variants = fallbackVariants.filter((variant) => variantMatchesProduct(variant, id, slug));
  }

  const inStockFromVariants = variants.some((variant) => variant.stockQuantity > 0);
  const startingPrice = variants.length > 0 ? Math.min(...variants.map((variant) => variant.price)) : 0;

  return {
    id,
    slug,
    name: getLocalizedValue(product, locale, 'name') || 'Unnamed Product',
    description:
      getLocalizedValue(product, locale, 'short_description') ||
      getLocalizedValue(product, locale, 'description'),
    longDescription: getLocalizedOptionalValue(product, locale, 'description'),
    imageUrl: getImageUrl(product),
    inStock: inStockFromVariants,
    startingPrice,
    variants: variants.map(({ id: variantId, label, price, compareAtPrice, stockQuantity }) => ({
      id: variantId,
      label,
      price,
      compareAtPrice,
      stockQuantity,
    })),
  };
}

interface ProductQueryOptions {
  limit?: number;
  featured?: boolean;
}

export async function getProducts(
  locale: AppLocale,
  options: ProductQueryOptions = {},
): Promise<CommerceProduct[]> {
  const productParams = new URLSearchParams();
  productParams.set('sort[0]', 'updatedAt:desc');
  productParams.set('pagination[limit]', String(options.limit ?? 24));
  productParams.set('populate[0]', 'cover_image');
  productParams.set('populate[1]', 'variants');
  productParams.set('filters[active][$eq]', 'true');

  if (options.featured) {
    productParams.set('filters[featured][$eq]', 'true');
  }

  const variantParams = new URLSearchParams();
  variantParams.set('sort[0]', 'updatedAt:desc');
  variantParams.set('pagination[limit]', '200');
  variantParams.set('populate[0]', 'product');
  variantParams.set('filters[active][$ne]', 'false');

  const [response, variantsResponse] = await Promise.all([
    fetchFromStrapi<StrapiCollectionResponse<UnknownRecord>>(
      `products?${productParams.toString()}`,
    ),
    fetchFromStrapi<StrapiCollectionResponse<UnknownRecord>>(
      `variants?${variantParams.toString()}`,
    ),
  ]);

  const allVariants =
    variantsResponse.data
      ?.map((variant) => mapVariant(variant, locale))
      .filter((variant): variant is InternalVariant => Boolean(variant)) ?? [];

  return (
    response.data
      ?.map((product) => mapProduct(product, locale, allVariants))
      .filter((product): product is CommerceProduct => Boolean(product)) ?? []
  );
}

export async function getProductByIdentifier(
  locale: AppLocale,
  identifier: string,
): Promise<CommerceProduct | null> {
  const products = await getProducts(locale, { limit: 100 });

  return (
    products.find(
      (product) => product.id === identifier || product.slug === identifier,
    ) ?? null
  );
}

export async function getSiteSettings(locale: AppLocale): Promise<CommerceSiteSettings | null> {
  const response = await fetchFromStrapi<StrapiSingleResponse<UnknownRecord>>(
    'site-setting?populate[0]=logo',
  );
  const record = unwrapEntity(response.data);

  if (!record) {
    return null;
  }

  return {
    siteName: getLocalizedOptionalValue(record, locale, 'site_name'),
    tagline: getLocalizedOptionalValue(record, locale, 'tagline'),
    supportPhone:
      (typeof record.support_phone === 'string' && record.support_phone.trim()) ||
      undefined,
    mobile: (typeof record.mobile === 'string' && record.mobile.trim()) || undefined,
    addressLines: toAddressLines(getLocalizedOptionalValue(record, locale, 'address')),
    footerNote: getLocalizedOptionalValue(record, locale, 'footer_note'),
    logoUrl: getMediaUrl(record, 'logo'),
  };
}

export async function getHomePageContent(
  locale: AppLocale,
): Promise<CommerceHomePageContent | null> {
  const response = await fetchFromStrapi<StrapiSingleResponse<UnknownRecord>>(
    'home-page?populate[0]=hero_banner_image&populate[1]=featured_background_image&populate[2]=support_background_image',
  );
  const record = unwrapEntity(response.data);

  if (!record) {
    return null;
  }

  return {
    home: {
      eyebrow: getLocalizedOptionalValue(record, locale, 'hero_eyebrow'),
      title: getLocalizedOptionalValue(record, locale, 'hero_title'),
      subtitle: getLocalizedOptionalValue(record, locale, 'hero_subtitle'),
      primaryCta: getLocalizedOptionalValue(record, locale, 'hero_primary_cta'),
      secondaryCta: getLocalizedOptionalValue(record, locale, 'hero_secondary_cta'),
      featuredTitle: getLocalizedOptionalValue(record, locale, 'featured_title'),
      featuredSubtitle: getLocalizedOptionalValue(record, locale, 'featured_subtitle'),
      supportTitle: getLocalizedOptionalValue(record, locale, 'support_title'),
      supportBody: getLocalizedOptionalValue(record, locale, 'support_body'),
    },
    qualityPoints: toList(getLocalizedOptionalValue(record, locale, 'quality_points')),
    storyboardTitle: getLocalizedOptionalValue(record, locale, 'storyboard_title'),
    storyboardSubtitle: getLocalizedOptionalValue(record, locale, 'storyboard_subtitle'),
    heroBannerImageUrl: getMediaUrl(record, 'hero_banner_image'),
    featuredBackgroundImageUrl: getMediaUrl(record, 'featured_background_image'),
    supportBackgroundImageUrl: getMediaUrl(record, 'support_background_image'),
  };
}

function mapBanner(value: unknown, locale: AppLocale): CommerceBanner | null {
  const banner = unwrapEntity(value);
  if (!banner) {
    return null;
  }

  if (banner.active === false) {
    return null;
  }

  const id = String(banner.documentId ?? banner.id ?? '');
  if (!id) {
    return null;
  }

  return {
    id,
    title: getLocalizedValue(banner, locale, 'title') || 'Banner',
    subtitle: getLocalizedOptionalValue(banner, locale, 'subtitle'),
    ctaText: getLocalizedOptionalValue(banner, locale, 'cta_text'),
    ctaLink: (typeof banner.cta_link === 'string' && banner.cta_link.trim()) || undefined,
    imageUrl: getImageUrl(banner),
    sortOrder: asNumber(banner.sort_order, 0),
  };
}

export async function getBanners(locale: AppLocale): Promise<CommerceBanner[]> {
  const params = new URLSearchParams();
  params.set('sort[0]', 'sort_order:asc');
  params.set('sort[1]', 'updatedAt:desc');
  params.set('populate[0]', 'image');
  params.set('filters[active][$eq]', 'true');

  const response = await fetchFromStrapi<StrapiCollectionResponse<UnknownRecord>>(
    `banners?${params.toString()}`,
  );

  return (
    response.data
      ?.map((banner) => mapBanner(banner, locale))
      .filter((banner): banner is CommerceBanner => Boolean(banner)) ?? []
  );
}

function mapFaq(value: unknown, locale: AppLocale): CommerceFaq | null {
  const faq = unwrapEntity(value);
  if (!faq) {
    return null;
  }

  if (faq.active === false) {
    return null;
  }

  const id = String(faq.documentId ?? faq.id ?? '');
  if (!id) {
    return null;
  }

  const question = getLocalizedValue(faq, locale, 'question').trim();
  const answer = getLocalizedValue(faq, locale, 'answer').trim();

  if (!question || !answer) {
    return null;
  }

  return {
    id,
    question,
    answer,
    topic: (typeof faq.topic === 'string' && faq.topic.trim()) || 'general',
    sortOrder: asNumber(faq.sort_order, 0),
  };
}

export async function getFaqs(locale: AppLocale, topic?: string): Promise<CommerceFaq[]> {
  const params = new URLSearchParams();
  params.set('sort[0]', 'sort_order:asc');
  params.set('sort[1]', 'updatedAt:desc');
  params.set('filters[active][$ne]', 'false');

  if (topic) {
    params.set('filters[topic][$eq]', topic);
  }

  const response = await fetchFromStrapi<StrapiCollectionResponse<UnknownRecord>>(
    `faqs?${params.toString()}`,
  );

  return (
    response.data
      ?.map((faq) => mapFaq(faq, locale))
      .filter((faq): faq is CommerceFaq => Boolean(faq)) ?? []
  );
}
