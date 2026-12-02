// Trading & Distribution dashboard, ported as is from the v2 HTML page (data/v2/trading-distribution.html): same filters, tabs, tables and numbers.
// It draws into the #bar, #nav and #main elements that TradingDistribution.tsx renders, and returns a function that removes its charts.
// shortcut: hand-written DOM code kept as it was so the numbers stay identical; upgrade by porting one tab at a time to React.
export function mountDashboard({ D, O, F, Chart }) {
try{

const MO=D.months,nM=MO.length,MN=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'],YRS=D.years.map(Number);
const PART=new Set(D.partial||[]);const lab=i=>MN[+MO[i].slice(5)-1]+'-'+MO[i].slice(2,4)+(PART.has(i)?'*':''),yr=i=>+MO[i].slice(0,4),mon=i=>+MO[i].slice(5)-1;
const prevIdx=MO.map(m=>MO.indexOf((+m.slice(0,4)-1)+m.slice(4)));
const QM=new Set(D.qtyMonths),RM=new Set(D.retMonths);
const OPN={DTS:'DTS – Van sales',OT:'OT – Modern trade'},CHN={MT:'MT – Modern trade',GT:'GT – General trade',WS:'WS – Wholesale',PS:'PS – Petrol station'};
const opL=i=>OPN[D.dims.op[i]]||D.dims.op[i],chL=i=>CHN[D.dims.ch[i]]||D.dims.ch[i];
const PAL=['#2f5fd0','#12a594','#e19a1a','#d64545','#8e5bd0','#3a9ad9','#7a8a99','#c2569b','#5aa02c','#b5651d'];
const YC={2024:'#7a8a99',2025:'#2f5fd0',2026:'#12a594'};const ycol=y=>YC[y]||PAL[y%10];
let S={from:0,to:nM-1,op:-1,ch:-1,st:-1,it:-1,brand:-1,tab:'overview',years:new Set([YRS[YRS.length-1]]),yMode:'bar',retYear:YRS[YRS.length-1],retMetric:'v',alMode:'item'};
const fm=x=>Number.isFinite(x)?Math.round(x).toLocaleString('en-US'):'–';
const fk=x=>{const a=Math.abs(x);return a>=1e6?(x/1e6).toFixed(2)+'M':a>=1e3?(x/1e3).toFixed(0)+'K':Math.round(x)+''};
const pc=x=>Number.isFinite(x)?(x*100).toFixed(1)+'%':'–';
const sgn=x=>Number.isFinite(x)?`<span class="${x<0?'neg':'pos'}">${(x>0?'+':'')+(x*100).toFixed(1)}%</span>`:'–';
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const byId=id=>document.getElementById(id);
const dmy=s=>s?s.slice(8,10)+'-'+s.slice(5,7)+'-'+s.slice(0,4):'';
const inRange=m=>m>=S.from&&m<=S.to;
const qtyOK=()=>{for(let m=S.from;m<=S.to;m++)if(QM.has(m))return true;return false};
const qv=a=>qtyOK()?fm(a.q):'–';
const itemMeta=D.items,custMeta=D.custs;
const p1=r=>(S.op<0||r[1]==S.op)&&(S.ch<0||r[2]==S.ch)&&(S.st<0||r[3]==S.st)&&(S.it<0||r[4]==S.it)&&(S.brand<0||r[5]==S.brand);
const p2=r=>{const im=itemMeta[r[0]];return(S.op<0||r[2]==S.op)&&(S.brand<0||im[2]==S.brand)&&(S.it<0||im[3]==S.it)};
const p3=r=>(S.op<0||r[2]==S.op)&&(S.ch<0||custMeta[r[0]][3]==S.ch);
const p4=r=>(S.op<0||r[2]==S.op);
function yoyMonths(){let ym=-1;for(let m=S.from;m<=S.to;m++)ym=Math.max(ym,yr(m));const cur=new Set(),py=new Set();
 for(let m=S.from;m<=S.to;m++)if(yr(m)==ym&&prevIdx[m]>=0&&!PART.has(m)){cur.add(m);py.add(prevIdx[m])}return{cur,py,ok:cur.size>0}}
const Z=()=>({n:0,r:0,c:0,q:0,rq:0,nr:0,cy:0,py:0,mths:0});
const add=(a,r,o)=>{a.n+=r[o];a.r+=r[o+1];a.c+=r[o+2];a.q+=r[o+3];a.rq+=r[o+4]};
function grp(rows,key,pred,o,mi,yy){const mp=new Map(),Y=yoyMonths();
 for(const r of rows){if(!pred(r))continue;const k=key(r);let a=mp.get(k);if(!a){a=Z();mp.set(k,a)}const m=mi===null?-1:r[mi];
  if(mi===null||inRange(m)){add(a,r,o);a.mths++;if(mi===null||RM.has(m))a.nr+=r[o]}
  if(yy&&mi!==null){if(Y.cur.has(m))a.cy+=r[o];if(Y.py.has(m))a.py+=r[o]}}return mp}
const rv=a=>-a.r,rp=a=>(a.nr-a.r)>0?-a.r/(a.nr-a.r):NaN,gp=a=>a.n>0?(a.n-a.c)/a.n:NaN;
const tot=mp=>{const t=Z();for(const a of mp.values()){t.n+=a.n;t.nr+=a.nr;t.r+=a.r;t.c+=a.c;t.q+=a.q;t.rq+=a.rq;t.cy+=a.cy;t.py+=a.py}return t};
const yoy=a=>yoyMonths().ok&&a.py>0?a.cy/a.py-1:NaN;
const CH={};
function mk(id,type,data,opt={}){if(CH[id])CH[id].destroy();const el=byId(id);if(!el)return;
 CH[id]=new Chart(el,{type,data,options:Object.assign({responsive:true,maintainAspectRatio:false,animation:false,
  plugins:{legend:{display:(data.datasets||[]).length>1,labels:{boxWidth:10,font:{size:11}}},tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+(c.dataset.yAxisID=='y1'||opt.pct?(+c.raw).toFixed(2)+'%':fm(c.raw))}}},
  scales:type=='doughnut'||type=='pie'?{}:{y:{ticks:{callback:v=>fk(v)},grid:{color:'#eef1f6'}},x:{grid:{display:false}}}},opt.o||{})})}
const kpis=a=>'<div class="kpis">'+a.map(k=>`<div class="kpi"><small>${k[0]}</small><b class="${k[3]||''}">${k[1]}</b><i>${k[2]||''}</i></div>`).join('')+'</div>';
const SORT={};
function tbl(id,cols,data,o={}){const box=byId(id);if(!box)return;const st=SORT[id]||(SORT[id]={k:o.sort||0,d:-1,q:''});
 const col=cols[st.k]||cols[0];const rows=data.slice();
 rows.sort((a,b)=>{const x=col.v(a),y=col.v(b);const r=(typeof x=='string'||typeof y=='string')?String(x).localeCompare(String(y)):((Number.isFinite(x)?x:-1e18)-(Number.isFinite(y)?y:-1e18));return r*st.d});
 const q=st.q.toLowerCase();const f=q?rows.filter(r=>(r._s||'').toLowerCase().includes(q)):rows;const lim=o.limit||300;
 box.innerHTML=(o.search===false?'':`<input class="srch" placeholder="Search…" value="${esc(st.q)}">`)+
 `<div class="tw" style="${o.maxh?'max-height:'+o.maxh:''}"><table><thead><tr>${cols.map((c,i)=>`<th data-i="${i}" class="${c.l?'l':''}">${c.h}${st.k==i?(st.d<0?' ▼':' ▲'):''}</th>`).join('')}</tr></thead><tbody>`+
 f.slice(0,lim).map((r,ri)=>`<tr class="${o.click?'click':''} ${o.sel&&o.sel(r)?'sel':''}" data-ri="${ri}">${cols.map(c=>`<td class="${c.l?'l':''}" ${c.l?`title="${esc(c.v(r))}"`:''}>${c.f?c.f(r):esc(c.v(r))}</td>`).join('')}</tr>`).join('')+
 `</tbody></table></div><div class="note">${f.length>lim?`Showing top ${lim} of ${f.length} rows — use search or sort. `:`${f.length} rows. `}${o.foot||''}</div>`;
 box.querySelectorAll('th').forEach(th=>th.onclick=()=>{const i=+th.dataset.i;if(st.k==i)st.d*=-1;else{st.k=i;st.d=-1}tbl(id,cols,data,o)});
 const s=box.querySelector('.srch');if(s)s.oninput=()=>{st.q=s.value;const p=s.selectionStart;tbl(id,cols,data,o);const n=box.querySelector('.srch');n.focus();n.setSelectionRange(p,p)};
 if(o.click)box.querySelectorAll('tr.click').forEach(tr=>tr.onclick=()=>o.click(f[+tr.dataset.ri]))}
const nCol=(h,fn,f2)=>({h,v:fn,f:r=>f2?f2(fn(r),r):fm(fn(r))});
const retF=x=>Number.isFinite(x)&&x?`<span class="neg">${fm(x)}</span>`:fm(x);
const common=()=>[nCol('Net sales',a=>a.n),nCol('Returns (Dmg+Exp)',rv,retF),nCol('Return %',rp,pc),nCol('GP %',gp,pc),nCol('Cost of sales',a=>a.c),nCol('Gross profit',a=>a.n-a.c),{h:'Net qty (pcs)',v:a=>qtyOK()?a.q:NaN,f:qv},
 {h:'Prior-yr sales (same mths)',v:a=>a.py,f:a=>yoyMonths().ok?fm(a.py):'–'},{h:'YoY sales %',v:yoy,f:a=>sgn(yoy(a))}];
function heat(id,title,rowsData,months){let mx=0;rowsData.forEach(r=>r.vals.forEach(v=>mx=Math.max(mx,Math.abs(v||0))));
 byId(id).innerHTML=`<div class="tw"><table class="hm"><thead><tr><th class="l">${title}</th>${months.map(m=>`<th>${m.l||lab(m)}</th>`).join('')}<th>Total</th></tr></thead><tbody>`+
 rowsData.map(r=>`<tr><td class="l" title="${esc(r.n)}">${esc(r.n)}</td>${r.vals.map(v=>`<td style="background:rgba(47,95,208,${mx?Math.min(.55,Math.abs(v||0)/mx*.9):0})">${v?fk(v):''}</td>`).join('')}<td><b>${fk(r.vals.reduce((a,b)=>a+(b||0),0))}</b></td></tr>`).join('')+'</tbody></table></div>'}
const rangeMonths=()=>{const a=[];for(let m=S.from;m<=S.to;m++)a.push(m);return a};
const sec=id=>byId('s-'+id);
// ---------- bar / nav ----------
const TABS=[['overview','Overview'],['brand','Brand'],['item','Item'],['cust','Customer'],['sman','Salesman'],['ret','Sales Returns'],['alert','Return Alerts'],['|'],['dts','DTS Salesman'],['|'],['budget','Budget vs Actual'],['oi','Other Income'],['rebate','Rebates'],['|'],['stock','Stock Ageing'],['stockpos','Stock Position'],['|'],['ar','AR Ageing'],['|'],['ttd','TTD Delivery Trucks'],['fleet','Fleet Overview – All Companies'],['|'],['supplier','Supplier Payables']];
const SALES_TABS=new Set(['overview','brand','item','cust','sman','ret','alert','dts']);
function buildBar(){const o=(arr,fn)=>arr.map((v,i)=>`<option value="${i}">${esc(fn?fn(i):v)}</option>`).join('');
 const ym=k=>`<label>${k=='from'?'From':'To'}<span class="ym"><select id="f_${k}_y">${YRS.map(y=>`<option>${y}</option>`).join('')}</select><select id="f_${k}_m">${MN.map((n,i)=>`<option value="${i}">${n}</option>`).join('')}</select></span></label>`;
 byId('bar').innerHTML=`${ym('from')}${ym('to')}
 <label>OP type<select id="f_op"><option value="-1">All</option>${o(D.dims.op,opL)}</select></label><label>Channel<select id="f_ch"><option value="-1">All</option>${o(D.dims.ch,chL)}</select></label>
 <label>Sale type<select id="f_st"><option value="-1">All</option>${o(D.dims.st)}</select></label><label>Item type<select id="f_it"><option value="-1">All</option>${o(D.dims.it)}</select></label>
 <label>Brand<select id="f_brand"><option value="-1">All</option>${o(D.dims.brand)}</select></label><button class="b" id="f_reset">Reset</button>`;
 // A year + month with no data (e.g. Jan of the first year's prior year) snaps to the nearest end of the data.
 const monthOf=k=>{const key=byId(`f_${k}_y`).value+'-'+String(+byId(`f_${k}_m`).value+1).padStart(2,'0'),i=MO.indexOf(key);return i>=0?i:key<MO[0]?0:nM-1};
 const sync=()=>{for(const k of['from','to']){byId(`f_${k}_y`).value=yr(S[k]);byId(`f_${k}_m`).value=mon(S[k])}for(const k of['op','ch','st','it','brand'])byId('f_'+k).value=S[k]};sync();
 for(const k of['from','to','op','ch','st','it','brand']){const change=e=>{S[k]=k=='from'||k=='to'?monthOf(k):+e.target.value;
  if(S.from>S.to){if(k=='from')S.to=S.from;else S.from=S.to}sync();render()};
  if(k=='from'||k=='to')for(const p of['y','m'])byId(`f_${k}_${p}`).onchange=change;else byId('f_'+k).onchange=change}
 byId('f_reset').onclick=()=>{Object.assign(S,{from:0,to:nM-1,op:-1,ch:-1,st:-1,it:-1,brand:-1});sync();render()}}
function buildNav(){byId('nav').innerHTML=TABS.map(t=>t[0]=='|'?'<span class="sep"></span>':`<button data-t="${t[0]}" class="${S.tab==t[0]?'on':''}">${t[1]}</button>`).join('');
 byId('nav').querySelectorAll('button').forEach(b=>b.onclick=()=>{S.tab=b.dataset.t;buildNav();render()})}
