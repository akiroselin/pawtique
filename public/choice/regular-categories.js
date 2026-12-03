export const regularCategories=[
  {id:'all',name:'全部物品',short:'ALL ITEMS'},
  {id:'home-living',name:'家居与生活',short:'HOME & LIVING'},
  {id:'kitchen-dining',name:'厨房与餐饮',short:'KITCHEN & DINING'},
  {id:'home-textile-storage',name:'家纺与收纳',short:'TEXTILE & STORAGE'},
  {id:'fashion-accessories',name:'服饰与配饰',short:'FASHION & ACCESSORIES'},
  {id:'pet-supplies',name:'宠物用品',short:'PET SUPPLIES'},
  {id:'outdoor-sports',name:'户外与运动',short:'OUTDOOR & SPORTS'},
  {id:'electronics-digital',name:'电子与数码',short:'ELECTRONICS & DIGITAL'},
  {id:'toys-hobbies',name:'玩具与兴趣',short:'TOYS & HOBBIES'},
  {id:'art-decor',name:'艺术与装饰',short:'ART & DECOR'},
  {id:'tools-office',name:'工具与办公',short:'TOOLS & OFFICE'},
  {id:'custom-3d',name:'定制与 3D',short:'CUSTOM & 3D'}
];

function textOf(p){return [p.name,p.desc,p.cat,p.sourceCategory,p.sourcePath,p.objectCategory,p.gemmaSubcategory,p.gemmaSeries].filter(Boolean).join(' ').toLowerCase()}
export function regularCategoryMatches(p,id){
  if(!id||id==='all')return true;
  const t=textOf(p);
  if(id==='pet-supplies')return /宠物|pet supplies|pet apparel|pet toy|猫砂|项圈|牵引|狗狗|猫咪/.test(t);
  if(id==='electronics-digital')return /电子|数码|手机壳|家电|加湿器|耳机|electronics|tech/.test(t);
  if(id==='kitchen-dining')return /厨房|餐具|杯|壶|碗|盘|茶具|漏勺|厨具|kitchen|coffee|tea/.test(t)&&!/玩具|毛绒|动物造型|小猪|熊猫|plush|toy/.test(t);
  if(id==='home-textile-storage')return /家纺|收纳|清洁|地毯|纸巾|抱枕|靠垫|箱包|storage|textile|cleaning/.test(t);
  if(id==='fashion-accessories')return /服饰|衣|袜|帽|首饰|饰品|项链|耳环|戒指|手镯|手链|胸针|太阳镜|包|accessor|jewelry|fashion|wear/.test(t)&&!regularCategoryMatches(p,'pet-supplies');
  if(id==='outdoor-sports')return /户外|运动|露营|随行|水瓶|保温杯|太阳镜|outdoor|sports|roam/.test(t)&&!regularCategoryMatches(p,'pet-supplies');
  if(id==='electronics-digital')return /电子|数码|手机壳|家电|加湿器|耳机|electronics|tech/.test(t);
  if(id==='toys-hobbies')return /玩具|玩偶|毛绒|模型|拼图|勾线|编织|toy|plush|hobbies/.test(t)&&!regularCategoryMatches(p,'pet-supplies');
  if(id==='tools-office')return /工具|扫帚|刷子|文具|办公|器具|tool|office|broom|brush/.test(t);
  if(id==='custom-3d')return /定制|3d打印|3d模型|custom-3d|custom|print/.test(t);
  if(id==='art-decor')return /艺术|装饰|摆件|雕塑|花束|插画|自然|国风|contemporary|art|decor/.test(t)&&!/玩具|毛绒|plush|toy/.test(t);
  if(id==='home-living')return /家居|家具|木质|木制|香薰|home|living|furniture|material/.test(t)&&!regularCategoryMatches(p,'kitchen-dining')&&!regularCategoryMatches(p,'home-textile-storage')&&!regularCategoryMatches(p,'art-decor');
  return false;
}
