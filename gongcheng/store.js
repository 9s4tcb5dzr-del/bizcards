/* 任在工程管理 手機版：把案件、日報和照片存在這台裝置的 IndexedDB。
   介面和原本頁面用的一樣（db、assets、downloads），所以主程式不用改計算和畫面。
   這個檔案不會把任何資料送出去。 */
(()=>{
const NAME='rz-gongcheng';let conn=null;
const open=()=>conn??=new Promise((ok,no)=>{const r=indexedDB.open(NAME,1);
  r.onupgradeneeded=()=>{for(const s of['docs','photos'])if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s)};
  r.onsuccess=()=>{const d=r.result;d.onclose=()=>{conn=null};d.onversionchange=()=>{d.close();conn=null};ok(d)};r.onerror=()=>{conn=null;no(r.error)};r.onblocked=()=>no(new Error('資料庫被另一個視窗占用'))});
/* iPhone 從背景回來時連線可能已經斷掉，重開再試一次 */
async function tx(store,mode,fn){for(let turn=0;;turn++)try{const d=await open();return await new Promise((ok,no)=>{const t=d.transaction(store,mode);let out;const r=fn(t.objectStore(store));if(r)r.onsuccess=()=>{out=r.result};t.oncomplete=()=>ok(out);t.onabort=t.onerror=()=>no(t.error||r?.error||new Error('存檔失敗'))})}
  catch(e){const full=e?.name==='QuotaExceededError';if(turn||full)throw Object.assign(new Error(e?.message||'存檔失敗'),{code:full?'quota_exceeded':'unavailable'});conn=null}}
const range=k=>IDBKeyRange.bound(k+'/',k+'/\uffff'),copy=o=>JSON.parse(JSON.stringify(o));
const bc=self.BroadcastChannel?new BroadcastChannel(NAME):null,live=new Set;
if(bc)bc.onmessage=()=>live.forEach(f=>f());
/* 記下「上次備份後，最早有新資料的時間」，用來提醒備份 */
const tell=()=>{try{if(!localStorage.getItem('rzg-dirty'))localStorage.setItem('rzg-dirty',Date.now())}catch{}bc?.postMessage(1)};
const meta={fromCache:false},one=(i,v)=>({id:i,exists:v!==undefined,data:()=>copy(v??{}),metadata:meta});
const watch=(get,f,bad)=>{const go=()=>get().then(f,e=>bad?.(e));live.add(go);go();return()=>live.delete(go)};
const db={
  collection:k=>({onSnapshot:(f,bad)=>watch(async()=>{const keys=await tx('docs','readonly',s=>s.getAllKeys(range(k))),vals=await tx('docs','readonly',s=>s.getAll(range(k)));return{docs:keys.map((x,i)=>one(x.slice(k.length+1),vals[i])),metadata:meta}},f,bad)}),
  doc:p=>({onSnapshot:(f,bad)=>watch(async()=>one(p,await tx('docs','readonly',s=>s.get(p))),f,bad),
    set:async v=>{await tx('docs','readwrite',s=>s.put(copy(v),p));tell()},delete:async()=>{await tx('docs','readwrite',s=>s.delete(p));tell()}})};

/* 照片存成位元組，舊版 iPhone 直接存 Blob 有時會讀不回來 */
const urls=new Map;
const assets={
  upload:async(blob,id)=>{id??='f'+Date.now().toString(36)+crypto.getRandomValues(new Uint32Array(1))[0].toString(36);const buf=await blob.arrayBuffer();await tx('photos','readwrite',s=>s.put({buf,type:blob.type||'image/jpeg',ts:Date.now()},id));return{id}},
  blob:async id=>{const x=await tx('photos','readonly',s=>s.get(id));return x?new Blob([x.buf],{type:x.type}):null},
  url:async id=>{if(urls.has(id))return urls.get(id);const b=await assets.blob(id);if(!b)return null;const u=URL.createObjectURL(b);urls.set(id,u);return u},
  delete:async id=>{await tx('photos','readwrite',s=>s.delete(id));if(urls.has(id)){URL.revokeObjectURL(urls.get(id));urls.delete(id)}},
  ids:()=>tx('photos','readonly',s=>s.getAllKeys()),
  /* 清掉沒有任何日報用到、而且放超過一天的照片 */
  tidy:async used=>{for(const id of await assets.ids())if(!used.has(id)){const x=await tx('photos','readonly',s=>s.get(id));if(x&&Date.now()-x.ts>864e5)await assets.delete(id)}}};

/* 存檔：手機用「分享」選單（可以存到檔案、傳 LINE），電腦直接下載 */
const TYPE={pdf:'application/pdf',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',json:'application/json'};
const touch=navigator.maxTouchPoints>1;
const downloads={save:async({filename,data})=>{const type=TYPE[filename.split('.').pop()]||'application/octet-stream',file=new File([data],filename,{type});
  if(touch&&navigator.canShare?.({files:[file]})){const share=()=>navigator.share({files:[file]});
    try{return await share()}catch(e){if(e.name==='AbortError')throw{code:'declined'};if(e.name!=='NotAllowedError')return link(file)}
    /* 產生檔案花了時間，瀏覽器要再按一次才肯開分享選單 */
    return new Promise((ok,no)=>{const d=document.getElementById('dlg');d.innerHTML='<h2>檔案做好了</h2><p style="margin-top:8px"></p><div class="row" style="margin-top:18px"><button class="main">存檔或分享</button><button>取消</button></div>';d.querySelector('p').textContent=filename;const[a,b]=d.querySelectorAll('button');
      const end=f=>{d.oncancel=null;if(d.open)d.close();f()};a.onclick=()=>share().then(()=>end(ok),e=>e.name==='AbortError'?0:end(()=>{link(file);ok()}));b.onclick=()=>end(()=>no({code:'declined'}));d.oncancel=()=>no({code:'declined'});if(!d.open)d.showModal()})}
  link(file)}};
function link(file){const a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},60000)}

