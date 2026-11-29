/**
 * 购物车状态 —— 真实数据在 Shopify，这里只缓存 /api/cart 的返回
 */
import { create } from 'zustand';
import type { Cart, CartAttribute, Money } from '@/lib/shopify';

interface CartResponse {
  configured?: boolean;
  cart?: Cart | null;
  error?: string;
}

interface CartState {
  cart: Cart | null;
  configured: boolean | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  add: (merchandiseId: string, quantity: number, attributes: CartAttribute[]) => Promise<boolean>;
  updateQuantity: (lineId: string, quantity: number) => Promise<void>;
  remove: (lineId: string) => Promise<void>;
}

export const useCart = create<CartState>((set) => {
  const request = async (init?: RequestInit): Promise<boolean> => {
    set({ loading: true, error: null });
    try {
      const res = await fetch('/api/cart', {
        ...init,
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
      });
      const data = (await res.json()) as CartResponse;
      if (!res.ok || data.error) {
        set({ loading: false, error: data.error || '购物车请求失败' });
        return false;
      }
      set({ loading: false, configured: Boolean(data.configured), cart: data.cart ?? null });
      return true;
    } catch {
      set({ loading: false, error: '网络错误，请稍后再试' });
      return false;
    }
  };

  return {
    cart: null,
    configured: null,
    loading: false,
    error: null,
    refresh: async () => {
      await request();
    },
    add: (merchandiseId, quantity, attributes) =>
      request({ method: 'POST', body: JSON.stringify({ merchandiseId, quantity, attributes }) }),
    updateQuantity: async (lineId, quantity) => {
      await request({ method: 'PATCH', body: JSON.stringify({ lineId, quantity }) });
    },
    remove: async (lineId) => {
      await request({ method: 'DELETE', body: JSON.stringify({ lineId }) });
    },
  };
});

export function formatMoney(money: Money): string {
  return new Intl.NumberFormat('en-GB', { style: 'currency', currency: money.currencyCode }).format(
    Number(money.amount),
  );
}
