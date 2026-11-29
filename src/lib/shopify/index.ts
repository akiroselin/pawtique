/**
 * Shopify Storefront API（headless）
 * 只在服务端调用 —— 不要在 'use client' 组件里 import
 *
 * 网站产品 handle（products-data.json 里的 handle）= Shopify 商品 handle
 */

const domain = process.env.SHOPIFY_STORE_DOMAIN;
const privateToken = process.env.SHOPIFY_STOREFRONT_PRIVATE_TOKEN;
const publicToken = process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN;
const apiVersion = process.env.SHOPIFY_API_VERSION || '2025-07';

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

export class ShopifyError extends Error {}

async function storefront<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  if (!isShopifyConfigured()) {
    throw new ShopifyError('Shopify 未配置：缺少 SHOPIFY_STORE_DOMAIN 或 Storefront token');
  }
  const res = await fetch(`https://${domain}/api/${apiVersion}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ query, variables }),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new ShopifyError(`Shopify Storefront API ${res.status}: ${await res.text()}`);
  }
  const json = (await res.json()) as { data?: T; errors?: { message: string }[] };
  if (json.errors?.length) {
    throw new ShopifyError(json.errors.map((e) => e.message).join('; '));
  }
  return json.data as T;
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

export async function getProduct(handle: string): Promise<ShopifyProduct | null> {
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
