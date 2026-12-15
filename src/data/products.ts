import { Product, ProductColor, BrandName } from '../types';

export const KINDER_GROESSEN = ['116', '128', '140', '152', '164'];
const BAG_COLORS: ProductColor[] = [{ name: 'Schwarz', hex: '#18181B' }, { name: 'Blau', hex: '#2563EB' }, { name: 'Grün', hex: '#16A34A' }];
const BLACK_ONLY: ProductColor[] = [{ name: 'Schwarz', hex: '#18181B' }];

export const STANDARD_COLORS: ProductColor[] = [
  { name: 'Blau', hex: '#2563EB' },
  { name: 'Rot', hex: '#DC2626' },
  { name: 'Schwarz', hex: '#18181B' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Grün', hex: '#16A34A' },
  { name: 'Weiß', hex: '#FFFFFF' }
];

// All pre-populated sample articles have been deleted.
// New products will be dynamically loaded from Decap CMS / admin (/content/articles) or local storage.
export const INITIAL_PRODUCTS: Product[] = [];

/**
 * Dynamically loads articles created via Decap CMS (content/articles/*.md or *.json)
 * and optional local storage articles.
 */
export function loadCmsArticles(): Product[] {
  const products: Product[] = [];

  try {
    // Vite glob import of Decap CMS markdown & JSON article files
    const modules = import.meta.glob(['/content/articles/*.md', '/content/articles/*.json'], {
      eager: true,
      query: '?raw',
      import: 'default'
    }) as Record<string, string>;

    for (const [path, rawContent] of Object.entries(modules)) {
      if (!rawContent || typeof rawContent !== 'string') continue;
      const slug = path.split('/').pop()?.replace(/\.(md|json)$/, '') || `article-${Date.now()}`;

      let title = slug;
      let price = 0;
      let originalPrice: number | undefined = undefined;
      let image = '';
      let colorMask = '';
      let protectMask = '';
      let colorImages: Record<string, string> | undefined;
      let productColors: ProductColor[] | undefined;
      let description = '';
      let category = 'shirts';
      let subcategory = 'Artikel';
      let brand: BrandName | undefined = undefined;
      let sizes = ['S', 'M', 'L', 'XL', 'XXL'];
      let inStock = true;
      let badge: string | undefined = undefined;
      let isFeatured = false;
      let isDealOfDay = false;

      if (path.endsWith('.json')) {
        try {
          const json = JSON.parse(rawContent);
          title = json.title || title;
          price = Number(json.price) || 0;
          originalPrice = json.originalPrice ? Number(json.originalPrice) : undefined;
          image = json.image || '';
          colorMask = json.colorMask || '';
          protectMask = json.protectMask || '';
          colorImages = json.colorImages || (json.colorImagesJson ? JSON.parse(json.colorImagesJson) : undefined);
          productColors = json.colors || (json.colorsJson ? JSON.parse(json.colorsJson) : undefined);
          description = json.description || json.body || '';
          category = json.category || 'shirts';
          subcategory = json.subcategory || 'Artikel';
          brand = json.brand;
          if (Array.isArray(json.sizes)) sizes = json.sizes.map(String);
          if (json.sizesJson) { try { const parsedSizes = JSON.parse(json.sizesJson); if (Array.isArray(parsedSizes)) sizes = parsedSizes.map(String); } catch { console.warn('Invalid sizesJson in', path); } }
          if (json.inStock !== undefined) inStock = Boolean(json.inStock);
          badge = json.badge;
          isFeatured = Boolean(json.isFeatured);
          isDealOfDay = Boolean(json.isDealOfDay);
        } catch (e) {
          console.error('Failed to parse CMS JSON article', path, e);
        }
      } else {
        // Markdown with YAML Frontmatter
        const match = rawContent.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
        let body = rawContent;
        if (match) {
          const yamlBlock = match[1];
          body = match[2]?.trim() || '';
          const lines = yamlBlock.split(/\r?\n/);
          for (const line of lines) {
            const idx = line.indexOf(':');
            if (idx > 0) {
              const k = line.slice(0, idx).trim();
              let v = line.slice(idx + 1).trim();
              if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
                v = v.slice(1, -1);
              }
              if (k === 'title') title = v;
              else if (k === 'price') price = Number(v) || 0;
              else if (k === 'originalPrice') originalPrice = Number(v) || undefined;
              else if (k === 'image') image = v;
              else if (k === 'colorMask') colorMask = v;
              else if (k === 'protectMask') protectMask = v;
              else if (k === 'colorImagesJson') { try { colorImages = JSON.parse(v); } catch { console.warn('Invalid colorImagesJson in', path); } }
              else if (k === 'colorsJson') { try { productColors = JSON.parse(v); } catch { console.warn('Invalid colorsJson in', path); } }
              else if (k === 'description') description = v;
              else if (k === 'category') category = v;
              else if (k === 'subcategory') subcategory = v;
              else if (k === 'brand') brand = v as BrandName;
              else if (k === 'sizesJson') { try { const parsedSizes = JSON.parse(v); if (Array.isArray(parsedSizes)) sizes = parsedSizes.map(String); } catch { console.warn('Invalid sizesJson in', path); } }
              else if (k === 'badge') badge = v;
              else if (k === 'isFeatured') isFeatured = v === 'true';
              else if (k === 'isDealOfDay') isDealOfDay = v === 'true';
            }
          }
        }
        if (!description) description = body;
      }

      const normalizedProductType = `${title} ${subcategory}`.toLowerCase();
      const normalizedCategory = category.toLowerCase();
      // Category-wide size defaults: accessories and gloves have no size selector;
      // sock/stutzen products use numeric sizes 1–5. Erima ball sets use 3–5.
      const isBag = /tasche|rucksack|bag/.test(normalizedProductType);
      const isGlove = normalizedCategory === 'handschoe' || /handschuh|glove/.test(normalizedProductType);
      const isHat = /mütze|muetze|beanie|hat/.test(normalizedProductType);
      const isAccessory = normalizedCategory === 'accessories';
      const isStutzen = normalizedCategory === 'socks' || /stutzen|sleeve/.test(normalizedProductType);
      const isBallProduct = normalizedCategory === 'balls' || /ballset|fußball|fussball|trainingsball/.test(normalizedProductType);
      const isErimaBallSet = normalizedCategory === 'balls' && brand === 'Erima' && /ballset/.test(normalizedProductType);

      products.push({
        id: slug,
        name: title,
        germanName: title,
        price,
        originalPrice,
        rating: 5.0,
        reviewsCount: 1,
        image: image || 'https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=900&q=80',
        colorMask: colorMask || undefined,
        protectMask: protectMask || undefined,
        colorImages,
        galleryImages: image ? [image] : [],
        description: description || 'Neuer Artikel aus dem Vereinsshop.',
        germanDescription: description || 'Neuer Artikel aus dem Vereinsshop.',
        category: (category as any) || 'shirts',
        subcategory,
        brand,
        badge,
        isFeatured,
        isDealOfDay,
        sizes: isAccessory || isBag || isGlove || isHat ? [] : isStutzen ? ['1', '2', '3', '4', '5'] : isErimaBallSet ? ['3', '4', '5'] : Array.from(new Set([...sizes, ...KINDER_GROESSEN])),
        colors: isBallProduct ? [] : slug.includes('jako-striker-rucksack') ? BAG_COLORS : slug.includes('craft-team-handschuhe') ? BLACK_ONLY : (productColors || STANDARD_COLORS),
        inStock,
        features: ['Offizieller Sportwelt Artikel', 'Schnelle Lieferung', 'Hochwertige Vereinsqualität'],
        germanFeatures: ['Offizieller Sportwelt Artikel', 'Schnelle Lieferung', 'Hochwertige Vereinsqualität']
      });
    }
  } catch (err) {
    console.warn('Error loading Decap CMS articles:', err);
  }

  // Also support custom articles stored in localStorage (if any)
  try {
    const local = localStorage.getItem('sportwelt_custom_articles');
    if (local) {
      const parsed = JSON.parse(local);
      if (Array.isArray(parsed)) {
        products.push(...parsed.map((product: Product) => {
          const normalizedProductType = `${product.name || ''} ${product.germanName || ''} ${product.subcategory || ''}`.toLowerCase();
          const normalizedCategory = String(product.category || '').toLowerCase();
          const isBag = /tasche|rucksack|bag/.test(normalizedProductType);
          const isGlove = normalizedCategory === 'handschoe' || /handschuh|glove/.test(normalizedProductType);
          const isHat = /mütze|muetze|beanie|hat/.test(normalizedProductType);
          const isAccessory = normalizedCategory === 'accessories';
          const isStutzen = normalizedCategory === 'socks' || /stutzen|sleeve/.test(normalizedProductType);
          const isBallProduct = normalizedCategory === 'balls' || /ballset|fußball|fussball|trainingsball/.test(normalizedProductType);
          const isErimaBallSet = normalizedCategory === 'balls' && product.brand === 'Erima' && /ballset/.test(normalizedProductType);
          return {
            ...product,
            sizes: isAccessory || isBag || isGlove || isHat ? [] : isStutzen ? ['1', '2', '3', '4', '5'] : isErimaBallSet ? ['3', '4', '5'] : Array.from(new Set([...(product.sizes || []), ...KINDER_GROESSEN])),
            colors: isBallProduct ? [] : (String(product.id || '').includes('jako-striker-rucksack') ? BAG_COLORS : String(product.id || '').includes('craft-team-handschuhe') ? BLACK_ONLY : product.colors)
          };
        }));
      }
    }
  } catch {}

  return products;
}

