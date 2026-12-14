import type { Metadata, Viewport } from 'next';
import './globals.css';
import CartButton from '@/components/shop/CartButton';

export const metadata: Metadata = {
  title: 'CHOICE · 让好物，先走进生活',
  description: '环保与艺术好物精选 · 2D 商品展示 · 3D 虚拟孪生 · Shopify 安全结账',
  keywords: ['CHOICE', '生活好物', '环保设计', '3D 虚拟孪生', '艺术选品'],
  authors: [{ name: 'CHOICE Studio' }],
  openGraph: {
    title: 'CHOICE · 让好物，先走进生活',
    description: '环保与艺术好物精选，先体验再选择',
    type: 'website',
    locale: 'en_GB',
  },
};

export const viewport: Viewport = {
  themeColor: '#FFD84D',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Lora:wght@500;600;700&family=Nunito:wght@400;500;600;700;800&family=Caveat:wght@400;600;700&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="bg-cream text-ink min-h-screen">
        {children}
        <CartButton />
      </body>
    </html>
  );
}
