import Link from 'next/link';
import Gallery from '@/components/Gallery';
import ProductImage, { type ProductLineKey } from '@/components/ProductImage';
import productsData from '../../../products-data.json';

export default function ProductsPage() {
  // v8 schema: productsData.product_lines is keyed by L1 display name (e.g., "Wearable Jewelry")
  // Each entry is a list of { product_id, handle, category, l1_category, ... }
  const lines = productsData.product_lines as Record<string, Array<{
    product_id: string;
    handle: string;
    category: string;
    l1_category: string;
    pet_type?: string;
    item_count: number;
    files: string[];
    description: string;
    image_paths?: string[];
    main_image_path?: string;
    features?: string[];
  }>>;

  // 12 L1 categories — kebab-case URL slug per product-line category
  // imageLine maps each L1 to a ProductLineKey for ProductImage fallbacks
  const CATEGORIES: Record<string, {
    name: string;
    imageLine: ProductLineKey;
    color: string;
    slug: string;
    emoji: string;
    tagline: string;
  }> = {
    'wearable-jewelry':          { name: 'Wearable Jewelry',         imageLine: 'jewelry',    color: '#F0E8FF', slug: 'wearable-jewelry',         emoji: '💎', tagline: '925银 / 树脂首饰,嵌入毛发/骨灰/金箔' },
    'wearable-accessories':      { name: 'Wearable Accessories',     imageLine: 'jewelry',    color: '#FFE4F0', slug: 'wearable-accessories',     emoji: '👜', tagline: '钥匙扣 / 毛绒挂件 / 收藏小件' },
    'apparel-tops':              { name: 'Apparel — Tops',           imageLine: 'apparel',    color: '#FFE8F0', slug: 'apparel-tops',             emoji: '👕', tagline: 'T恤 / 卫衣 / 短袜,你的宠物上身上装' },
    'apparel-bags':              { name: 'Apparel — Bags',           imageLine: 'apparel',    color: '#E8FFE8', slug: 'apparel-bags',             emoji: '🛍️', tagline: '托特包 / 斜挎包,日常通勤带它出门' },
    'apparel-headwear-face':     { name: 'Apparel — Headwear & Face',imageLine: 'apparel',    color: '#FFF3B0', slug: 'apparel-headwear-face',    emoji: '🧢', tagline: '棒球帽 / 口罩,户外戴它出街' },
    'lifestyle-decor':           { name: 'Lifestyle & Décor',        imageLine: 'painting',   color: '#FFF1D6', slug: 'lifestyle-decor',          emoji: '🏠', tagline: '印章 / 抱枕 / 文具 / 杯具 / 骨头小件' },
    '2d-portrait-art':           { name: '2D Portrait Art',          imageLine: 'painting',   color: '#FFE0E6', slug: '2d-portrait-art',          emoji: '🖼️', tagline: '手绘油画 / 水彩肖像,欧洲艺术家创作' },
    '3d-portrait-figurine':      { name: '3D Portrait & Figurine',   imageLine: 'figurine',   color: '#FFE8F0', slug: '3d-portrait-figurine',     emoji: '🗿', tagline: '手绘 / 3D 打印 / 浮雕 / 树脂小雕塑' },
    'textile-art':               { name: 'Textile Art',              imageLine: 'wool-felt',  color: '#F0E8FF', slug: 'textile-art',              emoji: '🧶', tagline: '毯子 / 抛掷物,温暖羊毛/法兰绒' },
    'phone-cases':               { name: 'Phone Cases',              imageLine: 'phone-case', color: '#FFE0E6', slug: 'phone-cases',              emoji: '📱', tagline: '全机型定制壳,9H 钢化玻璃喷印' },
    'memorial-display':          { name: 'Memorial Display',         imageLine: 'urn',        color: '#FFE8D6', slug: 'memorial-display',         emoji: '🖼️', tagline: '纪念相框 / 阴影盒,温柔安放记忆' },
    'memorial-keepsake':         { name: 'Memorial Keepsake',        imageLine: 'urn',        color: '#FFF3B0', slug: 'memorial-keepsake',        emoji: '🏺', tagline: '陶瓷 urn / 纪念牌 / 磁贴,永恒保存' },
  };

  // Total product lines / variations
  const totalProductLines = Object.values(lines).reduce((sum, list) => sum + list.length, 0);
  const totalVariations = Object.values(lines).reduce(
    (sum, list) => sum + list.reduce((s, p) => s + (p.item_count || 0), 0),
    0
  );

  // Helper: get first product image from a category for the featured card
  function firstImgForSlug(slug: string): string {
    const cat = CATEGORIES[slug];
    if (!cat) return '';
    const items = lines[cat.name] || [];
    const first = items[0];
    return first?.main_image_path || first?.image_paths?.[0] || '';
  }

  return (
    <main className="px-6 md:px-10 py-12 max-w-7xl mx-auto">
      <div className="text-center mb-12">
        <div className="paw-divider mb-4"><span>🐾</span></div>
        <h1 className="text-3xl md:text-5xl font-black mb-3">全部定制馆</h1>
        <p className="text-muted">
          {totalProductLines} 条产品线 · {totalVariations}+ 种设计 · 全部支持实时互动配置
        </p>
      </div>

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* 置顶：虚拟宠物复活 */}
        <Link
          href="/configure/virtual-pet"
          className="sm:col-span-2 lg:col-span-3 card-hover rounded-3xl overflow-hidden block relative"
          style={{ background: 'linear-gradient(135deg, #FFE8F0 0%, #FFF3B0 50%, #E8F4FF 100%)' }}
        >
          <div className="p-6 md:p-8 flex items-center gap-6">
            <div className="text-7xl">✨</div>
            <div className="flex-1">
              <div className="flex items-center gap-2 mb-2">
                <span className="bg-[#FF8FA3] text-white text-xs font-black px-3 py-1 rounded-full border-2 border-[#e06080]">
                  🔥 NEW · 复活服务
                </span>
              </div>
              <h3 className="text-2xl font-black mb-2">让它的眼睛再动一次</h3>
              <p className="text-sm text-brown-light mb-2">Kling AI 驱动 · 1-3 分钟出片 · £29 起</p>
            </div>
            <span className="btn-paw text-sm whitespace-nowrap">立即复活 →</span>
          </div>
        </Link>

        {/* 7 featured product cards — original hand-picked tiers (still kebab-case slugs) */}
        {PRODUCTS.map((p) => {
          const imgSrc = firstImgForSlug(p.slug);
          return (
            <Link
              key={p.slug}
              href={`/products/${p.slug}`}
              className="card-hover bg-white rounded-3xl border-[3px] border-dashed border-yellow/60 hover:border-yellow-dark overflow-hidden block"
            >
              <div className="aspect-[4/3] relative bg-white">
                <div className="absolute top-3 left-3 z-10 bg-yellow text-brown text-xs font-black px-3 py-1 rounded-full border-2 border-yellow-dark">
                  {p.tier}
                </div>
                {imgSrc ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={imgSrc}
                    alt={p.name}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                ) : (
                  <ProductImage
                    line={p.imageLine}
                    size="hero"
                    fallback={p.emoji}
                    className="w-full h-full !rounded-none"
                  />
                )}
              </div>
              <div className="p-5">
                <div className="text-xs font-bold text-muted mb-1">{p.category}</div>
                <h3 className="text-xl font-black mb-2">{p.name}</h3>
                <p className="text-sm text-brown-light mb-3 leading-relaxed min-h-[40px]">
                  {p.tagline}
                </p>
                <div className="flex items-center justify-between">
                  <div className="text-sm font-bold text-muted">
                    {(lines[CATEGORIES[p.slug]?.name || ''] || []).reduce((s, it) => s + (it.item_count || 0), 0)} 种设计
                  </div>
                  <span className="text-xs text-muted">→ 浏览</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>

      {/* ── All 35 Product Lines (v8) — group by 12 L1 categories ── */}
      <section className="mt-20">
        <div className="text-center mb-10">
          <div className="paw-divider mb-3"><span>🛍️</span></div>
          <h2 className="text-2xl md:text-4xl font-black mb-3">全部 35 条产品线</h2>
          <p className="text-muted max-w-2xl mx-auto">
            基于 225 张真实产品图智能聚类生成 · 每条产品线代表一种独特工艺或材质
          </p>
        </div>

        {Object.values(CATEGORIES).map((cat) => {
          const items = lines[cat.name] || [];
          if (items.length === 0) return null;
          return (
            <div key={cat.slug} className="mb-12">
              <div className="flex items-center gap-3 mb-5">
                <ProductImage
                  line={cat.imageLine}
                  size="sm"
                  fallback={cat.emoji}
                  className="!rounded-xl"
                />
                <h3 className="text-xl md:text-2xl font-black">{cat.name}</h3>
                <span
                  className="text-xs font-black px-2.5 py-1 rounded-full border-2 border-yellow-dark"
                  style={{ background: cat.color }}
                >
                  {items.length} 条产品线 · {items.reduce((s, it) => s + (it.item_count || 0), 0)} 张图
                </span>
                <Link
                  href={`/products/${cat.slug}`}
                  className="ml-auto text-xs text-muted hover:text-brown"
                >
                  查看全部 →
                </Link>
              </div>
              <Gallery products={items} slug={cat.slug} cols={4} />
            </div>
          );
        })}
      </section>

      {/* ── Process section ── */}
      <div className="mt-20 bg-cream-dark rounded-3xl p-10">
        <h2 className="text-2xl md:text-3xl font-black text-center mb-8">我们的承诺</h2>
        <div className="grid md:grid-cols-4 gap-4">
          {[
            { icon: '🔄', t: '2 次免费修改', d: '满意为止' },
            { icon: '📦', t: '欧洲本地配送', d: '5-7 天送达' },
            { icon: '🤐', t: '私密包装', d: '无标签外箱' },
            { icon: '💯', t: '100% 退款', d: '不满意全额退' },
          ].map((p, i) => (
            <div key={i} className="bg-white rounded-2xl p-5 text-center">
              <div className="text-4xl mb-2">{p.icon}</div>
              <div className="font-black text-base mb-1">{p.t}</div>
              <div className="text-xs text-muted">{p.d}</div>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

const PRODUCTS: Array<{
  slug: string;
  href: string;
  tier: string;
  name: string;
  category: string;
  tagline: string;
  fromPrice: number;
  bg: string;
  emoji: string;
  imageLine: ProductLineKey;
}> = [
  // Top 7 hand-picked featured cards — slug matches the 7 most shoppable L1 categories
  { slug: '3d-portrait-figurine', href: '/products/3d-portrait-figurine', tier: 'Tier 1', name: '3D 雕塑 / 手绘人偶', category: '3D Sculpture',  tagline: 'AI 生成 3D · AR 预览 · 选姿势/釉色', fromPrice: 100, bg: '#FFE8F0', emoji: '🗿', imageLine: 'figurine' },
  { slug: 'memorial-keepsake',    href: '/products/memorial-keepsake',    tier: 'Tier 3', name: '陶瓷 Urn / 纪念品',  category: 'Ceramic Urn',   tagline: '10+ 釉色 · 表面处理 · 刻印', fromPrice: 120, bg: '#FFE8D6', emoji: '🏺', imageLine: 'urn' },
  { slug: 'textile-art',          href: '/products/textile-art',          tier: 'Tier 1', name: '羊毛毡定制肖像',     category: 'Wool Felt',     tagline: '实时 3D 预览 · 50+ 羊毛色 · 4 周交付', fromPrice: 150, bg: '#FFF3B0', emoji: '🐑', imageLine: 'wool-felt' },
  { slug: '2d-portrait-art',      href: '/products/2d-portrait-art',      tier: 'Tier 2', name: '手绘油画/水彩肖像',  category: 'Hand-painted',  tagline: '欧洲艺术家签约池 · 风格/构图/背景', fromPrice: 120, bg: '#FFF1D6', emoji: '🖼️', imageLine: 'painting' },
  { slug: 'wearable-jewelry',     href: '/products/wearable-jewelry',     tier: 'Tier 2', name: '高级树脂首饰',      category: 'Resin Jewelry', tagline: '925银链 · 嵌入毛发/骨灰/金箔', fromPrice: 80,  bg: '#F0E8FF', emoji: '💎', imageLine: 'jewelry' },
  { slug: 'phone-cases',          href: '/products/phone-cases',          tier: 'Tier 2', name: '宠物定制手机壳',     category: 'Phone Case',    tagline: '全机型 · 9H 钢化玻璃喷印 · 5-7 天到货', fromPrice: 25,  bg: '#FFE0E6', emoji: '📱', imageLine: 'phone-case' },
  { slug: 'apparel-tops',         href: '/products/apparel-tops',         tier: 'Tier 2', name: '宠物刺绣 T 恤/卫衣', category: 'Pet Apparel',   tagline: '高密度机绣 · 100% 纯棉 · 5-7 天到货', fromPrice: 39,  bg: '#E8FFE8', emoji: '👕', imageLine: 'apparel' },
];