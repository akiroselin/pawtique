import Link from 'next/link';
import { notFound } from 'next/navigation';
import Gallery from '@/components/Gallery';
import ProductImage, { type ProductLineKey } from '@/components/ProductImage';
import productsData from '../../../../products-data.json';

// 12 L1 categories — keyed by kebab-case URL slug
const CATEGORIES: Record<string, { name: string; imageLine: ProductLineKey; color: string; emoji: string; tagline: string }> = {
  'wearable-jewelry':       { name: 'Wearable Jewelry',         imageLine: 'jewelry',    color: '#F0E8FF', emoji: '💎', tagline: '925银 / 树脂首饰,嵌入毛发/骨灰/金箔' },
  'wearable-accessories':   { name: 'Wearable Accessories',     imageLine: 'jewelry',    color: '#FFE4F0', emoji: '👜', tagline: '钥匙扣 / 毛绒挂件 / 收藏小件' },
  'apparel-tops':           { name: 'Apparel — Tops',           imageLine: 'apparel',    color: '#FFE8F0', emoji: '👕', tagline: 'T恤 / 卫衣 / 短袜,你的宠物上身上装' },
  'apparel-bags':           { name: 'Apparel — Bags',           imageLine: 'apparel',    color: '#E8FFE8', emoji: '🛍️', tagline: '托特包 / 斜挎包,日常通勤带它出门' },
  'apparel-headwear-face':  { name: 'Apparel — Headwear & Face',imageLine: 'apparel',    color: '#FFF3B0', emoji: '🧢', tagline: '棒球帽 / 口罩,户外戴它出街' },
  'lifestyle-decor':        { name: 'Lifestyle & Décor',        imageLine: 'painting',   color: '#FFF1D6', emoji: '🏠', tagline: '印章 / 抱枕 / 文具 / 杯具 / 骨头小件' },
  '2d-portrait-art':        { name: '2D Portrait Art',          imageLine: 'painting',   color: '#FFE0E6', emoji: '🖼️', tagline: '手绘油画 / 水彩肖像,欧洲艺术家创作' },
  '3d-portrait-figurine':   { name: '3D Portrait & Figurine',   imageLine: 'figurine',   color: '#FFE8F0', emoji: '🗿', tagline: '手绘 / 3D 打印 / 浮雕 / 树脂小雕塑' },
  'textile-art':            { name: 'Textile Art',              imageLine: 'wool-felt',  color: '#F0E8FF', emoji: '🧶', tagline: '毯子 / 抛掷物,温暖羊毛/法兰绒' },
  'phone-cases':            { name: 'Phone Cases',              imageLine: 'phone-case', color: '#FFE0E6', emoji: '📱', tagline: '全机型定制壳,9H 钢化玻璃喷印' },
  'memorial-display':       { name: 'Memorial Display',         imageLine: 'urn',        color: '#FFE8D6', emoji: '🖼️', tagline: '纪念相框 / 阴影盒,温柔安放记忆' },
  'memorial-keepsake':      { name: 'Memorial Keepsake',        imageLine: 'urn',        color: '#FFF3B0', emoji: '🏺', tagline: '陶瓷 urn / 纪念牌 / 磁贴,永恒保存' },
};

export function generateStaticParams() {
  return Object.keys(CATEGORIES).map((category) => ({ category }));
}

export default function CategoryPage({ params }: { params: { category: string } }) {
  const cat = CATEGORIES[params.category];
  if (!cat) notFound();

  // v8: product_lines keyed by L1 display name
  const lines = productsData.product_lines as Record<string, Array<{
    product_id: string;
    handle: string;
    category: string;
    pet_type?: string;
    item_count: number;
    files: string[];
    description: string;
    image_paths?: string[];
    main_image_path?: string;
    features?: string[];
  }>>;

  const items = lines[cat.name] || [];
  const totalVariations = items.reduce((s, p) => s + (p.item_count || 0), 0);

  return (
    <main className="px-6 md:px-10 py-12 max-w-7xl mx-auto">
      <div className="mb-8">
        <Link href="/products" className="text-sm text-muted hover:text-brown">
          ← 返回全部定制馆
        </Link>
      </div>

      <div
        className="rounded-3xl p-8 md:p-10 mb-10"
        style={{ background: cat.color }}
      >
        <div className="flex items-center gap-4 mb-3">
          <div className="text-6xl">{cat.emoji}</div>
          <div>
            <h1 className="text-3xl md:text-5xl font-black">{cat.name}</h1>
            <p className="text-sm text-brown-light mt-1">{cat.tagline}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 mt-4 text-sm">
          <span className="bg-white px-3 py-1 rounded-full border-2 border-yellow-dark font-bold">
            {items.length} 条产品线
          </span>
          <span className="bg-white px-3 py-1 rounded-full border-2 border-yellow-dark font-bold">
            {totalVariations} 张设计图
          </span>
        </div>
      </div>

      <Gallery products={items} slug={params.category} cols={4} />

      <div className="mt-16 grid md:grid-cols-3 gap-6">
        {[
          { icon: '🎨', t: '选你喜欢的设计', d: '从下方产品线选一个,点进去浏览 20+ 种 variations' },
          { icon: '📸', t: '上传宠物照片', d: '我们的 artisan 根据你的照片 1:1 复刻细节' },
          { icon: '📦', t: '欧洲本地配送', d: '5-7 个工作日送达 · 私密包装 · 2 次免费修改' },
        ].map((s, i) => (
          <div key={i} className="bg-cream-dark rounded-2xl p-6">
            <div className="text-4xl mb-2">{s.icon}</div>
            <div className="font-black text-base mb-1">{s.t}</div>
            <div className="text-sm text-muted">{s.d}</div>
          </div>
        ))}
      </div>
    </main>
  );
}