/**
 * Shopify Storefront API（headless）
 * 只在服务端调用 —— 不要在 'use client' 组件里 import
 *
 * 网站产品 handle（products-data.json 里的 handle）→ Shopify 商品 handle，见 ./handles.ts
 */

import { SHOPIFY_HANDLE_ALIASES, matchesSuffixedHandle } from './handles';

// 店铺域名是公开信息；环境变量里只要包含 xxx.myshopify.com 就用它，否则用默认店铺
const DEFAULT_STORE_DOMAIN = 'pawtique-muskik8k.myshopify.com';
const domain =
  process.env.SHOPIFY_STORE_DOMAIN?.match(/[a-z0-9][a-z0-9-]*\.myshopify\.com/i)?.[0].toLowerCase() ??
  DEFAULT_STORE_DOMAIN;
// 环境变量常被粘贴成多行（token 后面带 "Domain:xxx" 之类），请求头里不能有换行，只取第一段
export function cleanToken(raw: string | undefined): string | undefined {
  const first = raw?.trim().replace(/^["']|["']$/g, '').split(/\s+/)[0];
  return first || undefined;
}

const privateToken = cleanToken(process.env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN);
const publicToken = cleanToken(process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN);
const apiVersion = process.env.SHOPIFY_API_VERSION?.trim() || '2025-07';

export function isShopifyConfigured(): boolean {
  return Boolean(domain && (privateToken || publicToken));
}

function authHeaders(): Record<string, string> {
  return privateToken
    ? { 'Shopify-Storefront-Private-Token': privateToken }
    : { 'X-Shopify-Storefront-Access-Token': publicToken! };
}

export interface Money {
  amount: string;
  currencyCode: string;
}

export interface ShopifyVariant {
  id: string;
  title: string;
  availableForSale: boolean;
  price: Money;
}

export interface ShopifyProduct {
  id: string;
  handle: string;
  title: string;
  availableForSale: boolean;
  variants: ShopifyVariant[];
}

export interface CartAttribute {
  key: string;
  value: string;
}

export interface CartLine {
  id: string;
  quantity: number;
  attributes: CartAttribute[];
  cost: { totalAmount: Money };
  merchandise: {
    id: string;
    title: string;
    product: { handle: string; title: string; featuredImage: { url: string } | null };
  };
}

export interface Cart {
  id: string;
  checkoutUrl: string;
  totalQuantity: number;
  cost: { subtotalAmount: Money; totalAmount: Money };
  lines: CartLine[];
}

export interface CartLineInput {
  merchandiseId: string;
  quantity: number;
  attributes?: CartAttribute[];
}

export class ShopifyError extends Error {
  /** 不含密钥的错误类型，可以安全地返回给前端，用于排查配置问题 */
  constructor(message: string, readonly code: string = 'SHOPIFY_ERROR') {
    super(message);
  }
}

type GraphQLError = { message: string; extensions?: { code?: string } };

async function storefront<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!isShopifyConfigured()) {
    throw new ShopifyError('Shopify 未配置：缺少 SHOPIFY_STORE_DOMAIN 或 Storefront token', 'NOT_CONFIGURED');
  }
  let res: Response;
  try {
    res = await fetch(`https://${domain}/api/${apiVersion}/graphql.json`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders(),
      },
      body: JSON.stringify({ query, variables }),
      cache: 'no-store',
    });
  } catch (err) {
    throw new ShopifyError(`无法连接 ${domain}: ${(err as Error).message}`, 'NETWORK');
  }
  const text = await res.text();
  let json: { data?: T; errors?: GraphQLError[] } | null = null;
  try {
    json = JSON.parse(text);
  } catch {
    // 非 JSON 响应（如 404 HTML 页面），下面按 HTTP 状态处理
  }
  const errors = json?.errors ?? [];
  if (!res.ok || errors.length) {
    const gqlCode = errors.find((e) => e.extensions?.code)?.extensions?.code;
    const code = [`HTTP_${res.status}`, gqlCode].filter(Boolean).join(':');
    const detail = errors.map((e) => e.message).join('; ') || text.slice(0, 200);
    throw new ShopifyError(`Shopify Storefront API ${res.status}: ${detail}`, code);
  }
  return json?.data as T;
}

export function shopifyErrorCode(err: unknown): string {
  return err instanceof ShopifyError ? err.code : 'UNKNOWN';
}