const filtNote=u=>`<div class="note">Filters on this tab: <b>${u}</b>. Net sales = IN-OT + IN-DTS + CR. Net sales is already after returns. Returns = Damaged + Expired reason codes only (good-stock &amp; near-expiry returns are excluded from the returns view, but still reduce net sales). <b>Return % = Returns ÷ (Net sales + Returns)</b>. YoY sales % = net sales vs the same months of the prior year. GP% = (Net − Cost) ÷ Net.</div>`;
function coverage(){return ''}
// ---------- OVERVIEW ----------
function monthAgg(pred){const mm=new Map();for(const r of D.k1){if(!pred(r))continue;let a=mm.get(r[0]);if(!a){a=Z();mm.set(r[0],a)}add(a,r,7);if(RM.has(r[0]))a.nr+=r[7]}return mm}
function rOverview(){
 const mm=monthAgg(p1),rm=rangeMonths();
 sec('overview').innerHTML=coverage()+filtNote('month range, OP type, channel, sale type, item type, brand')+`<div id="ovk"></div>`+
 `<div class="card" style="margin-bottom:14px"><h3>Net sales by month — year on year</h3><div class="chips" id="yc"></div><div class="ch tall"><canvas id="c_yoy"></canvas></div></div>
 <div class="grid"><div class="card"><h3>Net sales, returns &amp; return % — selected months</h3><div class="ch"><canvas id="c_tl"></canvas></div></div>
 <div class="card"><h3>Month-wise by year</h3><div id="t_mwy"></div></div></div>
 <div class="grid"><div class="card"><h3>By channel</h3><div id="t_ch"></div></div><div class="card"><h3>By OP type</h3><div id="t_op"></div><h3 style="margin-top:14px">By item type</h3><div id="t_it"></div></div></div>
 <div class="grid"><div class="card"><h3>By sale type</h3><div id="t_st"></div></div><div class="card"><h3>Net sales by channel</h3><div class="ch"><canvas id="c_ch"></canvas></div></div></div>`;
 const drawK=()=>{const ys=YRS.filter(y=>S.years.has(y));let h='';
  for(const y of ys){const K=Z();let k=0,cy=0,py=0,last=-1;
   for(let m=0;m<nM;m++){if(yr(m)!=y)continue;const a=mm.get(m);if(!a)continue;K.n+=a.n;K.r+=a.r;K.c+=a.c;K.nr+=a.nr;last=m;
    if(!PART.has(m)&&prevIdx[m]>=0&&mm.get(prevIdx[m])){cy+=a.n;py+=mm.get(prevIdx[m]).n;k++}}
   const note=last>=0&&PART.has(last)?`incl. partial ${lab(last)} (to ${dmy(D.lastDate)})`:fm(K.n);
   h+=`<div class="note" style="margin:8px 0 4px"><b>${y}</b> — full calendar year, other filters applied</div>`+kpis([[`Net sales ${y}`,fk(K.n),note],['Returns (Damaged + Expired)',fk(rv(K)),fm(rv(K)),'neg'],['Return %  (of net sales + returns)',pc(rp(K)),'returns ÷ (net sales + returns)'],['Cost of sales',fk(K.c),fm(K.c)],['Gross profit',fk(K.n-K.c),pc(gp(K))+' of net sales'],
    ['YoY sales growth',k&&py>0?sgn(cy/py-1):'–',k&&py>0?`${y} vs ${y-1}, same ${k} full month${k>1?'s':''}`:'no prior year to compare']])}
  byId('ovk').innerHTML=h||'<div class="note">Select a year below.</div>'};
 drawK();
 const drawYoy=()=>{byId('yc').innerHTML=YRS.map(y=>`<span class="chip" data-y="${y}" style="border-color:${ycol(y)};${S.years.has(y)?`background:${ycol(y)};color:#fff`:`color:${ycol(y)}`}">${y}</span>`).join('')+
   `<span style="flex:1"></span><button class="b ${S.yMode=='bar'?'on':''}" data-m="bar">Bars</button><button class="b ${S.yMode=='line'?'on':''}" data-m="line">Line</button><span class="note" style="margin:0">Click a year to show/hide it — the cards above follow the selected years.</span>`;
  byId('yc').querySelectorAll('.chip').forEach(c=>c.onclick=()=>{const y=+c.dataset.y;S.years.has(y)?S.years.delete(y):S.years.add(y);drawYoy();drawK()});
  byId('yc').querySelectorAll('button').forEach(b=>b.onclick=()=>{S.yMode=b.dataset.m;drawYoy()});
  const ys=YRS.filter(y=>S.years.has(y));
  mk('c_yoy',S.yMode,{labels:MN,datasets:ys.map(y=>({label:''+y,backgroundColor:ycol(y),borderColor:ycol(y),tension:.25,pointRadius:4,data:MN.map((_,k)=>{const i=MO.findIndex((m,ix)=>yr(ix)==y&&mon(ix)==k);return i>=0&&mm.has(i)?mm.get(i).n:null})}))},
   {o:{plugins:{tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+fm(c.raw)}}}}})};drawYoy();
 mk('c_tl','bar',{labels:rm.map(lab),datasets:[{label:'Net sales',data:rm.map(m=>mm.get(m)?.n||0),backgroundColor:'#2f5fd0'},{label:'Returns (Dmg+Exp)',data:rm.map(m=>mm.get(m)?-mm.get(m).r:0),backgroundColor:'#d64545'},
  {type:'line',label:'Return %',yAxisID:'y1',borderColor:'#e19a1a',backgroundColor:'#e19a1a',data:rm.map(m=>{const a=mm.get(m);return a&&(a.n-a.r)>0&&RM.has(m)?-a.r/(a.n-a.r)*100:null})}]},
  {o:{scales:{y:{ticks:{callback:v=>fk(v)},grid:{color:'#eef1f6'}},y1:{position:'right',grid:{display:false},ticks:{callback:v=>v+'%'}},x:{grid:{display:false}}}}});
 const rows=[];for(let k=0;k<12;k++){const o={n:MN[k],_s:MN[k],ys:{}};YRS.forEach(y=>{const i=MO.findIndex((m,ix)=>yr(ix)==y&&mon(ix)==k);if(i>=0&&mm.has(i))o.ys[y]=Object.assign({i},mm.get(i))});rows.push(o)}
 const mc=[{h:'Month',l:1,v:r=>MN.indexOf(r.n),f:r=>r.n}];YRS.forEach(y=>mc.push({h:y+' net',v:r=>r.ys[y]?.n??NaN,f:r=>r.ys[y]?fm(r.ys[y].n):''},{h:y+' returns',v:r=>r.ys[y]&&RM.has(r.ys[y].i)?-r.ys[y].r:NaN,f:r=>r.ys[y]&&RM.has(r.ys[y].i)?`<span class="neg">${fm(-r.ys[y].r)}</span>`:''},{h:y+' ret %',v:r=>r.ys[y]&&RM.has(r.ys[y].i)?rp(r.ys[y]):NaN,f:r=>r.ys[y]&&RM.has(r.ys[y].i)?pc(rp(r.ys[y])):''}));
 const yy=y=>YRS.indexOf(y);const lastTwo=r=>{const a=YRS.filter(y=>r.ys[y]);return a.length>1?r.ys[a[a.length-1]].n/r.ys[a[a.length-2]].n-1:NaN};
 mc.push({h:'YoY sales % (latest vs prior yr)',v:lastTwo,f:r=>sgn(lastTwo(r))});SORT.t_mwy={k:0,d:1,q:''};tbl('t_mwy',mc,rows,{search:false,limit:12});
 const brk=(id,ki,lbl)=>{const g2=grp(D.k1,r=>r[ki],p1,7,0,true);const rows=[...g2.entries()].map(([k,a])=>Object.assign(a,{k,_s:lbl(k)})).filter(a=>a.n||a.r);const tt=tot(g2).n;
  SORT[id]={k:1,d:-1,q:''};tbl(id,[{h:'',l:1,v:a=>lbl(a.k),f:a=>esc(lbl(a.k))},...common().slice(0,4),nCol('Share %',a=>tt?a.n/tt:NaN,pc),{h:'YoY sales %',v:yoy,f:a=>sgn(yoy(a))}],rows,{search:false,sort:1});return rows};
 const chRows=brk('t_ch',2,chL);brk('t_op',1,opL);brk('t_st',3,i=>D.dims.st[i]);brk('t_it',4,i=>D.dims.it[i]);
 const cr=chRows.slice().sort((a,b)=>b.n-a.n);mk('c_ch','bar',{labels:cr.map(a=>chL(a.k)),datasets:[{label:'Net sales',data:cr.map(a=>a.n),backgroundColor:'#12a594'}]},{o:{indexAxis:'y',scales:{x:{ticks:{callback:v=>fk(v)}},y:{grid:{display:false}}}}})}
// ---------- BRAND / ITEM / CUSTOMER ----------
let SEL={item:null,cust:null,sman:null,dts:null};
function monthlySeries(rows,o,pred,mi){const mm=new Map();for(const r of rows){if(!pred(r))continue;let a=mm.get(r[mi]);if(!a){a=Z();mm.set(r[mi],a)}add(a,r,o)}return mm}
function drillChart(id,mm){const rm=rangeMonths();mk(id,'bar',{labels:rm.map(lab),datasets:[{label:'Net sales',data:rm.map(m=>mm.get(m)?.n||0),backgroundColor:'#2f5fd0'},{label:'Returns (Dmg+Exp)',data:rm.map(m=>mm.get(m)?-mm.get(m).r:0),backgroundColor:'#d64545'}]})}
function rBrand(){const g=grp(D.k1,r=>r[5],p1,7,0,true),T=tot(g),rows=[...g.entries()].map(([k,a])=>Object.assign(a,{k,_s:D.dims.brand[k]})).filter(a=>a.n||a.r);
 sec('brand').innerHTML=coverage()+filtNote('month range, OP type, channel, sale type, item type, brand')+
 `<div class="grid"><div class="card"><h3>Top 15 brands — net sales &amp; return %</h3><div class="ch tall"><canvas id="c_b"></canvas></div></div><div class="card"><h3>Brand performance</h3><div id="t_brand"></div></div></div>
 <div class="card"><h3>Brand × month — net sales (top 25 brands)</h3><div id="h_brand"></div></div>`;
 tbl('t_brand',[{h:'Brand',l:1,v:a=>D.dims.brand[a.k],f:a=>esc(D.dims.brand[a.k])},...common().slice(0,1),nCol('Share %',a=>T.n?a.n/T.n:NaN,pc),...common().slice(1)],rows,{sort:1});
 const top=rows.slice().sort((a,b)=>b.n-a.n).slice(0,15);
 mk('c_b','bar',{labels:top.map(a=>D.dims.brand[a.k]),datasets:[{label:'Net sales',data:top.map(a=>a.n),backgroundColor:'#2f5fd0'},{type:'line',label:'Return %',yAxisID:'y1',borderColor:'#d64545',backgroundColor:'#d64545',showLine:false,data:top.map(a=>rp(a)*100)}]},
  {o:{scales:{y:{ticks:{callback:v=>fk(v)}},y1:{position:'right',grid:{display:false},ticks:{callback:v=>v+'%'}},x:{ticks:{maxRotation:60,font:{size:10}}}}}});
 const t25=rows.slice().sort((a,b)=>b.n-a.n).slice(0,25),rm=rangeMonths(),mp=new Map();for(const r of D.k1){if(!p1(r)||!inRange(r[0]))continue;const k=r[5]+'|'+r[0];mp.set(k,(mp.get(k)||0)+r[7])}
 heat('h_brand','Brand',t25.map(a=>({n:D.dims.brand[a.k],vals:rm.map(m=>mp.get(a.k+'|'+m)||0)})),rm)}
function entityTab(key,title,filt,rowsFn,cols,cube,pred,ent){
 sec(key).innerHTML=coverage()+filtNote(filt)+`<div class="card" style="margin-bottom:14px"><h3>${title} <span class="note">— click a row for the monthly trend</span></h3><div id="t_${key}"></div></div><div class="card"><h3 id="d_${key}">Select a row</h3><div class="ch"><canvas id="c_${key}"></canvas></div></div>`;
 const rows=rowsFn(),sel=r=>SEL[key]===r.k,draw=()=>{if(SEL[key]==null)return;byId('d_'+key).textContent=ent(SEL[key]);drillChart('c_'+key,monthlySeries(cube,3,r=>r[0]===SEL[key]&&p4(r),1))};
 const click=a=>{SEL[key]=a.k;tbl('t_'+key,cols,rows,{sort:5,click,sel});draw()};tbl('t_'+key,cols,rows,{sort:5,click,sel});draw()}
function rItem(){const g=grp(D.k2,r=>r[0],p2,3,1,true),T=tot(g);
 entityTab('item','Item performance','month range, OP type, brand, item type (channel &amp; sale type not available per item)',()=>[...g.entries()].map(([k,a])=>Object.assign(a,{k,_s:itemMeta[k][0]+' '+itemMeta[k][1]+' '+D.dims.brand[itemMeta[k][2]]})).filter(a=>a.n||a.r),
 [{h:'Code',l:1,v:a=>itemMeta[a.k][0],f:a=>itemMeta[a.k][0]},{h:'Item',l:1,v:a=>itemMeta[a.k][1],f:a=>esc(itemMeta[a.k][1])},{h:'Brand',l:1,v:a=>D.dims.brand[itemMeta[a.k][2]],f:a=>esc(D.dims.brand[itemMeta[a.k][2]])},{h:'Type',l:1,v:a=>D.dims.it[itemMeta[a.k][3]],f:a=>D.dims.it[itemMeta[a.k][3]]},
  ...common().slice(0,1),nCol('Share %',a=>T.n?a.n/T.n:NaN,pc),...common().slice(1)],D.k2,p2,k=>itemMeta[k][0]+' — '+itemMeta[k][1])}
function rCust(){const g=grp(D.k3,r=>r[0],p3,3,1,true),T=tot(g);
 entityTab('cust','Customer performance','month range, OP type, channel (brand, item &amp; sale type not available per customer)',()=>[...g.entries()].map(([k,a])=>Object.assign(a,{k,_s:custMeta[k][0]+' '+custMeta[k][1]+' '+custMeta[k][2]})).filter(a=>a.n||a.r),
 [{h:'Code',l:1,v:a=>custMeta[a.k][0],f:a=>custMeta[a.k][0]},{h:'Customer',l:1,v:a=>custMeta[a.k][1],f:a=>esc(custMeta[a.k][1])},{h:'Group',l:1,v:a=>custMeta[a.k][2],f:a=>esc(custMeta[a.k][2])},{h:'Channel',l:1,v:a=>chL(custMeta[a.k][3]),f:a=>chL(custMeta[a.k][3])},
  ...common().slice(0,1),nCol('Share %',a=>T.n?a.n/T.n:NaN,pc),...common().slice(1)],D.k3,p3,k=>custMeta[k][0]+' — '+custMeta[k][1])}
// ---------- SALESMAN / DTS ----------
function rSalesman(key,fixedOp){
 const pred=r=>fixedOp>=0?r[2]==fixedOp:(S.op<0||r[2]==S.op),g=grp(D.k4,r=>r[0],pred,3,1,true),act=new Map();
 for(const r of D.k4){if(!pred(r)||!inRange(r[1]))continue;let a=act.get(r[0]);if(!a){a={nc:0,ns:0,n:0,op:new Map()};act.set(r[0],a)}if(r[3]>0){a.nc+=r[8];a.ns+=r[9];a.n++}a.op.set(r[2],(a.op.get(r[2])||0)+r[3])}
 const rows=[...g.entries()].map(([k,a])=>{const x=act.get(k)||{nc:0,ns:0,n:0,op:new Map()};a.avgc=x.n?x.nc/x.n:0;a.avgs=x.n?x.ns/x.n:0;a.am=x.n;let bo=-1,bv=-1e18;for(const[o,v]of x.op)if(v>bv){bv=v;bo=o}a.op=bo;a.k=k;a._s=D.smen[k][0]+' '+D.smen[k][1];return a}).filter(a=>a.n||a.r);
 const T=tot(g),act2=rows.filter(a=>a.n>0);rows.sort((a,b)=>b.n-a.n);rows.forEach((a,i)=>a.rank=i+1);
 const avgNet=act2.length?act2.reduce((s,a)=>s+a.n,0)/act2.length:0,avgRet=rp(T);
 const noSm=nM-[...new Set(D.k4.map(r=>r[1]))].length;
 sec(key).innerHTML=(fixedOp>=0?'':'')+coverage()+`<div class="note">${fixedOp>=0?'DTS (van-sales) salesmen only. ':''}Filters: month range${fixedOp>=0?'':', OP type'}. Click a salesman to see customers, items sold most and least.</div>`+
 kpis([['Active salesmen',fm(act2.length),''],['Net sales',fk(T.n),fm(T.n)],['Avg net / salesman',fk(avgNet),'selected months'],['Returns (Dmg+Exp)',fk(rv(T)),pc(rp(T))+' of net + returns','neg'],['GP %',pc(gp(T)),''],['Top salesman',act2.length?esc(D.smen[rows[0].k][1].split(' ').slice(0,2).join(' ')):'–',act2.length?fk(rows[0].n):'']])+
 `<div class="grid"><div class="card"><h3>Top 15 salesmen — net sales</h3><div class="ch tall"><canvas id="c_${key}1"></canvas></div></div><div class="card"><h3>Net sales vs return % (each dot = salesman)</h3><div class="ch tall"><canvas id="c_${key}2"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Salesman performance <span class="note">— click a row. Index = net ÷ average of active salesmen. <span class="warn">Amber</span> = return % above 1.5× group average.</span></h3><div id="t_${key}"></div></div>
 <div class="card" style="margin-bottom:14px"><h3 id="d_${key}_t">Select a salesman</h3><div class="ch" style="height:240px"><canvas id="c_${key}d"></canvas></div><div class="grid" style="margin:14px 0 0"><div><b>Most sold customers</b><div id="t_${key}c"></div></div><div><b>Most sold items</b><div id="t_${key}i"></div></div><div><b>Least sold items</b><div id="t_${key}l"></div></div><div><b>Brands</b><div id="t_${key}b"></div></div></div></div>
 <div class="card"><h3>Salesman × month — net sales (top 40)</h3><div id="h_${key}"></div></div>`;
 const cols=[nCol('#',a=>a.rank,x=>x),{h:'Code',l:1,v:a=>D.smen[a.k][0],f:a=>D.smen[a.k][0]},{h:'Salesman',l:1,v:a=>D.smen[a.k][1],f:a=>esc(D.smen[a.k][1])},{h:'OP',l:1,v:a=>a.op,f:a=>a.op>=0?D.dims.op[a.op]:''},
  nCol('Net sales',a=>a.n),nCol('Index',a=>avgNet?a.n/avgNet:NaN,x=>Number.isFinite(x)?x.toFixed(2):'–'),nCol('Returns (Dmg+Exp)',rv,retF),{h:'Return %',v:rp,f:a=>`<span class="${rp(a)>1.5*avgRet?'warn':''}">${pc(rp(a))}</span>`},nCol('GP %',gp,pc),nCol('Cost of sales',a=>a.c),nCol('Gross profit',a=>a.n-a.c),
  nCol('Avg cust / mth',a=>a.avgc),nCol('Avg SKUs / mth',a=>a.avgs),nCol('Net / cust / mth',a=>a.avgc&&a.am?a.n/(a.avgc*a.am):NaN),{h:'Prior-yr sales (same mths)',v:a=>a.py,f:a=>yoyMonths().ok?fm(a.py):'–'},{h:'YoY sales %',v:yoy,f:a=>sgn(yoy(a))}];
 const selYears=new Set(rangeMonths().map(yr).map(y=>YRS.indexOf(y)));
 const detail=()=>{const s=SEL[key];if(s==null)return;byId('d_'+key+'_t').textContent='Drill-down: '+D.smen[s][0]+' — '+D.smen[s][1]+'   (customer / item / brand lists cover calendar year(s) '+[...selYears].map(i=>YRS[i]).join(', ')+')';
  drillChart('c_'+key+'d',monthlySeries(D.k4,3,r=>r[0]===s&&pred(r),1));
  const cm=new Map(),im=new Map(),bm=new Map();
  for(const r of D.k5)if(r[0]===s&&selYears.has(r[2])){const a=cm.get(r[1])||{n:0,r:0};a.n+=r[3];a.r+=r[4];cm.set(r[1],a)}
  for(const r of D.k7)if(r[0]===s&&selYears.has(r[2])){const a=im.get(r[1])||{n:0,q:0,r:0};a.n+=r[3];a.q+=r[4];a.r+=r[5];im.set(r[1],a)}
  for(const r of D.k5b)if(r[0]===s&&selYears.has(r[2])){const a=bm.get(r[1])||{n:0,r:0};a.n+=r[3];a.r+=r[4];bm.set(r[1],a)}
  const cl=[...cm].map(([k,a])=>({k,n:a.n,r:a.r,_s:''})),il=[...im].map(([k,a])=>({k,n:a.n,q:a.q,r:a.r,_s:''})),bl=[...bm].map(([k,a])=>({k,n:a.n,r:a.r,_s:''}));
  const rc=a=>({h:'Return %',v:x=>(x.n-x.r)>0?-x.r/(x.n-x.r):NaN,f:x=>pc((x.n-x.r)>0?-x.r/(x.n-x.r):NaN)});
  const mkT=(id,list,nameFn,hdr,asc)=>{SORT[id]={k:1,d:asc?1:-1,q:''};tbl(id,[{h:hdr,l:1,v:nameFn,f:x=>esc(nameFn(x))},nCol('Net sales',x=>x.n),...(list[0]&&list[0].q!==undefined?[nCol('Qty (pcs)',x=>x.q)]:[]),rc()],list,{limit:15,search:false,maxh:'420px'})};
  mkT('t_'+key+'c',cl.filter(x=>x.n>0),x=>custMeta[x.k][1],'Customer');mkT('t_'+key+'i',il.filter(x=>x.n>0),x=>itemMeta[x.k][1],'Item');
  mkT('t_'+key+'l',il.filter(x=>x.n>0),x=>itemMeta[x.k][1],'Item (lowest net sales > 0)',true);mkT('t_'+key+'b',bl.filter(x=>x.n>0),x=>D.dims.brand[x.k],'Brand')};
 const sel=r=>SEL[key]===r.k,click=a=>{SEL[key]=a.k;tbl('t_'+key,cols,rows,{sort:4,click,sel});detail()};
 tbl('t_'+key,cols,rows,{sort:4,click,sel});detail();
 const top=rows.slice(0,15);mk('c_'+key+'1','bar',{labels:top.map(a=>D.smen[a.k][1].split(' ').slice(0,2).join(' ')),datasets:[{label:'Net sales',data:top.map(a=>a.n),backgroundColor:'#2f5fd0'}]},{o:{indexAxis:'y',scales:{x:{ticks:{callback:v=>fk(v)}},y:{grid:{display:false}}}}});
 mk('c_'+key+'2','scatter',{datasets:[{label:'Salesman',backgroundColor:'rgba(47,95,208,.65)',data:act2.map(a=>({x:a.n,y:rp(a)*100,n:D.smen[a.k][1]}))}]},{o:{plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>c.raw.n+' — net '+fm(c.raw.x)+', return '+c.raw.y.toFixed(1)+'%'}}},scales:{x:{ticks:{callback:v=>fk(v)},title:{display:true,text:'Net sales'}},y:{ticks:{callback:v=>v+'%'},title:{display:true,text:'Return %'}}}}});
 const rm=rangeMonths(),mm=new Map();for(const r of D.k4){if(!pred(r)||!inRange(r[1]))continue;const k=r[0]+'|'+r[1];mm.set(k,(mm.get(k)||0)+r[3])}
 heat('h_'+key,'Salesman',rows.slice(0,40).map(a=>({n:D.smen[a.k][1],vals:rm.map(m=>mm.get(a.k+'|'+m)||0)})),rm)}
