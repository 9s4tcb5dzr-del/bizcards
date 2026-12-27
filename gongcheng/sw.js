/* 任在工程管理：把程式存在手機裡，沒網路也能開。案件資料不在這裡，在 IndexedDB。
   有網路時先抓新版（最多等 4 秒），抓不到就用手機裡存的。
   Excel/PDF 元件（合計約 2.4MB）不在安裝時下載，第一次匯出/匯入時才抓，存進不隨版本刪除的快取，之後離線可用。 */
const VER='gongcheng-v4';
const VENDOR='gongcheng-vendor';
const FILES=['./','index.html','store.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
const isVendor=u=>u.pathname.includes('/vendor/');
const fill=async force=>{const c=await caches.open(VER);await Promise.all(FILES.map(async f=>{if(!force&&await c.match(f))return;const r=await fetch(f,{cache:'no-cache'});if(!r.ok)throw new Error(f+' '+r.status);await c.put(f,r)}))};
/* 舊版快取裡已下載的 Excel/PDF 元件搬到 VENDOR，升級後不用重新下載 */
const keepVendor=async()=>{const ven=await caches.open(VENDOR);
  for(const k of await caches.keys()){if(!k.startsWith('gongcheng-')||k===VER||k===VENDOR)continue;
    const c=await caches.open(k);
    for(const req of await c.keys()){if(isVendor(new URL(req.url))&&!(await ven.match(req,{ignoreSearch:true}))){const r=await c.match(req);if(r)await ven.put(req,r)}}}};
self.addEventListener('install',e=>e.waitUntil(fill(true).then(keepVendor).then(()=>self.skipWaiting())));
/* 同一個網址底下還有名片夾，只清自己的舊快取 */
self.addEventListener('activate',e=>e.waitUntil((async()=>{await keepVendor();for(const k of await caches.keys())if(k.startsWith('gongcheng-')&&k!==VER&&k!==VENDOR)await caches.delete(k);await self.clients.claim()})()));
/* 每次開啟補齊缺少的檔案（名片夾更新時可能會清掉） */
self.addEventListener('message',e=>{if(e.data==='fill')e.waitUntil(fill(false).catch(()=>{}))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  /* Excel/PDF 元件：手機裡有就用，沒有才下載並存起來。檔案大，不設 4 秒限制，免得網路慢時下載失敗 */
  if(isVendor(u)){e.respondWith((async()=>{const ven=await caches.open(VENDOR);const h=await ven.match(e.request,{ignoreSearch:true})||await caches.match(e.request,{ignoreSearch:true});if(h)return h;
    const r=await fetch(e.request);if(r.ok)e.waitUntil(ven.put(e.request,r.clone()));return r})());return}
  const key=e.request.mode==='navigate'?'index.html':e.request;
  e.respondWith((async()=>{const c=await caches.open(VER);
    let t;try{const r=await Promise.race([fetch(e.request.url,{cache:'no-cache'}),new Promise((_,no)=>{t=setTimeout(()=>no(new Error('timeout')),4000)})]);clearTimeout(t);if(!r.ok)throw new Error(r.status);e.waitUntil(c.put(key,r.clone()));return r}
    catch(x){clearTimeout(t);const h=await c.match(key,{ignoreSearch:true});if(h)return h;throw x}})())});
