/* 任在工程管理：把程式存在手機裡，沒網路也能開。案件資料不在這裡，在 IndexedDB。
   有網路時先抓新版（最多等 4 秒），抓不到就用手機裡存的。 */
const VER='gongcheng-v2';
const FILES=['./','index.html','store.js','manifest.webmanifest','vendor/xlsx.bundle.js','vendor/pdf.min.js','vendor/pdf.worker.min.js','vendor/pdf-cmaps.js','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
const fill=async force=>{const c=await caches.open(VER);await Promise.all(FILES.map(async f=>{if(!force&&await c.match(f))return;const r=await fetch(f,{cache:'no-cache'});if(!r.ok)throw new Error(f+' '+r.status);await c.put(f,r)}))};
self.addEventListener('install',e=>e.waitUntil(fill(true).then(()=>self.skipWaiting())));
/* 同一個網址底下還有名片夾，只清自己的舊快取 */
self.addEventListener('activate',e=>e.waitUntil((async()=>{for(const k of await caches.keys())if(k.startsWith('gongcheng-')&&k!==VER)await caches.delete(k);await self.clients.claim()})()));
/* 每次開啟補齊缺少的檔案（名片夾更新時可能會清掉） */
self.addEventListener('message',e=>{if(e.data==='fill')e.waitUntil(fill(false).catch(()=>{}))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  const key=e.request.mode==='navigate'?'index.html':e.request;
  e.respondWith((async()=>{const c=await caches.open(VER);
    if(u.pathname.includes('/vendor/')){const h=await c.match(key,{ignoreSearch:true});if(h)return h}
    let t;try{const r=await Promise.race([fetch(e.request.url,{cache:'no-cache'}),new Promise((_,no)=>{t=setTimeout(()=>no(new Error('timeout')),4000)})]);clearTimeout(t);if(!r.ok)throw new Error(r.status);e.waitUntil(c.put(key,r.clone()));return r}
    catch(x){clearTimeout(t);const h=await c.match(key,{ignoreSearch:true});if(h)return h;throw x}})())});