// ---------- RETURNS (Damage & Expiry only) ----------
function rReturns(){
 const cy=S.retYear,py=cy-1,sel=`<select id="r_y">${YRS.map(y=>`<option ${y==cy?'selected':''}>${y}</option>`).join('')}</select>`;
 const mon=(y,rg)=>{const a=new Array(12).fill(0),n=new Array(12).fill(0),tt=new Array(12).fill(0);for(const r of D.k1){if(!p1(r))continue;const m=r[0];if(+MO[m].slice(0,4)!=y)continue;const k=+MO[m].slice(5)-1;n[k]+=r[7];if(r[6]==1||r[6]==2)tt[k]+=-r[8];if(rg.includes(r[6]))a[k]+=-r[8]}return{a,n,tt}};
 const has=(y,k)=>{const i=MO.indexOf(y+'-'+String(k+1).padStart(2,'0'));return i>=0&&RM.has(i)};
 const ser=(y,rg)=>{const {a,n,tt}=mon(y,rg);return MN.map((_,k)=>has(y,k)?(S.retMetric=='v'?a[k]:(n[k]+tt[k]>0?a[k]/(n[k]+tt[k])*100:null)):null)};
 const okM=k=>has(cy,k)&&has(py,k)&&!PART.has(MO.indexOf(cy+'-'+String(k+1).padStart(2,'0')));const cm=MN.filter((_,k)=>okM(k)),cmL=cm.length?cm[0]+'–'+cm[cm.length-1]+' (same months)':'no common months';
 const tY=(y,rg)=>{const {a,n,tt}=mon(y,rg);let s=0,nn=0;for(let k=0;k<12;k++)if(okM(k)){s+=a[k];nn+=n[k]+tt[k]}return{s,nn}};
 const d1=tY(cy,[1]),e1=tY(cy,[2]),d0=tY(py,[1]),e0=tY(py,[2]);
 sec('ret').innerHTML=coverage()+`<div class="note">Only <b>Damaged</b> (Market Damage, HHT-Market Damage, HHT-Package Damage) and <b>Expired</b> (Market Expired, HHT-Market Expired) reason codes are shown — Good-stock and Near-expiry returns are excluded. Filters: OP type, channel, sale type, item type, brand. Bars = selected year, line = previous year (same months with reason data).</div>
 <div class="ctl"><label>Current year (bars)${sel}</label><label>Metric<select id="r_m"><option value="v" ${S.retMetric=='v'?'selected':''}>Value</option><option value="p" ${S.retMetric=='p'?'selected':''}>% of (net sales + returns)</option></select></label></div>`+
 kpis([[`Market Damage ${cy}`,fk(d1.s),pc(d1.nn?d1.s/d1.nn:NaN)+' of (net sales + returns) · '+cmL,'neg'],[`Market Damage ${py}`,fk(d0.s),pc(d0.nn?d0.s/d0.nn:NaN)+' of (net sales + returns) · '+cmL],[`Market Expiry ${cy}`,fk(e1.s),pc(e1.nn?e1.s/e1.nn:NaN)+' of (net sales + returns) · '+cmL,'neg'],[`Market Expiry ${py}`,fk(e0.s),pc(e0.nn?e0.s/e0.nn:NaN)+' of (net sales + returns) · '+cmL]])+
 `<div class="grid"><div class="card"><h3>Market Damage — ${cy} (bars) vs ${py} (line)</h3><div class="ch"><canvas id="c_r1"></canvas></div></div><div class="card"><h3>Market Expiry — ${cy} (bars) vs ${py} (line)</h3><div class="ch"><canvas id="c_r2"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Damage + Expiry combined — ${cy} (bars) vs ${py} (line)</h3><div class="ch"><canvas id="c_r3"></canvas></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Return reason code &amp; description <span class="note">— selected month range</span></h3><div id="t_rd"></div></div>
 <div class="grid"><div class="card"><h3>By brand</h3><div id="t_rbr"></div></div><div class="card"><h3>By channel</h3><div id="t_rch"></div></div></div>
 <div class="grid"><div class="card"><h3>Top 15 items by returns</h3><div id="t_rit"></div></div><div class="card"><h3>Top 15 customers by returns</h3><div id="t_rcu"></div></div></div>`;
 byId('r_y').onchange=e=>{S.retYear=+e.target.value;rReturns()};byId('r_m').onchange=e=>{S.retMetric=e.target.value;rReturns()};
 const pctO=S.retMetric=='p',yo={pct:pctO,o:{scales:{y:{ticks:{callback:v=>pctO?v+'%':fk(v)},grid:{color:'#eef1f6'}},x:{grid:{display:false}}}}};
 const two=(id,rg,color)=>mk(id,'bar',{labels:MN,datasets:[{label:''+cy,backgroundColor:color,data:ser(cy,rg)},{type:'line',label:''+py,borderColor:'#14213d',backgroundColor:'#14213d',borderDash:[5,4],pointRadius:4,spanGaps:false,data:ser(py,rg)}]},yo);
 two('c_r1',[1],'#d64545');two('c_r2',[2],'#e19a1a');two('c_r3',[1,2],'#8e5bd0');
 const dm=new Map();for(const r of D.k6){if(!inRange(r[0])||!(S.op<0||r[1]==S.op)||!(S.ch<0||r[2]==S.ch))continue;const a=dm.get(r[3])||{r:0,q:0};a.r+=-r[4];a.q+=-r[5];dm.set(r[3],a)}
 const dt=[...dm].map(([k,a])=>({k,...a,_s:D.rdl[k][0]})),dT=dt.reduce((s,a)=>s+a.r,0);SORT.t_rd={k:2,d:-1,q:''};
 tbl('t_rd',[{h:'Reason code | description',l:1,v:a=>D.rdl[a.k][0],f:a=>esc(D.rdl[a.k][0])},{h:'Group',l:1,v:a=>D.rgs[D.rdl[a.k][1]],f:a=>D.rgs[D.rdl[a.k][1]]},nCol('Return value',a=>a.r,retF),nCol('Share %',a=>dT?a.r/dT:NaN,pc),{h:'Return qty (pcs)',v:a=>a.q,f:a=>a.q?fm(a.q):'–'}],dt,{search:false});
 const g1=grp(D.k1,r=>r[5],p1,7,0,false),br=[...g1].map(([k,a])=>Object.assign(a,{k,_s:''})).filter(a=>a.r<0);SORT.t_rbr={k:2,d:-1,q:''};
 tbl('t_rbr',[{h:'Brand',l:1,v:a=>D.dims.brand[a.k],f:a=>esc(D.dims.brand[a.k])},nCol('Net sales',a=>a.n),nCol('Returns',rv,retF),nCol('Return %',rp,pc)],br,{limit:20,sort:2});
 const g2=grp(D.k1,r=>r[2],p1,7,0,false),cr=[...g2].map(([k,a])=>Object.assign(a,{k,_s:''})).filter(a=>a.r<0);SORT.t_rch={k:2,d:-1,q:''};
 tbl('t_rch',[{h:'Channel',l:1,v:a=>chL(a.k),f:a=>chL(a.k)},nCol('Net sales',a=>a.n),nCol('Returns',rv,retF),nCol('Return %',rp,pc)],cr,{search:false,sort:2});
 const gi=grp(D.k2,r=>r[0],p2,3,1,false),it=[...gi].map(([k,a])=>Object.assign(a,{k,_s:''})).filter(a=>a.r<0).sort((a,b)=>a.r-b.r).slice(0,15);SORT.t_rit={k:2,d:-1,q:''};
 tbl('t_rit',[{h:'Item',l:1,v:a=>itemMeta[a.k][1],f:a=>esc(itemMeta[a.k][1])},nCol('Net sales',a=>a.n),nCol('Returns',rv,retF),nCol('Return %',rp,pc)],it,{search:false,sort:2});
 const gc=grp(D.k3,r=>r[0],p3,3,1,false),cu=[...gc].map(([k,a])=>Object.assign(a,{k,_s:''})).filter(a=>a.r<0).sort((a,b)=>a.r-b.r).slice(0,15);SORT.t_rcu={k:2,d:-1,q:''};
 tbl('t_rcu',[{h:'Customer',l:1,v:a=>custMeta[a.k][1],f:a=>esc(custMeta[a.k][1])},nCol('Net sales',a=>a.n),nCol('Returns',rv,retF),nCol('Return %',rp,pc)],cu,{search:false,sort:2})}
// ---------- RETURN ALERTS (item / customer wise with drill-down) ----------
let AL={thr:20,min:2000,pick:null};
function rAlert(){const mode=S.alMode,isI=mode=='item';
 sec('alert').innerHTML=coverage()+`<div class="note"><b>How it works:</b> ${isI?'for every item':'for every customer'}, average monthly sales (net sales + returns) = mean of its active months (all loaded months). If Damaged+Expired returns in a month are ≥ the threshold % of that average and above the minimum value, it is flagged and we show next-month sales. <b>Click a row</b> to see ${isI?'which customers returned that item':'which items that customer returned'}. Return month must fall in the selected month range. Filters: ${isI?'OP type, brand, item type':'OP type, channel'}.</div>
 <div class="ctl"><label>View<select id="a_mode"><option value="item" ${isI?'selected':''}>Item-wise</option><option value="cust" ${!isI?'selected':''}>Customer-wise</option></select></label><label>Return ≥ % of avg monthly sales (net + returns)<input id="a_thr" type="number" value="${AL.thr}"></label><label>Min return value<input id="a_min" type="number" value="${AL.min}"></label></div>
 <div id="a_k"></div><div class="card" style="margin-bottom:14px"><div id="t_al"></div></div><div class="card"><h3 id="a_dt">Select a row to drill down</h3><div class="grid" style="margin:0"><div><b id="a_h1"></b><div id="t_a1"></div></div><div><b id="a_h2"></b><div id="t_a2"></div></div></div></div>`;
 byId('a_mode').onchange=e=>{S.alMode=e.target.value;AL.pick=null;rAlert()};byId('a_thr').onchange=e=>{AL.thr=+e.target.value;rAlert()};byId('a_min').onchange=e=>{AL.min=+e.target.value;rAlert()};
 const cube=isI?D.k2:D.k3,pr=isI?p2:p3,ser=new Map();
 for(const r of cube){if(!pr(r))continue;let s=ser.get(r[0]);if(!s){s=Array.from({length:nM},()=>({n:0,r:0,g:0}));ser.set(r[0],s)}s[r[1]].n+=r[3];s[r[1]].r+=r[4];s[r[1]].g+=r[3]-r[4]}
 const out=[],cnt=new Map(),meta=k=>isI?itemMeta[k]:custMeta[k];
 for(const[k,s]of ser){const ac=s.filter(x=>x.g>0);if(!ac.length)continue;const avg=ac.reduce((a,x)=>a+x.g,0)/ac.length;
  for(let m=0;m<nM;m++){if(!inRange(m)||!RM.has(m))continue;const R=-s[m].r;if(R<AL.min||R/avg<AL.thr/100)continue;const nx=m+1<nM?s[m+1]:null;
   out.push({k,m,R,avg,pct:R/avg,nx:nx?nx.g:NaN,vs:nx&&avg?nx.g/avg:NaN,nxr:nx?-nx.r:NaN,_s:meta(k)[0]+' '+meta(k)[1]});cnt.set(k,(cnt.get(k)||0)+1)}}
 const tR=out.reduce((a,o)=>a+o.R,0);
 byId('a_k').innerHTML=kpis([['Flagged '+(isI?'item':'customer')+'-months',fm(out.length),''],[(isI?'Items':'Customers')+' flagged',fm(new Set(out.map(o=>o.k)).size),''],['Return value flagged',fk(tR),fm(tR),'neg'],['Repeat flags (≥2 months)',fm([...cnt.values()].filter(v=>v>=2).length),isI?'items':'customers']]);
 const cols=[{h:'Code',l:1,v:a=>meta(a.k)[0],f:a=>meta(a.k)[0]},{h:isI?'Item':'Customer',l:1,v:a=>meta(a.k)[1],f:a=>esc(meta(a.k)[1])},{h:isI?'Brand':'Channel',l:1,v:a=>isI?D.dims.brand[itemMeta[a.k][2]]:chL(custMeta[a.k][3]),f:a=>esc(isI?D.dims.brand[itemMeta[a.k][2]]:chL(custMeta[a.k][3]))},
  {h:'Return month',v:a=>a.m,f:a=>lab(a.m)},nCol('Returns (Dmg+Exp)',a=>a.R,x=>`<span class="neg">${fm(x)}</span>`),nCol('Avg monthly sales (net + returns)',a=>a.avg),nCol('Return ÷ avg sales',a=>a.pct,x=>`<span class="warn">${pc(x)}</span>`),
  {h:'Next-month sales (net + returns)',v:a=>a.nx,f:a=>Number.isFinite(a.nx)?fm(a.nx):'n/a'},{h:'Next-month vs avg',v:a=>a.vs,f:a=>Number.isFinite(a.vs)?`<span class="${a.vs>1.2?'warn':''}">${(a.vs*100).toFixed(0)}%</span>`:'–'},nCol('Next-month returns',a=>a.nxr,x=>Number.isFinite(x)?fm(x):'–'),{h:'# months flagged',v:a=>cnt.get(a.k),f:a=>cnt.get(a.k)}];
 const drill=()=>{const p=AL.pick;if(!p||p.mode!=mode)return;const k=p.k,m=p.m;byId('a_dt').textContent=`${meta(k)[0]} — ${meta(k)[1]}   (return month ${lab(m)})`;
  const agg=(filterFn,keyFn)=>{const mp=new Map();for(const r of D.k8)if(filterFn(r)){const a=mp.get(keyFn(r))||{r:0,q:0};a.r+=-r[3];a.q+=-r[4];mp.set(keyFn(r),a)}return[...mp].map(([x,a])=>({x,...a,_s:''}))};
  const nameF=isI?(x=>custMeta[x][1]):(x=>itemMeta[x][1]);const kf=isI?(r=>r[1]):(r=>r[0]);const own=isI?(r=>r[0]===k):(r=>r[1]===k);
  const T=(id,list,hdr,lim)=>{SORT[id]={k:1,d:-1,q:''};tbl(id,[{h:hdr,l:1,v:a=>nameF(a.x),f:a=>esc(nameF(a.x))},nCol('Returns',a=>a.r,retF),nCol('Qty (pcs)',a=>a.q)],list,{limit:lim,search:false,maxh:'380px'})};
  byId('a_h1').textContent=(isI?'Customers who returned this item in ':'Items this customer returned in ')+lab(m);byId('a_h2').textContent=(isI?'Customers returning this item — ':'Items returned by this customer — ')+'selected months';
  T('t_a1',agg(r=>own(r)&&r[2]===m,kf),isI?'Customer':'Item',25);T('t_a2',agg(r=>own(r)&&inRange(r[2]),kf),isI?'Customer':'Item',25)};
 const click=a=>{AL.pick={mode,k:a.k,m:a.m};tbl('t_al',cols,out,{sort:6,click,sel,limit:400});drill()},sel=a=>AL.pick&&AL.pick.mode==mode&&AL.pick.k===a.k&&AL.pick.m===a.m;
 SORT.t_al={k:6,d:-1,q:''};tbl('t_al',cols,out,{sort:6,click,sel,limit:400,foot:'Drill-down uses return lines ≥ 100 value.'});drill()}
