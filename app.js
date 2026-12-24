'use strict';
const $=i=>document.getElementById(i),el=(t,c,s)=>{const e=document.createElement(t);if(c)e.className=c;if(s!=null)e.textContent=s;return e};
const KEY='middling-v1',BLANK=[{n:'',q:''},{n:'',q:''}];
const SIX=[['Home 1','Southampton'],['Home 2','Leeds'],['Home 3','Manchester'],['Home 4','Bristol'],['Home 5','Norwich'],['Home 6','Edinburgh']].map(([n,q])=>({n,q}));
let st={rows:BLANK.map(r=>({...r})),m:'avg'},places=[],map,pins,turn=0;

/* ---- geography ---- */
const R=3958.8,rad=Math.PI/180;
const vec=p=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)];
const back=v=>({lat:Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad,lon:Math.atan2(v[1],v[0])/rad});
const miles=(a,b)=>{const u=vec(a),v=vec(b);return 2*R*Math.asin(Math.min(1,Math.hypot(u[0]-v[0],u[1]-v[1],u[2]-v[2])/2))};
const mean=ps=>back(ps.map(vec).reduce((a,v)=>a.map((x,i)=>x+v[i]),[0,0,0]));
// Smallest circle holding every home: keep stepping towards whoever is furthest away.
const fairest=ps=>{const vs=ps.map(vec);let c=vec(mean(ps));for(let i=1;i<20000;i++){let f=vs[0],d=-1;for(const v of vs){const e=(v[0]-c[0])**2+(v[1]-c[1])**2+(v[2]-c[2])**2;if(e>d){d=e;f=v}}c=c.map((x,k)=>x+(f[k]-x)/(i+1))}return back(c)};
const nearest=(p,min,n,skip)=>places.filter(t=>t.pop>=min&&!t.part&&t!==skip).map(t=>({t,d:miles(p,t)})).sort((a,b)=>a.d-b.d).slice(0,n);

