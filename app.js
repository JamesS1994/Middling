'use strict';
const $=i=>document.getElementById(i),el=(t,c,s)=>{const e=document.createElement(t);if(c)e.className=c;if(s!=null)e.textContent=s;return e};
const KEY='middling-v1',BLANK=[{n:'',q:''},{n:'',q:''}];
const SIX=[['Home 1','Southampton'],['Home 2','Leeds'],['Home 3','Manchester'],['Home 4','Bristol'],['Home 5','Norwich'],['Home 6','Edinburgh']].map(([n,q])=>({n,q}));
let st={rows:BLANK.map(r=>({...r})),m:'avg',by:'drive',ideas:[],extra:''},places=[],map,pins,turn=0;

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

/* ---- driving times, from the public OSRM server ---- */
const OSRM='https://router.project-osrm.org/table/v1/driving/';
const centre=(homes,m)=>homes.length>2&&m==='fair'?fairest(homes):mean(homes);
// Seconds from every home to every town: one row per home, null where there is no road route.
async function drives(homes,towns){
  const at=p=>p.lon.toFixed(3)+','+p.lat.toFixed(3),n=homes.length;
  const u=OSRM+[...homes,...towns].map(at).join(';')+`?sources=${homes.map((_,i)=>i).join(';')}&destinations=${towns.map((_,i)=>n+i).join(';')}`;
  const r=await fetch(u,{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error('Driving times failed: '+r.status);
  const j=await r.json();if(j.code!=='Ok')throw Error('Driving times failed: '+j.code);
  return j.durations;
}
// Towns within reach of a point, biggest first, spaced out so they cover the whole area.
function spread(p,reach,gap,max){
  const near=min=>places.filter(t=>t.pop>=min&&!t.part&&miles(p,t)<=reach);
  let from=near(5000);if(from.length<8)from=near(1000);
  const out=[];for(const t of from){if(out.length>=max)break;if(out.every(o=>miles(o,t)>=gap))out.push(t)}return out;
}
async function plan(homes,m){
  const fair=m==='fair'||homes.length===2,mid=centre(homes,m),reach=Math.max(40,.7*Math.max(...homes.map(h=>miles(h,mid))));
  const seen=new Map(),worst=o=>Math.max(...o.vals),sum=o=>o.vals.reduce((a,b)=>a+b,0);
  const rank=()=>[...seen.values()].sort((a,b)=>fair?worst(a)-worst(b)||sum(a)-sum(b):sum(a)-sum(b)||worst(a)-worst(b));
  const time=async towns=>{towns=towns.filter(t=>!seen.has(t));if(!towns.length)return;const d=await drives(homes,towns);
    towns.forEach((t,j)=>{const vals=d.map(r=>r[j]);if(vals.every(v=>v!=null))seen.set(t,{t,vals})})};
  const room=Math.max(10,90-homes.length);               // the server accepts 100 points at a time
  await time(spread(mid,reach,reach/7,Math.min(60,room))); // a wide look,
  if(!seen.size)return null;
  await time(nearest(rank()[0].t,5000,Math.min(40,room)).map(n=>n.t)); // then a closer one around the best town
  const cost=fair?worst:sum,all=rank(),options=[];
  for(const o of all){if(options.length===5||cost(o)>cost(all[0])*1.25+600)break;if(options.every(x=>miles(x.t,o.t)>=4))options.push(o)}
  return {options,cost,fmt:clock,by:fair?'longest drive':'total driving',head:'How long each drive is',foot:'Typical driving times without traffic, so allow extra on busy days.'};
}
// The same shape for straight lines, used when there are things to do but no driving times.
function lineTowns(homes,m){
  const mid=centre(homes,m),options=[];
  for(const {t} of nearest(mid,8000,60)){if(options.length===5)break;if(options.every(o=>miles(o.t,t)>=6))options.push({t,vals:homes.map(h=>miles(h,t))})}
  return {options,cost:o=>Math.max(...o.vals),fmt:miText,by:'furthest home',head:'How far each home is',foot:'Straight-line miles. Driving will be further.'};
}
const miText=d=>d<1?'under a mile':Math.round(d)===1?'1 mile':Math.round(d)+' miles';
const clock=s=>{let m=Math.round(s/60);if(m<1)return 'under a minute';if(m>10)m=Math.round(m/5)*5;const h=Math.floor(m/60);m%=60;return [h&&h+' hr',(m||!h)&&m+' min'].filter(Boolean).join(' ')};
const plans=new Map();
function byRoad(homes,m){const k=(homes.length>2?m:'')+homes.map(h=>h.lat+','+h.lon).join(';');
  if(!plans.has(k)){const p=plan(homes,m);plans.set(k,p);p.catch(()=>plans.delete(k))}return plans.get(k)}

/* ---- things to do, from OpenStreetMap through the Overpass service ---- */
// tags: any one of these sets has to match. A value is a pattern, or null for "has this tag".
const KINDS=[
  {id:'eat',chip:1,name:'Pubs and restaurants',words:/\b(pubs?|restaurants?|lunch|dinner|meals?|food|eat|eating|drinks?|beer|roast)\b/,km:5,tags:[{amenity:/^(pub|restaurant)$/}]},
  {id:'cafe',chip:1,name:'Cafés',words:/\b(caf[eé]s?|coffee|tea|tearooms?|cakes?|brunch)\b/,km:5,tags:[{amenity:/^cafe$/}]},
  {id:'history',chip:1,name:'Castles and history',words:/\b(castles?|histor\w*|stately|abbeys?|ruins?|heritage|national trust|manors?|palaces?)\b/,km:12,tags:[{historic:/^(castle|manor|fort|ruins|monastery|abbey|palace)$/}]},
  {id:'walk',chip:1,name:'Walks and gardens',words:/\b(walks?|walking|hik\w*|gardens?|parks?|nature|outdoors?|picnics?|woods?|countryside)\b/,km:10,tags:[{leisure:/^(nature_reserve|garden|park)$/}]},
  {id:'museum',chip:1,name:'Museums and galleries',words:/\b(museums?|galler\w*|art|exhibitions?)\b/,km:10,tags:[{tourism:/^(museum|gallery)$/}]},
  {id:'beach',chip:1,name:'Beaches',words:/\b(beach\w*|seaside|sea|sand|coast)\b/,km:20,tags:[{natural:/^beach$/}]},
  {id:'family',chip:1,name:'Family days out',words:/\b(famil\w*|kids?|child\w*|zoos?|animals?|theme parks?|aquariums?)\b/,km:15,tags:[{tourism:/^(zoo|theme_park|aquarium)$/},{leisure:/^(water_park|miniature_golf)$/}]},
  {id:'swim',chip:1,name:'Swimming',words:/\b(swim\w*|pools?)\b/,km:10,tags:[{leisure:/^(sports_centre|swimming_pool)$/,sport:/swimming/},{leisure:/^water_park$/}]},
  {id:'shop',chip:1,name:'Shopping',words:/\b(shop\w*|markets?|outlets?)\b/,km:8,tags:[{shop:/^(mall|department_store)$/},{amenity:/^marketplace$/}]},
  {id:'stay',chip:1,name:'Places to stay',words:/\b(stay\w*|hotels?|b&b|overnight|sleep|accommodation|hostels?)\b/,km:8,tags:[{tourism:/^(hotel|guest_house|hostel)$/}]},
  {id:'bowl',name:'Bowling',words:/\bbowling\b/,km:15,tags:[{leisure:/^bowling_alley$/}]},
  {id:'golf',name:'Golf',words:/\bgolf\w*\b/,km:12,tags:[{leisure:/^(golf_course|miniature_golf)$/}]},
  {id:'film',name:'Cinemas',words:/\b(cinemas?|films?|movies?)\b/,km:12,tags:[{amenity:/^cinema$/}]},
  {id:'show',name:'Theatres',words:/\b(theatres?|theaters?|shows?|plays?|panto\w*)\b/,km:12,tags:[{amenity:/^theatre$/}]},
  {id:'climb',name:'Climbing',words:/\bclimb\w*\b/,km:15,tags:[{sport:/climbing/}]},
  {id:'spa',name:'Spas',words:/\b(spas?|massages?|pamper\w*)\b/,km:12,tags:[{leisure:/^(spa|sauna)$/},{shop:/^massage$/}]},
];
// Ticked ideas, plus typed ones. A typed idea we have no kind for is searched for in place names.
function wanted(){
  const out=KINDS.filter(k=>st.ideas.includes(k.id));
  for(const part of st.extra.toLowerCase().split(/,|;|\band\b/)){
    const t=part.replace(/[^\p{L}\p{N}&' -]/gu,'').trim().slice(0,40);if(t.length<3)continue;
    const plain=t.normalize('NFD').replace(/\p{M}/gu,''),hit=KINDS.filter(k=>k.words.test(plain));
    if(hit.length)hit.forEach(k=>out.includes(k)||out.push(k));
    else if(!out.some(k=>k.id==='name:'+t))out.push({id:'name:'+t,name:`“${t}” in the name`,km:12,tags:['tourism','leisure','historic','amenity','shop'].map(key=>({name:new RegExp(t,'i'),[key]:null}))});
  }
  return out.slice(0,8);
}
const SERVERS=['https://overpass-api.de/api/interpreter','https://overpass.private.coffee/api/interpreter'];
async function askMap(towns,kinds){
  const filter=set=>Object.entries(set).map(([k,v])=>v?`["${k}"~"${v.source}"${v.flags.includes('i')?',i':''}]`:`["${k}"]`).join('');
  const q='[out:json][timeout:20];'+towns.flatMap(t=>kinds.map(k=>'('+k.tags.map(s=>`nwr${filter(s)}["name"]["access"!~"^(private|no)$"](around:${k.km*1000},${t.lat},${t.lon});`).join('')+');out center 120;')).join('');
  let err;
  for(const url of SERVERS)try{
    const r=await fetch(url,{method:'POST',body:new URLSearchParams({data:q}),signal:AbortSignal.timeout(25000)});
    if(!r.ok)throw Error('Place search failed: '+r.status);
    const j=await r.json();if(/error/i.test(j.remark||''))throw Error(j.remark);
    return j.elements;
  }catch(e){err=e}
  throw err;
}
const fits=(tags,k)=>k.tags.some(s=>Object.entries(s).every(([key,v])=>key in tags&&(!v||v.test(tags[key]))));
// For each town: every idea with its best few places. Well-known places first, then those with a website, then the closest.
async function search(towns,kinds){
  const seen=new Map();
  for(const e of await askMap(towns,kinds)){const g=e.center||e;if(e.tags?.name&&g.lat!=null)seen.set(e.type+e.id,{name:e.tags.name,tags:e.tags,lat:g.lat,lon:g.lon})}
  const all=[...seen.values()],worth=p=>(p.tags.wikidata||p.tags.wikipedia?2:0)+(p.tags.website||p.tags['contact:website']?1:0);
  return new Map(towns.map(t=>[t,kinds.map(k=>{const names=new Set();
    return {k,places:all.filter(p=>fits(p.tags,k)).map(p=>({...p,d:miles(t,p)})).filter(p=>p.d<=k.km*.6214)
      .sort((a,b)=>worth(b)-worth(a)||a.d-b.d).filter(p=>!names.has(p.name)&&names.add(p.name)).slice(0,4)}})]));
}
const searches=new Map();
function thingsToDo(towns,kinds){const key=towns.map(t=>t.name+t.lat).join()+'|'+kinds.map(k=>k.id).join();
  if(!searches.has(key)){const p=search(towns,kinds);searches.set(key,p);p.catch(()=>searches.delete(key))}return searches.get(key)}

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
for(const i of['drive','line'])$(i).onchange=()=>{st.by=i;update()};
let later;const soon=()=>{clearTimeout(later);later=setTimeout(update,700)}; // wait for a run of ticks or typing to finish
function drawIdeas(){
  $('chips').replaceChildren(...KINDS.filter(k=>k.chip).map(k=>{const b=el('button','chip',k.name);b.type='button';b.id='idea-'+k.id;b.setAttribute('aria-pressed',st.ideas.includes(k.id));
    b.onclick=()=>{const on=!st.ideas.includes(k.id);st.ideas=on?[...st.ideas,k.id]:st.ideas.filter(i=>i!==k.id);b.setAttribute('aria-pressed',on);soon()};return b}));
  $('extra').value=st.extra;$('extra').oninput=()=>{st.extra=$('extra').value;soon()};
}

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
  $('how').hidden=homes.length<3;$(st.m).checked=$(st.by).checked=true;$('avgText').textContent=st.by==='drive'?'Least driving overall':'Overall middle';pins.clearLayers();
  const o=$('out');
  if(homes.length<2){homes.forEach(h=>pin(h,h.who));o.replaceChildren(el('p','','Enter at least two homes to see the middle.'));return}
  const kinds=wanted();let plan,note='';
  if(st.by==='drive'){
    homes.forEach(h=>pin(h,h.who));o.replaceChildren(el('p','','Working out driving times…'));
    try{plan=await byRoad(homes,st.m);if(!plan)note='There is no road route between all of these homes, so this uses straight lines.'}
    catch(e){console.error(e);note='Driving times are not available right now, so this uses straight lines.'}
    if(mine!==turn)return;
  }
  if(!plan&&!kinds.length)return show(homes,byLine(homes,st.m),note);
  plan=plan||lineTowns(homes,st.m);
  if(!kinds.length)return pickTown(homes,plan,plan.options,0,note);
  pickTown(homes,plan,plan.options,0,note,{wait:1});
  let finds;
  try{finds=await thingsToDo(plan.options.map(x=>x.t),kinds)}catch(e){console.error(e)}
  if(mine!==turn)return;
  if(!finds)return pickTown(homes,plan,plan.options,0,note,{failed:1});
  // Towns that cover the most ideas come first. The sort keeps the fairest first among equals.
  const cover=x=>finds.get(x.t).filter(f=>f.places.length).length;
  pickTown(homes,plan,[...plan.options].sort((x,y)=>cover(y)-cover(x)),0,note,{finds,cover,count:kinds.length});
}
function pickTown(homes,plan,options,i,note,todo){
  const {t,vals}=options[i],others=options.map((x,j)=>({x,j})).filter(({j})=>j!==i);
  show(homes,{mid:t,label:t.name,title:`Meet in ${t.name}`,vals,fmt:plan.fmt,head:plan.head,foot:plan.foot,listHead:`Other good towns, by ${plan.by}`,
    list:others.map(({x,j})=>[x.t.name,(todo?.finds?`${todo.cover(x)} of ${todo.count} ideas, `:'')+plan.fmt(plan.cost(x)),()=>{pickTown(homes,plan,options,j,note,todo);$('out').querySelector('h2').focus()}])},note,todo&&{...todo,here:todo.finds?.get(t)});
}
function byLine(homes,m){
  const mid=centre(homes,m),near=nearest(mid,8000,4);
  return {mid,label:'The middle',title:`The middle is near ${near[0].t.name}`,vals:homes.map(h=>miles(h,mid)),fmt:miText,head:'How far each home is',
    foot:'Straight-line miles. Driving will be further.',listHead:'Towns closest to the middle',list:near.map(n=>[n.t.name,miText(n.d)])};
}
const retry=()=>{const b=el('button','again','Try again');b.type='button';b.onclick=update;return b};
const link=(text,q)=>{const a=el('a','',text);a.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(q);a.target='_blank';a.rel='noopener';return a};
function todoParts(todo,town){
  const h=el('h3','','Things to do near '+town.name);
  if(todo.wait)return [h,el('p','','Looking for places…')];
  if(todo.failed)return [h,el('p','warn','The place search is busy or unavailable right now.'),retry()];
  const parts=[h],spots=todo.here.flatMap(f=>f.places);
  if(spots.length){const z=el('button','','Zoom to these places');z.type='button';z.id='zoom';
    z.onclick=()=>{map.fitBounds(L.latLngBounds([town,...spots].map(p=>[p.lat,p.lon])),{padding:[40,40],maxZoom:15});$('map').scrollIntoView({block:'nearest'})};parts.push(z)}
  for(const {k,places} of todo.here){
    parts.push(el('h4','',k.name));
    if(!places.length){parts.push(el('p','note',`None found within ${Math.round(k.km*.6214)} miles.`));continue}
    const ul=el('ul');for(const p of places){const l=el('li');l.append(link(p.name,`${p.name}, ${p.tags['addr:city']||town.name}`),el('span','',miText(p.d)));ul.append(l)}parts.push(ul);
  }
  parts.push(el('p','note','Distances are from the town centre. Check opening times and reviews before you go.'));return parts;
}
function show(homes,{mid,label,title,vals,fmt,head,foot,listHead,list},note,todo){
  pins.clearLayers();
  for(const h of homes)L.polyline([[h.lat,h.lon],[mid.lat,mid.lon]],{className:'way',weight:3,dashArray:'2 7'}).addTo(pins);
  for(const p of (todo?.here||[]).flatMap(f=>f.places))L.circleMarker([p.lat,p.lon],{className:'spot',radius:7,weight:2}).bindTooltip(el('span','',p.name)).addTo(pins);
  homes.forEach(h=>pin(h,h.who));pin(mid,label,1);
  map.fitBounds(L.latLngBounds([...homes,mid].map(p=>[p.lat,p.lon])),{paddingTopLeft:[40,75],paddingBottomRight:[110,40],maxZoom:13,animate:false});
  const top=Math.max(...vals,1),a=link('Open in Google Maps',`${mid.lat.toFixed(4)},${mid.lon.toFixed(4)}`);
  const copy=el('button','','Copy to share');copy.type='button';copy.id='copy';
  copy.onclick=async()=>{const ideas=(todo?.here||[]).filter(f=>f.places.length).map(f=>`${f.k.name}: ${f.places.map(p=>p.name).join(', ')}`);
    const t=[title+'.',...homes.map((h,i)=>`${h.who} (${h.where}): about ${fmt(vals[i])}`),...ideas,a.href].join('\n');
    try{await navigator.clipboard.writeText(t);copy.textContent='Copied'}catch{copy.textContent='Copying was blocked'}};
  const pa=el('p'),h2=el('h2','',title);h2.tabIndex=-1;pa.append(a);const parts=[h2,pa,copy];
  if(note)parts.unshift(el('p','warn',note),retry());
  parts.push(el('h3','',head),...homes.map((h,i)=>{const d=el('div','j'),b=el('i');b.style.width=vals[i]/top*100+'%';d.append(el('b','',h.who),el('span','',fmt(vals[i])),b);return d}),el('p','note',foot));
  if(todo)parts.push(...todoParts(todo,mid));
  if(list.length){const ul=el('ul');for(const [n,v,go] of list){const l=el('li');if(go){const b=el('button','pick',n);b.type='button';b.onclick=go;l.append(b)}else l.append(el('span','',n));l.append(el('span','',v));ul.append(l)}parts.push(el('h3','',listHead),ul)}
  parts.push(el('p','note','Your entries are saved in this browser only. Postcodes and small places are looked up with postcodes.io, driving times come from OSRM, and things to do come from OpenStreetMap. The names of people are never sent. Town data from GeoNames.'));
  $('out').replaceChildren(...parts);
}
async function start(){
  try{const s=JSON.parse(localStorage.getItem(KEY));if(Array.isArray(s?.rows)&&s.rows.length>1)st={rows:s.rows.map(r=>({n:String(r.n||''),q:String(r.q||''),i:r.i|0})),m:s.m==='fair'?'fair':'avg',by:s.by==='line'?'line':'drive',ideas:Array.isArray(s.ideas)?s.ideas.filter(i=>KINDS.some(k=>k.id===i)):[],extra:String(s.extra||'')}}catch{}
  try{
    const r=await fetch('places.json');if(!r.ok)throw Error('places.json: '+r.status);const pl=await r.json();
    places=pl.map(([name,nat,pop,lat,lon,part])=>({name,nat,pop,lat,lon,part,k:norm(name)}));
    $('towns').replaceChildren(...[...new Set(places.filter(p=>p.pop>15000).map(p=>p.name))].map(n=>{const o=el('option');o.value=n;return o}));
    map=L.map('map',{minZoom:5,maxZoom:18,zoomSnap:.5,maxBounds:[[47,-16],[63,8]],zoomControl:false}).setView([54.6,-3],6);
    L.control.zoom({position:'topright'}).addTo(map);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
    pins=L.layerGroup().addTo(map);
    drawRows();drawIdeas();update();const ro=new ResizeObserver(()=>map.invalidateSize());ro.observe($('map'));
  }catch(e){$('out').replaceChildren(el('p','','The map could not load. Refresh the page to try again.'));console.error(e)}
}
start();
