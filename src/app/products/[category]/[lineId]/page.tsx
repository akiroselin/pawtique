import Link from 'next/link';
import { notFound } from 'next/navigation';
import productsData from '../../../../../products-data.json';
import AddToCart from '@/components/shop/AddToCart';

// kebab-case slug → L1 display name (matches keys in product_lines)
const SLUG_TO_DISPLAY: Record<string, string> = {
  'wearable-jewelry':       'Wearable Jewelry',
  'wearable-accessories':   'Wearable Accessories',
  'apparel-tops':           'Apparel — Tops',
  'apparel-bags':           'Apparel — Bags',
  'apparel-headwear-face':  'Apparel — Headwear & Face',
  'lifestyle-decor':        'Lifestyle & Décor',
  '2d-portrait-art':        '2D Portrait Art',
  '3d-portrait-figurine':   '3D Portrait & Figurine',
  'textile-art':            'Textile Art',
  'phone-cases':            'Phone Cases',
  'memorial-display':       'Memorial Display',
  'memorial-keepsake':      'Memorial Keepsake',
};

interface LineItem {
  product_id: string;
  handle: string;
  category: string;
  l1_category: string;
  pet_type?: string;
  item_count: number;
  files: string[];
  description: string;
  descriptions?: string[];
  image_paths?: string[];
  main_image_path?: string;
  main_image?: string;
  features?: string[];
  visible_text?: string;
}

export function generateStaticParams() {
  const lines = productsData.product_lines as Record<string, LineItem[]>;
  const params: { category: string; lineId: string }[] = [];
  for (const [displayName, items] of Object.entries(lines)) {
    // find slug for this display name
    const slug = Object.keys(SLUG_TO_DISPLAY).find((k) => SLUG_TO_DISPLAY[k] === displayName);
    if (!slug) continue;
    for (const item of items) {
      params.push({ category: slug, lineId: item.handle });
    }
  }
  return params;
}

export default function LineDetailPage({
  params,
}: {
  params: { category: string; lineId: string };
}) {
  const displayName = SLUG_TO_DISPLAY[params.category];
  if (!displayName) notFound();

  const lines = productsData.product_lines as Record<string, LineItem[]>;
  const items = lines[displayName] || [];
  const line = items.find((p) => p.handle === params.lineId);

  if (!line) notFound();

  const mainImg = line.main_image_path || line.image_paths?.[0] || '';
  const gallery = line.image_paths || [];

  return (
    <main className="px-6 md:px-10 py-12 max-w-7xl mx-auto">
      <div className="mb-6 text-sm text-muted">
        <Link href="/products" className="hover:text-brown">全部</Link>
        {' / '}
        <Link href={`/products/${params.category}`} className="hover:text-brown">
          {displayName}
        </Link>
        {' / '}
        <span className="text-brown">{line.category}</span>
      </div>

      <div className="grid md:grid-cols-2 gap-10 mb-12">
        {/* Left: main image */}
        <div>
          <div className="aspect-square bg-white rounded-3xl overflow-hidden border-2 border-yellow/30 mb-4">
            {mainImg ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={mainImg}
                alt={line.category}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-6xl">🎁</div>
            )}
          </div>
          <div className="text-xs text-muted text-center">
            设计示例 · 实际产品按你的宠物定制
          </div>
        </div>

        {/* Right: product info */}
        <div>
          <div className="text-xs text-muted uppercase tracking-wide mb-2">
            {displayName} · {line.item_count} 种设计
          </div>
          <h1 className="text-3xl md:text-4xl font-black mb-4">{line.category}</h1>
          {line.pet_type && (
            <div className="inline-block bg-yellow/30 px-3 py-1 rounded-full text-sm font-bold mb-4">
              适用: {line.pet_type}
            </div>
          )}
          <p className="text-brown-light leading-relaxed mb-6">
            {line.description}
          </p>

          {line.features && line.features.length > 0 && (
            <div className="bg-cream-dark rounded-2xl p-5 mb-6">
              <div className="font-black mb-2">产品特点</div>
              <ul className="space-y-1.5 text-sm">
                {line.features.map((f, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-yellow-dark mt-0.5">✓</span>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <AddToCart handle={line.handle} designCount={gallery.length} />

          <div className="flex items-center gap-3">
            <Link
              href={`/configure/${params.category}?line=${params.lineId}`}
              className="btn-paw flex-1 text-center"
            >
              用我的宠物照片定制 →
            </Link>
            <Link
              href="/contact"
              className="px-5 py-3 rounded-2xl border-2 border-brown text-brown font-bold hover:bg-brown hover:text-white transition"
            >
              问客服
            </Link>
          </div>

          <div className="mt-6 grid grid-cols-3 gap-3 text-center text-xs">
            <div className="bg-white rounded-xl p-3 border border-yellow/30">
              <div className="text-2xl mb-1">🔄</div>
              <div className="font-bold">2 次修改</div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-yellow/30">
              <div className="text-2xl mb-1">📦</div>
              <div className="font-bold">5-7 天送达</div>
            </div>
            <div className="bg-white rounded-xl p-3 border border-yellow/30">
              <div className="text-2xl mb-1">💯</div>
              <div className="font-bold">满意保证</div>
            </div>
          </div>
        </div>
      </div>

      {/* Variation gallery */}
      {gallery.length > 1 && (
        <section className="mt-12">
          <h2 className="text-2xl font-black mb-2">所有设计 variations</h2>
          <p className="text-sm text-muted mb-6">
            {line.item_count} 种独特设计 · 点击查看大图
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
            {gallery.map((img, i) => (
              <a
                key={i}
                href={img}
                target="_blank"
                rel="noopener noreferrer"
                className="aspect-square bg-white rounded-2xl overflow-hidden border border-yellow/30 hover:border-yellow-dark transition hover:-translate-y-0.5"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={img}
                  alt={`${line.category} design ${i + 1}`}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </a>
            ))}
          </div>
        </section>
      )}

      {/* Sample description / story */}
      {line.descriptions && line.descriptions.length > 0 && (
        <section className="mt-12 bg-cream-dark rounded-3xl p-8">
          <h2 className="text-2xl font-black mb-4">来自 pawtique 工匠的话</h2>
          <div className="space-y-4">
            {line.descriptions.slice(0, 3).map((d, i) => (
              <blockquote
                key={i}
                className="bg-white rounded-2xl p-5 italic text-brown-light"
              >
                "{d}"
              </blockquote>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}