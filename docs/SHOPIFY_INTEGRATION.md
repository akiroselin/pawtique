# Shopify 集成说明（headless）

网站页面自己渲染，价格、库存、购物车和结账走 Shopify Storefront API。

## 环境变量

```bash
# .env.local（本地）/ Vercel → Settings → Environment Variables（线上）
SHOPIFY_STORE_DOMAIN=pawtique.myshopify.com
SHOPIFY_STOREFRONT_ACCESS_TOKEN=xxxxxxxx
# 可选，默认 2025-07
SHOPIFY_API_VERSION=2025-07
```

Token 获取：Shopify 后台 → 设置 → 应用和销售渠道 → 开发应用 → 创建应用 →
配置 Storefront API 权限（至少勾选 `unauthenticated_read_product_listings`、
`unauthenticated_write_checkouts`、`unauthenticated_read_checkouts`）→ 安装 → 复制 Storefront API access token。

商品还需要发布到该应用对应的销售渠道，否则 Storefront API 查不到。

未配置时网站照常运行：产品页显示「联系客服定制」，不显示购物车按钮。

## 商品对应规则

`products-data.json` 里每个产品的 `handle` = Shopify 商品的 handle。
例如 `/products/wearable-jewelry/pendant-necklace` 对应 Shopify handle `pendant-necklace`。
Shopify 里找不到对应 handle 的产品，页面显示「暂未开放在线下单」。

## 定制信息

加入购物车时，以下信息作为 line item 属性写进 Shopify 订单：

| 属性 | 来源 |
|------|------|
| 宠物名字 | 产品页输入框 |
| 设计款式 | 产品页下拉（对应「所有设计 variations」里的序号） |
| 备注 | 产品页输入框 |

宠物照片暂不随订单上传（需要先接图片存储，如 Supabase Storage / Cloudinary）。

## 代码位置

| 文件 | 作用 |
|------|------|
| `src/lib/shopify/index.ts` | Storefront API 客户端（仅服务端） |
| `src/app/api/shopify/products/[handle]/route.ts` | 读取商品规格和价格 |
| `src/app/api/cart/route.ts` | 购物车增删改查，购物车 ID 存在 `pawtique_cart` cookie |
| `src/components/shop/AddToCart.tsx` | 产品页加购表单 |
| `src/components/shop/CartButton.tsx` | 全站右下角购物车按钮 |
| `src/app/cart/page.tsx` | 购物车页，点「去结账」跳转 Shopify checkout |
