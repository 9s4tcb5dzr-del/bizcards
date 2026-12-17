/* 工程名片夾 service worker：把整個 App 存在手機裡，離線也能開 */
const VER="bizcards-v5";
const CORE=["./","index.html","parse.js","manifest.webmanifest","icons/icon-192.png","icons/icon-512.png","icons/apple-touch-icon.png",
 "vendor/tesseract/tesseract.min.js","vendor/tesseract/worker.min.js","vendor/lang/chi_tra.traineddata","vendor/lang/eng.traineddata","vendor/xlsx.full.min.js"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(VER).then(c=>c.addAll(CORE)).then(()=>self.skipWaiting()))});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VER).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin)return; // 雲端辨識等外部請求不經過快取
  e.respondWith(caches.open(VER).then(async c=>{
    const hit=await c.match(e.request,{ignoreSearch:true});
    if(hit)return hit;
    try{const r=await fetch(e.request);if(r.ok)c.put(e.request,r.clone());return r}
    catch(err){if(e.request.mode==="navigate"){const h=await c.match("index.html");if(h)return h}throw err}
  }));
});
