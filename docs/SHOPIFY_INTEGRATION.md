# Shopify 集成说明（headless）

网站页面自己渲染，价格、库存、购物车和结账走 Shopify Storefront API。

## 环境变量

```bash
# .env.local（本地）/ Vercel → Settings → Environment Variables（线上）
# 可选，默认 pawtique-muskik8k.myshopify.com（见 src/lib/shopify/index.ts）
SHOPIFY_STORE_DOMAIN=pawtique-muskik8k.myshopify.com
# 推荐：私有 token（只在服务端使用）
SHOPIFY_STOREFRONT_PRIVATE_TOKEN=xxxxxxxx
# 或者：公开 token（两个都设时优先用私有 token）
SHOPIFY_STOREFRONT_ACCESS_TOKEN=xxxxxxxx
# 可选，默认 2025-07
SHOPIFY_API_VERSION=2025-07
```

Token 获取（用 Shopify 官方的 Headless 销售渠道，不需要在 Dev Dashboard 建应用）：

1. Shopify App Store 搜索 **Headless**（开发者：Shopify），安装到店铺
2. 后台 → 销售渠道 → Headless → **Create storefront**
3. Storefront API → **Manage** 权限，至少勾选：读取商品（product listings）、读写购物车 / 结账（checkouts）
4. 复制 **Private access token**（或 Public access token）
5. 店铺域名：设置 → 域名，用 `xxx.myshopify.com` 那个

商品还需要发布到 Headless 销售渠道（商品详情页 → 销售渠道），否则 Storefront API 查不到。

未配置时网站照常运行：产品页显示「联系客服定制」，不显示购物车按钮。

## 商品对应规则

`products-data.json` 里每个产品的 `handle` 按下面顺序对应 Shopify 商品：

1. `src/lib/shopify/handles.ts` 里的别名表（名字对不上但能明确对应的）
2. 同名 handle
3. 带后缀的 handle：`<handle>-lNNN`，例如 `canvas-pet-portrait` → `canvas-pet-portrait-l004`

三种都找不到的产品，页面显示「暂未开放在线下单」。新增对应关系时在别名表里加一行即可。

## 常见故障

- 接口返回 `code: "NETWORK"`，日志里是 `Headers.append ... is an invalid header value`：token 变量里混进了换行或其他内容。代码只取第一段，但仍建议只粘贴 token 本身。
- 点「去结账」落到 `/password`：Shopify 店铺开着密码保护（开发店无法关闭），需要选付费套餐后在 Online Store → Preferences 取消。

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
