export const pawtiqueMigration={
sourceRepo:'https://github.com/akiroselin/pawtique',
sourceCommit:'da2f5eb',
sourceApp:'Next.js 14 · headless Shopify Storefront API',
choiceSeries:{id:'pet-fashion',name:'绒伴新裁'},
shopify:{domain:'pawtique-muskik8k.myshopify.com',apiVersion:'2025-07',storefrontReady:true,adminApi:false},
productLines:[
{name:'Wearable Jewelry',choiceCategory:'宠物用品 · 饰品',handles:['pendant-necklace','earrings','pet-ring']},
{name:'Wearable Accessories',choiceCategory:'宠物用品 · 配饰',handles:['fur-crystal-keepsake','pet-portrait-keychain','wool-felt-keepsake','plush-keepsake']},
{name:'Apparel — Tops',choiceCategory:'宠物用品 · 服饰',handles:['pet-graphic-tshirt','custom-pet-socks']},
{name:'Apparel — Bags',choiceCategory:'宠物用品 · 包袋',handles:['pet-tote-bag','crossbody-bag']},
{name:'Apparel — Headwear & Face',choiceCategory:'宠物用品 · 穿戴',handles:['pet-cap','pet-face-mask']},
{name:'Lifestyle & Décor',choiceCategory:'宠物用品 · 家居',handles:['pet-stamp-seal','pet-pillow-cushion','bone-shaped-accessory','pet-stationery','pet-tumbler']},
{name:'2D Portrait Art',choiceCategory:'宠物纪念 · 2D 艺术',handles:['canvas-pet-portrait','watercolor-pet-portrait']},
{name:'3D Portrait & Figurine',choiceCategory:'宠物纪念 · 3D 艺术',handles:['hand-painted-figurine','3d-relief-pet-portrait','wool-felt-portrait','custom-pet-standee','resin-keepsake','pet-night-light','resin-vase']},
{name:'Textile Art',choiceCategory:'宠物用品 · 家纺',handles:['pet-blanket-throw']},
{name:'Phone Cases',choiceCategory:'宠物用品 · 数码配件',handles:['collage-phone-case','custom-phone-case']},
{name:'Memorial Display',choiceCategory:'宠物纪念 · 陈设',handles:['memorial-frame','memorial-shadow-box']},
{name:'Memorial Keepsake',choiceCategory:'宠物纪念 · 留存',handles:['memorial-urn','memorial-plaque','pet-magnet']}
]
};

export const pawtiqueProductCount=pawtiqueMigration.productLines.reduce((total,line)=>total+line.handles.length,0);
