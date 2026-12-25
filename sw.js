/* 工程名片夾 service worker：把整個 App 存在手機裡，離線也能開
   - 畫面程式（index.html 等）有網路時一律抓最新版，沒網路才用手機裡存的，所以更新會馬上生效
   - 辨識引擎、語言檔、Excel 元件很大，存在另一個不會隨版本刪掉的快取，更新時不用重新下載 */
const VER="bizcards-v10";
const VENDOR="bizcards-vendor";
const APP=["./","index.html","parse.js","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png"];
const BIG=["vendor/tesseract/tesseract.min.js","vendor/tesseract/worker.min.js","vendor/lang/chi_tra.traineddata","vendor/lang/eng.traineddata","vendor/xlsx.full.min.js"];
const isVendor=u=>u.pathname.includes("/vendor/");
// 同一個網站底下的「工程管理」是另一個 App，有自己的 sw.js，這裡完全不碰
const OTHER=new URL("gongcheng",location).pathname;
const isOther=u=>u.pathname===OTHER||u.pathname.startsWith(OTHER+"/");

self.addEventListener("install",e=>{e.waitUntil((async()=>{
  const app=await caches.open(VER),ven=await caches.open(VENDOR);
  await Promise.all(APP.map(async p=>{const r=await fetch(p,{cache:"no-cache"});if(r.ok)await app.put(p,r)}));
  // 大檔：舊版快取裡有就直接搬過來，沒有才下載
  await Promise.all(BIG.map(async p=>{
    if(await ven.match(p))return;
    const old=await caches.match(p,{ignoreSearch:true});
    if(old){await ven.put(p,old);return}
    const r=await fetch(p);if(r.ok)await ven.put(p,r)}));
  await self.skipWaiting()})())});

self.addEventListener("activate",e=>{e.waitUntil((async()=>{
  const ven=await caches.open(VENDOR);
  for(const k of await caches.keys()){
    if(k===VER||k===VENDOR||!k.startsWith("bizcards"))continue;
    // 舊快取裡執行時才下載的辨識檔（例如 wasm）先搬到大檔快取再刪
    const c=await caches.open(k);
    for(const req of await c.keys()){if(isVendor(new URL(req.url))&&!(await ven.match(req,{ignoreSearch:true}))){const r=await c.match(req);if(r)await ven.put(req,r)}}
    await caches.delete(k)}
  await self.clients.claim()})())});

self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin||isOther(u))return; // 雲端辨識等外部請求不經過快取
  if(isVendor(u)){ // 大檔：手機裡有就用，沒有才下載並存起來
    e.respondWith((async()=>{const ven=await caches.open(VENDOR);const hit=await ven.match(e.request,{ignoreSearch:true});if(hit)return hit;
      const r=await fetch(e.request);if(r.ok)ven.put(e.request,r.clone());return r})());
    return}
  // 畫面程式：先抓最新版（最多等 4 秒），失敗或沒網路才用手機裡存的
  e.respondWith((async()=>{
    const app=await caches.open(VER);
    const key=e.request.mode==="navigate"?"index.html":e.request;
    try{
      const r=await Promise.race([fetch(e.request.url,{cache:"no-cache"}),new Promise((_,no)=>setTimeout(()=>no(new Error("timeout")),4000))]);
      if(r.ok){app.put(key,r.clone());return r}
      throw new Error("bad "+r.status)}
    catch(err){const hit=await app.match(key,{ignoreSearch:true})||await caches.match(e.request,{ignoreSearch:true});if(hit)return hit;throw err}
  })())});