// ---------- STOCK AGEING (expiry) ----------
let SA={snap:null,sec:'',brand:'',bucket:'',remk:''};
const BK=[[0,30,'0-30 days'],[31,60,'31-60 days'],[61,90,'61-90 days'],[91,120,'91-120 days'],[121,1e9,'>120 days']];
const bucketOf=d=>d<0?'Expired':(BK.find(b=>d>=b[0]&&d<=b[1])||[0,0,'n/a'])[2];
function rStock(){const snaps=O.ageing;if(!snaps.length){sec('stock').innerHTML='<div class="warnbox">No stock ageing files found.</div>';return}
 if(!SA.snap)SA.snap=snaps[snaps.length-1].date;const cur=snaps.find(s=>s.date==SA.snap)||snaps[0];
 let rows=cur.rows.map(r=>{const o={sec:r[0],ic:r[1],desc:r[2],brand:r[3],pk:r[4],cat:r[5],loc:r[6],ctn:r[7],otr:r[8],pcs:r[9],tp:r[10],cost:r[11],est:r[12],exp:r[13],rem:r[14],remk:r[15],rate:r[16],par:r[17]};
  o.uc=o.tp&&o.cost!=null?o.cost/o.tp:null;o.clear=o.rate>0&&o.tp?o.tp/o.rate:NaN;
  o.risk=o.tp==null||o.cost==null?'n/a':o.rate<=0?'No recent sales':(o.clear>o.rem?'At risk':(o.clear>0.7*o.rem?'Watch':'OK'));
  o.unsold=o.tp&&o.uc!=null?(o.rate>0?Math.max(0,o.tp-o.rate*Math.max(o.rem,0)):o.tp)*o.uc:0;o.bk=bucketOf(o.rem);o._s=[o.ic,o.par,o.desc,o.brand,o.sec,o.remk].join(' ');return o});
 const opt=(a,k,v)=>`<option value="">All</option>`+[...new Set(a)].sort().map(x=>`<option ${x==v?'selected':''}>${esc(x)}</option>`).join('');
 const base=rows;rows=rows.filter(o=>(!SA.sec||o.sec==SA.sec)&&(!SA.brand||o.brand==SA.brand)&&(!SA.bucket||o.bk==SA.bucket)&&(!SA.remk||(SA.remk=='MR'?/RETURN/i.test(o.remk):!/RETURN/i.test(o.remk))));
 const val=a=>a.reduce((s,o)=>s+(o.cost||0),0),tv=val(rows);
 const by=(fn)=>{const m=new Map();for(const o of rows){const k=fn(o);m.set(k,(m.get(k)||0)+(o.cost||0))}return m};
 const secs=[...new Set(base.map(o=>o.sec))],dN=rows.filter(o=>o.rem!=null).length?rows.reduce((s,o)=>s+(o.rem||0)*(o.cost||0),0)/(tv||1):NaN;
 sec('stock').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">📅 <b>Stock ageing report as of ${dmy(cur.date)}</b> (weekly manual file — ERP does not track batch/expiry). ${snaps.length>1?'':'Only one snapshot loaded; add next week\'s file (sheet named dd-mm-yyyy) to see the trend.'} Albadia Egg cost is estimated (qty × unit cost from stock report).</div>
 <div class="ctl"><label>Snapshot<select id="sa_s">${snaps.map(s=>`<option value="${s.date}" ${s.date==cur.date?'selected':''}>${dmy(s.date)}</option>`).join('')}</select></label><label>Section<select id="sa_sec">${opt(base.map(o=>o.sec),'sec',SA.sec)}</select></label><label>Brand<select id="sa_b">${opt(base.map(o=>o.brand),'b',SA.brand)}</select></label>
 <label>Expiry bucket<select id="sa_k"><option value="">All</option>${BK.map(b=>`<option ${SA.bucket==b[2]?'selected':''}>${b[2]}</option>`).join('')}</select></label><label>Source<select id="sa_r"><option value="">All</option><option value="MR" ${SA.remk=='MR'?'selected':''}>Market / Talabat returns</option><option value="OT" ${SA.remk=='OT'?'selected':''}>Other stock</option></select></label></div>`+
 kpis([['Stock under ageing (cost)',fk(tv),fm(tv)],['Lines / items',fm(rows.length),fm(new Set(rows.map(o=>o.ic)).size)+' unique items'],['Expiring ≤ 30 days',fk(val(rows.filter(o=>o.rem<=30))),'','neg'],['Expiring 31-60 days',fk(val(rows.filter(o=>o.rem>30&&o.rem<=60))),''],
  ['Expiring 61-90 days',fk(val(rows.filter(o=>o.rem>60&&o.rem<=90))),''],['Value-weighted days left',Number.isFinite(dN)?Math.round(dN)+' d':'–',''],['From market returns',fk(val(rows.filter(o=>/RETURN/i.test(o.remk)))),pc(tv?val(rows.filter(o=>/RETURN/i.test(o.remk)))/tv:NaN)],['Est. unsold at expiry',fk(rows.reduce((s,o)=>s+o.unsold,0)),'if sales continue at 90-day rate','neg']])+
 `<div class="grid"><div class="card"><h3>Cost by expiry bucket &amp; section</h3><div class="ch"><canvas id="c_sa1"></canvas></div></div><div class="card"><h3>Top 15 brands by cost under ageing</h3><div class="ch"><canvas id="c_sa2"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Expiry month × brand — cost</h3><div id="h_sa"></div></div>
 <div class="card"><h3>Ageing lines <span class="note">— Risk: days to clear = qty ÷ avg daily sales (last 90 days); At risk if it exceeds days remaining, Watch if &gt;70% of it. Daily sales combine the parent code and all its child / promotion codes.</span></h3><div id="t_sa"></div></div>`;
 const rer=()=>{SA.snap=byId('sa_s').value;SA.sec=byId('sa_sec').value;SA.brand=byId('sa_b').value;SA.bucket=byId('sa_k').value;SA.remk=byId('sa_r').value;rStock()};['sa_s','sa_sec','sa_b','sa_k','sa_r'].forEach(i=>byId(i).onchange=rer);
 const bks=['Expired',...BK.map(b=>b[2])];mk('c_sa1','bar',{labels:bks,datasets:secs.map((s,k)=>({label:s,backgroundColor:PAL[k],data:bks.map(b=>rows.filter(o=>o.sec==s&&o.bk==b).reduce((a,o)=>a+(o.cost||0),0))}))},{o:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,ticks:{callback:v=>fk(v)}}}}});
 const bb=[...by(o=>o.brand)].sort((a,b)=>b[1]-a[1]).slice(0,15);mk('c_sa2','bar',{labels:bb.map(x=>x[0]),datasets:[{label:'Cost',data:bb.map(x=>x[1]),backgroundColor:'#d64545'}]},{o:{indexAxis:'y',scales:{x:{ticks:{callback:v=>fk(v)}},y:{grid:{display:false}}}}});
 const ems=[...new Set(rows.map(o=>o.exp&&o.exp.slice(0,7)).filter(Boolean))].sort(),eb=[...new Set(rows.map(o=>o.brand))],hm=new Map();for(const o of rows)if(o.exp)hm.set(o.brand+'|'+o.exp.slice(0,7),(hm.get(o.brand+'|'+o.exp.slice(0,7))||0)+(o.cost||0));
 heat('h_sa','Brand',eb.map(b=>({n:b,vals:ems.map(m=>hm.get(b+'|'+m)||0)})).sort((a,b)=>b.vals.reduce((x,y)=>x+y,0)-a.vals.reduce((x,y)=>x+y,0)).slice(0,30),ems.map(m=>({l:MN[+m.slice(5)-1]+'-'+m.slice(2,4)})));
 const rk=o=>({'At risk':'<span class="tag t-red">At risk</span>','Watch':'<span class="tag t-amb">Watch</span>','OK':'<span class="tag t-grn">OK</span>','No recent sales':'<span class="tag t-red">No recent sales</span>','n/a':'<span class="tag t-gry">n/a</span>'}[o.risk]);
 SORT.t_sa={k:13,d:1,q:''};tbl('t_sa',[{h:'Section',l:1,v:o=>o.sec,f:o=>o.sec},{h:'Code',l:1,v:o=>o.ic,f:o=>o.ic},{h:'Parent',l:1,v:o=>o.par,f:o=>o.par==o.ic?'':o.par},{h:'Item',l:1,v:o=>o.desc,f:o=>esc(o.desc)},{h:'Brand',l:1,v:o=>o.brand,f:o=>esc(o.brand)},{h:'Pack',l:1,v:o=>o.pk,f:o=>o.pk},{h:'Loc',l:1,v:o=>o.loc,f:o=>o.loc},
  nCol('CTN',o=>o.ctn),nCol('OTR',o=>o.otr),nCol('PCS',o=>o.pcs),nCol('Total pcs',o=>o.tp??NaN),nCol('Cost value',o=>o.cost??NaN,(x,o)=>fm(x)+(o.est?'*':'')),{h:'Expiry date',v:o=>o.exp||'',f:o=>dmy(o.exp)},
  {h:'Days left',v:o=>o.rem??NaN,f:o=>`<span class="${o.rem<=30?'neg':o.rem<=60?'warn':''}">${o.rem}</span>`},{h:'Remarks',l:1,v:o=>o.remk,f:o=>esc(o.remk)},nCol('Avg daily sales (pcs)',o=>o.rate,x=>x?x.toFixed(1):'0'),nCol('Days to clear',o=>o.clear,x=>Number.isFinite(x)?Math.round(x):'–'),{h:'Risk',v:o=>o.risk,f:rk},nCol('Est. unsold value',o=>o.unsold)],rows,{sort:13,limit:500,foot:'* estimated cost.'})}
// ---------- STOCK POSITION (parent + child promo codes linked) ----------
let SP={co:'',brand:'',status:'',link:'1',pick:null};
const STS=['0-30 d','31-60 d','61-90 d','91-180 d','>180 d','No recent sales','Zero/negative'];
const spStatus=o=>o.q<=0?'Zero/negative':o.rate<=0?'No recent sales':o.cover<=30?'0-30 d':o.cover<=60?'31-60 d':o.cover<=90?'61-90 d':o.cover<=180?'91-180 d':'>180 d';
function rStockPos(){const link=SP.link=='1';
 const lines=O.stock.map(r=>({ic:r[0],desc:r[1],brand:r[2],co:r[3],typ:r[4],par:r[5],pdesc:r[6],q:r[7],al:r[8],val:r[9],rate:r[10]}));
 const fam=new Map();
 for(const l of lines){const key=(link?l.par:l.ic)+'|'+l.co;let f=fam.get(key);if(!f){f={key,code:link?l.par:l.ic,desc:link?l.pdesc:l.desc,brand:l.brand,co:l.co,q:0,al:0,val:0,rate:0,rateP:0,kids:[]};fam.set(key,f)}
  f.q+=l.q;f.al+=l.al;f.val+=l.val;f.rate+=l.rate;if(l.ic==l.par)f.rateP+=l.rate;f.kids.push(l)}
 const rows=[...fam.values()];
 rows.forEach(o=>{o.n=o.kids.length;o.cover=o.rate>0?o.q/o.rate:NaN;o.st=spStatus(o);o.moved=link&&o.n>1&&o.rate>0&&o.rateP<=0;o._s=o.code+' '+o.desc+' '+o.brand+' '+o.kids.map(k=>k.ic+' '+k.desc).join(' ')});
 const opt=(a,v)=>`<option value="">All</option>`+[...new Set(a)].sort().map(x=>`<option ${x==v?'selected':''}>${esc(x)}</option>`).join('');
 const f=rows.filter(o=>(!SP.co||o.co==SP.co)&&(!SP.brand||o.brand==SP.brand)&&(!SP.status||o.st==SP.status)),V=a=>a.reduce((s,o)=>s+o.val,0),tv=V(f);
 // what the "no sales" figure would be if codes were NOT linked
 const unl=lines.filter(l=>(!SP.co||l.co==SP.co)&&(!SP.brand||l.brand==SP.brand)&&l.q>0&&l.rate<=0).reduce((s,l)=>s+l.val,0),lk=V(f.filter(o=>o.st=='No recent sales'));
 sec('stockpos').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">📦 Stock report: <b>${esc(O.stockFile)}</b> (saved ${dmy(O.stockDate)}). Quantities in pieces; value = current qty × cost (excl. tax). <b>Parent &amp; child codes are linked</b>: promotion / child item codes are added to their parent code, so sales that moved to a child code still count against the stock (turn the link off to see codes separately). ${esc(O.stockCover)}.</div>
 <div class="ctl"><label>Company<select id="sp_d">${opt(lines.map(o=>o.co),SP.co)}</select></label><label>Brand<select id="sp_b">${opt(lines.map(o=>o.brand),SP.brand)}</select></label><label>Cover status<select id="sp_s"><option value="">All</option>${STS.map(s=>`<option ${SP.status==s?'selected':''}>${s}</option>`).join('')}</select></label>
 <label>Codes<select id="sp_l"><option value="1" ${link?'selected':''}>Linked (parent + child on one line)</option><option value="0" ${link?'':'selected'}>Separate item codes</option></select></label></div>`+
 kpis([['Stock value (cost)',fk(tv),fm(tv)],['Current qty (pcs)',fk(f.reduce((s,o)=>s+o.q,0)),'allocated '+fk(f.reduce((s,o)=>s+o.al,0))],[link?'Parent-code lines':'Item lines',fm(f.length),fm(f.reduce((s,o)=>s+o.n,0))+' item codes'],
  ['Parent has no sales, child does',fm(f.filter(o=>o.moved).length),fk(V(f.filter(o=>o.moved)))+' stock – wrongly "no sales" if unlinked'],['No recent sales (linked)',fk(lk),pc(tv?lk/tv:NaN)+' of stock · unlinked would show '+fk(unl),'neg'],['Over 180 days cover',fk(V(f.filter(o=>o.st=='>180 d'))),pc(tv?V(f.filter(o=>o.st=='>180 d'))/tv:NaN)+' of stock','neg']])+
 `<div class="grid"><div class="card"><h3>Stock value by cover status</h3><div class="ch"><canvas id="c_sp1"></canvas></div></div><div class="card"><h3>Top 15 brands by stock value</h3><div class="ch"><canvas id="c_sp2"></canvas></div></div></div><div class="grid"><div class="card"><h3>Stock value by company</h3><div class="ch"><canvas id="c_sp3"></canvas></div></div><div class="card"><h3>Company summary</h3><div id="t_spd"></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>${link?'Parent code lines':'Items'} <span class="note">— cover days = current qty ÷ avg daily sales (pcs, last 90 days, all child codes). Click a row to see parent and child codes.</span></h3><div id="t_sp"></div></div>
 <div class="card"><h3 id="sp_dt">Select a line to see its parent and child codes</h3><div id="t_spk"></div></div>`;
 ['sp_d','sp_b','sp_s','sp_l'].forEach(i=>byId(i).onchange=()=>{SP.co=byId('sp_d').value;SP.brand=byId('sp_b').value;SP.status=byId('sp_s').value;SP.link=byId('sp_l').value;SP.pick=null;rStockPos()});
 mk('c_sp1','bar',{labels:STS,datasets:[{label:'Stock value',backgroundColor:['#1f9d55','#5aa02c','#e1c11a','#e19a1a','#d64545','#7a8a99','#c2569b'],data:STS.map(s=>V(f.filter(o=>o.st==s)))}]},{o:{plugins:{legend:{display:false}}}});
 const bm=new Map();for(const o of f)bm.set(o.brand,(bm.get(o.brand)||0)+o.val);const bt=[...bm].sort((a,b)=>b[1]-a[1]).slice(0,15);mk('c_sp2','bar',{labels:bt.map(x=>x[0]),datasets:[{label:'Value',data:bt.map(x=>x[1]),backgroundColor:'#2f5fd0'}]},{o:{indexAxis:'y',plugins:{legend:{display:false}},scales:{x:{ticks:{callback:v=>fk(v)}},y:{grid:{display:false}}}}});
 const dm=new Map();for(const o of f){const a=dm.get(o.co)||{val:0,q:0,n:0};a.val+=o.val;a.q+=o.q;a.n++;dm.set(o.co,a)};const dl=[...dm].map(([d,a])=>({d,...a,_s:d}));
 mk('c_sp3','doughnut',{labels:dl.map(x=>x.d),datasets:[{data:dl.map(x=>x.val),backgroundColor:PAL}]},{o:{plugins:{legend:{display:true,position:'right'},tooltip:{callbacks:{label:c=>c.label+': '+fm(c.raw)}}}}});
 SORT.t_spd={k:1,d:-1,q:''};tbl('t_spd',[{h:'Company',l:1,v:x=>x.d,f:x=>x.d},nCol('Value',x=>x.val),nCol('Qty (pcs)',x=>x.q),nCol('Lines',x=>x.n)],dl,{search:false});
 const kidT=()=>{const o=rows.find(r=>r.key==SP.pick);if(!o){return}byId('sp_dt').textContent=(link?'Parent '+o.code+' — '+o.desc:'Item '+o.code+' — '+o.desc)+' · '+o.co;
  const k=o.kids.map(l=>({...l,cover:l.rate>0?l.q/l.rate:NaN,role:l.ic==l.par?'Parent':'Child',_s:''}));SORT.t_spk={k:5,d:-1,q:''};
  tbl('t_spk',[{h:'Code',l:1,v:l=>l.ic,f:l=>l.ic},{h:'Item',l:1,v:l=>l.desc,f:l=>esc(l.desc)},{h:'Role',l:1,v:l=>l.role,f:l=>l.role=='Parent'?'<span class="tag t-gry">Parent</span>':'<span class="tag t-amb">Child</span>'},{h:'Type',l:1,v:l=>l.typ,f:l=>l.typ},
   nCol('Current qty',l=>l.q),nCol('Alloc qty',l=>l.al),nCol('Value',l=>l.val),nCol('Avg daily sales (pcs)',l=>l.rate,x=>x?x.toFixed(1):'0'),nCol('Cover days',l=>l.cover,x=>Number.isFinite(x)?Math.round(x):'–')],k,{search:false,sort:6})};
 const sel=o=>SP.pick===o.key,click=o=>{SP.pick=o.key;tbl('t_sp',cols,f,{sort:7,click,sel,limit:500});kidT()};
 const cols=[{h:link?'Parent code':'Code',l:1,v:o=>o.code,f:o=>o.code},{h:'Item',l:1,v:o=>o.desc,f:o=>esc(o.desc)},{h:'Brand',l:1,v:o=>o.brand,f:o=>esc(o.brand)},{h:'Company',l:1,v:o=>o.co,f:o=>o.co},nCol('# codes',o=>o.n,x=>x),
  nCol('Current qty',o=>o.q),nCol('Alloc qty',o=>o.al),nCol('Value',o=>o.val),nCol('Avg daily sales (pcs)',o=>o.rate,x=>x?x.toFixed(1):'0'),nCol('Cover days',o=>o.cover,x=>Number.isFinite(x)?Math.round(x):'–'),{h:'Status',l:1,v:o=>o.st,f:o=>o.st+(o.moved?' <span class="tag t-amb" title="Parent code has no sales; child/promo codes carry the sales">sales on child</span>':'')}];
 SORT.t_sp={k:7,d:-1,q:''};tbl('t_sp',cols,f,{sort:7,click,sel,limit:500});kidT()}
