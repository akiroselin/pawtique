'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useCart } from '@/lib/store/cart';

export default function CartButton() {
  const pathname = usePathname();
  const { cart, configured, refresh } = useCart();

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!configured || pathname === '/cart' || pathname?.startsWith('/virtual-pet') || pathname?.startsWith('/configure/virtual-pet')) return null;

  const count = cart?.totalQuantity ?? 0;

  return (
    <Link
      href="/cart"
      aria-label={`购物车，${count} 件商品`}
      className="fixed bottom-6 right-6 z-50 flex items-center gap-2 bg-yellow text-brown font-black px-5 py-3 rounded-full border-[3px] border-yellow-dark shadow-lg hover:-translate-y-0.5 transition"
    >
      <span className="text-xl">🛒</span>
      <span>购物车</span>
      {count > 0 && (
        <span className="bg-brown text-white text-xs rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center">
          {count}
        </span>
      )}
    </Link>
  );
}
