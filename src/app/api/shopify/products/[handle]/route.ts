import { NextResponse } from 'next/server';
import { getProduct, isShopifyConfigured, shopifyErrorCode } from '@/lib/shopify';

export const dynamic = 'force-dynamic';

export async function GET(_req: Request, { params }: { params: { handle: string } }) {
  if (!isShopifyConfigured()) {
    return NextResponse.json({ configured: false, product: null });
  }
  try {
    const product = await getProduct(params.handle);
    return NextResponse.json({ configured: true, product });
  } catch (err) {
    console.error('[shopify] getProduct failed', err);
    return NextResponse.json({ error: '无法读取 Shopify 商品', code: shopifyErrorCode(err) }, { status: 502 });
  }
}
