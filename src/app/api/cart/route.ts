import { NextResponse, type NextRequest } from 'next/server';
import {
  addCartLines,
  createCart,
  getCart,
  isShopifyConfigured,
  removeCartLine,
  shopifyErrorCode,
  updateCartLine,
  type Cart,
  type CartAttribute,
} from '@/lib/shopify';

export const dynamic = 'force-dynamic';

const CART_COOKIE = 'pawtique_cart';
const CART_COOKIE_MAX_AGE = 60 * 60 * 24 * 30;
const MAX_ATTRIBUTES = 10;
const MAX_ATTRIBUTE_VALUE = 500;

function respond(cart: Cart | null) {
  const res = NextResponse.json({ configured: true, cart });
  if (cart) {
    res.cookies.set(CART_COOKIE, cart.id, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: CART_COOKIE_MAX_AGE,
    });
  } else {
    res.cookies.delete(CART_COOKIE);
  }
  return res;
}

function fail(err: unknown, message: string) {
  console.error(`[cart] ${message}`, err);
  return NextResponse.json({ error: message, code: shopifyErrorCode(err) }, { status: 502 });
}

function notConfigured() {
  return NextResponse.json({ configured: false, cart: null });
}

function sanitizeAttributes(input: unknown): CartAttribute[] {
  if (!Array.isArray(input)) return [];
  return input
    .filter(
      (a): a is CartAttribute =>
        typeof a?.key === 'string' && typeof a?.value === 'string' && a.key.trim() !== '' && a.value.trim() !== '',
    )
    .slice(0, MAX_ATTRIBUTES)
    .map((a) => ({ key: a.key.trim().slice(0, 100), value: a.value.trim().slice(0, MAX_ATTRIBUTE_VALUE) }));
}

async function currentCart(req: NextRequest): Promise<Cart | null> {
  const cartId = req.cookies.get(CART_COOKIE)?.value;
  return cartId ? getCart(cartId) : null;
}

export async function GET(req: NextRequest) {
  if (!isShopifyConfigured()) return notConfigured();
  try {
    return respond(await currentCart(req));
  } catch (err) {
    return fail(err, '无法读取购物车');
  }
}

export async function POST(req: NextRequest) {
  if (!isShopifyConfigured()) return notConfigured();
  const body = await req.json().catch(() => null);
  const merchandiseId = body?.merchandiseId;
  const quantity = Number(body?.quantity ?? 1);
  if (typeof merchandiseId !== 'string' || !Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
    return NextResponse.json({ error: '参数错误' }, { status: 400 });
  }
  const line = { merchandiseId, quantity, attributes: sanitizeAttributes(body?.attributes) };
  try {
    const existing = await currentCart(req);
    const cart = existing ? await addCartLines(existing.id, [line]) : await createCart([line]);
    return respond(cart);
  } catch (err) {
    return fail(err, '加入购物车失败');
  }
}

export async function PATCH(req: NextRequest) {
  if (!isShopifyConfigured()) return notConfigured();
  const body = await req.json().catch(() => null);
  const lineId = body?.lineId;
  const quantity = Number(body?.quantity);
  const cartId = req.cookies.get(CART_COOKIE)?.value;
  if (!cartId || typeof lineId !== 'string' || !Number.isInteger(quantity) || quantity < 0 || quantity > 99) {
    return NextResponse.json({ error: '参数错误' }, { status: 400 });
  }
  try {
    const cart = quantity === 0 ? await removeCartLine(cartId, lineId) : await updateCartLine(cartId, lineId, quantity);
    return respond(cart);
  } catch (err) {
    return fail(err, '更新购物车失败');
  }
}

export async function DELETE(req: NextRequest) {
  if (!isShopifyConfigured()) return notConfigured();
  const body = await req.json().catch(() => null);
  const lineId = body?.lineId;
  const cartId = req.cookies.get(CART_COOKIE)?.value;
  if (!cartId || typeof lineId !== 'string') {
    return NextResponse.json({ error: '参数错误' }, { status: 400 });
  }
  try {
    return respond(await removeCartLine(cartId, lineId));
  } catch (err) {
    return fail(err, '删除商品失败');
  }
}
