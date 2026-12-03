/**
 * 网站产品 handle（products-data.json）→ Shopify 商品 handle
 * 只列名字对不上、但可以明确对应的商品；其余按 `<handle>-lNNN` 前缀自动匹配（见 getProduct）。
 */
export const SHOPIFY_HANDLE_ALIASES: Record<string, string> = {
  earrings: 'custom-pet-face-earrings',
  'hand-painted-figurine': 'hand-painted-dog-figurine-l014',
  'pet-graphic-tshirt': 'hand-painted-portrait-t-shirt-organic-cotton',
  'custom-pet-socks': 'jacquard-portrait-socks-combed-cotton-gift-set',
  'pet-tote-bag': 'canvas-portrait-tote-leather-trimmed',
  'pet-cap': 'embroidered-portrait-cap-wool-blend',
  'pet-pillow-cushion': 'hand-finished-portrait-pillow-memory-foam',
  'pet-blanket-throw': 'wool-felt-portrait-blanket-heirloom',
  'custom-phone-case': '3d-embossed-portrait-phone-case-magsafe',
  'collage-phone-case': 'multi-portrait-collage-phone-case-crystal-clear',
};

export function matchesSuffixedHandle(siteHandle: string, shopifyHandle: string): boolean {
  return new RegExp(`^${siteHandle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-l\\d+$`).test(shopifyHandle);
}