/* 備份檔：不壓縮的 zip（data.json 加上照片原檔），副檔名 .rzbak，免得 Mac 自動解開 */
const CT=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0});
const crc=u=>{let c=~0;for(let i=0;i<u.length;i++)c=CT[(c^u[i])&255]^c>>>8;return~c>>>0};
const rec=(n,l)=>{const v=new DataView(new ArrayBuffer(n));let o=0;for(const[s,x]of l){s===4?v.setUint32(o,x,true):v.setUint16(o,x,true);o+=s}return v.buffer};
async function pack(files){const parts=[],dir=[];let at=0;for(const[name,get]of files){const b=await get();if(!b)continue;const u=new Uint8Array(await b.arrayBuffer()),n=new TextEncoder().encode(name),c=crc(u);
    parts.push(rec(30,[[4,0x04034b50],[2,20],[2,0x800],[2,0],[2,0],[2,33],[4,c],[4,u.length],[4,u.length],[2,n.length],[2,0]]),n,new Blob([u]));
    dir.push(rec(46,[[4,0x02014b50],[2,20],[2,20],[2,0x800],[2,0],[2,0],[2,33],[4,c],[4,u.length],[4,u.length],[2,n.length],[2,0],[2,0],[2,0],[2,0],[4,0],[4,at]]),n);at+=30+n.length+u.length}
  const size=dir.reduce((a,x)=>a+x.byteLength,0),k=dir.length/2;return new Blob([...parts,...dir,rec(22,[[4,0x06054b50],[2,0],[2,0],[2,k],[2,k],[4,size],[4,at],[2,0]])])}
/* 只讀目錄，照片要用時才從檔案裡切出來，照片多也不會一次吃掉記憶體 */
async function unpack(f){const view=async(a,b)=>new DataView(await f.slice(a,b).arrayBuffer()),e=await view(f.size-22,f.size);if(e.getUint32(0,true)!==0x06054b50)throw new Error('備份檔不完整');
  const k=e.getUint16(10,true),n=e.getUint32(12,true),at=e.getUint32(16,true),d=await view(at,at+n),out=new Map;let p=0;for(let i=0;i<k;i++){if(d.getUint32(p,true)!==0x02014b50)throw new Error('備份檔不完整');const c=d.getUint32(p+16,true),z=d.getUint32(p+24,true),l=d.getUint16(p+28,true),o=d.getUint32(p+42,true),name=new TextDecoder().decode(new Uint8Array(d.buffer,p+46,l));
    out.set(name,async()=>{const b=f.slice(o+30+l,o+30+l+z,name.endsWith('.json')?'application/json':'image/jpeg');if(crc(new Uint8Array(await b.arrayBuffer()))!==c)throw new Error(name+' 損壞');return b});p+=46+l}
  return out}
self.claude={use:async n=>{if(n==='db'){try{await open()}catch{return null}return db}return n==='assets'?assets:n==='downloads'?downloads:null}};
self.RZ={assets,pack,unpack,touch,standalone:!!(navigator.standalone||self.matchMedia?.('(display-mode: standalone)').matches),ios:/iPhone|iPad|iPod/.test(navigator.userAgent)||/Macintosh/.test(navigator.userAgent)&&touch};
navigator.storage?.persist?.().catch(()=>{});
})();
