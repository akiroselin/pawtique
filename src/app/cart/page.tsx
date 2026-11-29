'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useCart, formatMoney } from '@/lib/store/cart';

export default function CartPage() {
  const { cart, configured, loading, error, refresh, updateQuantity, remove } = useCart();
  const lines = cart?.lines ?? [];

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <main className="px-6 md:px-10 py-12 max-w-4xl mx-auto">
      <div className="mb-6 text-sm text-muted">
        <Link href="/products" className="hover:text-brown">
          ← 继续逛逛
        </Link>
      </div>
      <h1 className="text-3xl md:text-4xl font-black mb-8">购物车</h1>

      {configured === null && <p className="text-muted">正在读取购物车…</p>}

      {configured === false && (
        <p className="text-brown-light">
          在线下单暂未开放，请先
          <Link href="/contact" className="font-bold underline">
            联系客服
          </Link>
          。
        </p>
      )}

      {configured && lines.length === 0 && (
        <div className="bg-cream-dark rounded-3xl p-10 text-center">
          <div className="text-5xl mb-3">🐾</div>
          <p className="font-bold mb-4">购物车还是空的</p>
          <Link href="/products" className="btn-paw">
            去挑选纪念品
          </Link>
        </div>
      )}

      {configured && lines.length > 0 && cart && (
        <div className="grid md:grid-cols-3 gap-8">
          <ul className="md:col-span-2 space-y-4">
            {lines.map((line) => {
              const { product } = line.merchandise;
              const variantTitle = line.merchandise.title === 'Default Title' ? '' : line.merchandise.title;
              return (
                <li key={line.id} className="bg-white rounded-2xl border-2 border-yellow/30 p-4 flex gap-4">
                  <div className="w-24 h-24 shrink-0 rounded-xl overflow-hidden bg-cream">
                    {product.featuredImage ? (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img src={product.featuredImage.url} alt={product.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-3xl">🎁</div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between gap-2">
                      <div className="font-black truncate">{product.title}</div>
                      <div className="font-bold shrink-0">{formatMoney(line.cost.totalAmount)}</div>
                    </div>
                    {variantTitle && <div className="text-sm text-muted">{variantTitle}</div>}
                    {line.attributes.length > 0 && (
                      <ul className="text-xs text-brown-light mt-1 space-y-0.5">
                        {line.attributes.map((a) => (
                          <li key={a.key}>
                            {a.key}：{a.value}
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className="flex items-center gap-3 mt-3">
                      <div className="flex items-center rounded-xl border-2 border-brown text-sm">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => updateQuantity(line.id, line.quantity - 1)}
                          className="px-2.5 py-1 font-black"
                          aria-label="减少数量"
                        >
                          −
                        </button>
                        <span className="w-7 text-center font-bold">{line.quantity}</span>
                        <button
                          type="button"
                          disabled={loading || line.quantity >= 99}
                          onClick={() => updateQuantity(line.id, line.quantity + 1)}
                          className="px-2.5 py-1 font-black"
                          aria-label="增加数量"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => remove(line.id)}
                        className="text-sm text-muted hover:text-brown underline"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <aside className="bg-cream-dark rounded-3xl p-6 h-fit space-y-4">
            <div className="flex justify-between font-bold">
              <span>小计</span>
              <span>{formatMoney(cart.cost.subtotalAmount)}</span>
            </div>
            <p className="text-xs text-muted">运费和税费在结账时计算</p>
            <a
              href={cart.checkoutUrl}
              className={`btn-paw block text-center ${loading ? 'pointer-events-none opacity-50' : ''}`}
            >
              去结账 →
            </a>
          </aside>
        </div>
      )}

      {error && <p className="mt-6 text-sm text-red-700">⚠️ {error}</p>}
    </main>
  );
}