/* ---- turning what was typed into candidate places ---- */
const API='https://api.postcodes.io/';
const norm=s=>s.toLowerCase().replace(/[.'’]/g,'').replace(/[\s-]+/g,' ').replace(/^saint /,'st ').trim();
const ALIAS={hull:'kingston upon hull',londonderry:'derry',stoke:'stoke on trent'};
const NATIONS={England:'ENG',Scotland:'SCT',Wales:'WLS','Northern Ireland':'NIR'};
// Resolves to the result, or null when the service says there is no such place.
async function ask(path){
  const r=await fetch(API+path,{signal:AbortSignal.timeout(8000)});
  if(r.status===404||r.status===400)return null;
  if(!r.ok)throw Error('Lookup failed: '+r.status);
  return (await r.json()).result;
}
async function lookup(q){
  const pc=q.toUpperCase().replace(/\s/g,''),full=/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(pc);
  if(full||/^[A-Z]{1,2}\d[A-Z\d]?$/.test(pc)){
    const r=await ask((full?'postcodes/':'outcodes/')+pc);
    if(!r||r.latitude==null)return [];
    const area=[r.admin_district].flat().filter(Boolean)[0]||'';
    return [{code:full?r.postcode:r.outcode,name:area,lat:r.latitude,lon:r.longitude}];
  }
  let k=norm(q);k=ALIAS[k]||k;const score=p=>p.pop*(p.k===k?5:1);
  const local=places.filter(p=>p.k===k||p.k.startsWith(k+' ')).sort((a,b)=>score(b)-score(a)).slice(0,8);
  if(local[0]?.pop>=20000)return local;
  // Small or unknown: also ask for villages and towns that the built-in list lacks.
  let more=[];
  try{more=await ask('places?limit=50&q='+encodeURIComponent(q.trim()))||[]}catch(e){if(!local.length)throw e}
  for(const r of more){
    const p={name:r.name_1,nat:NATIONS[r.country],area:r.county_unitary||r.district_borough||'',pop:0,lat:r.latitude,lon:r.longitude,k:norm(r.name_1||'')};
    if(p.k===k&&p.lat!=null&&p.nat&&!local.some(o=>miles(o,p)<3))local.push(p);
  }
  return local.slice(0,12);
}
const found=new Map();
function find(q){const k=q.trim().toLowerCase();if(!k)return Promise.resolve([]);
  if(!found.has(k)){const p=lookup(q);found.set(k,p);p.catch(()=>found.delete(k))}return found.get(k)}
const NATION={ENG:'England',SCT:'Scotland',WLS:'Wales',NIR:'Northern Ireland'};
const describe=p=>{const b=p.pop<100000&&nearest(p,60000,1,p)[0];return `${p.name}, ${p.area||NATION[p.nat]}`+(b?` (near ${b.t.name})`:'')};

/* ---- form ---- */
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(st))}catch{}};
function drawRows(){
  $('rows').replaceChildren(...st.rows.map((r,i)=>{
    const d=el('div','row'),n=el('input'),q=el('input'),x=el('button','x','×'),s=el('select'),p=el('p');
    n.id='who'+i;n.value=r.n;n.placeholder='Who';n.setAttribute('aria-label','Who lives at home '+(i+1));
    q.id='place'+i;q.value=r.q;q.placeholder='Town or postcode';q.setAttribute('list','towns');q.setAttribute('aria-label','Town or postcode for home '+(i+1));
    x.type='button';x.id='del'+i;x.disabled=st.rows.length<3;x.setAttribute('aria-label','Remove home '+(i+1));
    s.id='alt'+i;s.setAttribute('aria-label','Which place did you mean?');
    n.oninput=()=>{r.n=n.value;update()};
    q.oninput=()=>{r.q=q.value;r.i=0;p.hidden=true;s.hidden=true;clearTimeout(q.t);q.t=setTimeout(()=>{hint();update()},450)};
    s.onchange=()=>{r.i=+s.value;update()};
    x.onclick=()=>{st.rows.splice(i,1);drawRows();update();$('add').focus()};
    const hint=async()=>{const typed=r.q;s.hidden=p.hidden=true;p.className='';let f;
      try{f=await find(typed)}catch{f=null}
      if(r.q!==typed)return;
      if(!f){p.hidden=false;p.className='bad';p.textContent='The place lookup is not responding. Check your connection and try again.';return}
      s.hidden=f.length<2;
      if(f.length>1){s.replaceChildren(...f.map((o,j)=>{const e=el('option','',describe(o));e.value=j;return e}));s.value=r.i||0}
      if(r.q.trim()&&!f.length){p.hidden=false;p.className='bad';p.textContent='Not found in the UK. Try a nearby town, or a postcode.'}
      if(f.length===1&&!f[0].code&&f[0].pop<60000){p.hidden=false;p.textContent=describe(f[0])}
      if(f[0]?.code){p.hidden=false;p.textContent=f[0].code+(f[0].name?', '+f[0].name:'')}};
    hint();d.append(n,q,x,s,p);return d}));
}
const setRows=a=>{st.rows=a.map(r=>({...r}));drawRows();update()};
$('form').onsubmit=e=>e.preventDefault();
$('add').onclick=()=>{st.rows.push({n:'',q:''});drawRows();update();$('place'+(st.rows.length-1)).focus()};
$('clear').onclick=()=>setRows(BLANK);$('ex6').onclick=()=>setRows(SIX);
for(const i of['avg','fair'])$(i).onchange=()=>{st.m=i;update()};

/* ---- map ---- */
const HOUSE='<svg viewBox="0 0 30 30"><path d="M15 2 1 14h4v14h20V14h4z" style="fill:var(--ink);stroke:var(--bg);stroke-width:1.5"/></svg>';
const PIN='<svg viewBox="0 0 50 62"><path d="M25 61C20 46 3 40 3 24a22 22 0 0 1 44 0c0 16-17 22-22 37z" style="fill:var(--pop);stroke:var(--bg);stroke-width:2"/><circle cx="25" cy="24" r="9" style="fill:var(--bg)"/></svg>';
function pin(p,text,mid){const d=el('div','pin'+(mid?' mid':''));d.innerHTML=mid?PIN:HOUSE;d.append(el('span','',text));
  L.marker([p.lat,p.lon],{icon:L.divIcon({html:d,iconSize:[0,0]}),interactive:false,keyboard:false,zIndexOffset:mid?1000:0}).addTo(pins)}
