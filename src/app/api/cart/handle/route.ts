import { NextResponse, type NextRequest } from 'next/server';
import { addCartLines, createCart, getCart, getProduct, isShopifyConfigured, shopifyErrorCode } from '@/lib/shopify';
import type { Cart, CartAttribute } from '@/lib/shopify';

export const dynamic = 'force-dynamic';
const CART_COOKIE = 'pawtique_cart';

function respond(cart: Cart) {
  const res = NextResponse.json({ configured: true, cart });
  res.cookies.set(CART_COOKIE, cart.id, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

function sanitizeAttributes(input: unknown): CartAttribute[] {
  if (!Array.isArray(input)) return [];
  return input.filter((item): item is CartAttribute =>
    typeof item?.key === 'string' && typeof item?.value === 'string' && item.key.trim() && item.value.trim(),
  ).slice(0, 10).map((item) => ({ key: item.key.trim().slice(0, 100), value: item.value.trim().slice(0, 500) }));
}

export async function POST(req: NextRequest) {
  if (!isShopifyConfigured()) return NextResponse.json({ configured: false }, { status: 503 });
  const input = await req.json().catch(() => null);
  const handle = typeof input?.handle === 'string' ? input.handle.trim() : '';
  const quantity = Number(input?.quantity ?? 1);
  if (!/^[a-z0-9][a-z0-9-]{0,254}$/.test(handle) || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return NextResponse.json({ error: '商品 handle 或数量无效' }, { status: 400 });
  }
  try {
    const product = await getProduct(handle);
    if (!product) return NextResponse.json({ error: 'Shopify 未找到该商品' }, { status: 404 });
    const variantId = typeof input?.variantId === 'string'
      ? input.variantId
      : product.variants.find((variant) => variant.availableForSale)?.id;
    const variant = product.variants.find((candidate) => candidate.id === variantId && candidate.availableForSale);
    if (!variant) return NextResponse.json({ error: '该商品当前没有可售规格' }, { status: 409 });

    const cartId = req.cookies.get(CART_COOKIE)?.value;
    const existing = cartId ? await getCart(cartId) : null;
    const line = { merchandiseId: variant.id, quantity, attributes: sanitizeAttributes(input?.attributes) };
    const cart = existing ? await addCartLines(existing.id, [line]) : await createCart([line]);
    return respond(cart);
  } catch (err) {
    console.error('[choice-cart] Shopify add by handle failed', err);
    return NextResponse.json({ error: '加入购物车失败', code: shopifyErrorCode(err) }, { status: 502 });
  }
}