const CART_FIELDS = `
  id
  checkoutUrl
  totalQuantity
  cost {
    subtotalAmount { amount currencyCode }
    totalAmount { amount currencyCode }
  }
  lines(first: 100) {
    nodes {
      id
      quantity
      attributes { key value }
      cost { totalAmount { amount currencyCode } }
      merchandise {
        ... on ProductVariant {
          id
          title
          product { handle title featuredImage { url } }
        }
      }
    }
  }
`;

type RawCart = Omit<Cart, 'lines'> & { lines: { nodes: CartLine[] } };
type CartPayload = { cart: RawCart | null; userErrors: { message: string }[] };

function normalizeCart(raw: RawCart | null): Cart | null {
  return raw ? { ...raw, lines: raw.lines.nodes } : null;
}

function unwrapCartPayload(payload: CartPayload): Cart {
  if (payload.userErrors.length) {
    throw new ShopifyError(payload.userErrors.map((e) => e.message).join('; '));
  }
  const cart = normalizeCart(payload.cart);
  if (!cart) throw new ShopifyError('Shopify 没有返回购物车');
  return cart;
}

export async function getProduct(siteHandle: string): Promise<ShopifyProduct | null> {
  const direct = await getProductByHandle(SHOPIFY_HANDLE_ALIASES[siteHandle] ?? siteHandle);
  if (direct) return direct;
  const data = await storefront<{ products: { nodes: { handle: string }[] } }>(
    `query ProductHandles { products(first: 100) { nodes { handle } } }`,
  );
  const match = data.products.nodes.find((p) => matchesSuffixedHandle(siteHandle, p.handle));
  return match ? getProductByHandle(match.handle) : null;
}

async function getProductByHandle(handle: string): Promise<ShopifyProduct | null> {
  const data = await storefront<{
    product: (Omit<ShopifyProduct, 'variants'> & { variants: { nodes: ShopifyVariant[] } }) | null;
  }>(
    `query Product($handle: String!) {
      product(handle: $handle) {
        id
        handle
        title
        availableForSale
        variants(first: 50) {
          nodes { id title availableForSale price { amount currencyCode } }
        }
      }
    }`,
    { handle },
  );
  if (!data.product) return null;
  return { ...data.product, variants: data.product.variants.nodes };
}

export async function getCart(cartId: string): Promise<Cart | null> {
  const data = await storefront<{ cart: RawCart | null }>(
    `query Cart($cartId: ID!) { cart(id: $cartId) { ${CART_FIELDS} } }`,
    { cartId },
  );
  return normalizeCart(data.cart);
}

export async function createCart(lines: CartLineInput[]): Promise<Cart> {
  const data = await storefront<{ cartCreate: CartPayload }>(
    `mutation CartCreate($lines: [CartLineInput!]) {
      cartCreate(input: { lines: $lines }) {
        cart { ${CART_FIELDS} }
        userErrors { message }
      }
    }`,
    { lines },
  );
  return unwrapCartPayload(data.cartCreate);
}

export async function addCartLines(cartId: string, lines: CartLineInput[]): Promise<Cart> {
  const data = await storefront<{ cartLinesAdd: CartPayload }>(
    `mutation CartLinesAdd($cartId: ID!, $lines: [CartLineInput!]!) {
      cartLinesAdd(cartId: $cartId, lines: $lines) {
        cart { ${CART_FIELDS} }
        userErrors { message }
      }
    }`,
    { cartId, lines },
  );
  return unwrapCartPayload(data.cartLinesAdd);
}

export async function updateCartLine(cartId: string, lineId: string, quantity: number): Promise<Cart> {
  const data = await storefront<{ cartLinesUpdate: CartPayload }>(
    `mutation CartLinesUpdate($cartId: ID!, $lines: [CartLineUpdateInput!]!) {
      cartLinesUpdate(cartId: $cartId, lines: $lines) {
        cart { ${CART_FIELDS} }
        userErrors { message }
      }
    }`,
    { cartId, lines: [{ id: lineId, quantity }] },
  );
  return unwrapCartPayload(data.cartLinesUpdate);
}

export async function removeCartLine(cartId: string, lineId: string): Promise<Cart> {
  const data = await storefront<{ cartLinesRemove: CartPayload }>(
    `mutation CartLinesRemove($cartId: ID!, $lineIds: [ID!]!) {
      cartLinesRemove(cartId: $cartId, lineIds: $lineIds) {
        cart { ${CART_FIELDS} }
        userErrors { message }
      }
    }`,
    { cartId, lineIds: [lineId] },
  );
  return unwrapCartPayload(data.cartLinesRemove);
}