export const TOP_BRANDS = [
  { name: 'Nike', slug: 'Nike', logoText: 'NIKE', color: '#000000' },
  { name: 'adidas', slug: 'adidas', logoText: 'ADIDAS', color: '#000000' },
  { name: 'Puma', slug: 'Puma', logoText: 'PUMA', color: '#000000' },
  { name: 'Jako', slug: 'Jako', logoText: 'JAKO', color: '#0047BA' },
  { name: 'Erima', slug: 'Erima', logoText: 'ERIMA', color: '#E30613' },
  { name: 'Craft', slug: 'Craft', logoText: 'CRAFT', color: '#000000' },
  { name: 'Joma', slug: 'Joma', logoText: 'JOMA', color: '#004B9B' },
  { name: 'Derbystar', slug: 'Derbystar', logoText: 'DERBYSTAR', color: '#000000' },
  { name: 'Uhlsport', slug: 'Uhlsport', logoText: 'UHLSPORT', color: '#000000' },
  { name: 'Sportwelt', slug: 'Sportwelt', logoText: 'SPORTWELT PRO', color: '#059669' }
];

export const CLUB_PRESET_CRESTS = [
  { id: 'crest-eagle', name: 'SV Adler (Klassisch)', icon: '🦅', color: '#1E3A8A' },
  { id: 'crest-lion', name: 'FC Löwen (Mut & Kraft)', icon: '🦁', color: '#DC2626' },
  { id: 'crest-shield-gold', name: 'DJK Borussia Schild', icon: '🛡️', color: '#CA8A04' },
  { id: 'crest-star', name: 'Stern 1920 e.V.', icon: '⭐', color: '#16A34A' },
  { id: 'crest-ball', name: 'Kickers United', icon: '⚽', color: '#0F172A' },
  { id: 'crest-crown', name: 'VfB Viktoria', icon: '👑', color: '#7C3AED' }
];

export const SAMPLE_CLUB_LOGOS = [
  {
    id: 'logo-sportwelt-default',
    name: 'Sportwelt Offiziell (Standard)',
    preview: '⚡ SPORTWELT',
    subtitle: 'Fußball & Teamsport Deutschland'
  }
];