// ---------- AR AGEING (30-11 file, full DATA sheet, legal cases shown separately) ----------
let AR={grp:'',tl:'',acc:'',view:'reg',pick:null,lpick:null};
const ARB=['Not due','1-30','31-60','61-90','91-120','121-150','151-180','>180'];
const ARC=['#1f9d55','#8bc34a','#e1c11a','#e19a1a','#d6743a','#d64545','#a33','#611'];
const arB=d=>d<=0?0:d<=30?1:d<=60?2:d<=90?3:d<=120?4:d<=150?5:d<=180?6:7;
function rAR(){const all=O.ar.map(r=>({ac:r[0],name:r[1],grp:r[2],sv:r[3],tl:r[4]||'(none)',acct:r[5]||'(none)',stop:r[6],disp:r[7],lim:r[8],ldays:r[9],pdc:r[10],doc:r[11],due:r[12],dd:r[13],no:r[14],bal:r[15],lg:r[16],lp:r[17],lt:r[18],b:arB(r[13])}));
 const opt=(a,v)=>`<option value="">All</option>`+[...new Set(a)].sort().map(x=>`<option ${x==v?'selected':''}>${esc(x)}</option>`).join('');
 const f=all.filter(o=>(!AR.grp||o.grp==AR.grp)&&(!AR.tl||o.tl==AR.tl)&&(!AR.acc||o.acct==AR.acc)),reg=f.filter(o=>!o.lg),leg=f.filter(o=>o.lg);
 const v=AR.view=='all'?f:AR.view=='legal'?leg:reg,S0=a=>a.reduce((s,o)=>s+o.bal,0),T=S0(f),TR=S0(reg),TL=S0(leg),OD=S0(reg.filter(o=>o.dd>0)),
  bkR=new Array(8).fill(0),bkL=new Array(8).fill(0),nR=new Array(8).fill(0),nL=new Array(8).fill(0),aR=Array.from({length:8},()=>new Set());reg.forEach(o=>{bkR[o.b]+=o.bal;nR[o.b]++;aR[o.b].add(o.ac)});leg.forEach(o=>{bkL[o.b]+=o.bal;nL[o.b]++});
 const mkAcc=rows=>{const m=new Map();for(const o of rows){let a=m.get(o.ac);if(!a){a={ac:o.ac,name:o.name,grp:o.grp,tl:o.tl,sv:o.sv,stop:o.stop,lim:o.lim,ldays:o.ldays,pdc:o.pdc,lg:o.lg,lp:o.lp,lt:o.lt,bk:new Array(8).fill(0),bal:0,maxd:-1e9,inv:0,disp:'',_s:o.ac+' '+o.name+' '+o.tl+' '+o.grp};m.set(o.ac,a)}a.bk[o.b]+=o.bal;a.bal+=o.bal;a.maxd=Math.max(a.maxd,o.dd);a.inv++;if(o.disp)a.disp='Y'}return[...m.values()]};
 const alR=mkAcc(reg),al=mkAcc(v),stopV=alR.filter(a=>a.stop!='Credit Allowed').reduce((s,a)=>s+a.bal,0),over=alR.filter(a=>a.lim>0&&a.bal>a.lim),wd=TR?reg.reduce((s,o)=>s+Math.max(o.dd,0)*o.bal,0)/TR:0,o90=bkR.slice(4).reduce((a,b)=>a+b,0);
 sec('ar').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">🧾 <b>Trading &amp; Distribution – Receivables ageing</b> from <i>${esc(O.arFile)}</i> (full DATA sheet, no filters): ${fm(all.length)} open items, ${new Set(all.map(o=>o.ac)).size} accounts, total <b>${fm(S0(all))}</b>; latest document ${dmy(O.arDate)}. Buckets = days past due date (DELAYED_DAYS); ≤0 = not due.
 <b>Legal cases</b> = accounts under court cases + Souq Al Baladi, New Zad Food Center and Mira Food Center (added as legal) — shown separately and excluded from the regular ageing unless you pick “All”.</div>
 <div class="ctl"><label>Group<select id="ar_g">${opt(all.map(o=>o.grp),AR.grp)}</select></label><label>Team lead<select id="ar_t">${opt(all.map(o=>o.tl),AR.tl)}</select></label><label>Accountant<select id="ar_a">${opt(all.map(o=>o.acct),AR.acc)}</select></label>
 <label>Charts &amp; account table show<select id="ar_v"><option value="reg" ${AR.view=='reg'?'selected':''}>Regular (excl. legal)</option><option value="legal" ${AR.view=='legal'?'selected':''}>Legal cases only</option><option value="all" ${AR.view=='all'?'selected':''}>All incl. legal</option></select></label></div>`+
 kpis([['Total receivable',fk(T),fm(T)],['Legal cases',fk(TL),pc(T?TL/T:NaN)+' of total · '+new Set(leg.map(o=>o.lp)).size+' parties','neg'],['Regular receivable',fk(TR),fm(TR)],['Regular overdue',fk(OD),pc(TR?OD/TR:NaN)+' of regular','neg'],['Regular not due',fk(bkR[0]),pc(TR?bkR[0]/TR:NaN)],['Regular over 90 days',fk(o90),pc(TR?o90/TR:NaN)+' of regular','neg'],
  ['Regular accounts',fm(alR.length),fm(reg.length)+' items'],['Stop-credit (regular)',fm(alR.filter(a=>a.stop!='Credit Allowed').length),fk(stopV)+' balance','neg'],['Over credit limit',fm(over.length),'regular accounts'],['Wtd avg days overdue',wd.toFixed(1)+' d','regular'],['PDC held',fk(alR.reduce((s,a)=>s+a.pdc,0)),'regular']])+
 `<div class="grid"><div class="card"><h3>Ageing buckets — regular vs legal</h3><div class="ch"><canvas id="c_ar1"></canvas></div></div><div class="card"><h3>Ageing bucket table</h3><div id="t_arb"></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>⚖ Legal cases <span class="note">— by party; click a party for its accounts</span></h3><div id="t_arl"></div><div id="t_arla" style="margin-top:10px"></div></div>
 <div class="grid"><div class="card"><h3>Ageing by group — top 15 (${AR.view=='reg'?'regular':AR.view=='legal'?'legal':'all'})</h3><div class="ch"><canvas id="c_ar2"></canvas></div></div><div class="card"><h3>Top 15 overdue accounts</h3><div class="ch"><canvas id="c_ar3"></canvas></div></div></div>
 <div class="grid"><div class="card"><h3>Team lead — receivable &amp; overdue</h3><div id="t_art"></div></div><div class="card"><h3>Salesman — receivable &amp; overdue</h3><div id="t_arsv"></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Account ageing <span class="note">— click an account for its invoices</span></h3><div id="t_ar"></div></div><div class="card"><h3 id="ar_dt">Select an account</h3><div id="t_ari"></div></div>`;
 ['ar_g','ar_t','ar_a','ar_v'].forEach(i=>byId(i).onchange=()=>{AR.grp=byId('ar_g').value;AR.tl=byId('ar_t').value;AR.acc=byId('ar_a').value;AR.view=byId('ar_v').value;AR.pick=null;AR.lpick=null;rAR()});
 mk('c_ar1','bar',{labels:ARB,datasets:[{label:'Regular',data:bkR,backgroundColor:'#2f5fd0'},{label:'Legal cases',data:bkL,backgroundColor:'#d64545'}]},{o:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,ticks:{callback:v=>fk(v)}}}}});
 const bt=ARB.map((b,i)=>({i,b,reg:bkR[i],nr:nR[i],ac:aR[i].size,leg:bkL[i],nl:nL[i],_s:b}));SORT.t_arb={k:0,d:1,q:''};
 tbl('t_arb',[{h:'Bucket',l:1,v:r=>r.i,f:r=>r.b},nCol('Regular',r=>r.reg),nCol('% of regular',r=>TR?r.reg/TR:NaN,pc),nCol('Items',r=>r.nr),nCol('Accounts',r=>r.ac),nCol('Legal',r=>r.leg,x=>x?`<span class="neg">${fm(x)}</span>`:''),nCol('Total',r=>r.reg+r.leg)],bt,{search:false,limit:8});
 // legal parties
 const lm=new Map();for(const o of leg){let a=lm.get(o.lp);if(!a){a={lp:o.lp,lt:o.lt,accs:new Set(),inv:0,bk:new Array(8).fill(0),bal:0,old:'9999',_s:o.lp};lm.set(o.lp,a)}a.accs.add(o.ac);a.inv++;a.bk[o.b]+=o.bal;a.bal+=o.bal;if(o.doc&&o.doc<a.old)a.old=o.doc}
 const ll=[...lm.values()].map(a=>({...a,n:a.accs.size}));SORT.t_arl={k:5,d:-1,q:''};
 const lsel=a=>AR.lpick===a.lp,lclick=a=>{AR.lpick=a.lp;tbl('t_arl',lcols,ll,{sort:5,click:lclick,sel:lsel,limit:60,foot:`Total legal ${fm(TL)} (${pc(T?TL/T:NaN)} of all receivables).`});lacc()};
 const lcols=[{h:'Legal party',l:1,v:a=>a.lp,f:a=>esc(a.lp)},{h:'Basis',l:1,v:a=>a.lt,f:a=>a.lt=='Court case'?'<span class="tag t-red">Court case</span>':'<span class="tag t-amb">Added as legal</span>'},nCol('Accounts',a=>a.n),nCol('Items',a=>a.inv),{h:'Oldest document',v:a=>a.old,f:a=>dmy(a.old)},nCol('Total',a=>a.bal),nCol('% of all AR',a=>T?a.bal/T:NaN,pc),...ARB.map((b,i)=>nCol(b,a=>a.bk[i],x=>x?fm(x):''))];
 const lacc=()=>{if(!AR.lpick){byId('t_arla').innerHTML='';return}const rows=mkAcc(leg.filter(o=>o.lp==AR.lpick));SORT.t_arla={k:3,d:-1,q:''};tbl('t_arla',[{h:'Account',l:1,v:a=>a.ac,f:a=>a.ac},{h:'Name',l:1,v:a=>a.name,f:a=>esc(a.name)},{h:'Salesman',l:1,v:a=>a.sv,f:a=>esc(a.sv)},nCol('Total',a=>a.bal),nCol('Items',a=>a.inv),{h:'Max days late',v:a=>a.maxd,f:a=>a.maxd},{h:'Stop status',l:1,v:a=>a.stop,f:a=>esc(a.stop)}],rows,{search:false,limit:100})};
 tbl('t_arl',lcols,ll,{sort:5,click:lclick,sel:lsel,limit:60,foot:`Total legal ${fm(TL)} (${pc(T?TL/T:NaN)} of all receivables).`});lacc();
 // group / overdue charts
 const gm=new Map();for(const o of v)gm.set(o.grp,(gm.get(o.grp)||0)+o.bal);const gs=[...gm].sort((a,b)=>b[1]-a[1]).slice(0,15).map(x=>x[0]);
 mk('c_ar2','bar',{labels:gs,datasets:ARB.map((b,i)=>({label:b,backgroundColor:ARC[i],data:gs.map(g=>v.filter(o=>o.grp==g&&o.b==i).reduce((s,o)=>s+o.bal,0))}))},{o:{indexAxis:'y',scales:{x:{stacked:true,ticks:{callback:v=>fk(v)}},y:{stacked:true,grid:{display:false}}}}});
 const od=al.map(a=>({...a,od:a.bk.slice(1).reduce((x,y)=>x+y,0)})).sort((a,b)=>b.od-a.od).slice(0,15);mk('c_ar3','bar',{labels:od.map(a=>a.name.split(' ').slice(0,3).join(' ')),datasets:[{label:'Overdue',data:od.map(a=>a.od),backgroundColor:'#d64545'}]},{o:{indexAxis:'y',plugins:{legend:{display:false}},scales:{x:{ticks:{callback:v=>fk(v)}},y:{grid:{display:false}}}}});
 const byK=(keyF)=>{const m=new Map();for(const o of v){const k=keyF(o);const a=m.get(k)||{k,bal:0,od:0,acc:new Set()};a.bal+=o.bal;if(o.dd>0)a.od+=o.bal;a.acc.add(o.ac);m.set(k,a)}return[...m.values()].map(a=>({...a,n:a.acc.size,_s:a.k}))};
 const kc=h=>[{h,l:1,v:a=>a.k,f:a=>esc(a.k)},nCol('Receivable',a=>a.bal),nCol('Overdue',a=>a.od,retF),nCol('Overdue %',a=>a.bal?a.od/a.bal:NaN,pc),nCol('Accounts',a=>a.n)];
 SORT.t_art={k:1,d:-1,q:''};tbl('t_art',kc('Team lead'),byK(o=>o.tl),{search:false,limit:30});SORT.t_arsv={k:1,d:-1,q:''};tbl('t_arsv',kc('Salesman'),byK(o=>o.sv||'(none)'),{limit:15,maxh:'320px'});
 const cols=[{h:'Account',l:1,v:a=>a.ac,f:a=>a.ac},{h:'Name',l:1,v:a=>a.name,f:a=>esc(a.name)},{h:'Group',l:1,v:a=>a.grp,f:a=>a.grp},{h:'Team lead',l:1,v:a=>a.tl,f:a=>esc(a.tl)},...ARB.map((b,i)=>nCol(b,a=>a.bk[i],x=>x?fm(x):'')),nCol('Total',a=>a.bal),nCol('Overdue %',a=>a.bal?1-a.bk[0]/a.bal:NaN,pc),nCol('Max days late',a=>a.maxd,x=>x>0?`<span class="warn">${x}</span>`:x),
  {h:'Credit limit',v:a=>a.lim,f:a=>a.lim?`<span class="${a.bal>a.lim?'neg':''}">${fm(a.lim)}</span>`:'–'},nCol('Limit days',a=>a.ldays),{h:'Status',l:1,v:a=>a.lg?'Legal':a.stop,f:a=>a.lg?'<span class="tag t-red">Legal</span>':a.stop=='Credit Allowed'?'<span class="tag t-grn">Allowed</span>':'<span class="tag t-amb">'+esc(a.stop)+'</span>'}];
 const sel=a=>AR.pick===a.ac,click=a=>{AR.pick=a.ac;tbl('t_ar',cols,al,{sort:12,click,sel});inv()};
 const inv=()=>{if(!AR.pick)return;const l=v.filter(o=>o.ac==AR.pick).map(o=>({...o,_s:o.no}));byId('ar_dt').textContent='Invoices — '+AR.pick+' '+(l[0]?.name||'');SORT.t_ari={k:4,d:-1,q:''};tbl('t_ari',[{h:'Document',l:1,v:o=>o.no,f:o=>o.no},{h:'Doc date',v:o=>o.doc,f:o=>dmy(o.doc)},{h:'Due date',v:o=>o.due,f:o=>dmy(o.due)},nCol('Balance',o=>o.bal),nCol('Days overdue',o=>o.dd,x=>x>0?`<span class="warn">${x}</span>`:x),{h:'Bucket',l:1,v:o=>o.b,f:o=>ARB[o.b]}],l,{search:false,sort:4,limit:200})};
 SORT.t_ar={k:12,d:-1,q:''};tbl('t_ar',cols,al,{sort:12,click,sel});inv()}
// ---------- FLEET helpers ----------
const FD=new Date(O.fleetDate+'T00:00:00');
const fdays=s=>s?Math.round((new Date(s+'T00:00:00')-FD)/864e5):null;
const dtag=d=>d==null?'<span class="tag t-gry">n/a</span>':d<0?`<span class="tag t-red">Expired ${-d}d</span>`:d<=30?`<span class="tag t-red">${d}d</span>`:d<=60?`<span class="tag t-amb">${d}d</span>`:d<=90?`<span class="tag t-amb">${d}d</span>`:`<span class="tag t-grn">${d}d</span>`;
const dbk=d=>d==null?'No date':d<0?'Expired':d<=30?'0-30 d':d<=60?'31-60 d':d<=90?'61-90 d':'>90 d';
const DBK=['Expired','0-30 d','31-60 d','61-90 d','>90 d','No date'],DBC=['#d64545','#e19a1a','#e1c11a','#8bc34a','#1f9d55','#b0b8c4'];
const FLEET=O.fleet.map(r=>{const o={no:r[0],status:r[1]||'n/a',model:r[2]||'',cat:r[3]||'',type:r[4]||'n/a',tonT:r[5],ton:r[6],box:r[7],fuel:r[8],purpose:r[9]||'n/a',div:r[10]||'n/a',user:r[11]||'',sup:r[12]||'',reg:r[13],ins:r[14],regd:r[15],year:r[16],mun:r[17],traf:r[18],woqod:r[19],tail:r[20],gps:r[21],chiller:r[22],amc:r[23],sticker:r[24]};
 o.dReg=fdays(o.reg);o.dIns=fdays(o.ins);o.dMun=fdays(o.mun);o.dTraf=fdays(o.traf);o.age=o.year?2026-o.year:null;o.cold=/CHILL|FREEZ|TEMP/.test(o.type);
 o.worst=Math.min(...[o.dReg,o.dIns,o.dMun,o.dTraf].filter(x=>x!=null),9999);o._s=[o.no,o.model,o.cat,o.type,o.div,o.user,o.sup].join(' ');return o});
const FBY=new Map(FLEET.map(o=>[o.no,o]));
const yes=x=>/^Y/i.test(x||'');
let FL={status:'',div:'',type:'',purpose:''};
function rFleet(){const opt=(a,v)=>`<option value="">All</option>`+[...new Set(a)].sort().map(x=>`<option ${x==v?'selected':''}>${esc(x)}</option>`).join('');
 const f=FLEET.filter(o=>(!FL.status||o.status==FL.status)&&(!FL.div||o.div==FL.div)&&(!FL.type||o.type==FL.type)&&(!FL.purpose||o.purpose==FL.purpose)),n=f.length,cnt=(fn)=>f.filter(fn).length,by=(fn)=>{const m=new Map();for(const o of f){const k=fn(o);m.set(k,(m.get(k)||0)+1)}return m};
 const run=cnt(o=>o.status=='RUNNING'),sb=cnt(o=>o.status=='STAND BY'),hold=cnt(o=>o.status=='HOLD'),oos=cnt(o=>o.status=='OUT OF SERVICE'),ages=f.filter(o=>o.age!=null),avgAge=ages.length?ages.reduce((s,o)=>s+o.age,0)/ages.length:NaN,old=cnt(o=>o.age!=null&&o.age>=10);
 const exp=(k)=>cnt(o=>o[k]!=null&&o[k]<0),soon=(k)=>cnt(o=>o[k]!=null&&o[k]>=0&&o[k]<=30),comm=f.filter(o=>o.purpose=='COMMERCIAL'),gps=comm.filter(o=>yes(o.gps)).length;
 sec('fleet').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">🚚 <b>Fleet master</b> from <i>${esc(O.fleetFile)}</i> — position as of <b>${dmy(O.fleetDate)}</b>. Days to expiry are counted from that date. Vehicle age = 2026 − model year.</div>
 <div class="ctl"><label>Status<select id="fl_s">${opt(FLEET.map(o=>o.status),FL.status)}</select></label><label>Division<select id="fl_d">${opt(FLEET.map(o=>o.div),FL.div)}</select></label><label>Vehicle type<select id="fl_t">${opt(FLEET.map(o=>o.type),FL.type)}</select></label><label>Purpose<select id="fl_p">${opt(FLEET.map(o=>o.purpose),FL.purpose)}</select></label></div>`+
 kpis([['Vehicles',fm(n),fm(FLEET.length)+' in master'],['Running',fm(run),pc(n?run/n:NaN)+' of selection'],['Stand-by / Hold / Out of service',fm(sb+hold+oos),`${sb} stand-by · ${hold} hold · ${oos} OOS`,sb+hold+oos?'warn':''],['Average age',Number.isFinite(avgAge)?avgAge.toFixed(1)+' yrs':'–',old+' vehicles ≥10 yrs'],
  ['Registration expired / ≤30 d',exp('dReg')+' / '+soon('dReg'),'','neg'],['Insurance expired / ≤30 d',exp('dIns')+' / '+soon('dIns'),'','neg'],['Municipality sticker expired',fm(exp('dMun')),fm(f.filter(o=>o.dMun!=null).length)+' with a date','neg'],['GPS on commercial',pc(comm.length?gps/comm.length:NaN),gps+' of '+comm.length]])+
 `<div class="card" style="margin-bottom:14px"><h3>💡 Insights</h3><ul id="fl_ins" style="margin:0;padding-left:18px"></ul></div>
 <div class="grid"><div class="card"><h3>Status mix</h3><div class="ch"><canvas id="c_f1"></canvas></div></div><div class="card"><h3>Vehicles by division (by status)</h3><div class="ch"><canvas id="c_f2"></canvas></div></div></div>
 <div class="grid"><div class="card"><h3>Vehicles by type</h3><div class="ch"><canvas id="c_f3"></canvas></div></div><div class="card"><h3>Vehicles by model year (age profile)</h3><div class="ch"><canvas id="c_f4"></canvas></div></div></div>
 <div class="grid"><div class="card"><h3>Document expiry — days from ${dmy(O.fleetDate)}</h3><div class="ch"><canvas id="c_f5"></canvas></div></div><div class="card"><h3>Make / category (top 12)</h3><div class="ch"><canvas id="c_f6"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>⚠ Compliance alerts <span class="note">— vehicles with any document expired or due within 60 days</span></h3><div id="t_fa"></div></div>
 <div class="card"><h3>Vehicle list</h3><div id="t_fl"></div></div>`;
 ['fl_s','fl_d','fl_t','fl_p'].forEach(i=>byId(i).onchange=()=>{FL.status=byId('fl_s').value;FL.div=byId('fl_d').value;FL.type=byId('fl_t').value;FL.purpose=byId('fl_p').value;rFleet()});
 // insights
 const ins=[],top=(m,k=3)=>[...m].sort((a,b)=>b[1]-a[1]).slice(0,k);
 ins.push(`<b>${run}</b> of ${n} vehicles are running (${pc(n?run/n:NaN)}); <b>${sb}</b> are on stand-by, ${hold} on hold and ${oos} out of service${sb?` — the ${sb} stand-by units are a redeployment / cost-saving opportunity`:''}.`);
 const dv=top(by(o=>o.div),3);ins.push(`Largest divisions: ${dv.map(([k,v])=>`<b>${esc(k)}</b> (${v})`).join(', ')}.`);
 const cold=cnt(o=>o.cold),cb=top(by(o=>o.cold?(o.chiller||'brand n/a'):null),3).filter(x=>x[0]);ins.push(`<b>${cold}</b> cold-chain vehicles (chiller / freezer / temperature-controlled)${cb.length?'; units by brand: '+cb.map(([k,v])=>`${esc(k)} ${v}`).join(', '):''}${cold?`; AMC recorded on ${cnt(o=>o.cold&&yes(o.amc))}`:''}.`);
 ins.push(`Average age is <b>${Number.isFinite(avgAge)?avgAge.toFixed(1):'–'} years</b>; <b>${old}</b> vehicles (${pc(n?old/n:NaN)}) are 10 years or older${(()=>{const o=ages.slice().sort((a,b)=>b.age-a.age)[0];return o?` — oldest is ${esc(o.no)} (${o.year}, ${esc(o.model)} ${esc(o.cat)})`:''})()}. Plan replacement for the oldest delivery units first.`);
 const eR=exp('dReg'),eI=exp('dIns'),eM=exp('dMun'),eT=exp('dTraf');ins.push(`Compliance: registration expired on <b>${eR}</b> (due ≤30 d: ${soon('dReg')}), insurance expired on <b>${eI}</b> (≤30 d: ${soon('dIns')}), municipality sticker expired on <b>${eM}</b>, traffic sticker expired on <b>${eT}</b>${eM>20?' (most sticker dates are from 2024 — the master probably needs updating)':''}. See the alert table below.`);
 const noG=comm.filter(o=>!yes(o.gps)).length,noW=f.filter(o=>!yes(o.woqod)).length;ins.push(`Tracking &amp; fuel: <b>${noG}</b> commercial vehicles have no GPS recorded; <b>${noW}</b> vehicles have no Woqod tag recorded.`);
 const tl=cnt(o=>yes(o.tail));ins.push(`Tail-lift fitted on <b>${tl}</b> vehicles; total payload of vehicles with a tonnage recorded: <b>${fm(f.reduce((s,o)=>s+(o.ton||0),0))} t</b>.`);
 byId('fl_ins').innerHTML=ins.map(x=>`<li style="margin:3px 0">${x}</li>`).join('');
 const stc={'RUNNING':'#1f9d55','STAND BY':'#e19a1a','HOLD':'#8e5bd0','OUT OF SERVICE':'#d64545','n/a':'#b0b8c4'},sm=by(o=>o.status);
 mk('c_f1','doughnut',{labels:[...sm.keys()],datasets:[{data:[...sm.values()],backgroundColor:[...sm.keys()].map(k=>stc[k]||'#7a8a99')}]},{o:{plugins:{legend:{display:true,position:'right'}}}});
 const dvs=[...by(o=>o.div)].sort((a,b)=>b[1]-a[1]).map(x=>x[0]),sts=[...new Set(f.map(o=>o.status))];
 mk('c_f2','bar',{labels:dvs,datasets:sts.map(s=>({label:s,backgroundColor:stc[s]||'#7a8a99',data:dvs.map(d=>f.filter(o=>o.div==d&&o.status==s).length)}))},{o:{indexAxis:'y',scales:{x:{stacked:true,ticks:{callback:v=>v}},y:{stacked:true,grid:{display:false}}},plugins:{tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+c.raw}}}}});
 const ty=[...by(o=>o.type)].sort((a,b)=>b[1]-a[1]);mk('c_f3','bar',{labels:ty.map(x=>x[0]),datasets:[{label:'Vehicles',data:ty.map(x=>x[1]),backgroundColor:'#2f5fd0'}]},{o:{plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>' '+c.raw+' vehicles'}}},scales:{y:{ticks:{callback:v=>v}},x:{grid:{display:false}}}}});
 const ym=[...by(o=>o.year||0)].filter(x=>x[0]).sort((a,b)=>a[0]-b[0]);mk('c_f4','bar',{labels:ym.map(x=>x[0]),datasets:[{label:'Vehicles',data:ym.map(x=>x[1]),backgroundColor:ym.map(x=>2026-x[0]>=10?'#d64545':2026-x[0]>=6?'#e19a1a':'#1f9d55')}]},{o:{plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>' '+c.raw+' vehicles'}}},scales:{y:{ticks:{callback:v=>v}},x:{grid:{display:false}}}}});
 const docs=[['Registration','dReg'],['Insurance','dIns'],['Municipality sticker','dMun'],['Traffic sticker','dTraf']];
 mk('c_f5','bar',{labels:docs.map(d=>d[0]),datasets:DBK.map((b,i)=>({label:b,backgroundColor:DBC[i],data:docs.map(d=>f.filter(o=>dbk(o[d[1]])==b).length)}))},{o:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,ticks:{callback:v=>v}}},plugins:{tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+c.raw}}}}});
 const ct=top(by(o=>(o.model+' '+o.cat).trim()),12);mk('c_f6','bar',{labels:ct.map(x=>x[0]),datasets:[{label:'Vehicles',data:ct.map(x=>x[1]),backgroundColor:'#12a594'}]},{o:{indexAxis:'y',plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>' '+c.raw+' vehicles'}}},scales:{x:{ticks:{callback:v=>v}},y:{grid:{display:false}}}}});
 const cols=[{h:'Vehicle no.',l:1,v:o=>o.no,f:o=>o.no},{h:'Status',l:1,v:o=>o.status,f:o=>`<span class="tag ${o.status=='RUNNING'?'t-grn':o.status=='STAND BY'?'t-amb':'t-red'}">${o.status}</span>`},{h:'Model',l:1,v:o=>o.model+' '+o.cat,f:o=>esc(o.model+' '+o.cat)},{h:'Type',l:1,v:o=>o.type,f:o=>o.type},{h:'Year',v:o=>o.year||0,f:o=>o.year||'–'},{h:'Division',l:1,v:o=>o.div,f:o=>esc(o.div)},{h:'Current user',l:1,v:o=>o.user,f:o=>esc(o.user)},{h:'Supervision',l:1,v:o=>o.sup,f:o=>esc(o.sup)},
  {h:'Registration',v:o=>o.dReg??1e9,f:o=>dtag(o.dReg)},{h:'Insurance',v:o=>o.dIns??1e9,f:o=>dtag(o.dIns)},{h:'Municipality',v:o=>o.dMun??1e9,f:o=>dtag(o.dMun)},{h:'Traffic',v:o=>o.dTraf??1e9,f:o=>dtag(o.dTraf)},{h:'GPS',l:1,v:o=>o.gps||'',f:o=>yes(o.gps)?'✓':'–'},{h:'Woqod',l:1,v:o=>o.woqod||'',f:o=>yes(o.woqod)?'✓':'–'},{h:'Tail lift',l:1,v:o=>o.tail||'',f:o=>yes(o.tail)?'✓':'–'},{h:'Chiller brand',l:1,v:o=>o.chiller||'',f:o=>esc(o.chiller||'')},{h:'AMC',l:1,v:o=>o.amc||'',f:o=>yes(o.amc)?'✓':'–'}];
 const al=f.filter(o=>o.worst<=60);SORT.t_fa={k:8,d:1,q:''};tbl('t_fa',cols.map(c=>c),al,{sort:8,limit:300,foot:'Sorted by registration days; negative = expired.'});
 SORT.t_fl={k:0,d:1,q:''};tbl('t_fl',cols,f,{sort:0,limit:300})}