/* ---- result ---- */
async function update(){
  save();const mine=++turn,hits=await Promise.all(st.rows.map(r=>find(r.q).catch(()=>[])));
  if(mine!==turn)return; // something newer was typed while we waited
  const homes=st.rows.map((r,i)=>{const p=hits[i][r.i||0];return p&&{lat:p.lat,lon:p.lon,who:r.n.trim()||p.name||p.code,where:p.name||p.code}}).filter(Boolean);
  $('how').hidden=homes.length<3;$(st.m).checked=true;pins.clearLayers();
  const o=$('out');
  if(homes.length<2){homes.forEach(h=>pin(h,h.who));o.replaceChildren(el('p','','Enter at least two homes to see the middle.'));return}
  const mid=homes.length>2&&st.m==='fair'?fairest(homes):mean(homes);
  for(const h of homes)L.polyline([[h.lat,h.lon],[mid.lat,mid.lon]],{className:'way',weight:3,dashArray:'2 7'}).addTo(pins);
  homes.forEach(h=>pin(h,h.who));pin(mid,'The middle',1);
  map.fitBounds(L.latLngBounds([...homes,mid].map(p=>[p.lat,p.lon])),{paddingTopLeft:[40,75],paddingBottomRight:[110,40],maxZoom:13,animate:false});
  const near=nearest(mid,8000,4),ds=homes.map(h=>miles(h,mid)),top=Math.max(...ds,1),title=`The middle is near ${near[0].t.name}`;
  const a=el('a','','Open the middle in Google Maps');a.href=`https://www.google.com/maps/search/?api=1&query=${mid.lat.toFixed(4)},${mid.lon.toFixed(4)}`;a.target='_blank';a.rel='noopener';
  const copy=el('button','','Copy to share');copy.type='button';copy.id='copy';
  copy.onclick=async()=>{const t=title+'.\n'+homes.map((h,i)=>`${h.who} (${h.where}): about ${Math.round(ds[i])} miles`).join('\n')+'\n'+a.href;try{await navigator.clipboard.writeText(t);copy.textContent='Copied'}catch{copy.textContent='Copying was blocked'}};
  const ul=el('ul');near.forEach(n=>{const l=el('li');l.append(el('span','',n.t.name),el('span','',n.d<1?'under a mile':`${Math.round(n.d)} mile${Math.round(n.d)===1?'':'s'}`));ul.append(l)});
  const pa=el('p');pa.append(a);
  o.replaceChildren(el('h2','',title),pa,copy,el('h3','','How far each home is'),...homes.map((h,i)=>{const d=el('div','j'),b=el('i');b.style.width=ds[i]/top*100+'%';d.append(el('b','',h.who),el('span','',Math.round(ds[i])+' miles'),b);return d}),
    el('p','note','Straight-line miles. Driving will be further.'),el('h3','','Towns closest to the middle'),ul,el('p','note','Your entries are saved in this browser only. Postcodes and small places are looked up with postcodes.io. Town data from GeoNames.'));
}
async function start(){
  try{const s=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(s?.rows)&&s.rows.length>1)st={rows:s.rows.map(r=>({n:String(r.n||''),q:String(r.q||''),i:r.i|0})),m:s.m==='fair'?'fair':'avg'}}catch{}
  try{
    const r=await fetch('places.json');if(!r.ok)throw Error('places.json: '+r.status);const pl=await r.json();
    places=pl.map(([name,nat,pop,lat,lon,part])=>({name,nat,pop,lat,lon,part,k:norm(name)}));
    $('towns').replaceChildren(...[...new Set(places.filter(p=>p.pop>15000).map(p=>p.name))].map(n=>{const o=el('option');o.value=n;return o}));
    map=L.map('map',{minZoom:5,maxZoom:18,zoomSnap:.5,maxBounds:[[47,-16],[63,8]],zoomControl:false}).setView([54.6,-3],6);
    L.control.zoom({position:'topright'}).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
    pins=L.layerGroup().addTo(map);
    drawRows();update();const ro=new ResizeObserver(()=>map.invalidateSize());ro.observe($('map'));
  }catch(e){$('out').replaceChildren(el('p','','The map could not load. Refresh the page to try again.'));console.error(e)}
}
start();
