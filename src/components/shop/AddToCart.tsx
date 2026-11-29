'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ShopifyProduct } from '@/lib/shopify';
import { formatMoney, useCart } from '@/lib/store/cart';

interface AddToCartProps {
  /** 网站产品 handle，同时也是 Shopify 商品 handle */
  handle: string;
  /** 该产品的设计款式数量，用于"选择款式"下拉 */
  designCount: number;
}

type LoadState =
  | { status: 'loading' }
  | { status: 'unavailable' }
  | { status: 'error' }
  | { status: 'ready'; product: ShopifyProduct };

export default function AddToCart({ handle, designCount }: AddToCartProps) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [variantId, setVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [petName, setPetName] = useState('');
  const [design, setDesign] = useState('');
  const [notes, setNotes] = useState('');
  const [added, setAdded] = useState(false);
  const { add, loading, error } = useCart();

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/shopify/products/${encodeURIComponent(handle)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: { configured: boolean; product: ShopifyProduct | null }) => {
        if (cancelled) return;
        if (!data.configured || !data.product) {
          setState({ status: 'unavailable' });
          return;
        }
        setState({ status: 'ready', product: data.product });
        const firstAvailable = data.product.variants.find((v) => v.availableForSale) ?? data.product.variants[0];
        setVariantId(firstAvailable?.id ?? '');
      })
      .catch(() => !cancelled && setState({ status: 'error' }));
    return () => {
      cancelled = true;
    };
  }, [handle]);

  if (state.status === 'loading') {
    return <div className="bg-cream-dark rounded-2xl p-5 mb-6 text-sm text-muted">正在读取价格…</div>;
  }

  if (state.status !== 'ready') {
    return (
      <div className="bg-cream-dark rounded-2xl p-5 mb-6 text-sm text-brown-light">
        {state.status === 'error' ? '暂时无法读取价格，请稍后刷新。' : '该产品暂未开放在线下单，'}
        <Link href="/contact" className="font-bold text-brown underline">
          联系客服定制
        </Link>
      </div>
    );
  }

  const { product } = state;
  const variant = product.variants.find((v) => v.id === variantId);
  const canBuy = Boolean(variant?.availableForSale);

  const handleAdd = async () => {
    if (!variant) return;
    const attributes = [
      { key: '宠物名字', value: petName },
      { key: '设计款式', value: design ? `#${design}` : '' },
      { key: '备注', value: notes },
    ];
    setAdded(false);
    if (await add(variant.id, quantity, attributes)) setAdded(true);
  };

  return (
    <div className="bg-white rounded-2xl border-2 border-yellow/40 p-5 mb-6 space-y-4">
      {variant && <div className="text-3xl font-black">{formatMoney(variant.price)}</div>}

      {product.variants.length > 1 && (
        <label className="block text-sm">
          <span className="font-bold">规格</span>
          <select
            value={variantId}
            onChange={(e) => setVariantId(e.target.value)}
            className="mt-1 w-full rounded-xl border-2 border-yellow/40 px-3 py-2 bg-cream"
          >
            {product.variants.map((v) => (
              <option key={v.id} value={v.id} disabled={!v.availableForSale}>
                {v.title} · {formatMoney(v.price)}
                {v.availableForSale ? '' : '（售罄）'}
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        <label className="block text-sm">
          <span className="font-bold">宠物名字</span>
          <input
            value={petName}
            onChange={(e) => setPetName(e.target.value)}
            maxLength={40}
            placeholder="例如：Mochi"
            className="mt-1 w-full rounded-xl border-2 border-yellow/40 px-3 py-2 bg-cream"
          />
        </label>
        {designCount > 1 && (
          <label className="block text-sm">
            <span className="font-bold">设计款式（可选）</span>
            <select
              value={design}
              onChange={(e) => setDesign(e.target.value)}
              className="mt-1 w-full rounded-xl border-2 border-yellow/40 px-3 py-2 bg-cream"
            >
              <option value="">由工匠推荐</option>
              {Array.from({ length: designCount }, (_, i) => (
                <option key={i} value={i + 1}>
                  款式 #{i + 1}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <label className="block text-sm">
        <span className="font-bold">备注（可选）</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={500}
          rows={2}
          placeholder="毛色、特征、想刻的字…"
          className="mt-1 w-full rounded-xl border-2 border-yellow/40 px-3 py-2 bg-cream"
        />
      </label>

      <div className="flex items-center gap-3">
        <div className="flex items-center rounded-2xl border-2 border-brown">
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.max(1, q - 1))}
            className="px-3 py-2 font-black"
            aria-label="减少数量"
          >
            −
          </button>
          <span className="w-8 text-center font-bold">{quantity}</span>
          <button
            type="button"
            onClick={() => setQuantity((q) => Math.min(99, q + 1))}
            className="px-3 py-2 font-black"
            aria-label="增加数量"
          >
            +
          </button>
        </div>
        <button type="button" onClick={handleAdd} disabled={!canBuy || loading} className="btn-paw flex-1">
          {!canBuy ? '暂时售罄' : loading ? '正在加入…' : '加入购物车'}
        </button>
      </div>

      {error && <div className="text-sm text-red-700">⚠️ {error}</div>}
      {added && !error && (
        <div className="text-sm text-brown">
          ✓ 已加入购物车 ·{' '}
          <Link href="/cart" className="font-bold underline">
            去结账
          </Link>
        </div>
      )}
      <p className="text-xs text-muted">
        宠物照片：下单后请通过
        <Link href="/contact" className="underline">
          联系页
        </Link>
        发送给我们。
      </p>
    </div>
  );
}
