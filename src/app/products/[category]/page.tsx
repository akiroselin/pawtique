import Link from 'next/link';
import { notFound } from 'next/navigation';
import Gallery from '@/components/Gallery';
import ProductImage, { type ProductLineKey } from '@/components/ProductImage';
import productsData from '../../../../products-data.json';

const CATEGORIES: Record<string, { name: string; imageLine: ProductLineKey; color: string; emoji: string; tagline: string }> = {
  figurine:    { name: '3D 打印/手绘雕塑',  imageLine: 'figurine',   color: '#FFE8F0', emoji: '🗿', tagline: '手绘/3D 打印/树脂雕塑,完全按你的宠物造型定制' },
  urn:         { name: '陶瓷 Urn/纪念品',   imageLine: 'urn',        color: '#FFE8D6', emoji: '🏺', tagline: '纪念陶瓷 urn、木质相框,温柔安放永恒记忆' },
  'wool-felt': { name: '羊毛毡',           imageLine: 'wool-felt',  color: '#FFF3B0', emoji: '🐑', tagline: '纯手工羊毛毡肖像,温暖柔软可永久保存' },
  painting:    { name: '手绘/装饰画',       imageLine: 'painting',   color: '#FFF1D6', emoji: '🖼️', tagline: '手绘油画/水彩肖像,由欧洲艺术家签约池创作' },
  jewelry:     { name: '首饰/挂件',         imageLine: 'jewelry',    color: '#F0E8FF', emoji: '💎', tagline: '925银 + 树脂首饰,嵌入毛发/骨灰/金箔' },
  'phone-case':{ name: '手机壳',           imageLine: 'phone-case', color: '#FFE0E6', emoji: '📱', tagline: '全机型 9H 钢化玻璃喷印,5-7 天到货' },
  apparel:     { name: '服饰周边',         imageLine: 'apparel',    color: '#E8FFE8', emoji: '👕', tagline: '高密度机绣 T 恤/卫衣,100% 纯棉' },
};

export function generateStaticParams() {
  return Object.keys(CATEGORIES).map((category) => ({ category }));
}

export default function CategoryPage({ params }: { params: { category: string } }) {
  const cat = CATEGORIES[params.category];
  if (!cat) notFound();

  const lines = productsData.product_lines as Record<string, Array<{
    product_group_id: string;
    category: string;
    pet_type?: string;
    item_count: number;
    files: string[];
    description: string;
    image_paths?: string[];
    main_image_path?: string;
    features?: string[];
  }>>;

  const items = lines[params.category] || [];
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