// ---------- TTD DELIVERY TRUCKS (with delivered sales by driver) ----------
let TT={from:Math.max(0,nM-11),to:nM-1,grp:'',type:'',pick:null};
const grpOf=r=>/EGG/i.test(r||'')?'Egg chiller':/FROZEN/i.test(r||'')?'Frozen items':/NIGHT/i.test(r||'')?'Night delivery (dry & NF)':'Dry & Non-food';
function rTTD(){const dni=new Map(D.drivers.map((d,i)=>[d,i])),opt=(a,v)=>`<option value="">All</option>`+[...new Set(a)].sort().map(x=>`<option ${x==v?'selected':''}>${esc(x)}</option>`).join('');
 const mo=MO.map((m,i)=>`<option value="${i}">${lab(i)}</option>`).join('');
 const per=new Map();for(const r of D.k9){const k=r[0];let a=per.get(k);if(!a){a=[];per.set(k,a)}a.push(r)}
 const trucks=O.ttd.map(t=>{const fm_=FBY.get(t[1])||{};const di=dni.get(t[3]);const o={sn:t[0],no:t[1],emp:t[2],drv:t[3],model:t[4]||'',type:t[5]||'',remark:t[6]||'',grp:grpOf(t[6]),status:fm_.status||'n/a',year:fm_.year,age:fm_.age,dReg:fm_.dReg??null,dIns:fm_.dIns??null,gps:fm_.gps,user:fm_.user||'',matched:di!=null,n:0,docs:0,cm:0,mths:0};
  if(di!=null)for(const r of per.get(di)||[]){if(r[1]<TT.from||r[1]>TT.to)continue;o.n+=r[2];o.docs+=r[3];o.cm+=r[4];if(r[2]>0)o.mths++}
  o.avgM=o.mths?o.n/o.mths:0;o.avgInv=o.docs?o.n/o.docs:NaN;o.avgC=o.mths?o.cm/o.mths:0;o.di=di;o.worst=Math.min(o.dReg??9999,o.dIns??9999);o._s=[o.no,o.drv,o.model,o.type,o.grp,o.user].join(' ');return o});
 const f=trucks.filter(o=>(!TT.grp||o.grp==TT.grp)&&(!TT.type||o.type==TT.type)),act=f.filter(o=>o.n>0),sumN=f.reduce((s,o)=>s+o.n,0),sumD=f.reduce((s,o)=>s+o.docs,0),nm=TT.to-TT.from+1;
 const avgT=act.length?sumN/act.length:0;
 sec('ttd').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">🚛 <b>TTD delivery trucks</b> from <i>${esc(O.ttdFile)}</i> (${O.ttd.length} trucks with drivers), joined to the fleet master by truck number and to ManERP sales by <b>driver name</b> (OT / modern-trade invoices carry the delivery driver; DTS van sales have no driver). Sales are net invoice value excl. VAT for the selected months. ${trucks.filter(o=>!o.matched).length?`${trucks.filter(o=>!o.matched).map(o=>o.drv).join(', ')} — no OT delivery records found under this name.`:''}</div>
 <div class="ctl"><label>From<select id="tt_f">${mo}</select></label><label>To<select id="tt_t">${mo}</select></label><label>Delivery group<select id="tt_g">${opt(trucks.map(o=>o.grp),TT.grp)}</select></label><label>Vehicle type<select id="tt_y">${opt(trucks.map(o=>o.type),TT.type)}</select></label></div>`+
 kpis([['Trucks',fm(f.length),fm(act.length)+' with deliveries'],['Net sales delivered',fk(sumN),fm(sumN)],['Invoices delivered',fm(sumD),'OT invoices'],['Avg per truck / month',fk(act.length&&nm?sumN/act.length/nm:0),'active trucks'],['Avg invoice value',fm(sumD?sumN/sumD:NaN),''],['Compliance risk',fm(f.filter(o=>o.worst<=30).length),'registration / insurance ≤30 d or expired','neg']])+
 `<div class="card" style="margin-bottom:14px"><h3>💡 Insights</h3><ul id="tt_ins" style="margin:0;padding-left:18px"></ul></div>
 <div class="grid"><div class="card"><h3>Net sales delivered by truck / driver</h3><div class="ch tall"><canvas id="c_t1"></canvas></div></div><div class="card"><h3>Monthly delivered sales &amp; invoices (selected trucks)</h3><div class="ch tall"><canvas id="c_t2"></canvas></div></div></div>
 <div class="grid"><div class="card"><h3>By delivery group</h3><div id="t_tg"></div></div><div class="card"><h3>By vehicle type</h3><div id="t_ty"></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Trucks &amp; drivers <span class="note">— click a row for the monthly trend</span></h3><div id="t_tt"></div></div><div class="card"><h3 id="tt_dt">Select a truck</h3><div class="ch" style="height:240px"><canvas id="c_t3"></canvas></div></div>`;
 byId('tt_f').value=TT.from;byId('tt_t').value=TT.to;
 const re=()=>{TT.from=+byId('tt_f').value;TT.to=+byId('tt_t').value;if(TT.from>TT.to){TT.to=TT.from}TT.grp=byId('tt_g').value;TT.type=byId('tt_y').value;rTTD()};['tt_f','tt_t','tt_g','tt_y'].forEach(i=>byId(i).onchange=re);
 // insights
 const ins=[],srt=act.slice().sort((a,b)=>b.n-a.n);
 if(srt.length){ins.push(`Top truck: <b>${esc(srt[0].drv)}</b> (${srt[0].no}) delivered <b>${fk(srt[0].n)}</b> over ${lab(TT.from)}–${lab(TT.to)}; lowest active: ${esc(srt[srt.length-1].drv)} (${srt[srt.length-1].no}) at ${fk(srt[srt.length-1].n)}. Fleet average ${fk(avgT)} per truck.`);
  const t5=srt.slice(0,5).reduce((s,o)=>s+o.n,0);ins.push(`Top 5 trucks carry <b>${pc(sumN?t5/sumN:NaN)}</b> of delivered value.`);
  const gm=new Map();for(const o of act){const a=gm.get(o.grp)||{n:0,c:0};a.n+=o.n;a.c++;gm.set(o.grp,a)}ins.push('Delivery group average per truck: '+[...gm].sort((a,b)=>b[1].n/b[1].c-a[1].n/a[1].c).map(([k,a])=>`<b>${esc(k)}</b> ${fk(a.n/a.c)} (${a.c} trucks)`).join(' · ')+'.')}
 const idle=f.filter(o=>o.n<=0);if(idle.length)ins.push(`<b>${idle.length}</b> truck(s) with no OT deliveries in the period: ${idle.map(o=>esc(o.drv)+' ('+o.no+')').join(', ')}.`);
 const risk=f.filter(o=>o.worst<=30);if(risk.length)ins.push(`<b>${risk.length}</b> truck(s) with registration or insurance expired / due within 30 days: ${risk.map(o=>o.no).join(', ')}.`);
 const oldT=f.filter(o=>o.age!=null&&o.age>=10);ins.push(`<b>${oldT.length}</b> of ${f.length} delivery trucks are 10+ years old${oldT.length?` — highest-value old trucks: ${oldT.sort((a,b)=>b.n-a.n).slice(0,3).map(o=>o.no+' ('+fk(o.n)+')').join(', ')}`:''}.`);
 byId('tt_ins').innerHTML=ins.map(x=>`<li style="margin:3px 0">${x}</li>`).join('');
 const top=srt.slice(0,20);mk('c_t1','bar',{labels:top.map(o=>o.drv.split(' ').slice(0,2).join(' ')+' · '+o.no),datasets:[{label:'Net sales delivered',data:top.map(o=>o.n),backgroundColor:'#2f5fd0'}]},{o:{indexAxis:'y',plugins:{legend:{display:false}},scales:{x:{ticks:{callback:v=>fk(v)}},y:{grid:{display:false},ticks:{font:{size:10}}}}}});
 const idx=new Set(f.map(o=>o.di).filter(x=>x!=null)),rm=[];for(let m=TT.from;m<=TT.to;m++)rm.push(m);const mn=new Map(),md=new Map();for(const r of D.k9){if(!idx.has(r[0])||r[1]<TT.from||r[1]>TT.to)continue;mn.set(r[1],(mn.get(r[1])||0)+r[2]);md.set(r[1],(md.get(r[1])||0)+r[3])}
 mk('c_t2','bar',{labels:rm.map(lab),datasets:[{label:'Net sales',data:rm.map(m=>mn.get(m)||0),backgroundColor:'#12a594'},{type:'line',label:'Invoices',yAxisID:'y1',borderColor:'#e19a1a',backgroundColor:'#e19a1a',data:rm.map(m=>md.get(m)||0)}]},{o:{scales:{y:{ticks:{callback:v=>fk(v)}},y1:{position:'right',grid:{display:false},ticks:{callback:v=>fk(v)}},x:{grid:{display:false}}},plugins:{tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+fm(c.raw)}}}}});
 const aggBy=(kf)=>{const m=new Map();for(const o of f){const k=kf(o)||'n/a';const a=m.get(k)||{k,t:0,n:0,docs:0,_s:k};a.t++;a.n+=o.n;a.docs+=o.docs;if(o.n>0)a.act=(a.act||0)+1;m.set(k,a)}return[...m.values()]};
 const gc=h=>[{h,l:1,v:a=>a.k,f:a=>esc(a.k)},nCol('Trucks',a=>a.t),nCol('Net sales',a=>a.n),nCol('Avg / truck',a=>a.act?a.n/a.act:NaN),nCol('Invoices',a=>a.docs),nCol('Avg invoice',a=>a.docs?a.n/a.docs:NaN)];
 SORT.t_tg={k:2,d:-1,q:''};tbl('t_tg',gc('Delivery group'),aggBy(o=>o.grp),{search:false});SORT.t_ty={k:2,d:-1,q:''};tbl('t_ty',gc('Vehicle type'),aggBy(o=>o.type),{search:false});
 const cols=[{h:'#',v:o=>o.sn,f:o=>o.sn},{h:'Truck',l:1,v:o=>o.no,f:o=>o.no},{h:'Driver',l:1,v:o=>o.drv,f:o=>esc(o.drv)},{h:'Emp. no.',v:o=>o.emp,f:o=>o.emp},{h:'Model',l:1,v:o=>o.model,f:o=>esc(o.model)},{h:'Type',l:1,v:o=>o.type,f:o=>o.type},{h:'Delivery group',l:1,v:o=>o.grp,f:o=>o.grp},{h:'Remark',l:1,v:o=>o.remark,f:o=>esc(o.remark)},{h:'Year',v:o=>o.year||0,f:o=>o.year||'–'},
  nCol('Net sales',o=>o.n),nCol('Invoices',o=>o.docs),nCol('Avg invoice',o=>o.avgInv),nCol('Avg cust / mth',o=>o.avgC,x=>x?x.toFixed(0):'–'),nCol('Avg net / mth',o=>o.avgM),{h:'Registration',v:o=>o.dReg??1e9,f:o=>dtag(o.dReg)},{h:'Insurance',v:o=>o.dIns??1e9,f:o=>dtag(o.dIns)},{h:'Fleet status',l:1,v:o=>o.status,f:o=>o.status}];
 const sel=o=>TT.pick===o.no,click=o=>{TT.pick=o.no;tbl('t_tt',cols,f,{sort:9,click,sel});det()};
 const det=()=>{const o=f.find(x=>x.no==TT.pick);if(!o)return;byId('tt_dt').textContent=o.no+' — '+o.drv+' · '+o.model+' '+o.type+' · '+o.remark;const mm=new Map(),dd=new Map();if(o.di!=null)for(const r of D.k9)if(r[0]===o.di){mm.set(r[1],r[2]);dd.set(r[1],r[3])}
  const r2=rm;mk('c_t3','bar',{labels:r2.map(lab),datasets:[{label:'Net sales',data:r2.map(m=>mm.get(m)||0),backgroundColor:'#2f5fd0'},{type:'line',label:'Invoices',yAxisID:'y1',borderColor:'#e19a1a',backgroundColor:'#e19a1a',data:r2.map(m=>dd.get(m)||0)}]},{o:{scales:{y:{ticks:{callback:v=>fk(v)}},y1:{position:'right',grid:{display:false}},x:{grid:{display:false}}},plugins:{tooltip:{callbacks:{label:c=>' '+c.dataset.label+': '+fm(c.raw)}}}}})};
 SORT.t_tt={k:9,d:-1,q:''};tbl('t_tt',cols,f,{sort:9,click,sel});det()}
// ---------- FINANCE: BUDGET vs ACTUAL / OTHER INCOME / REBATES ----------
const acctL=a=>a=='6108'?'6108 FOC support':a=='6105'?'6105 Credit notes':'Acct '+a;
const oiLastM=+F.oiLast.slice(5,7);
const achF=x=>Number.isFinite(x)?`<span class="${x>=1?'pos':x>=.9?'warn':'neg'}">${(x*100).toFixed(0)}%</span>`:'–';
const varF=x=>Number.isFinite(x)&&x?`<span class="${x<0?'neg':'pos'}">${fm(x)}</span>`:fm(x);
let BG={from:0,to:oiLastM-1,mgr:'',pick:null};
function budAgg(){const m=new Map(),get=b=>{let a=m.get(b);if(!a){a={b,mgr:'',sB:0,cB:0,sA:0,cA:0,oB:0,oCN:0,oFOC:0,oOth:0};m.set(b,a)}return a},inR=i=>i>=BG.from&&i<=BG.to;
 F.brandBudget.forEach(x=>{const a=get(x.b);a.mgr=x.mgr;for(let i=BG.from;i<=BG.to;i++){a.sB+=x.s[i];a.cB+=x.c[i]}});
 F.act.forEach(r=>{if(r[0]!=2026||!inR(r[1]-1))return;const a=get(r[2]);a.sA+=r[3];a.cA+=r[4]});
 F.oib.forEach(x=>{const a=get(x.b);for(let i=BG.from;i<=BG.to;i++)a.oB+=x.m[i]});
 F.oi.forEach(r=>{if(r[0]!=2026||!inR(r[1]-1))return;const a=get(r[2]);if(r[3]=='6105')a.oCN+=r[4];else if(r[3]=='6108')a.oFOC+=r[4];else a.oOth+=r[4]});
 return[...m.values()].filter(a=>!BG.mgr||a.mgr==BG.mgr).map(a=>{a.oA=a.oCN+a.oFOC+a.oOth;a.gB=a.sB-a.cB;a.gA=a.sA-a.cA;a.ach=a.sB?a.sA/a.sB:NaN;a._s=a.b+' '+a.mgr;return a})}
function rBudget(){const mgrs=[...new Set(F.brandBudget.map(x=>x.mgr).filter(Boolean))].sort(),mo=MN.map((m,i)=>`<option value="${i}">${m}-26</option>`).join('');
 const rows=budAgg(),T=rows.reduce((t,a)=>{for(const k of['sB','cB','sA','cA','oB','oCN','oFOC','oOth','oA','gB','gA'])t[k]=(t[k]||0)+a[k];return t},{});
 const lastAct=MO.findIndex(m=>m=='2026-11'),warn=[];
 if(BG.to>=10)warn.push('Nov-26 actual sales are partial (to '+dmy(D.lastDate)+') against a full-month budget.');
 if(BG.to>=oiLastM)warn.push('Other income actuals are available only up to '+dmy(F.oiLast)+'.');
 sec('budget').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">🎯 <b>2026 budget</b> from <i>${esc(F.budFile)}</i> (sheets COGS = sales &amp; cost by brand, Other Income) vs <b>actual</b> sales and cost from ManERP and other income received from <i>${esc(F.oiFile)}</i> — account <b>6105</b> = other income received as credit notes, <b>6108</b> = FOC support. Brands: ERP brands/suppliers are mapped to the budget brand lines (e.g. Baladna supplier → ALBADIA MILK, Ali Shaihani → OMAN); anything without a budget line shows as “${esc(F.other)}”. ${warn.map(w=>'<br>⚠ '+w).join('')}</div>
 <div class="ctl"><label>From<select id="bg_f">${mo}</select></label><label>To<select id="bg_t">${mo}</select></label><label>Manager<select id="bg_m"><option value="">All</option>${mgrs.map(x=>`<option ${BG.mgr==x?'selected':''}>${x}</option>`).join('')}</select></label></div>`+
 kpis([['Sales — actual vs budget',fk(T.sA),`budget ${fk(T.sB)} · ${pc(T.sB?T.sA/T.sB:NaN)} achieved`,T.sA>=T.sB?'':'neg'],['Cost of sales — actual vs budget',fk(T.cA),`budget ${fk(T.cB)} · COGS ${pc(T.sA?T.cA/T.sA:NaN)} vs ${pc(T.sB?T.cB/T.sB:NaN)}`],['Gross profit — actual vs budget',fk(T.gA),`budget ${fk(T.gB)} · GP ${pc(T.sA?T.gA/T.sA:NaN)} vs ${pc(T.sB?T.gB/T.sB:NaN)}`],
  ['Other income received',fk(T.oA),`budget ${fk(T.oB)} · ${pc(T.oB?T.oA/T.oB:NaN)} received`,T.oA>=T.oB?'':'neg'],['6105 Credit notes',fk(T.oCN),fm(T.oCN)],['6108 FOC support',fk(T.oFOC),fm(T.oFOC)],['GP + other income (actual)',fk(T.gA+T.oA),pc(T.sA?(T.gA+T.oA)/T.sA:NaN)+' of sales · budget '+pc(T.sB?(T.gB+T.oB)/T.sB:NaN)]])+
 `<div class="grid"><div class="card"><h3>Monthly sales — budget vs actual</h3><div class="ch"><canvas id="c_bg1"></canvas></div></div><div class="card"><h3>Monthly other income — budget vs received (6105 / 6108)</h3><div class="ch"><canvas id="c_bg2"></canvas></div></div></div>
 <div class="grid"><div class="card"><h3>Sales achievement by brand (top 15 by budget)</h3><div class="ch tall"><canvas id="c_bg3"></canvas></div></div><div class="card"><h3>Gross profit &amp; other income by brand — actual (top 15)</h3><div class="ch tall"><canvas id="c_bg4"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Brand — budget vs actual <span class="note">— selected months of 2026. Click a brand for the month-by-month view.</span></h3><div id="t_bg"></div></div>
 <div class="card"><h3 id="bg_dt">Select a brand</h3><div id="t_bgd"></div></div>`;
 byId('bg_f').value=BG.from;byId('bg_t').value=BG.to;
 const re=()=>{BG.from=+byId('bg_f').value;BG.to=+byId('bg_t').value;if(BG.from>BG.to)BG.to=BG.from;BG.mgr=byId('bg_m').value;BG.pick=null;rBudget()};['bg_f','bg_t','bg_m'].forEach(i=>byId(i).onchange=re);
 // monthly
 const bset=new Set(rows.map(a=>a.b)),mB=new Array(12).fill(0),mA=new Array(12).fill(0),oB=new Array(12).fill(0),oC=new Array(12).fill(0),oF=new Array(12).fill(0);
 F.brandBudget.forEach(x=>{if(bset.has(x.b))for(let i=0;i<12;i++)mB[i]+=x.s[i]});F.act.forEach(r=>{if(r[0]==2026&&bset.has(r[2]))mA[r[1]-1]+=r[3]});F.oib.forEach(x=>{if(bset.has(x.b))for(let i=0;i<12;i++)oB[i]+=x.m[i]});
 F.oi.forEach(r=>{if(r[0]==2026&&bset.has(r[2])){if(r[3]=='6105')oC[r[1]-1]+=r[4];else if(r[3]=='6108')oF[r[1]-1]+=r[4]}});
 mk('c_bg1','bar',{labels:MN,datasets:[{label:'Budget',backgroundColor:'#b0b8c4',data:mB},{label:'Actual',backgroundColor:'#2f5fd0',data:MN.map((_,i)=>i<=10?mA[i]:null)},{type:'line',label:'Achievement %',yAxisID:'y1',borderColor:'#e19a1a',backgroundColor:'#e19a1a',data:MN.map((_,i)=>i<=9&&mB[i]?mA[i]/mB[i]*100:null)}]},{o:{scales:{y:{ticks:{callback:v=>fk(v)}},y1:{position:'right',grid:{display:false},ticks:{callback:v=>v+'%'}},x:{grid:{display:false}}}}});
 mk('c_bg2','bar',{labels:MN,datasets:[{label:'6105 Credit notes',backgroundColor:'#12a594',stack:'a',data:MN.map((_,i)=>i<oiLastM?oC[i]:null)},{label:'6108 FOC support',backgroundColor:'#e19a1a',stack:'a',data:MN.map((_,i)=>i<oiLastM?oF[i]:null)},{type:'line',label:'Budget',borderColor:'#14213d',backgroundColor:'#14213d',data:oB}]},{o:{scales:{y:{ticks:{callback:v=>fk(v)}},x:{stacked:true,grid:{display:false}}}}});
 const top=rows.filter(a=>a.sB>0).sort((a,b)=>b.sB-a.sB).slice(0,15);
 mk('c_bg3','bar',{labels:top.map(a=>a.b),datasets:[{label:'Achievement %',data:top.map(a=>a.ach*100),backgroundColor:top.map(a=>a.ach>=1?'#1f9d55':a.ach>=.9?'#e19a1a':'#d64545')}]},{o:{indexAxis:'y',plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>' '+c.raw.toFixed(0)+'% of budget'}}},scales:{x:{ticks:{callback:v=>v+'%'}},y:{grid:{display:false}}}}});
 const t2=rows.slice().sort((a,b)=>b.gA-a.gA).slice(0,15);
 mk('c_bg4','bar',{labels:t2.map(a=>a.b),datasets:[{label:'Gross profit',backgroundColor:'#2f5fd0',stack:'s',data:t2.map(a=>a.gA)},{label:'6105 Credit notes',backgroundColor:'#12a594',stack:'s',data:t2.map(a=>a.oCN)},{label:'6108 FOC support',backgroundColor:'#e19a1a',stack:'s',data:t2.map(a=>a.oFOC)}]},{o:{indexAxis:'y',scales:{x:{stacked:true,ticks:{callback:v=>fk(v)}},y:{stacked:true,grid:{display:false}}}}});
 const cols=[{h:'Brand',l:1,v:a=>a.b,f:a=>esc(a.b)},{h:'Manager',l:1,v:a=>a.mgr,f:a=>a.mgr},nCol('Sales budget',a=>a.sB),nCol('Sales actual',a=>a.sA),{h:'Achieved',v:a=>a.ach,f:a=>achF(a.ach)},nCol('Variance',a=>a.sA-a.sB,varF),
  nCol('COGS % budget',a=>a.sB?a.cB/a.sB:NaN,pc),nCol('COGS % actual',a=>a.sA?a.cA/a.sA:NaN,pc),nCol('Cost actual',a=>a.cA),nCol('GP budget',a=>a.gB),nCol('GP actual',a=>a.gA),nCol('GP var',a=>a.gA-a.gB,varF),
  nCol('Other inc. budget',a=>a.oB),nCol('6105 Credit notes',a=>a.oCN),nCol('6108 FOC',a=>a.oFOC),nCol('Other inc. actual',a=>a.oA),nCol('OI var',a=>a.oA-a.oB,varF),nCol('OI % of sales',a=>a.sA?a.oA/a.sA:NaN,pc),nCol('GP + OI actual',a=>a.gA+a.oA),nCol('GP + OI %',a=>a.sA?(a.gA+a.oA)/a.sA:NaN,pc)];
 const sel=a=>BG.pick===a.b,click=a=>{BG.pick=a.b;tbl('t_bg',cols,rows,{sort:3,click,sel,limit:100});det()};
 const det=()=>{if(!BG.pick)return;const b=BG.pick;byId('bg_dt').textContent=b+' — 2026 month by month';const bb=F.brandBudget.find(x=>x.b==b)||{s:new Array(12).fill(0),c:new Array(12).fill(0)};
  const mr=MN.map((m,i)=>({m,i,sB:bb.s[i],cB:bb.c[i],sA:0,cA:0,oB:0,oCN:0,oFOC:0,_s:m}));F.act.forEach(r=>{if(r[0]==2026&&r[2]==b){mr[r[1]-1].sA+=r[3];mr[r[1]-1].cA+=r[4]}});F.oib.forEach(x=>{if(x.b==b)x.m.forEach((v,i)=>mr[i].oB+=v)});F.oi.forEach(r=>{if(r[0]==2026&&r[2]==b){if(r[3]=='6105')mr[r[1]-1].oCN+=r[4];else if(r[3]=='6108')mr[r[1]-1].oFOC+=r[4]}});
  SORT.t_bgd={k:0,d:1,q:''};tbl('t_bgd',[{h:'Month',l:1,v:r=>r.i,f:r=>r.m},nCol('Sales budget',r=>r.sB),nCol('Sales actual',r=>r.i<=10?r.sA:NaN),{h:'Achieved',v:r=>r.sB&&r.i<=9?r.sA/r.sB:NaN,f:r=>achF(r.sB&&r.i<=9?r.sA/r.sB:NaN)},nCol('Cost budget',r=>r.cB),nCol('Cost actual',r=>r.i<=10?r.cA:NaN),nCol('GP actual',r=>r.i<=10?r.sA-r.cA:NaN),nCol('Other inc. budget',r=>r.oB),nCol('6105 Credit notes',r=>r.i<oiLastM?r.oCN:NaN),nCol('6108 FOC',r=>r.i<oiLastM?r.oFOC:NaN)],mr,{search:false,limit:12})};
 SORT.t_bg={k:3,d:-1,q:''};tbl('t_bg',cols,rows,{sort:3,click,sel,limit:100});det()}
