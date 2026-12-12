/* 工程名片夾：把 OCR 文字拆成名片欄位（離線、規則式） */
(function(root){
const H="\\u3400-\\u9fff";                       // 中日韓漢字範圍
const CJK=new RegExp("["+H+"]");
const NOTCJK=new RegExp("[^"+H+"]","g");
const TITLES=["董事長","總經理","副總經理","執行長","副總","特助","總監","協理","處長","廠長","經理","襄理","副理","主任","課長","組長","工地主任","工程師","設計師","建築師","技師","監工","業務代表","業務","專員","助理","負責人","老闆","店長","顧問","主持人","合夥人","所長","採購","會計","秘書","主管","領班","師傅"];
const SUR="陳林黃張李王吳劉蔡楊許鄭謝洪郭邱曾廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾游彭詹胡施沈余盧梁趙顏柯翁魏孫戴范方宋鄧杜傅侯曹薛丁卓阮馬董温溫唐藍石蔣古紀姚連馮歐程湯田康姜白汪鄒尤巫鐘黎涂龔嚴韓袁金童陸夏柳凃邵錢伍倪于譚駱熊任甘秦顧毛章史官萬俞雷粘饒闕凌崔尹孔辛武辜陶段龍韋葛池孟褚殷麥賀賈莫文管關向包丘梅利裴樊房全佘左花易";
const CO=/(股份有限公司|有限公司|公司|工程行|企業社|工作室|事務所|實業社|商行|工程顧問|建設|營造|工業社|材料行|五金行|設計中心|Co\.?,?\s*Ltd\.?|Inc\.?|Corp\.?)/i;
const KW=["工程","設備","系統","施工","設計","監造","買賣","安裝","維修","材料","水電","空調","消防","弱電","裝修","木作","油漆","防水","磁磚","石材","玻璃","鋁門窗","地板","系統櫃","家具","衛浴","廚具","鋼構","模板","土木","機電","照明","監控","給排水","統包","塗裝","鐵件","景觀","帷幕","冷氣","窗簾","壁紙"];
const LABELW=/(統一編號|統編|地址|電話|手機|傳真|網址|網站|信箱|營業項目|服務項目)/;
const SCOPELAB=/^(營業項目|服務項目|專營|承攬|業務範圍|主要業務)\s*[:：]?/;
const SINGLES=new RegExp("(^|[^"+H+"])(["+H+"](?: ["+H+"])+)(?!["+H+"])","g");

function norm(s){
  s=String(s||"").replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xFEE0)).replace(/　/g," ");
  s=s.replace(/[﹕︰]/g,":").replace(/[﹣‐‑–—]/g,"-").replace(/﹚/g,")").replace(/﹙/g,"(").replace(/[﹒‧·•]/g,"・").replace(/[“”"「」﹍﹩]/g," ");
  // 「王 大 明」這種一字一空白的情況才合併，保留「王大明 經理」之間的空白
  s=s.replace(SINGLES,(m,a,b)=>a+b.replace(/ /g,""));
  s=s.replace(new RegExp("(["+H+"])\\s+([:：])","g"),"$1$2");
  // 數字串裡的 O/o/I/l 改成 0/1（OCR 常見誤判）
  s=s.replace(/[0-9OoIl()+\- ]{7,}/g,m=>/\d{3}/.test(m)?m.replace(/[Oo]/g,"0").replace(/[Il]/g,"1"):m);
  s=s.replace(/\b0(0\d)-/,"$1-").replace(/(^|[^\d])00(9\d{2}[\s-]?\d{3})/,"$10$2");
  s=s.replace(/(\d)[oO](?=\s*[號樓])/g,"$10");
  s=s.replace(/\bL[IU1l|]N[EF]\s*[I1l|J]?[DJ]?\s*[:：;]/i,"LINE ID:");
  return s.replace(/[|｜]/g," ").replace(/\s{2,}/g," ").trim();
}
const LABEL=/^(公司地址|營業地址|工廠地址|地址|Add(ress)?\.?|手機|行動電話|行動|Mobile|Mob\.?|Cell|電話|TEL|Tel\.?|市話|傳真|FAX|Fax\.?|E-?mail|電子信箱|信箱|網址|網站|Web(site)?|統一編號|統編|LINE\s*ID|LINE|Line)\s*[:：.]?\s*/i;
const stripLabel=s=>s.replace(LABEL,"").trim();
function phonesIn(s){
  const out=[];const re=/(\+?886[\s-]?)?\(?0\d{1,3}\)?[\s-]?\d{3,4}[\s-]?\d{3,4}(\s*(分機|ext\.?|#|轉|\*)\s*\d{1,6})?|(\+?886[\s-]?)?9\d{2}[\s-]?\d{3}[\s-]?\d{3}/gi;
  let m;while((m=re.exec(s))){const v=m[0].trim();if(v.replace(/\D/g,"").length<8)continue;out.push({v,idx:m.index})}
  return out;
}
const isMobile=v=>/^(\+?886[\s-]?9|09)/.test(v.replace(/[()\s]/g,""));
function kindNear(s,idx){
  const before=s.slice(Math.max(0,idx-12),idx);
  if(/(傳真|FAX|\bF\s*[:：.]?\s*$)/i.test(before))return"fax";
  if(/(手機|行動|Mobile|Mob|Cell|\bM\s*[:：.]?\s*$)/i.test(before))return"mobile";
  if(/(電話|TEL|市話|總機|\bT\s*[:：.]?\s*$)/i.test(before))return"phone";
  return"";
}

function parseCard(input){
  // input：OCR 純文字，或 [{text, h(字高)}]
  let lines=Array.isArray(input)?input.map(l=>typeof l==="string"?{text:l,h:0}:l):String(input||"").split(/\n/).map(t=>({text:t,h:0}));
  lines=lines.map(l=>({text:norm(l.text),h:l.h||0})).filter(l=>/[\w㐀-鿿]/.test(l.text));
  const r={name:"",title:"",company:"",mobile:"",phone:"",fax:"",email:"",website:"",address:"",taxid:"",line:"",scope:[],raw:lines.map(l=>l.text).join("\n")};
  const used=new Set(),all=r.raw;
  // Email（容忍 OCR 把 . 讀成 , 、把 - 讀成 '）
  const em=all.match(/[A-Za-z0-9._%+,'-]+\s?@\s?[A-Za-z0-9',-]+(\.[A-Za-z0-9-]+)+/);
  if(em)r.email=em[0].replace(/\s/g,"").replace(/,/g,".").replace(/'/g,"-").toLowerCase();
  // 網站
  for(const l of lines){if(/@/.test(l.text))continue;
    const t=l.text.replace(/^.*?w{3}[.,]?\s?(?=[A-Za-z])/i,"www.").replace(/'/g,"-");
    const m=t.match(/(https?:\/\/)?www\.[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(\/[\w\-./?=&%]*)?|https?:\/\/[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(\/[\w\-./?=&%]*)?/i);
    if(m){r.website=(/^https?:/i.test(m[0])?"":"https://")+m[0].toLowerCase();break}}
  // LINE
  const lm=all.match(/LINE\s*(ID)?\s*[:：]?\s*@?([A-Za-z0-9._@-]{3,})/i);if(lm)r.line=lm[2];
  // 統編
  const tm=all.match(/(統一編號|統編)\s*[:：]?\s*(\d{8})/);if(tm)r.taxid=tm[2];
  // 電話
  for(let i=0;i<lines.length;i++){
    const s=lines[i].text;if(/@/.test(s)&&!/(電話|手機|TEL)/i.test(s))continue;
    if(r.taxid&&s.includes(r.taxid)&&/統/.test(s)){used.add(i);continue}
    for(const p of phonesIn(s)){
      let k=kindNear(s,p.idx)||(isMobile(p.v)?"mobile":"");
      if(!k)k=!r.phone?"phone":(!r.fax&&/傳真|FAX/i.test(all)?"fax":"phone");
      if(k==="mobile"&&!isMobile(p.v))k=r.phone?"fax":"phone";
      if(!r[k])r[k]=p.v.replace(/\s*(分機|ext\.?|轉|#|\*)\s*/i," 分機 ").replace(/\s{2,}/g," ");
      used.add(i);
    }
  }
  // 地址
  for(let i=0;i<lines.length;i++){const s=stripLabel(lines[i].text);
    if(/(市|縣)/.test(s)&&/(區|鄉|鎮|市|里)/.test(s)&&/(路|街|道|段|巷|弄|號|村)/.test(s)&&!/公司/.test(s)){
      r.address=s.replace(/^[^㐀-鿿\d]+/,"");used.add(i);break}}
  // 公司
  let best=-1,bs=0;
  for(let i=0;i<lines.length;i++){const s=stripLabel(lines[i].text);if(used.has(i)||!CJK.test(s))continue;
    const m=s.match(CO);if(!m)continue;let sc=1;if(/公司/.test(m[0]))sc+=2;if(s.length<=22)sc+=1;if(/(路|號|樓)/.test(s))sc-=3;sc+=Math.min(2,lines[i].h/40);
    if(sc>bs){bs=sc;best=i}}
  if(best>=0){r.company=stripLabel(lines[best].text).replace(/\s+/g,"");used.add(best)}
  // 業務範圍
  for(let i=0;i<lines.length;i++){if(used.has(i))continue;let s=lines[i].text;
    const lab=SCOPELAB.test(s);s=s.replace(SCOPELAB,"");
    const parts=s.split(/[、,，;；\/・.。\s]+/).map(x=>x.replace(/[^㐀-鿿A-Za-z0-9]/g,"")).filter(x=>CJK.test(x)&&x.length>=2&&x.length<=10);
    const hits=parts.filter(p=>KW.some(k=>p.includes(k)));
    if((lab&&parts.length)||(parts.length>=2&&hits.length>=2)){r.scope.push(...parts);used.add(i)}}
  r.scope=[...new Set(r.scope)].slice(0,10);
  // 職稱與姓名
  const cands=[];
  for(let i=0;i<lines.length;i++){if(used.has(i))continue;const s=lines[i].text;
    let t="";for(const w of TITLES){if(s.includes(w)&&w.length>t.length)t=w}
    let rest=s;
    if(t){const ti=s.indexOf(t);let tt=(s.slice(Math.max(0,ti-4),ti+t.length).match(/[㐀-鿿]*$/)||[t])[0];
      if(tt.length>t.length+2)tt=tt.slice(-t.length-2);
      if(!r.title)r.title=tt;rest=s.replace(tt," ").trim()}
    if(/[:：@]/.test(rest)||(rest.match(/\d/g)||[]).length>=4)continue;
    if(CO.test(rest)||KW.some(k=>rest.includes(k)))continue;
    rest.split(/\s+/).map(x=>x.replace(NOTCJK,"")).filter(Boolean).forEach((x,j)=>{
      if(x.length>4&&x.length<=6&&SUR.includes(x[0]))x=x.slice(0,3);
      if(x.length<2||x.length>4||LABELW.test(x))return;
      let sc=1+lines[i].h/30;if(SUR.includes(x[0]))sc+=2.5;if(t)sc+=1.5;if(x.length===3)sc+=1;if(j===0)sc+=0.3;
      cands.push({ch:x,sc,i})});
  }
  cands.sort((a,b)=>b.sc-a.sc);if(cands[0]){r.name=cands[0].ch;used.add(cands[0].i)}
  // 找不到公司字樣時：取前幾行裡最像行號的一行
  if(!r.company){
    const c=lines.map((l,i)=>({l,i,s:(KW.some(k=>l.text.includes(k))?3:0)+l.h/30-i*0.3}))
      .filter(x=>!used.has(x.i)&&x.l.text.replace(NOTCJK,"").length>=3&&!/[:：@]/.test(x.l.text)).sort((a,b)=>b.s-a.s)[0];
    if(c){r.company=c.l.text.replace(/\s+/g,"");used.add(c.i)}}
  return r;
}
root.parseCard=parseCard;root.normOCR=norm;
if(typeof module!=="undefined")module.exports={parseCard,norm};
})(typeof window!=="undefined"?window:globalThis);