// ---------- OTHER INCOME (actual received) ----------
let OI={year:2026,acct:'',brand:'',q:''};
function rOI(){const yrs=[...new Set(F.oi.map(r=>r[0]))].sort(),accts=[...new Set(F.oi.map(r=>r[3]))].sort(),brands=[...new Set(F.oi.map(r=>r[2]))].sort(),y=OI.year;
 const f=F.oi.filter(r=>r[0]==y&&(!OI.acct||r[3]==OI.acct)&&(!OI.brand||r[2]==OI.brand)),months=[...new Set(F.oi.filter(r=>r[0]==y).map(r=>r[1]))],maxM=Math.max(...months);
 const tot=f.reduce((s,r)=>s+r[4],0),cn=f.filter(r=>r[3]=='6105').reduce((s,r)=>s+r[4],0),foc=f.filter(r=>r[3]=='6108').reduce((s,r)=>s+r[4],0),oth=tot-cn-foc;
 const sales=F.act.filter(r=>r[0]==y&&r[1]<=maxM&&(!OI.brand||r[2]==OI.brand)).reduce((s,r)=>s+r[3],0),gp=F.act.filter(r=>r[0]==y&&r[1]<=maxM&&(!OI.brand||r[2]==OI.brand)).reduce((s,r)=>s+r[3]-r[4],0);
 const vch=F.oiRows.filter(r=>+r[0].slice(0,4)==y&&(!OI.acct||r[6]==OI.acct)&&(!OI.brand||r[5]==OI.brand)).map(r=>({d:r[0],no:r[1],nar:r[2],sup:r[3],br:r[4],bb:r[5],ac:r[6],amt:r[7],_s:r.join(' ')}));
 const opt=(a,v,fn)=>`<option value="">All</option>`+a.map(x=>`<option value="${x}" ${x==v?'selected':''}>${esc(fn?fn(x):x)}</option>`).join('');
 sec('oi').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">💰 <b>Other income received</b> from <i>${esc(F.oiFile)}</i> (data to ${dmy(F.oiLast)}; years in the file: ${yrs.join(', ')}). <b>6105</b> = other income received as credit notes · <b>6108</b> = FOC support. Linked to ERP sales and cost by brand (budget brand lines) to show other income as a % of sales and the margin after other income. ${y==2026?'Budget comparison is on the “Budget vs Actual” tab.':''}</div>
 <div class="ctl"><label>Year<select id="oi_y">${yrs.map(x=>`<option ${x==y?'selected':''}>${x}</option>`).join('')}</select></label><label>Account<select id="oi_a">${opt(accts,OI.acct,acctL)}</select></label><label>Brand<select id="oi_b">${opt(brands,OI.brand)}</select></label></div>`+
 kpis([['Other income received',fk(tot),fm(tot)],['6105 Credit notes',fk(cn),fm(cn)],['6108 FOC support',fk(foc),fm(foc)],['Other accounts',fk(oth),fm(oth)],['% of net sales',pc(sales?tot/sales:NaN),'net sales Jan–'+MN[maxM-1]+' '+fk(sales)],['GP % → GP + other income %',pc(sales?gp/sales:NaN)+' → '+pc(sales?(gp+tot)/sales:NaN),'on net sales'],['Vouchers',fm(vch.length),'']])+
 `<div class="grid"><div class="card"><h3>Monthly other income ${y} by account</h3><div class="ch"><canvas id="c_oi1"></canvas></div></div><div class="card"><h3>Top 15 brands — other income</h3><div class="ch"><canvas id="c_oi2"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>By brand — other income vs sales <span class="note">— sales/cost from ERP for the same months</span></h3><div id="t_oib"></div></div>
 <div class="card"><h3>Vouchers <span class="note">— credit notes (6105) and FOC (6108) as booked</span></h3><div id="t_oiv"></div></div>`;
 ['oi_y','oi_a','oi_b'].forEach(i=>byId(i).onchange=()=>{OI.year=+byId('oi_y').value;OI.acct=byId('oi_a').value;OI.brand=byId('oi_b').value;rOI()});
 const ac=[...new Set(f.map(r=>r[3]))].sort(),cl={'6105':'#12a594','6108':'#e19a1a'};
 mk('c_oi1','bar',{labels:MN,datasets:[...ac.map((a,i)=>({label:acctL(a),backgroundColor:cl[a]||PAL[i+3],stack:'a',data:MN.map((_,k)=>months.includes(k+1)?f.filter(r=>r[1]==k+1&&r[3]==a).reduce((s,r)=>s+r[4],0):null)})),...(y==2026&&!OI.brand&&!OI.acct?[{type:'line',label:'Budget',borderColor:'#14213d',backgroundColor:'#14213d',data:MN.map((_,k)=>F.oib.reduce((s,x)=>s+x.m[k],0))}]:[])]},{o:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,ticks:{callback:v=>fk(v)}}}}});
 const bm=new Map();for(const r of f){const a=bm.get(r[2])||{b:r[2],cn:0,foc:0,oth:0,sales:0,gp:0,bud:0,_s:r[2]};if(r[3]=='6105')a.cn+=r[4];else if(r[3]=='6108')a.foc+=r[4];else a.oth+=r[4];bm.set(r[2],a)}
 F.act.forEach(r=>{if(r[0]==y&&r[1]<=maxM){const a=bm.get(r[2]);if(a){a.sales+=r[3];a.gp+=r[3]-r[4]}}});if(y==2026)F.oib.forEach(x=>{const a=bm.get(x.b);if(a)for(let i=0;i<maxM;i++)a.bud+=x.m[i]});
 const bl=[...bm.values()].map(a=>({...a,tot:a.cn+a.foc+a.oth})),t15=bl.slice().sort((a,b)=>b.tot-a.tot).slice(0,15);
 mk('c_oi2','bar',{labels:t15.map(a=>a.b),datasets:[{label:'6105 Credit notes',backgroundColor:'#12a594',stack:'s',data:t15.map(a=>a.cn)},{label:'6108 FOC support',backgroundColor:'#e19a1a',stack:'s',data:t15.map(a=>a.foc)},{label:'Other',backgroundColor:'#7a8a99',stack:'s',data:t15.map(a=>a.oth)}]},{o:{indexAxis:'y',scales:{x:{stacked:true,ticks:{callback:v=>fk(v)}},y:{stacked:true,grid:{display:false}}}}});
 SORT.t_oib={k:4,d:-1,q:''};tbl('t_oib',[{h:'Brand',l:1,v:a=>a.b,f:a=>esc(a.b)},nCol('6105 Credit notes',a=>a.cn),nCol('6108 FOC',a=>a.foc),nCol('Other accts',a=>a.oth),nCol('Total other income',a=>a.tot),...(y==2026?[nCol('Budget (YTD)',a=>a.bud),{h:'Received vs budget',v:a=>a.bud?a.tot/a.bud:NaN,f:a=>achF(a.bud?a.tot/a.bud:NaN)}]:[]),nCol('Net sales',a=>a.sales),nCol('OI % of sales',a=>a.sales?a.tot/a.sales:NaN,pc),nCol('GP %',a=>a.sales?a.gp/a.sales:NaN,pc),nCol('GP + OI %',a=>a.sales?(a.gp+a.tot)/a.sales:NaN,pc)],bl,{limit:100});
 SORT.t_oiv={k:0,d:-1,q:''};tbl('t_oiv',[{h:'Date',l:1,v:r=>r.d,f:r=>dmy(r.d)},{h:'Doc no.',l:1,v:r=>r.no,f:r=>r.no},{h:'Account',l:1,v:r=>r.ac,f:r=>`<span class="tag ${r.ac=='6108'?'t-amb':'t-grn'}">${acctL(r.ac)}</span>`},{h:'Brand',l:1,v:r=>r.bb,f:r=>esc(r.bb)},{h:'Supplier',l:1,v:r=>r.sup,f:r=>esc(r.sup)},{h:'Narration',l:1,v:r=>r.nar,f:r=>esc(r.nar)},nCol('Amount',r=>r.amt,x=>x<0?`<span class="neg">${fm(x)}</span>`:fm(x))],vch,{limit:300})}
// ---------- REBATES (customer rebate / progressive rebate) ----------
let RB={year:2025,pick:null};
function rRebate(){const yrs=[...new Set(F.rebate.map(r=>r[0]))].sort(),y=RB.year,py=y-1;
 const per=y2=>{const m=new Map();for(const r of F.rebate){if(r[0]!=y2)continue;const a=m.get(r[1])||{g:r[1],base:0,reb:0,prog:0,n:0,c:0,sub:[]};a.base+=r[4];a.reb+=r[5];a.prog+=r[6];m.set(r[1],a)}for(const r of F.grpSales){if(r[0]!=y2)continue;const a=m.get(r[1]);if(a){a.n+=r[2];a.c+=r[3]}}return m};
 const cur=per(y),prv=per(py),sumT=m=>{const t={base:0,reb:0,prog:0,n:0,c:0};for(const a of m.values()){for(const k in t)t[k]+=a[k]}return t},T=sumT(cur),P=sumT(prv);
 const rows=[...cur.values()].map(a=>{const p=prv.get(a.g);return{...a,tot:a.reb+a.prog,ptot:p?p.reb+p.prog:NaN,_s:a.g}});
 const note=y==2026?'2026 covers Jan–Oct (rebate file period); net sales are for the same months.':'';
 sec('rebate').innerHTML=`<div class="warnbox" style="background:#eef3ff;border-color:#c9d8ff">🤝 <b>Customer rebates</b> from ERP “Customerwise Sales – Rebate / Progressive Rebate Calculation” files: ${F.rebFiles.map(esc).join(' · ')}. Rebate = agreed rebate % on the sales base, Progressive rebate = extra % on volume. Compared with the group’s net sales and gross profit from the dump. ${note}</div>
 <div class="ctl"><label>Year<select id="rb_y">${yrs.map(x=>`<option ${x==y?'selected':''}>${x}</option>`).join('')}</select></label></div>`+
 kpis([[`Total rebate ${y}`,fk(T.reb+T.prog),`${fm(T.reb)} rebate + ${fm(T.prog)} progressive`],['Rebate % of rebate base',pc(T.base?(T.reb+T.prog)/T.base:NaN),`base ${fk(T.base)}`],['Rebate % of net sales',pc(T.n?(T.reb+T.prog)/T.n:NaN),`net sales (customers on rebate) ${fk(T.n)}`],['GP % before → after rebate',pc(T.n?(T.n-T.c)/T.n:NaN)+' → '+pc(T.n?(T.n-T.c-T.reb-T.prog)/T.n:NaN),'customer groups with rebate'],[`vs ${py}`,Number.isFinite(P.reb)&&P.reb+P.prog?sgn((T.reb+T.prog)/(P.reb+P.prog)-1):'–',P.reb+P.prog?fk(P.reb+P.prog)+' in '+py:'no prior year']])+
 `<div class="grid"><div class="card"><h3>Rebate by year (rebate + progressive)</h3><div class="ch"><canvas id="c_rb1"></canvas></div></div><div class="card"><h3>Top 12 customer groups — total rebate by year</h3><div class="ch"><canvas id="c_rb2"></canvas></div></div></div>
 <div class="card" style="margin-bottom:14px"><h3>Customer group — ${y} <span class="note">— click a group for its brand / customer detail</span></h3><div id="t_rb"></div></div>
 <div class="card"><h3 id="rb_dt">Select a group</h3><div class="grid" style="margin:0"><div><b>By year</b><div id="t_rby"></div></div><div><b>Brand / customer detail (${y})</b><div id="t_rbd"></div></div></div></div>`;
 byId('rb_y').onchange=e=>{RB.year=+e.target.value;RB.pick=null;rRebate()};
 const ys=yrs.map(x=>({x,t:sumT(per(x))}));
 mk('c_rb1','bar',{labels:ys.map(o=>o.x+(o.x==2026?' (Jan–Oct)':'')),datasets:[{label:'Rebate',backgroundColor:'#2f5fd0',stack:'s',data:ys.map(o=>o.t.reb)},{label:'Progressive rebate',backgroundColor:'#12a594',stack:'s',data:ys.map(o=>o.t.prog)},{type:'line',label:'% of rebate base',yAxisID:'y1',borderColor:'#e19a1a',backgroundColor:'#e19a1a',data:ys.map(o=>o.t.base?(o.t.reb+o.t.prog)/o.t.base*100:null)}]},{o:{scales:{x:{stacked:true,grid:{display:false}},y:{stacked:true,ticks:{callback:v=>fk(v)}},y1:{position:'right',grid:{display:false},ticks:{callback:v=>v+'%'}}}}});
 const allG=new Map();for(const r of F.rebate)allG.set(r[1],(allG.get(r[1])||0)+r[5]+r[6]);const top=[...allG].sort((a,b)=>b[1]-a[1]).slice(0,12).map(x=>x[0]);
 const gy=(g,yy)=>F.rebate.filter(r=>r[0]==yy&&r[1]==g).reduce((s,r)=>s+r[5]+r[6],0);
 mk('c_rb2','bar',{labels:top,datasets:yrs.map(yy=>({label:yy+(yy==2026?' (Jan–Oct)':''),backgroundColor:ycol(yy),data:top.map(g=>gy(g,yy))}))},{o:{scales:{y:{ticks:{callback:v=>fk(v)}},x:{ticks:{maxRotation:55,font:{size:10}}}}}});
 const cols=[{h:'Customer group',l:1,v:a=>a.g,f:a=>esc(a.g)},nCol('Net sales',a=>a.n),nCol('GP %',a=>a.n?(a.n-a.c)/a.n:NaN,pc),nCol('Rebate base',a=>a.base),nCol('Rebate',a=>a.reb),nCol('Progressive',a=>a.prog),nCol('Total rebate',a=>a.tot),nCol('% of base',a=>a.base?a.tot/a.base:NaN,pc),nCol('% of net sales',a=>a.n?a.tot/a.n:NaN,pc),nCol('GP % after rebate',a=>a.n?(a.n-a.c-a.tot)/a.n:NaN,pc),nCol(py+' total rebate',a=>a.ptot,x=>Number.isFinite(x)?fm(x):'–'),{h:'YoY %',v:a=>a.ptot>0?a.tot/a.ptot-1:NaN,f:a=>sgn(a.ptot>0?a.tot/a.ptot-1:NaN)}];
 const sel=a=>RB.pick===a.g,click=a=>{RB.pick=a.g;tbl('t_rb',cols,rows,{sort:6,click,sel,limit:200});det()};
 const det=()=>{const g=RB.pick;if(!g)return;byId('rb_dt').textContent=g;const yy=yrs.map(x=>{const a=per(x).get(g)||{base:0,reb:0,prog:0,n:0,c:0};return{x,...a,tot:a.reb+a.prog,_s:''}});
  SORT.t_rby={k:0,d:1,q:''};tbl('t_rby',[{h:'Year',l:1,v:r=>r.x,f:r=>r.x+(r.x==2026?' (Jan–Oct)':'')},nCol('Net sales',r=>r.n),nCol('Rebate base',r=>r.base),nCol('Total rebate',r=>r.tot),nCol('% of base',r=>r.base?r.tot/r.base:NaN,pc),nCol('% of net sales',r=>r.n?r.tot/r.n:NaN,pc)],yy,{search:false});
  const dm=new Map();for(const r of F.rebate)if(r[0]==y&&r[1]==g){const k=(r[3]||'(dept '+r[2]+')');const a=dm.get(k)||{k,base:0,reb:0,prog:0,_s:k};a.base+=r[4];a.reb+=r[5];a.prog+=r[6];dm.set(k,a)}
  SORT.t_rbd={k:3,d:-1,q:''};tbl('t_rbd',[{h:'Brand / customer / dept',l:1,v:a=>a.k,f:a=>esc(a.k)},nCol('Base',a=>a.base),nCol('Rebate',a=>a.reb),nCol('Progressive',a=>a.prog)],[...dm.values()],{limit:30,maxh:'360px'})};
 SORT.t_rb={k:6,d:-1,q:''};tbl('t_rb',cols,rows,{sort:6,click,sel,limit:200});det()}
// ---------- render ----------
function render(){const t=S.tab;byId('bar').style.display=SALES_TABS.has(t)?'flex':'none';
 document.querySelectorAll('main section').forEach(e=>e.classList.toggle('on',e.id=='s-'+t));
 ({overview:rOverview,brand:rBrand,item:rItem,cust:rCust,sman:()=>rSalesman('sman',-1),dts:()=>rSalesman('dts',D.dims.op.indexOf('DTS')),ret:rReturns,alert:rAlert,stock:rStock,stockpos:rStockPos,ar:rAR,ttd:rTTD,fleet:rFleet,budget:rBudget,oi:rOI,rebate:rRebate,supplier:rSupplier})[t]()}
function rSupplier(){const e=sec('supplier');if(!e.firstChild)e.innerHTML='<iframe src="/v2/supplier-payables" title="Supplier Payables" style="width:100%;height:calc(100vh - 150px);border:0"></iframe>'}
byId('main').innerHTML=['overview','brand','item','cust','sman','dts','ret','alert','stock','stockpos','ar','ttd','fleet','budget','oi','rebate','supplier'].map(i=>`<section id="s-${i}"></section>`).join('');
buildBar();buildNav();render();
return()=>{for(const id in CH)CH[id].destroy()};
}catch(e){document.getElementById('main').innerHTML='<div style="margin:20px;padding:14px;background:#fff7e6;border:1px solid #f1d49b;border-radius:8px">Could not draw the dashboard: '+e.message+'</div>';return()=>{}}
}
