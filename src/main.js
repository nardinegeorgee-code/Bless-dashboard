import { upload } from '@vercel/blob/client';
import { zipSync, unzipSync, strFromU8 } from 'fflate';
import './style.css';
import { avatarSVG, randomAvatar, cleanAvatar, OPTS, COLORS, PAL, CAST } from './avatar.js';
import { reviewPage, initReview } from './review.js';
import { kpiPage, initKpi } from './kpi.js';
import { payPage, initPay } from './pay.js';
import { cashPage, initCash } from './cashflow.js';
import { salariesPage, initSalaries } from './salaries.js';
import { tmEnter, shiftEnter, shiftBoot, initMonitor } from './monitor.js';
import { checkEnter, initCheck } from './check.js';
import { mkEnter, initMarketing, mkLeaveOk, mkClean } from './marketing.js';
import { wpEnter, initWeekplan } from './weekplan.js';
import { meetEnter, initMeeting, meetLeaveOk, meetClean } from './meeting.js';

const ROLES=[
  {key:'super_admin',label:'Super Admin',tok:'--role-sa'},
  {key:'graphic_designer',label:'Graphic Designer',tok:'--role-gd'},
  {key:'media_buyer',label:'Media Buyer',tok:'--role-mb'},
  {key:'content_creator',label:'Content Creator',tok:'--role-cc'},
  {key:'moderator',label:'Moderator',tok:'--role-mo'},
  {key:'pr',label:'PR',tok:'--role-pr'},
  {key:'ecommerce',label:'E-Commerce',tok:'--role-ec'},
  {key:'salesperson',label:'Salesperson',tok:'--role-sp'},
  {key:'ceo',label:'CEO',tok:'--role-ceo'},
  {key:'finance',label:'Finance',tok:'--role-fi'},
  {key:'warehouse',label:'Warehouse',tok:'--role-wh'},
  {key:'marketing_specialist',label:'Marketing Specialist',tok:'--role-ms'},
  {key:'district_manager',label:'District Manager',tok:'--role-dm'},
  {key:'telesales',label:'Telesales',tok:'--role-ts'},
];
const ROLE=Object.fromEntries(ROLES.map(r=>[r.key,r]));
const TYPES={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',txt:'text/plain',csv:'text/csv',md:'text/markdown',json:'application/json'};

const S={ov:{role:'',period:'all',open:'',q:'',f:'',who:'',d:'',sk:'',sd:'asc'},reads:new Set(),seenUnread:null,comments:[],revs:[],thr:{},draft:{},amend:null,amendFiles:[],shop:{month:'',metric:'revenue',best:'units',geo:'countries',data:null,loading:false,err:'',syncing:false,syncMsg:''},sel:new Set(),assets:true,lastJson:'',users:[],instructions:[],subs:[],usersReady:false,screen:null,me:null,route:'hub',param:null,
  sendRoles:new Set(),sendUsers:new Set(),fRole:'',fUser:'',fKind:'',pwOpen:null,picked:{}};

/* ---------- helpers ---------- */
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const isAdmin=()=>S.me&&S.me.role==='super_admin';
const isCeo=()=>S.me&&S.me.role==='ceo';
const GRANT=[['dash','Dashboards','Shopify, Odoo and Meta Ads together'],['shop','Shopify','Sales, funnel, products, customers'],['odoo','Odoo','Supply, sales, stock and finance'],['meta','Meta Ads','Facebook and Instagram ad results'],['act','Activity','Who used the hub and for how long'],['mkt','See the marketing plan','Read the yearly marketing plan: months, items, budget and results'],['mkt_edit','Edit the marketing plan','Fill in and change months, quarters, items and budget (customizing sections stays with the Super Admin)'],['monitor','Team Monitor','Live status, apps, websites and activity of the team; nudge and clock out'],['monitor_screens','See screenshots','Screenshots and instant snapshots in the Team Monitor (needs Team Monitor)'],['sheet','Edit courier sheet','Add, change and delete orders in the courier sheet (Shopify profit)']];
const myReports=()=>(S.me&&Array.isArray(S.me.reports)?S.me.reports:[]);
const odooAny=()=>myReports().some(k=>k==='odoo'||k.startsWith('odoo:'));
const canSee=k=>(k==='odoo'&&!isAdmin()&&!isCeo()&&odooAny())||isAdmin()||(isCeo()&&['dash','shop','odoo','meta'].includes(k))||(!isCeo()&&myReports().includes(k))||(isCeo()&&k==='act'&&myReports().includes('act'));
const hasGrants=()=>!isAdmin()&&!isCeo()&&(odooAny()||GRANT.some(g=>g[0]!=='sheet'&&myReports().includes(g[0])));
const canEditSheet=()=>isAdmin()||myReports().includes('sheet');
const roleChip=k=>{const r=ROLE[k]||{label:k,tok:'--muted'};return `<span class="chip" style="--rc:var(${r.tok})">${esc(r.label)}</span>`};
const fmtDate=ms=>{if(!ms)return'';const d=new Date(ms);return d.toLocaleDateString(undefined,{month:'short',day:'numeric'})+', '+d.toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit'})};
const fmtSize=b=>b<1024?b+' B':b<1048576?(b/1024).toFixed(0)+' KB':(b/1048576).toFixed(1)+' MB';
const userById=id=>S.users.find(u=>u.id===id);
let toastT;function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,3200)}

/* ---------- data ---------- */
async function api(method,url,body,ms){
  let r,ac=ms?new AbortController():null,tm=ac&&setTimeout(()=>ac.abort(),ms);
  try{r=await fetch(url,{method,headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined,credentials:'same-origin',signal:ac?ac.signal:undefined})}
  catch(e){throw new Error(e&&e.name==='AbortError'?'This is taking longer than '+Math.round(ms/1000)+' seconds.':'Cannot reach the server. Check your connection.')}
  finally{if(tm)clearTimeout(tm)}
  let j={};try{j=await r.json()}catch(e){}
  if(!r.ok){const err=new Error(j.error||'Something went wrong.');err.status=r.status;throw err}
  return j;
}
async function refresh(){
  const j=await api('GET','/api/data');
  const key=JSON.stringify(j);
  if(key===S.lastJson&&S.usersReady)return;
  S.lastJson=key;
  if(j.setup){S.users=[];S.me=null;S.instructions=[];S.subs=[];S.usersReady=true;S.mode='setup';return onData()}
  if(!j.me){S.me=null;S.users=[];S.mode='login';S.usersReady=true;return onData()}
  S.mode='app';
  S.users=j.users;S.qtc=j.qtc||{};S.sync=j.sync||S.sync||null;S.instructions=j.instructions;S.subs=j.submissions;S.speeds=j.speeds||[];S.comments=j.comments||[];S.revs=j.revisions||[];S.reads=new Set(j.reads||[]);S.usersReady=true;
  const roleChanged=!S.me||S.me.role!==j.me.role||S.me.id!==j.me.id;
  const wasNull=!S.me;S.me=j.me;
  if(wasNull||roleChanged){if(roleChanged&&!wasNull){S.route='hub';S.param=null}showApp()}
  else if(S.screen==='app')update();
}
async function sync(){try{await refresh()}catch(e){if(S.screen==='boot')fatal(e.message)}}
async function boot(){
  S.screen='boot';
  await sync();
  setInterval(()=>{if(!document.hidden&&S.screen!=='boot')sync()},8000);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&S.act.open){S.act.open='';renderAct()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
}
function fatal(msg){S.screen='fatal';$('#app').innerHTML=`<div class="loading"><div style="display:grid;gap:8px;max-width:420px"><h2>Team hub unavailable</h2><p>${esc(msg)}</p></div></div>`}

function onData(){
  if(S.mode==='setup'){if(S.screen!=='setup')showSetup();return}
  if(S.mode==='login'){
    if(S.screen==='app'){toast('You were signed out. Sign in again.')}
    if(S.screen!=='login')showLogin();
    return;
  }
}
async function logout(msg){try{await api('POST','/api/auth?action=logout')}catch(e){}S.lastJson='';S.me=null;S.shop.data=null;S.meta.data=null;S.meta.cache={};S.speeds=[];S.sel.clear();renderSelBar();S.mode='login';showLogin();if(msg)toast(msg)}

/* ---------- auth screens ---------- */
const brandHTML=`<div class="brand"><img class="logo" src="/bless-logo.png" alt="Bless" width="116" height="44"><small>Team Hub</small></div>`;
// Sign-in and first-setup screens: butterfly from the logo as the emblem and drifting background, show/hide password
const IC_USER='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>';
const IC_LOCK='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>';
const IC_EYE='<svg class="eye-on" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.600-7 10-7 10 7 10 7-3.600 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg><svg class="eye-off" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18M10.600 6.100A9.800 9.800 0 0 1 12 6c6.400 0 10 6 10 6a17 17 0 0 1-3.300 3.900M6.600 6.600C3.700 8.400 2 12 2 12s3.600 7 10 7a9.600 9.600 0 0 0 4.400-1.100"/><path d="M9.900 9.900a3 3 0 0 0 4.200 4.200"/></svg>';
function authField(id,label,type,ac,extra=''){
  const pw=type==='password';
  return `<div class="field au-f"><label for="${id}">${label}</label><div class="au-in">${pw?IC_LOCK:IC_USER}<input class="input${pw?' au-pw':''}" id="${id}" type="${type}" autocomplete="${ac}" spellcheck="false" autocapitalize="off" ${extra} required>${pw?`<span class="au-mask" data-mask="${id}" aria-hidden="true"></span><button type="button" class="au-eye" data-act="pw-toggle" data-for="${id}" aria-label="Show password" aria-pressed="false" title="Show password">${IC_EYE}</button>`:''}</div>${pw?`<small class="au-caps" data-caps="${id}">Caps Lock is on</small>`:''}</div>`;
}
// password characters are drawn as little Bless butterflies instead of dots
function pwMask(inp){
  const m=document.querySelector(`[data-mask="${inp.id}"]`);if(!m)return;
  const n=inp.value.length,have=m.querySelectorAll('i').length;
  if(n<have){m.querySelectorAll('i').forEach((el,k)=>{if(k>=n)el.remove()})}
  else for(let k=have;k<n;k++){const el=document.createElement('i');m.insertBefore(el,m.querySelector('b'))}
  if(!m.querySelector('b'))m.appendChild(document.createElement('b'));
  m.classList.toggle('empty',!n);
}
function authShell(form,title,sub,body,btn){
  const flies=[1,2,3,4,5,6,7,8].map(i=>`<i class="au-fly f${i}"></i>`).join('');
  const cast=CAST.map((c,i)=>`<div class="au-char${i?'':' on'}">${avatarSVG(c,{cls:'au-csvg'})}</div>`).join('');
  return `<div class="auth au"><div class="au-sky" aria-hidden="true"><i class="au-glow g1"></i><i class="au-glow g2"></i><i class="au-glow g3"></i><div class="au-ghost">${avatarSVG(CAST[0],{cls:'au-csvg'})}</div>${flies}</div>
  <div class="au-panel">
  <form class="auth-card au-card" data-form="${form}" novalidate>
    <div class="au-logo"><i class="au-bf"></i><span><b>BLESS</b><small>Team Hub</small></span></div>
    <div class="au-title"><h1>${title}</h1><p class="muted">${sub}</p></div>
    ${body}
    <div class="err" id="${form==='login'?'li':'su'}-err" role="alert"></div>
    <button class="btn primary au-go" type="submit"><span>${btn}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
    <p class="au-foot">New to the team? Ask your Super Admin for an account. After signing in you will make your own avatar.</p>
  </form>
  <div class="au-stage" aria-hidden="true"><div class="au-halo"></div>${cast}<i class="au-sf s1"></i><i class="au-sf s2"></i><i class="au-sf s3"></i><i class="au-sf s4"></i><i class="au-sf s5"></i><div class="au-cap">Everyone on the team has their own avatar</div></div>
  </div></div>`;
}
let castTimer=null;
function castCycle(){
  clearInterval(castTimer);
  castTimer=setInterval(()=>{
    const cs=[...document.querySelectorAll('.au-char')];if(!cs.length){clearInterval(castTimer);return}
    const i=cs.findIndex(c=>c.classList.contains('on')),n=(i+1)%cs.length;
    cs[i].classList.remove('on');cs[n].classList.add('on');
    const gh=document.querySelector('.au-ghost');if(gh)gh.innerHTML=avatarSVG(CAST[n],{cls:'au-csvg'});
  },3800);
}
function authWire(){
  document.querySelectorAll('#app .au input[type=password]').forEach(inp=>{
    const cap=$(`[data-caps="${inp.id}"]`);
    const chk=e=>{if(cap&&e.getModifierState)cap.classList.toggle('on',e.getModifierState('CapsLock'))};
    inp.addEventListener('keydown',chk);inp.addEventListener('keyup',chk);inp.addEventListener('blur',()=>cap&&cap.classList.remove('on'));
    inp.addEventListener('input',()=>pwMask(inp));pwMask(inp);
    // browsers may autofill after render
    setTimeout(()=>pwMask(inp),600);
  });
  castCycle();
}
function togglePw(b){
  const inp=document.getElementById(b.dataset.for);if(!inp)return;
  const show=inp.type==='password';inp.type=show?'text':'password';
  b.setAttribute('aria-pressed',show);b.classList.toggle('on',show);inp.closest('.au-in').classList.toggle('shown',show);pwMask(inp);
  const t=show?'Hide password':'Show password';b.setAttribute('aria-label',t);b.title=t;
  const n=inp.value.length;inp.focus();try{inp.setSelectionRange(n,n)}catch(e){}
}
// ---------- Avatar maker: everyone builds their own character the first time they sign in ----------
const AV_TABS=[
  ['body','Body',[['g','Gender'],['skin','Skin tone','c'],['face','Face shape','head']]],
  ['eyes','Eyes',[['eyes','Eyes','eyes'],['eyeC','Eye colour','c'],['brows','Eyebrows','eyes'],['makeup','Eye makeup','eyes'],['makeC','Eyeshadow colour','c']]],
  ['face','Nose, mouth & skin',[['nose','Nose','face'],['mouth','Mouth','mouth'],['lips','Lip colour','c'],['cheeks','Cheeks','face'],['marks','Face details','face']]],
  ['hair','Hair',[['hair','Hairstyle','head'],['hairC','Hair colour','c']]],
  ['facial','Moustache & beard',[['stache','Moustache','lower'],['beard','Beard','lower']]],
  ['outfit','Outfit',[['outfit','Outfit','body'],['outC','Outfit colour','c']]],
  ['extras','Extras',[['head','Head cover','head'],['headC','Head cover colour','c'],['glasses','Glasses','face'],['ears','Earrings','head'],['bg','Background','full']]],
];
function avGender(g){
  const c=S.av.cfg;
  if(g==='f'){c.stache='none';c.beard='none';if(['short','side','quiff','buzz','bald'].includes(c.hair))c.hair='long'}
  else{c.lips='';c.ears='none';c.makeup='none';if(c.head==='hijab')c.head='none';if(['long','wavy','bob','bun','pony','pixie'].includes(c.hair))c.hair='short';if(c.outfit==='top')c.outfit='tee'}
}
function showAvatarMaker(first){
  S.screen='avatar';
  const cfg=S.me&&S.me.avatar?cleanAvatar(S.me.avatar):randomAvatar();
  S.av={cfg:{...cfg},tab:'body',first:!!first,hist:[],last:JSON.stringify(cfg)};
  const flies=[1,2,3,4,5,6].map(i=>`<i class="au-fly f${i}"></i>`).join('');
  $('#app').innerHTML=`<div class="au avm"><div class="au-sky" aria-hidden="true"><i class="au-glow g1"></i><i class="au-glow g2"></i><i class="au-glow g3"></i>${flies}</div>
    <div class="avm-wrap">
      <header class="avm-head"><div class="au-logo"><i class="au-bf"></i><span><b>BLESS</b><small>Team Hub</small></span></div>
        <div><h1>${first?'Create your avatar':'Edit your avatar'}</h1><p class="muted">${first?'Everyone on the team has one. Make it look like you: it shows next to your name across the hub.':'Change anything you like, then save.'}</p></div></header>
      <div class="avm-grid">
        <section class="avm-prev"><div class="avm-big" id="av-big"></div><div class="avm-who"><b>${esc(S.me.username)}</b>${roleChip(S.me.role)}</div>
          <div class="avm-pbtns"><button type="button" class="btn" data-act="av-rand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.3" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.3" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.3" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.3" fill="currentColor"/></svg>Surprise me</button><button type="button" class="btn" data-act="av-undo" id="av-undo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>Undo</button></div>
        </section>
        <section class="avm-panel"><nav class="avm-tabs" id="av-tabs" role="tablist"></nav><div class="avm-opts" id="av-opts"></div>
          <div class="avm-foot"><div class="err" id="av-err"></div>${first?'':'<button type="button" class="btn ghost" data-act="av-cancel">Cancel</button>'}<button type="button" class="btn primary au-go" data-act="av-save"><span>${first?'Save my avatar and continue':'Save changes'}</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
        </section>
      </div>
    </div></div>`;
  renderAv(true);
}
function renderAv(noHist){
  const A=S.av;if(!A)return;
  const key=JSON.stringify(A.cfg);
  if(!noHist&&key!==A.last){A.hist.push(JSON.parse(A.last));if(A.hist.length>40)A.hist.shift()}
  A.last=key;
  $('#av-big').innerHTML=avatarSVG(A.cfg,{title:'Your avatar'});
  const u=$('#av-undo');if(u)u.disabled=!A.hist.length;
  $('#av-tabs').innerHTML=AV_TABS.map(([k,l])=>`<button type="button" role="tab" class="avm-tab${A.tab===k?' on':''}" aria-selected="${A.tab===k}" data-act="av-tab" data-t="${k}">${l}</button>`).join('');
  const tab=AV_TABS.find(t=>t[0]===A.tab)||AV_TABS[0];
  const c=A.cfg;
  $('#av-opts').innerHTML=tab[2].map(([k,label,view])=>{
    if(view==='c'){
      const list=COLORS[k];
      return `<div class="avm-grp"><h4>${label}</h4><div class="avm-sw">${list.map(v=>`<button type="button" class="avm-c${c[k]===v?' on':''}${v?'':' none'}" style="--c:${v||'transparent'}" data-act="av-set" data-k="${k}" data-v="${v}" title="${v?v:'None'}" aria-label="${label} ${v||'none'}" aria-pressed="${c[k]===v}"></button>`).join('')}</div></div>`;
    }
    if(k==='g')return `<div class="avm-grp"><h4>${label}</h4><div class="avm-seg">${OPTS.g.map(([v,l])=>`<button type="button" class="${c.g===v?'on':''}" data-act="av-set" data-k="g" data-v="${v}" aria-pressed="${c.g===v}">${avatarSVG({...c,g:v,bg:'none'},{view:'head',cls:'avm-gico'})}${l}</button>`).join('')}</div></div>`;
    return `<div class="avm-grp"><h4>${label}</h4><div class="avm-tiles">${OPTS[k].map(([v,l])=>{
      const prev={...c,[k]:v};if(k!=='bg')prev.bg='none';
      if(k==='hair'&&c.head!=='none')prev.head='none';
      return `<button type="button" class="avm-t${c[k]===v?' on':''}" data-act="av-set" data-k="${k}" data-v="${v}" aria-pressed="${c[k]===v}"><span class="avm-ti">${avatarSVG(prev,{view})}</span><span class="avm-tl">${l}</span></button>`}).join('')}</div>${k==='hair'&&c.head!=='none'?'<p class="avm-note">Your head cover hides most of the hair. Set Head cover to None in Extras to see it.</p>':''}</div>`;
  }).join('');
}
async function saveAvatar(b){
  const A=S.av;if(!A)return;const err=$('#av-err');err.textContent='';
  b.disabled=true;b.classList.add('busy');
  try{
    const j=await api('POST','/api/auth?action=avatar',{avatar:cleanAvatar(A.cfg)});
    S.me={...S.me,avatar:j.avatar};const u=S.users.find(x=>x.id===S.me.id);if(u)u.avatar=j.avatar;
    const first=A.first;S.av=null;S.lastJson='';showApp();toast(first?'Lovely! Your avatar is saved.':'Avatar updated.');
  }catch(x){err.textContent=x.message;b.disabled=false;b.classList.remove('busy')}
}
function showSetup(){
  S.screen='setup';
  $('#app').innerHTML=authShell('setup','Create the Super Admin','No accounts exist yet. This first account controls the hub: it sends instructions, sees every upload and manages users.',
    authField('su-u','Username','text','username')+authField('su-p','Password','password','new-password','minlength="4"')+authField('su-p2','Confirm password','password','new-password'),
    'Create account and sign in');
  authWire();setTimeout(()=>$('#su-u')?.focus(),0);
}
function showLogin(){try{const k=document.getElementById('kat');if(k)k.innerHTML='';S.kat.key=''}catch(e){}
  S.screen='login';
  $('#app').innerHTML=authShell('login','Welcome back','Sign in with the username and password your Super Admin gave you.',
    authField('li-u','Username','text','username')+authField('li-p','Password','password','current-password'),
    'Sign in');
  authWire();setTimeout(()=>$('#li-u')?.focus(),0);
}
const validName=u=>u.length>=2&&u.length<=40;

/* ---------- app shell ---------- */
const NAV_ICON={meet:'<rect x="4" y="4" width="16" height="17" rx="2"/><path d="M9 2.500v3M15 2.500v3M7.500 11l1.300 1.300L11 10M13.500 11.500H17M7.500 16l1.300 1.300L11 15M13.500 16.500H17"/>',odcheck:'<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',wplan:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h3M7 17h6"/>',mkt:'<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15 9a3 3 0 0 1 0 6M18 6.500a7 7 0 0 1 0 11"/>',monitor:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="m7 12 3-3 2 2 4-4"/>',shift:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',map:'<path d="M9 4 3 6.500v13.500l6-2.500 6 2.500 6-2.500V4l-6 2.500L9 4Z"/><path d="M9 4v13.500M15 6.500V20"/>',stock:'<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>',quotes:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h4"/>',invoices:'<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',warehouse:'<path d="M3 9l9-6 9 6v12H3z"/><path d="M7 21v-8h10v8M7 17h10"/>',
  hub:'<path d="M4 11.5 12 5l8 6.5"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/>',
  dash:'<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  home:'<rect x="4" y="4" width="7" height="7" rx="1.500"/><rect x="13" y="4" width="7" height="7" rx="1.500"/><rect x="4" y="13" width="7" height="7" rx="1.500"/><rect x="13" y="13" width="7" height="7" rx="1.500"/>',
  send:'<path d="M21 4 3 10.5l7 3 3 7L21 4Z"/><path d="m10 13.5 5-5"/>',
  content:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z"/><path d="M3 11h18"/>',
  eval:'<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9 6.8 19.6l1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/>',
  shop:'<path d="M5 8h14l-1.1 12H6.1L5 8Z"/><path d="M9 8V6.5a3 3 0 0 1 6 0V8"/><path d="M9.5 12.5c.6 1 1.4 1.5 2.5 1.5s1.9-.5 2.5-1.5"/>',
  odoo:'<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 3.5v5.5M12 15v5.5M3.5 12H9M15 12h5.5"/>',
  meta:'<path d="M4 14V10l11-5v14L4 14Z"/><path d="M7 14.5 8.2 19h2.6L9.6 15"/><path d="M18.5 9.5a3.5 3.5 0 0 1 0 5"/>',
  team:'<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5"/><path d="M16 6a3 3 0 0 1 0 5.5M18.5 14.3c1.7.7 2.5 2.200 2.5 4.700"/>',
  notes:'<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.500a2.200 2.200 0 0 0 4 0"/>',
  users:'<circle cx="12" cy="8" r="3.500"/><path d="M5 20c0-3.500 3-6 7-6s7 2.500 7 6"/>',
  act:'<path d="M3 12h3.500l2-6 4 12 2.500-8 1.500 2H21"/>',
  uploads:'<path d="M12 16V5M7.500 9.500 12 5l4.500 4.500"/><path d="M5 15v3.500a1.500 1.500 0 0 0 1.500 1.500h11a1.500 1.500 0 0 0 1.500-1.500V15"/>',
  catalog:'<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.500A1.500 1.500 0 0 0 5 19.500v-14Z"/><path d="M5 19.500A1.500 1.500 0 0 0 6.500 21H19"/><path d="M9 8.500h6M9 12h4"/>',
  game:'<path d="M7 8h10a4 4 0 0 1 4 4v1.500a3 3 0 0 1-5.200 2L14.500 14h-5L8.200 15.500A3 3 0 0 1 3 13.500V12a4 4 0 0 1 4-4Z"/><path d="M8 10.500v3M6.500 12h3"/><circle cx="15.500" cy="11" r=".6"/><circle cx="17.500" cy="12.800" r=".6"/>',
  ins:'<rect x="6" y="4.500" width="12" height="16" rx="2"/><path d="M9.500 4.500h5v2.500h-5zM9 11h6M9 14.500h6M9 18h3.500"/>'
};
const navIco=k=>`<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NAV_ICON[k]||NAV_ICON.home}</svg>`;
const DASH_TABS=[['dash','All together'],['shop','Shopify'],['odoo','Odoo'],['meta','Meta Ads']];
const dashSys=()=>!!S.inDash&&['shop','odoo','meta'].includes(S.route);
function dashTabs(){const cur=S.route;return `<div class="dtbar"><div class="dtabs" role="tablist" aria-label="Dashboards sections">${DASH_TABS.map(([k,l])=>`<button class="dtab${cur===k?' on':''}" role="tab" aria-selected="${cur===k}" data-act="dtab" data-t="${k}">${l}</button>`).join('')}</div><button class="btn sm ghost" data-act="go" data-route="hub">← All reports</button></div>`}
const SIDE_MIN_KEY='hub_side_min';
const THEME_KEY='bless-theme';
function theme(){try{return localStorage.getItem(THEME_KEY)==='dark'?'dark':'light'}catch(e){return document.documentElement.dataset.theme==='dark'?'dark':'light'}}
function applyTheme(){const t=theme();document.documentElement.dataset.theme=t;const m=document.querySelector('meta[name="theme-color"]');if(m)m.content=t==='light'?'#FBF3F1':'#170C17'}
function toggleTheme(){const n=theme()==='light'?'dark':'light';try{localStorage.setItem(THEME_KEY,n)}catch(e){document.documentElement.dataset.theme=n}applyTheme();try{renderNav()}catch(e){}}
applyTheme();
function sideMin(){try{return localStorage.getItem(SIDE_MIN_KEY)==='1'}catch(e){return false}}
function applySideMin(){document.body.classList.toggle('side-min',sideMin())}
function toggleSide(){try{localStorage.setItem(SIDE_MIN_KEY,sideMin()?'0':'1')}catch(e){document.body.classList.toggle('side-min')}applySideMin()}
function navItems(){
  const nu=unreadNotes().length;
  if(isAdmin())return [['hub','Home'],['dash','Dashboards'],['monitor','Team Monitor'],['home','Team overview'],['send','Send instruction'],['content','All content'],['catalog','Catalogue'],['meet','Weekly meeting'],['mkt','Marketing plan'],['wplan','Weekly plans'],['odcheck','Numbers check'],...qtNav(),['eval','Evaluation'],['team','Team by role'],['notes','Notifications',nu],['act','Activity'],['users','Users'],['priv','User privileges'],['map','Live map'],['game','Bless Game']];
  if(isCeo())return [['hub','Home'],['dash','Dashboards'],['meet','Weekly meeting'],['mkt','Marketing plan'],['wplan','Weekly plans'],['map','Live map'],...(myReports().includes('monitor')?[['monitor','Team Monitor']]:[]),...qtNav(),['catalog','Catalogue'],['game','Bless Game'],...(myReports().includes('act')?[['act','Activity']]:[])];
  const pending=myInstructions().filter(i=>!responded(i.id)).length;
  const base=[['home','Instructions',pending],...(['salesperson','district_manager'].includes(S.me&&S.me.role)?[['wplan','Weekly plan']]:[]),['shift','My shift'],['meet','Weekly meeting'],...(myReports().some(r=>r==='mkt'||r==='mkt_edit')?[['mkt','Marketing plan']]:[]),...(myReports().includes('monitor')?[['monitor','Team Monitor']]:[]),...qtNav(),['uploads','My uploads'],['catalog','Catalogue'],['game','Bless Game'],['notes','Notifications',nu],['team','Team by role']];
  return hasGrants()?[...base,['hub','Reports'],...GRANT.filter(g=>['dash','act'].includes(g[0])&&myReports().includes(g[0])).map(g=>[g[0],g[1]])]:base;
}
function showApp(){
  if(S.me&&!S.me.avatar){showAvatarMaker(true);return}
  setTimeout(trkBoot,800);
  if(!isAdmin()&&!isCeo())setTimeout(shiftBoot,1200);
  S.screen='app';applySideMin();
  $('#app').innerHTML=`<div class="shell"><aside class="side">${brandHTML}<nav class="nav" id="nav" aria-label="Pages"></nav>
    <div class="me"><div class="who"><button type="button" class="me-av" data-act="avatar-edit" title="Edit my avatar" aria-label="Edit my avatar">${avatarSVG(S.me.avatar)}</button><span class="me-nm"><b>${esc(S.me.username)}</b>${roleChip(S.me.role)}</span></div><button class="btn sm so" data-act="logout" title="Sign out"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/></svg><span class="nl">Sign out</span></button></div>${syncBtn()}${pwaBtn()}<button class="sidetog" data-act="theme-toggle" title="Switch between dark and light" aria-label="Switch theme"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.800A9 9 0 1 1 11.200 3a7 7 0 0 0 9.800 9.800z"/></svg><span class="nl">${theme()==='light'?'Dark mode':'Light mode'}</span></button><button class="sidetog" data-act="side-toggle" title="Make the menu smaller or larger" aria-label="Toggle menu size"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m14.500 7-5 5 5 5"/></svg><span class="nl">Make smaller</span></button></aside>
    <main class="main"><div class="wrap" id="view"></div></main></div><header class="abar" id="abar"></header><nav class="tabbar" id="tabbar" aria-label="Main"></nav><div class="sheet" id="sheet" hidden></div>`;
  mount();
}
function renderNav(){
  document.body.classList.toggle('on-hub',S.route==='hub');
  try{if(!document.querySelector('#kat .kat-fab'))katRender()}catch(e){}
  try{appChrome()}catch(e){}
  $('#nav').innerHTML=navItems().map(([k,l,c])=>`<button data-act="go" data-route="${k}" title="${esc(l)}" ${navOn(k)?'aria-current="page"':''}>${navIco(k==='home'&&!isAdmin()?'ins':k)}<span class="nl">${l}</span>${c?`<span class="count">${c}</span>`:''}</button>`).join('');
}
function go(route,param,inDash){if(route!==S.route||param!==S.param){if(!mkLeaveOk()||!meetLeaveOk())return;mkClean();meetClean()}S.route=route;S.param=param||null;S.inDash=!!inDash;sheetClose();mount();window.scrollTo(0,0);pageIn();try{history.replaceState(null,'','#'+(route==='ins'?'ins-'+param:(route==='quote'||route==='invoice')&&param?route+'-'+param:route))}catch(e){}}

/* ---------- derived ---------- */
function myInstructions(){return S.instructions.filter(i=>(i.roles||[]).includes(S.me.role)||(i.userIds||[]).includes(S.me.id))}
function responded(insId,uid){uid=uid||S.me.id;return S.subs.some(s=>s.instructionId===insId&&s.userId===uid)}
function recipients(ins){return S.users.filter(u=>u.role!=='super_admin'&&((ins.roles||[]).includes(u.role)||(ins.userIds||[]).includes(u.id)))}
function targetChips(ins){
  const r=(ins.roles||[]).map(roleChip);
  const u=(ins.userIds||[]).map(id=>{const x=userById(id);return `<span class="mono">${esc(x?x.username:'removed')}</span>`});
  return [...r,...u].join(' ');
}

/* ---------- views: mount builds static parts (forms), update fills live parts ---------- */
function mount(){
  const v=$('#view');const r=S.route;
  if(qtRoutes.includes(S.route)&&!qtAllowed(S.route)){S.route=isAdmin()||isCeo()?'hub':'home';S.param=null}
  if(S.route==='stock'&&!stSee()){S.route=isAdmin()||isCeo()?'hub':'home'}
  if(S.route==='map'&&!isAdmin()&&!isCeo())S.route='home';
  if(S.route==='mkt'&&!isAdmin()&&!isCeo()&&!myReports().some(r=>r==='mkt'||r==='mkt_edit'))S.route='home';
  if(S.route==='monitor'&&!isAdmin()&&!myReports().includes('monitor'))S.route=isCeo()?'hub':'home';
  if(S.route==='shift'&&(isAdmin()||isCeo()))S.route='hub';
  if(S.route==='odcheck'&&!isAdmin())S.route=isCeo()?'hub':'home';
  if(S.route==='wplan'&&!isAdmin()&&!isCeo()&&!['salesperson','district_manager'].includes(S.me&&S.me.role))S.route='home';
  if(isCeo()){if(!['hub','dash','shop','odoo','meta','catalog','game','stock','map','monitor','mkt','meet','wplan',...qtRoutes].includes(S.route)&&!(S.route==='act'&&canSee('act')))S.route='hub'}
  else if(!isAdmin()&&['hub','dash','send','content','users','priv','shop','eval','odoo','meta','act'].includes(r)){if(!(r==='hub'?hasGrants():canSee(r)))S.route='home'}
  if(S.route==='hub')v.innerHTML=`<div id="live"></div>`;
  else if(S.route==='dash'){v.innerHTML=`<div id="live"></div>`;if(!S.dash.d.shop&&!S.dash.busy)loadDash(false,true)}
  else if(S.route==='home')v.innerHTML=isAdmin()?`<div id="live"></div>`
    :`<div class="head"><div><h1>Instructions</h1><p>Briefs from your Super Admin. Open one to send back your files.</p></div><button class="btn" data-act="go" data-route="uploads">Upload without an instruction</button></div><div id="live"></div>`;
  else if(S.route==='ins')v.innerHTML=`<button class="btn ghost back" data-act="go" data-route="${isAdmin()?'send':'home'}">← Back</button><div id="live"></div>${isAdmin()?'':`<div class="panel"><div><h2>Respond</h2><p class="muted">Attach your files and add a note if needed.</p></div>${uploadForm('resp')}</div>`}<div id="live2"></div>`;
  else if(S.route==='uploads')v.innerHTML=`<div class="head"><div><h1>My uploads</h1><p>Everything you have sent. Add files here even when there is no instruction.</p></div></div><div class="panel"><h2>Upload files</h2>${uploadForm('free')}</div><div id="live"></div>`;
  else if(S.route==='catalog'){S.cat.shown='';if(!S.param)S.cat.edit=null;v.innerHTML=(S.param||S.cat.edit?'':`<div class="head"><div><h1>Catalogue</h1><p>Every product with its picture, code, barcode, how to use it and its design files.</p></div></div>`)+`<div id="live"></div>`}
  else if(S.route==='notes')v.innerHTML=`<div class="head"><div><h1>Notifications</h1><p>Comments on tasks. Click one to open the conversation.</p></div></div><div id="live"></div>`;
  else if(S.route==='team')v.innerHTML=`<div class="head"><div><h1>Team by role</h1><p>Every username, grouped by role.</p></div></div><div id="live"></div>`;
  else if(S.route==='send')v.innerHTML=`<div class="head"><div><h1>Send instruction</h1><p>Write the brief, then choose whole roles, specific people, or both.</p></div></div>
    <form class="panel" data-form="send">
      <div class="field"><label>Start from a template</label><div class="checks">${Object.entries(BRIEF_TPL).map(([k,v])=>`<button type="button" class="btn sm" data-act="tpl" data-k="${k}">${v[0]}</button>`).join('')}</div></div>
      <div class="field"><label for="in-t">Title</label><input class="input" id="in-t" maxlength="120" placeholder="Three story designs for Friday's offer" required></div>
      <div class="field"><label for="in-b">Instructions</label><textarea class="textarea" id="in-b" style="min-height:190px" placeholder="Goal, what to send back, sizes, the exact text, references…" required></textarea></div>
      <div class="bq" id="in-q"></div>
      <div class="sendrow"><div class="field"><label for="in-due">Deadline</label><input class="input" type="date" id="in-due" min="${isoDay(Date.now())}"></div><div class="field"><label for="in-pri">Priority</label><select class="select" id="in-pri"><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select></div></div>
      <div class="field"><label>Send to roles</label><div class="checks" id="in-roles">${ROLES.filter(r=>r.key!=='super_admin'&&r.key!=='ceo').map(r=>`<label class="check"><input type="checkbox" id="role-${r.key}" value="${r.key}" data-act="pick-role" ${S.sendRoles.has(r.key)?'checked':''}>${roleChip(r.key)}</label>`).join('')}</div></div>
      <div class="field"><label>Or send to specific people</label><div id="in-people"></div></div>
      <div class="row" style="justify-content:space-between"><span class="muted" id="in-count"></span><button class="btn primary" type="submit">Send instruction</button></div>
      <div class="err" id="in-err"></div>
    </form><div id="live"></div>`;
  else if(S.route==='content')v.innerHTML=`<div class="head"><div><h1>All content</h1><p>Every file and note your team has added.</p></div></div>
    <div class="row"><select class="select" id="f-role" style="width:auto" aria-label="Filter by role"><option value="">All roles</option>${ROLES.filter(r=>r.key!=='super_admin').map(r=>`<option value="${r.key}" ${S.fRole===r.key?'selected':''}>${r.label}</option>`).join('')}</select>
    <select class="select" id="f-user" style="width:auto" aria-label="Filter by person"></select>
    <select class="select" id="f-kind" style="width:auto" aria-label="Filter by type"><option value="">Responses and uploads</option><option value="resp" ${S.fKind==='resp'?'selected':''}>Responses to instructions</option><option value="free" ${S.fKind==='free'?'selected':''}>Uploads without instruction</option></select></div><div id="live"></div>`;
  else if(S.route==='eval'){v.innerHTML=`<div class="head"><div><h1>Team evaluation</h1><p>Monthly KPIs and ranking. You enter the speed and accuracy percentages; HR gives behaviour once a month.</p></div></div><div id="live"></div>`;if(!S.ev.data&&!S.ev.loading)loadEval();else renderEval(true)}
  else if(S.route==='odoo'){v.innerHTML=`<div class="head"><div><h1>Odoo</h1><p>${isAdmin()?'Start with Commercial: today, your team, customers and money. Every other report is under More reports.':'The executive brief first, then supply, sales and finance, read live from Odoo.'}</p></div></div><div id="live"></div>`;if(!S.od.cache[S.od.tab+'|'+(S.od.month||'')]&&!S.od.loading)loadOdoo();else renderOdoo()}
  else if(S.route==='meta'){v.innerHTML=`<div class="head"><div><h1>Meta Ads</h1><p>Facebook and Instagram advertising, synced from Meta every day at 6 PM. Pause campaigns and change budgets from here.</p></div></div><div id="live"></div>`;if(!S.meta.cache[S.meta.tab+'|'+(S.meta.month||'')]&&!S.meta.loading)loadMeta();else renderMeta()}
  else if(S.route==='shop'){v.innerHTML=`<div class="head"><div><h1>Shopify</h1><p>Sales, funnel, products, customer experience and retention, one tab each.</p></div></div><div id="live"></div>`;if(S.an.tab==='overview'){if(!S.shop.data&&!S.shop.loading)loadShop()}else loadAn();}
  else if(S.route==='game'){v.innerHTML=`<div class="head"><div><h1>Bless Game</h1><p>A quick quiz about our products and customers. Every question comes from real orders.</p></div></div><div id="live"></div>`}
  else if(S.route==='act')v.innerHTML=`<div id="live"></div>`;
  else if(qtRoutes.includes(S.route)){v.innerHTML=`<div id="live"></div>`;setTimeout(qtEnter,0)}
  else if(S.route==='stock'){v.innerHTML=`<div id="live"></div>`;setTimeout(stEnter,0)}
  else if(S.route==='map'){v.innerHTML=`<div id="live"></div>`;setTimeout(mpEnter,0)}
  else if(S.route==='mkt'){v.innerHTML=`<div id="live"></div>`;setTimeout(mkEnter,0)}
  else if(S.route==='meet'){v.innerHTML=`<div id="live"></div>`;setTimeout(meetEnter,0)}
  else if(S.route==='wplan'){v.innerHTML=`<div id="live"></div>`;setTimeout(wpEnter,0)}
  else if(S.route==='odcheck'){v.innerHTML=`<div id="live"></div>`;setTimeout(checkEnter,0)}
  else if(S.route==='monitor'){v.innerHTML=`<div id="live"></div>`;setTimeout(tmEnter,0)}
  else if(S.route==='shift'){v.innerHTML=`<div id="live"></div>`;setTimeout(shiftEnter,0)}
  else if(S.route==='priv')v.innerHTML=`<div class="head"><div><h1>User privileges</h1><p>Choose exactly which reports each person can open. Changes save at once and apply the next time they open the hub or reload.</p></div></div><div id="live"></div>`;
  else if(S.route==='users')v.innerHTML=`<div class="head"><div><h1>Users</h1><p>Add people, change their role, or set a new password.</p></div></div>
    <form class="panel" data-form="adduser"><h2>Add a user</h2><div class="grid2">
      <div class="field"><label for="nu-u">Username</label><input class="input" id="nu-u" autocomplete="off" required></div>
      <div class="field"><label for="nu-p">Password</label><input class="input" id="nu-p" type="text" autocomplete="off" minlength="4" required></div>
      <div class="field"><label for="nu-r">Role</label><select class="select" id="nu-r">${ROLES.map(r=>`<option value="${r.key}" ${r.key==='graphic_designer'?'selected':''}>${r.label}</option>`).join('')}</select></div></div>
      <div class="row" style="justify-content:space-between"><span class="err" id="nu-err"></span><button class="btn primary" type="submit">Add user</button></div></form><div id="live"></div>`;
  v.classList.toggle('indash',dashSys());
  if(dashSys())v.insertAdjacentHTML('afterbegin',dashTabs());
  update();
}

function update(){
  if(S.screen!=='app')return;renderNav();notifyNew();
  const L=$('#live');if(!L)return;const r=S.route;
  if(r==='hub')L.innerHTML=hubHTML();
  else if(r==='dash')dashFill();
  else if(r==='home'&&isAdmin()){L.innerHTML=overviewHTML();ovSpy();loadPulse()}
  else if(r==='home')L.innerHTML=inboxHTML();
  else if(r==='ins')updateIns();
  else if(r==='uploads')L.innerHTML=listOrEmpty(S.subs.filter(s=>s.userId===S.me.id),'Nothing uploaded yet','Files you upload, with or without an instruction, appear here.');
  else if(r==='notes')L.innerHTML=notesHTML();
  else if(r==='catalog')renderCat(true);
  else if(r==='team')L.innerHTML=teamHTML();
  else if(r==='send')updateSend();
  else if(r==='content')updateContent();
  else if(r==='users')L.innerHTML=usersHTML();
  else if(r==='priv'){L.innerHTML=privHTML();prFilter()}
  else if(r==='act')renderAct();
  else if(r==='shop')renderShop();
  else if(r==='odoo')renderOdoo();
  else if(r==='meta')renderMeta();
  else if(r==='eval')renderEval();
  else if(r==='game')gmRender();
  else if(qtRoutes.includes(r)||r==='stock'){/* these pages load their own data */}
  syncUploadAvail();renderSelBar();
}

function greeting(){const h=new Date().getHours();return h<12?'Good morning':h<18?'Good afternoon':'Good evening'}
const OV_PERIODS=[['all','All time',0],['7','Last 7 days',7],['30','Last 30 days',30],['month','This month',-1]];
function ovCut(){const p=S.ov.period;if(p==='all')return 0;if(p==='month'){const d=new Date();return new Date(d.getFullYear(),d.getMonth(),1).getTime()}return Date.now()-Number(p)*864e5}
function ovFilters(){
  const o=S.ov,sel=(k,opts)=>`<select class="input" data-ov="${k}" aria-label="${k}">${opts.map(([v,l])=>`<option value="${esc(v)}"${o[k]===v?' selected':''}>${esc(l)}</option>`).join('')}</select>`;
  return `<div class="ovfilters"><span class="eyebrow">Filter</span>${sel('role',[['','All roles'],...ROLES.filter(r=>r.key!=='super_admin').map(r=>[r.key,r.label])])}${sel('period',OV_PERIODS.map(p=>[p[0],p[1]]))}${(o.role||o.period!=='all')?'<button class="btn sm" data-act="ov-reset">Clear filters</button>':''}<span class="muted" style="font-size:.85rem">Click a card to open its report.</span></div>`;
}
function ovCtx(){
  const cut=ovCut(),fr=S.ov.role;
  return {team:S.users.filter(u=>u.role!=='super_admin'&&(!fr||u.role===fr)),ins:S.instructions.filter(i=>i.createdAt>=cut&&(!fr||recipients(i).some(u=>u.role===fr))),subs:S.subs.filter(x=>x.createdAt>=cut&&(!fr||x.role===fr))};
}
const OV_STATUS={team:[['','All statuses'],['waiting','Has waiting items'],['clear','All answered']],sent:[['','All statuses'],['full','Fully answered'],['part','Partly answered'],['none','No response yet']],waiting:[['','Any waiting time'],['3','Waiting 3+ days'],['7','Waiting 7+ days'],['14','Waiting 14+ days']],files:[['','All file types'],['image','Images'],['video','Videos'],['doc','Documents'],['other','Other']]};
const OV_SEARCH={team:'Search people or roles',sent:'Search instructions',waiting:'Search people or instructions',files:'Search people or instructions'};
const OV_DATES=[['','Any date'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days']];
const ovPlural=(n,w)=>n+' '+w+(n===1?'':'s');
const ovPlain=h=>String(h).replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'");
function ovTable(k,team,ins,subs){
  const days=t=>Math.max(0,Math.floor((Date.now()-t)/864e5)),o=S.ov;
  const rl=r=>(ROLES.find(x=>x.key===r)||{label:r}).label,rec=i=>recipients(i).filter(u=>!o.role||u.role===o.role);
  const q=(o.q||'').trim().toLowerCase(),st=o.f||'',who=o.who||'',dd=o.d?Date.now()-Number(o.d)*864e5:0,has=(...a)=>!q||a.some(x=>String(x||'').toLowerCase().includes(q));
  const kind=f=>{const t=String(f.type||'');return t.startsWith('image/')?'image':t.startsWith('video/')?'video':/pdf|word|sheet|excel|powerpoint|presentation|text|csv|document/.test(t)?'doc':'other'};
  const titleOf=id=>{const i=S.instructions.find(z=>z.id===id);return i?i.title:'No instruction'};
  let cols,rows=[];
  const push=(cells,vals,attr)=>rows.push({cells,vals,attr:attr||''});
  if(k==='team'){cols=[['Person'],['Role'],['Instructions received',1],['Responded',1],['Waiting',1]];
    team.forEach(u=>{const mine=ins.filter(i=>rec(i).some(x=>x.id===u.id)),done=mine.filter(i=>responded(i.id,u.id)).length,wait=mine.length-done;
      if(!has(u.username,rl(u.role))||(who&&u.id!==who)||(st&&(st==='waiting'?wait<=0:wait!==0)))return;
      push([`<b>${esc(u.username)}</b>`,esc(rl(u.role)),mine.length,done,wait?`<b style="color:var(--warn)">${wait}</b>`:'0'],[u.username.toLowerCase(),rl(u.role),mine.length,done,wait])})}
  else if(k==='sent'){cols=[['Instruction'],['Sent'],['To'],['Responded',1],['Progress']];
    ins.forEach(i=>{const r=rec(i),d=r.filter(u=>responded(i.id,u.id)).length,state=r.length&&d===r.length?'full':d?'part':'none';
      if(!has(i.title)||(st&&state!==st)||(dd&&i.createdAt<dd)||(who&&!r.some(u=>u.id===who)))return;
      const pc=r.length?Math.round(d/r.length*100):0;
      push([`<b>${esc(i.title)}</b>`,fmtDate(i.createdAt),esc(ovPlural(r.length,'person').replace('persons','people')),d+'/'+r.length,`<span class="ovprog"><i style="width:${pc}%"></i></span><span class="ovpct">${pc}%</span>`],[i.title.toLowerCase(),i.createdAt,r.length,d,pc],`data-act="go" data-route="ins" data-param="${i.id}"`)})}
  else if(k==='waiting'){cols=[['Person'],['Role'],['Instruction'],['Sent'],['Waiting',1]];
    ins.forEach(i=>rec(i).filter(u=>!responded(i.id,u.id)).forEach(u=>{const d=days(i.createdAt);
      if(!has(u.username,i.title,rl(u.role))||(who&&u.id!==who)||(st&&d<Number(st))||(dd&&i.createdAt<dd))return;
      push([`<b>${esc(u.username)}</b>`,esc(rl(u.role)),esc(i.title),fmtDate(i.createdAt),ovPlural(d,'day')],[u.username.toLowerCase(),rl(u.role),i.title.toLowerCase(),i.createdAt,d],`data-act="go" data-route="ins" data-param="${i.id}"`)}))}
  else{cols=[['Person'],['Role'],['For instruction'],['Files',1],['Received']];
    subs.forEach(x=>{const t=titleOf(x.instructionId);
      if(!has(x.username,t,rl(x.role))||(who&&x.userId!==who)||(st&&!(x.files||[]).some(f=>kind(f)===st))||(dd&&x.createdAt<dd))return;
      push([`<b>${esc(x.username)}</b>`,esc(rl(x.role)),esc(t),(x.files||[]).length,fmtDate(x.createdAt)],[x.username.toLowerCase(),rl(x.role),t.toLowerCase(),(x.files||[]).length,x.createdAt],'data-act="go" data-route="content"')})}
  if(o.sk!==undefined&&o.sk!==''&&o.sk<cols.length){const i=Number(o.sk),dir=o.sd==='asc'?1:-1;rows.sort((a,b)=>(a.vals[i]>b.vals[i]?1:a.vals[i]<b.vals[i]?-1:0)*dir)}
  else if(k==='waiting')rows.sort((a,b)=>b.vals[4]-a.vals[4]);
  const arrow=i=>Number(o.sk)===i&&o.sk!==''?(o.sd==='asc'?' ▲':' ▼'):'';
  S.ovLast={name:k,head:cols.map(c=>c[0]),rows:rows.map(r=>r.cells.map(c=>ovPlain(c)))};
  return {n:rows.length,html:rows.length?`<div class="tablewrap"><table class="dt ovt"><thead><tr>${cols.map((c,i)=>`<th class="${c[1]?'num ':''}srt${Number(o.sk)===i&&o.sk!==''?' on':''}" data-act="ov-sort" data-i="${i}" role="button" tabindex="0">${c[0]}<em>${arrow(i)}</em></th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr class="${r.attr?'clk':''}" ${r.attr}>${r.cells.map((c,i)=>`<td class="${cols[i][1]?'num':''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:'<div class="ovnone"><b>Nothing matches these filters</b><span class="muted">Try a different search or clear the filters.</span></div>'};
}
function ovDetail(k,team,ins,subs){
  const title={team:'Team members',sent:'Instructions sent',waiting:'Still waiting for a response',files:'Files received'}[k],t=ovTable(k,team,ins,subs),o=S.ov;
  const people=k==='sent'?team:(k==='files'?[...new Map(subs.map(x=>[x.userId,{id:x.userId,username:x.username}])).values()]:team).slice().sort((a,b)=>a.username.localeCompare(b.username));
  const sel=(key,attr,opts)=>`<select class="ovsel" ${attr}="1" aria-label="${key}">${opts.map(([v,l])=>`<option value="${esc(v)}"${(o[key]||'')===v?' selected':''}>${esc(l)}</option>`).join('')}</select>`;
  const active=!!(o.q||o.f||o.who||o.d||(o.sk!==undefined&&o.sk!==''));
  return `<section class="panel ovdet"><div class="item-top"><div><h2>${title}</h2><p class="muted ovcount" style="font-size:.85rem">${t.n} result${t.n===1?'':'s'}</p></div><div class="row" style="gap:8px"><button class="btn sm" data-act="ov-export">Export CSV</button><button class="btn sm" data-act="ov-kpi" data-k="${k}">Close</button></div></div>
    <div class="ovtool"><label class="ovsr"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.500"/><path d="m20 20-4-4"/></svg><input type="search" data-ovq="1" placeholder="${OV_SEARCH[k]}" value="${esc(o.q||'')}"></label>
      ${sel('f','data-ovf',OV_STATUS[k])}${sel('who','data-ovw',[['','All people'],...people.map(u=>[u.id,u.username])])}${k==='team'?'':sel('d','data-ovd',OV_DATES)}${active?'<button class="btn sm ghost" data-act="ov-clear-sub">Clear all</button>':''}</div>
    <div class="ovtbl">${t.html}</div></section>`;
}

/* ---------- Overview command center: the most important report from each area ---------- */
S.pulse={at:0,loading:false,shop:null,odoo:null,stock:null,meta:null,ev:null,act:null,err:{},done:{}};
const pvDay=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date());
function pvRange(){const t=pvDay();return {from:t.slice(0,8)+'01',to:t}}
function pvCur(n,c){n=Number(n)||0;try{return new Intl.NumberFormat('en-US',c?{style:'currency',currency:c,notation:Math.abs(n)>=1e5?'compact':'standard',maximumFractionDigits:Math.abs(n)>=1e5?1:0}:{maximumFractionDigits:0}).format(n)}catch(e){return Math.round(n).toLocaleString()}}
const pvPct=(a,b)=>b?Math.round((a-b)/Math.abs(b)*1000)/10:null;
const pvTile=(d,sec,labels)=>{const t=((((d&&d.sections)||[]).find(x=>x.id===sec)||{}).tiles)||[];for(const l of [].concat(labels)){const x=t.find(y=>y.label===l);if(x)return x}return null};
function pvSpark(vals,color){
  vals=(vals||[]).map(Number);if(vals.length<2||!vals.some(v=>v))return '<div class="pv-spark empty"></div>';
  const W=240,H=56,P=3,mx=Math.max(...vals),mn=Math.min(0,...vals),n=vals.length,x=i=>P+(W-2*P)*i/(n-1),y=v=>H-P-(H-2*P)*((v-mn)/((mx-mn)||1));
  const pts=vals.map((v,i)=>x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ');
  return `<svg class="pv-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="pvg${color.replace(/\W/g,'')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><polygon points="${P},${H} ${pts} ${W-P},${H}" fill="url(#pvg${color.replace(/\W/g,'')})"/><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
}
const PV_KEY='bless-pulse-v2';
function pvSave(){try{const P=S.pulse;localStorage.setItem(PV_KEY,JSON.stringify({day:pvDay(),at:P.at,shop:P.shop&&{currency:P.shop.currency,summary:P.shop.summary,months:(P.shop.months||[]).map(m=>({revenue:m.revenue}))},odoo:P.odoo,stock:P.stock,meta:P.meta,trend:P.trend,upd:P.upd||{}}))}catch(e){}}
function pvHydrate(){
  const P=S.pulse;if(P.hydrated)return 0;P.hydrated=1;
  try{const c=JSON.parse(localStorage.getItem(PV_KEY)||'null');if(!c||c.day!==pvDay())return 0;
    P.upd=c.upd||{};['shop','odoo','stock','meta','trend'].forEach(k=>{if(c[k]){P[k]=c[k];P.done[k]=1;if(!P.upd[k])P.upd[k]=c.at}});P.cachedAt=c.at;return Date.now()-c.at}catch(e){return 0}
}
function pvJob(key){
  const P=S.pulse,r=pvRange(),q='from='+r.from+'&to='+r.to+'&kind=month';
  return {shop:['/api/shopify?only=summary&'+q,d=>P.shop=d,1],odoo:['/api/odoo?tab=profit&only=kpi&'+q,d=>P.odoo=d,1],stock:['/api/odoo?tab=finished&only=kpi&'+q,d=>P.stock=d,1],
    meta:['/api/meta?tab=overview&only=kpi&'+q,d=>P.meta=d,1],ev:['/api/evaluation',d=>P.ev=d,0],act:['/api/auth?action=activity&days=7',d=>P.act=d,0],
    trend:['/api/odoo?tab=profit&only=trend&'+q,d=>P.trend=d,1]}[key];
}
const pvAgo=t=>{if(!t)return '';const m=Math.round((Date.now()-t)/6e4);return m<1?'just now':m<60?m+' min ago':m<1440?Math.round(m/60)+' h ago':Math.round(m/1440)+' d ago'};
/** Show whatever was saved last (instantly), then refresh it behind the scenes when it is older than 10 minutes. */
async function pvRun(key,force){
  const P=S.pulse,[url,set,cacheable]=pvJob(key);delete P.err[key];P.upd=P.upd||{};P.busy=P.busy||{};
  const get=async(suffix,retry)=>{
    try{const d=await api('GET',url+suffix,null,65000);if(d&&d.configured===false)throw new Error('Not connected yet. Add its keys in Vercel, then reload.');return d}
    catch(e){
      // The server keeps working after we stop waiting and saves its answer, so one more try a few seconds later is usually instant.
      if(!retry&&/taking longer|Server error|went wrong|reach the server/i.test(e.message||'')){await new Promise(r=>setTimeout(r,4000));return get(suffix,true)}
      throw e}
  };
  let at=force?0:(P.upd[key]||0);
  if(!P[key]&&cacheable&&!force){
    try{const d=await get('&stale=1');set(d);at=P.upd[key]=d._cachedAt||Date.now();P.done[key]=1;pvFill()}
    catch(e){P.err[key]=e.message||'Could not load';P.done[key]=1;pvFill();return}
  }
  if(at&&Date.now()-at<10*60e3){P.done[key]=1;pvFill();return}
  P.busy[key]=1;pvFill();
  try{const d=await get(force?'&refresh=1':'');set(d);P.upd[key]=Date.now()}
  catch(e){if(!P[key])P.err[key]=e.message||'Could not load'}
  delete P.busy[key];P.done[key]=1;pvFill();
}
const PV_KEYS=['shop','odoo','stock','meta','ev','act','trend'];
async function loadPulse(force){
  const P=S.pulse;if(P.loading)return;
  pvHydrate();
  if(!force&&Date.now()-P.at<60e3){pvFill();return}
  P.loading=true;P.at=Date.now();P.err={};
  const iv=setInterval(pvFill,1000);
  // Odoo answers one thing at a time and Meta rate-limits, so its three requests go in a row instead of all at once
  await Promise.all([pvRun('shop',force),pvRun('meta',force),pvRun('ev',force),pvRun('act',force),(async()=>{await pvRun('odoo',force);await pvRun('stock',force);await pvRun('trend',force)})()]);
  clearInterval(iv);P.loading=false;pvSave();pvFill();
}
function pvFill(){
  if(S.route!=='home'||!isAdmin())return;
  const a=$('#ov-priority'),b=$('#ov-business'),c=$('#ov-perf');
  if(a)a.innerHTML=pvAttention();if(b)b.innerHTML=pvBusiness();if(c)c.innerHTML=pvPerf();
}
function pvOverdue(){
  const out=[];S.instructions.forEach(i=>{const age=(Date.now()-i.createdAt)/864e5;if(age<3)return;recipients(i).forEach(u=>{if(!responded(i.id,u.id))out.push({i,u,age})})});
  return out.sort((a,b)=>b.age-a.age);
}
function pvAttention(){
  const P=S.pulse,items=[],od=pvOverdue();
  const add=(sev,ico,n,text,attrs)=>items.push({sev,ico,n,text,attrs});
  if(od.length)add(od.length>=5?'bad':'warn','alert',od.length,`overdue response${od.length===1?'':'s'}`,`data-act="ov-kpi" data-k="waiting"`);
  const unrev=S.subs.filter(x=>x.instructionId&&(x.rating===null||x.rating===undefined)).length;
  if(unrev)add('warn','eye',unrev,`submission${unrev===1?'':'s'} to rate`,`data-act="go" data-route="eval"`);
  const un=unreadNotes().length;if(un)add('info','chat',un,`unread comment${un===1?'':'s'}`,`data-act="go" data-route="notes"`);
  const cut14=Date.now()-14*864e5,team=S.users.filter(u=>u.role!=='super_admin'&&u.role!=='ceo');
  const quiet=team.filter(u=>!S.subs.some(x=>x.userId===u.id&&x.createdAt>=cut14)&&S.instructions.some(i=>recipients(i).some(r=>r.id===u.id)));
  if(quiet.length)add('info','moon',quiet.length,`people with no upload in 14 days`,`data-act="ov-kpi" data-k="team"`);
  const oos=pvTile(P.stock,'kpi','Out of stock'),low=pvTile(P.stock,'kpi','Running low');
  if(oos&&oos.value)add('bad','box',oos.value,`product${oos.value===1?'':'s'} out of stock`,`data-act="go" data-route="odoo"`);
  if(low&&low.value)add('warn','box',low.value,`product${low.value===1?'':'s'} running low`,`data-act="go" data-route="odoo"`);
  const roas=pvTile(P.meta,'kpi','Return on ad spend');if(roas&&roas.value>0&&roas.value<1.5)add(roas.value<1?'bad':'warn','trend',roas.value.toFixed(1)+'×','return on ad spend this month',`data-act="go" data-route="meta"`);
  const sc=P.shop&&P.shop.summary&&P.shop.summary.change;if(sc&&sc.revenue!==null&&sc.revenue<=-20)add('bad','trend',sc.revenue+'%','Shopify revenue vs previous period',`data-act="go" data-route="shop"`);
  const loading=Object.keys(P.done).length<6&&P.loading;
  const body=items.length?items.map(x=>`<button type="button" class="pv-al ${x.sev}" ${x.attrs}><span class="pv-ai"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON[x.ico]||ICON.alert}</svg></span><b>${x.n}</b><span>${x.text}</span><svg class="pv-ar" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg></button>`).join(''):`<div class="pv-ok"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON.check}</svg>${loading?'Checking everything…':'All clear. Nothing needs your attention right now.'}</div>`;
  return `<div class="pv-head"><div><h2>Needs your attention</h2><p class="muted">Sorted by what is most urgent. Click one to go straight to it.</p></div></div><div class="pv-alerts">${body}</div>`;
}
function pvCard(o){
  const {key,ico,color,name,route,hero,heroLabel,delta,goodDown,spark,sub,note,dep}=o,P=S.pulse;
  const head=`<div class="pv-top"><span class="kico" style="--kc:${color}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON[ico]||NAV_ICON[ico]||''}</svg></span><b>${name}</b><span class="eyebrow">${note||''}</span></div>`;
  const keys=[].concat(dep||key);
  if(P.err[key])return `<section class="pv-card err">${head}<p class="pv-msg"><b>Could not load ${name}.</b><br><span class="muted">${esc(P.err[key])}</span></p><div class="row"><button class="btn sm primary" data-act="pv-retry" data-k="${keys.join(',')}">Try again</button><button class="btn sm" data-act="go" data-route="${route}">Open ${name}</button></div></section>`;
  if(!P.done[key]||!P[key]){const w=Math.round((Date.now()-P.at)/1000);return `<section class="pv-card">${head}<div class="pv-sk"><i></i><i></i><i></i></div>${w>=3?`<p class="muted pv-foot">Waiting for ${name}… ${w}s${w>=15?'. The first time can take up to a minute. After that it is saved.':''}</p>`:''}</section>`}
  const upd=Math.min(...keys.map(k=>(P.upd||{})[k]||Date.now())),busy=keys.some(k=>(P.busy||{})[k]);
  return `<section class="pv-card" style="--pc:${color}">${head}<div class="pv-hero"><div><span class="eyebrow">${heroLabel}</span><div class="pv-n">${hero}</div></div>${delta===null||delta===undefined?'':chip(delta,goodDown)}</div>${spark}<p class="pv-sub">${sub}</p><div class="pv-foot2"><button class="pv-open" data-act="go" data-route="${route}">Open full report <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg></button><span class="muted pv-upd">${busy?'<i class="pv-spin"></i> refreshing…':'updated '+pvAgo(upd)}</span></div></section>`;
}
function pvBusiness(){
  const P=S.pulse,r=pvRange(),rng=new Date(r.to+'T12:00:00Z').toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'}),per='1–'+Number(r.to.slice(8))+' '+rng;
  const sh=P.shop,ss=sh&&sh.summary,cur=sh&&sh.currency;
  const shop=pvCard({key:'shop',ico:'bag',color:'#2DD4BF',name:'Shopify',route:'shop',note:per,heroLabel:'Revenue',
    hero:ss?pvCur(ss.revenue,cur):'',delta:ss&&ss.change.revenue,spark:ss?pvSpark((sh.months||[]).map(m=>m.revenue),'#2DD4BF'):'',
    sub:ss?`${ss.orders.toLocaleString()} orders · ${pvCur(ss.aov,cur)} average order`:''});
  const od=P.odoo,pt=pvTile(od,'kpi',['Profit after ads','Profit after delivery','Gross profit']),rev=pvTile(od,'kpi','Net revenue'),oc=od&&od.currency;
  const trend=(P.trend&&(P.trend.sections||[]).find(x=>x.id==='trend'))||(od&&(od.sections||[]).find(x=>x.id==='trend'));
  const odoo=pvCard({key:'odoo',ico:'odoo',color:'#A78BFA',name:'Odoo',route:'odoo',note:per,heroLabel:pt?pt.label:'Profit',
    hero:pt?pvCur(pt.value,oc):'–',delta:pt?pvPct(pt.value,pt.prev):null,spark:trend?pvSpark(trend.rows.map(x=>x.values.profit),'#A78BFA'):'',
    sub:rev?`${pvCur(rev.value,oc)} net revenue this month`:''});
  const mt=P.meta,sp=pvTile(mt,'kpi','Amount spent'),pu=pvTile(mt,'kpi','Purchases'),ro=pvTile(mt,'kpi','Return on ad spend'),mc=mt&&mt.currency;
  const meta=pvCard({key:'meta',ico:'meta',color:'#E8A598',name:'Meta Ads',route:'meta',note:per,heroLabel:'Ad spend',
    hero:sp?pvCur(sp.value,mc):'–',delta:sp?pvPct(sp.value,sp.prev):null,goodDown:true,spark:sp&&sp.daily?pvSpark(sp.daily,'#E8A598'):'',
    sub:`${ro?ro.value.toFixed(2)+'× return on ad spend':'–'}${pu?' · '+pu.value.toLocaleString()+' purchases':''}`});
  return `<div class="pv-head"><div><h2>Business today</h2><p class="muted">This month so far. One number per area, with the change against the previous period.</p></div><button class="btn sm ghost" data-act="pv-refresh">${S.pulse.loading?'Refreshing…':'↻ Refresh'}</button></div><div class="pv-grid">${shop}${odoo}${meta}</div>`;
}
function pvPerf(){
  const P=S.pulse,e=P.ev,a=P.act;
  // Evaluation
  let evb;
  if(P.err.ev)evb=`<p class="muted">${esc(P.err.ev)}</p>`;
  else if(!P.done.ev)evb='<div class="pv-sk"><i></i><i></i><i></i></div>';
  else{const rows=(e.rows||[]).filter(r=>r.final!==null).slice(0,5),mx=100;
    evb=rows.length?`<div class="pv-rank">${rows.map((r,i)=>`<div class="pv-rr"><span class="pv-rk r${i+1}">${r.rank||i+1}</span><span class="pv-rn"><b>${esc(r.username)}</b>${roleChip(r.role)}</span><span class="oi-ht"><i style="width:${Math.min(100,r.final/mx*100)}%;background:${i===0?'var(--accent)':'var(--cmp)'}"></i></span><b class="pv-rs">${Math.round(r.final)}</b></div>`).join('')}</div>${(e.rows||[]).some(r=>r.unrated)?`<p class="muted pv-foot">${(e.rows||[]).reduce((n,r)=>n+r.unrated,0)} submission(s) still need a rating.</p>`:''}`:'<p class="muted">No scores yet. Rate submissions on the Evaluation page.</p>';}
  const evc=`<section class="pv-card"><div class="pv-top"><span class="kico" style="--kc:#FBBF24"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${NAV_ICON.eval}</svg></span><b>Team ranking</b><span class="eyebrow">${e&&e.month?esc(e.month):''}</span></div>${evb}<button class="pv-open" data-act="go" data-route="eval">Open evaluation <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg></button></section>`;
  // Activity
  let acb;
  if(P.err.act)acb=`<p class="muted">${esc(P.err.act)}</p>`;
  else if(!P.done.act)acb='<div class="pv-sk"><i></i><i></i><i></i></div>';
  else{const today=pvDay(),td=(a.daily||[]).find(x=>x.day===today)||{users:0,visits:0,secs:0},on=a.users.filter(u=>u.online),pg=(a.pages||[])[0];
    acb=`<div class="pv-mini three"><div><span class="eyebrow">Online now</span><b>${on.length}</b></div><div><span class="eyebrow">Active today</span><b>${td.users}</b></div><div><span class="eyebrow">Page views today</span><b>${td.visits}</b></div></div>
    ${on.length?`<div class="pv-who">${on.slice(0,6).map(u=>`<span class="pv-pp"><i class="act-dot on"></i>${esc(u.username)}</span>`).join('')}</div>`:'<p class="muted pv-foot">Nobody is using the hub at the moment.</p>'}
    ${pg?`<p class="muted pv-foot">Most opened page this week: <b>${esc(actPage(pg.page))}</b> (${pg.visits} views)</p>`:''}`}
  const acc=`<section class="pv-card"><div class="pv-top"><span class="kico" style="--kc:#4ADE9A"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${NAV_ICON.act}</svg></span><b>Hub usage</b><span class="eyebrow">last 7 days</span></div>${acb}<button class="pv-open" data-act="go" data-route="act">Open activity <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="m9 6 6 6-6 6"/></svg></button></section>`;
  return `<div class="pv-head"><div><h2>Top performers</h2><p class="muted">The best scores this month, and who is using the hub right now.</p></div></div><div class="pv-grid two">${evc}${acc}</div>`;
}

function ovTeamStats(team,ins,subs){
  const fr=S.ov.role,rec=i=>recipients(i).filter(u=>!fr||u.role===fr),roles=ROLES.filter(r=>r.key!=='super_admin'&&r.key!=='ceo'&&team.some(u=>u.role===r.key));
  const first=new Map();S.subs.forEach(x=>{if(!x.instructionId)return;const k=x.instructionId+'|'+x.userId,c=first.get(k);if(c===undefined||x.createdAt<c)first.set(k,x.createdAt)});
  const by={},all=[];roles.forEach(r=>by[r.key]={label:r.label,ms:[]});let sent=0,done=0;
  ins.forEach(i=>rec(i).forEach(u=>{sent++;const f=first.get(i.id+'|'+u.id);if(f!==undefined){done++;const d=Math.max(0,f-i.createdAt);all.push(d);if(by[u.role])by[u.role].ms.push(d)}}));
  const med=a=>{if(!a.length)return null;const q=[...a].sort((x,y)=>x-y),m=q.length>>1;return q.length%2?q[m]:(q[m-1]+q[m])/2};
  const teams=Object.values(by).filter(t=>t.ms.length).map(t=>({label:t.label,avg:t.ms.reduce((x,y)=>x+y,0)/t.ms.length})).sort((a,b)=>a.avg-b.avg);
  const W=7*864e5,now=Date.now(),thisW=S.subs.filter(x=>x.createdAt>=now-W&&(!fr||x.role===fr)).length,lastW=S.subs.filter(x=>x.createdAt>=now-2*W&&x.createdAt<now-W&&(!fr||x.role===fr)).length;
  return {sent,done,rate:sent?Math.round(done/sent*100):null,mid:med(all),fast:teams[0],slow:teams.length>1?teams[teams.length-1]:null,thisW,lastW};
}
function overviewHTML(){
  const cut=ovCut(),fr=S.ov.role;
  const team=S.users.filter(u=>u.role!=='super_admin'&&(!fr||u.role===fr));
  const insAll=S.instructions.filter(i=>i.createdAt>=cut&&(!fr||recipients(i).some(u=>u.role===fr))),subsF=S.subs.filter(x=>x.createdAt>=cut&&(!fr||x.role===fr));
  let open=0,total=0;insAll.forEach(i=>recipients(i).filter(u=>!fr||u.role===fr).forEach(u=>{total++;if(!responded(i.id,u.id))open++}));
  const today=new Date().toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'});
  const hero=`<section class="hero"><div class="hero-top"><div><span class="eyebrow">${esc(today)}</span><div class="hero-n sm">${greeting()}, ${esc(S.me.username)}</div>
    <p class="hero-sub">${open?`<b>${open}</b> response${open===1?'':'s'} still waiting from your team.`:(S.instructions.length?'Everyone has responded. Nothing is waiting on you.':'Send your first instruction to get the team moving.')}</p></div>
    <div class="hero-actions"><button class="btn dark" data-act="go" data-route="send">New instruction</button><button class="btn light" data-act="go" data-route="content">All content</button></div></div></section>`;
  const st=ovTeamStats(team,insAll,subsF);
  const kpi=(k,c,l,v,sub,key)=>`<button type="button" class="kcard kbtn${S.ov.open===key?' on':''}" style="--kc:${c}" data-act="ov-kpi" data-k="${key}" aria-expanded="${S.ov.open===key}">${ico(k,c)}<div><span class="eyebrow">${l}</span><div class="kn">${v}</div><small class="muted">${sub}</small></div><svg class="kcaret" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></button>`;
  const plain=(k,c,l,v,sub,chipHTML)=>`<div class="kcard" style="--kc:${c}">${ico(k,c)}<div><span class="eyebrow">${l}</span><div class="kn">${v}</div><small class="muted">${sub}</small></div>${chipHTML||''}</div>`;
  const wk=pvPct(st.thisW,st.lastW);
  const kpis=`<div class="kgrid k3">
    ${kpi('clock',open?'#C2410C':'#2C7A4B','Awaiting response',open,open?'people still to respond':'all caught up','waiting')}
    ${plain('check','#F28D3A','Response rate',st.rate===null?'–':st.rate+'%',st.sent?`${st.done} of ${st.sent} requests answered`:'no instructions yet')}
    ${plain('clock','#7B4FA0','Typical response time',st.mid===null?'–':ovcDur(st.mid),'median, instruction to first response')}
    ${kpi('file','#0F766E','Uploads this week',st.thisW,st.lastW?`${st.lastW} the week before`:'files and responses','files')}
    ${plain('trend','#2C7A4B','Fastest team',st.fast?esc(st.fast.label):'–',st.fast?'about '+ovcDur(st.fast.avg)+' on average':'no responses yet')}
    ${plain('alert','#C2410C','Slowest team',st.slow?esc(st.slow.label):'–',st.slow?'about '+ovcDur(st.slow.avg)+' on average':'not enough data')}</div>${S.ov.open?ovDetail(S.ov.open,team,insAll,subsF):''}`;
  const secs=[['ov-priority','Needs attention'],['ov-business','Business today'],['ov-summary','Team pulse'],['ov-perf','Top performers']];
  const tabs=`<nav class="ovtabs" aria-label="Sections">${secs.map(([id,l])=>`<button type="button" data-act="ov-tab" data-sec="${id}"${S.ovSec===id?' class="on" aria-current="true"':''}>${l}</button>`).join('')}</nav>`;
  return `<div style="display:grid;gap:22px">${hero}${tabs}<div id="ov-priority" class="ovsec pv-sec">${pvAttention()}</div><div id="ov-business" class="ovsec pv-sec">${pvBusiness()}</div><div id="ov-summary" class="ovsec pv-sec"><div class="pv-head"><div><h2>Team pulse</h2><p class="muted">How fast the team responds and how much it sends in.</p></div></div>${ovFilters()}${kpis}</div><div id="ov-perf" class="ovsec pv-sec">${pvPerf()}</div></div>`;
}

/* ---------- Overview insights: charts from the team's own activity ---------- */
const OVC={orange:'#F28D3A',purple:'#7B4FA0',teal:'#0F766E',soft:'#CBB7D8',red:'#C2410C'};
function ovcDur(ms){const h=ms/36e5;return h<1?Math.max(1,Math.round(ms/6e4))+' min':h<48?(h<10?h.toFixed(1):Math.round(h))+' h':(h/24<10?(h/24).toFixed(1):Math.round(h/24))+' days'}
function ovcWeeks(n){const out=[],d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));for(let i=n-1;i>=0;i--){const a=new Date(d);a.setDate(a.getDate()-i*7);out.push({t:a.getTime(),label:a.toLocaleDateString(undefined,{day:'numeric',month:'short'}),subs:0,ins:0})}return out}
function ovcActivity(ins,subs){
  const W=ovcWeeks(12),idx=t=>{for(let i=W.length-1;i>=0;i--)if(t>=W[i].t)return i;return -1};
  subs.forEach(x=>{const i=idx(x.createdAt);if(i>=0)W[i].subs++});ins.forEach(x=>{const i=idx(x.createdAt);if(i>=0)W[i].ins++});
  const max=Math.max(4,...W.map(w=>Math.max(w.subs,w.ins))),top=Math.ceil(max/4)*4,w=900,h=270,L=36,B=30,T=12,pw=w-L-8,ph=h-B-T,bw=pw/W.length;
  const y=v=>T+ph-v/top*ph,grid=[0,1,2,3,4].map(g=>{const v=top/4*g;return `<line x1="${L}" x2="${w-8}" y1="${y(v)}" y2="${y(v)}" class="oi-gl"/><text x="${L-6}" y="${y(v)+4}" text-anchor="end" class="oi-axis">${Math.round(v)}</text>`}).join('');
  const bars=W.map((k,i)=>{const x=L+i*bw+bw*.2,bh=k.subs/top*ph;return `<rect x="${x}" y="${y(k.subs)}" width="${bw*.6}" height="${Math.max(bh,k.subs?2:0)}" rx="3" fill="${OVC.orange}" class="oi-bar" data-tip="Week of ${k.label}: ${k.subs} response${k.subs===1?'':'s'}, ${k.ins} instruction${k.ins===1?'':'s'} sent"/>`}).join('');
  const pts=W.map((k,i)=>[L+i*bw+bw/2,y(k.ins)]),line=pts.map((q,i)=>(i?'L':'M')+q[0].toFixed(1)+' '+q[1].toFixed(1)).join(' ');
  const labels=W.map((k,i)=>i%2===(W.length-1)%2?`<text x="${L+i*bw+bw/2}" y="${h-9}" text-anchor="middle" class="oi-axis">${esc(k.label)}</text>`:'').join('');
  return `<svg class="oi-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="Weekly activity, last 12 weeks">${grid}${bars}<path d="${line}" fill="none" stroke="${OVC.purple}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>${pts.map((q,i)=>`<circle cx="${q[0]}" cy="${q[1]}" r="3.4" fill="var(--surface)" stroke="${OVC.purple}" stroke-width="2"><title>${W[i].ins} sent</title></circle>`).join('')}${labels}</svg>
  <div class="oi-legend"><span><i style="background:${OVC.orange}"></i>Responses received</span><span><i class="ln" style="background:${OVC.purple}"></i>Instructions sent</span></div>`;
}
function ovcRows(rows,fmt){
  const max=Math.max(1e-9,...rows.map(r=>r.v));
  return `<div class="oi-hbs">${rows.map(r=>`<div class="oi-hb"${r.tip?` data-tip="${esc(r.tip)}"`:''}><span class="oi-hl"><i style="background:${r.c}"></i>${esc(r.l)}</span><span class="oi-ht"><b style="width:${Math.max(r.v?3:0,r.v/max*100)}%;background:${r.c}"></b></span><span class="oi-hv">${esc(fmt?fmt(r):r.v)}</span></div>`).join('')}</div>`;
}
function ovInsights(team,ins,subs){
  const fr=S.ov.role,rec=i=>recipients(i).filter(u=>!fr||u.role===fr),roles=ROLES.filter(r=>r.key!=='super_admin'&&team.some(u=>u.role===r.key));
  const first=new Map();S.subs.forEach(x=>{if(!x.instructionId)return;const k=x.instructionId+'|'+x.userId,c=first.get(k);if(c===undefined||x.createdAt<c)first.set(k,x.createdAt)});
  const byRole={},all=[];
  roles.forEach(r=>byRole[r.key]={sent:0,done:0,ms:[]});
  ins.forEach(i=>rec(i).forEach(u=>{const b=byRole[u.role];if(!b)return;b.sent++;const f=first.get(i.id+'|'+u.id);if(f!==undefined){b.done++;const d=Math.max(0,f-i.createdAt);b.ms.push(d);all.push(d)}}));
  const med=a=>{if(!a.length)return null;const q=[...a].sort((x,y)=>x-y),m=q.length>>1;return q.length%2?q[m]:(q[m-1]+q[m])/2},avg=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:null;
  const rateRows=roles.map(r=>{const b=byRole[r.key],p=b.sent?Math.round(b.done/b.sent*100):0;return {l:r.label,v:p,c:`var(${r.tok})`,done:b.done,sent:b.sent,tip:`${r.label}: ${b.done} of ${b.sent} responded`}}).filter(r=>r.sent).sort((a,b)=>b.v-a.v);
  const timeRows=roles.map(r=>({l:r.label,v:avg(byRole[r.key].ms),c:`var(${r.tok})`})).filter(r=>r.v!==null).sort((a,b)=>a.v-b.v).map(r=>({...r,tip:r.l+': average '+ovcDur(r.v)}));
  let full=0,part=0,none=0;ins.forEach(i=>{const r=rec(i);if(!r.length)return;const d=r.filter(u=>responded(i.id,u.id)).length;d===r.length?full++:d?part++:none++});
  const kinds={Images:0,Videos:0,Documents:0,Other:0};subs.forEach(x=>(x.files||[]).forEach(f=>{const t=String(f.type||'');kinds[t.startsWith('image/')?'Images':t.startsWith('video/')?'Videos':/pdf|word|sheet|excel|powerpoint|presentation|text|csv|document/.test(t)?'Documents':'Other']++}));
  const kTot=Object.values(kinds).reduce((a,b)=>a+b,0),kCol={Images:OVC.orange,Videos:OVC.purple,Documents:OVC.teal,Other:OVC.soft};
  const people=new Map();subs.forEach(x=>{const g=people.get(x.userId)||{name:x.username,role:x.role,n:0};g.n++;people.set(x.userId,g)});
  const top=[...people.values()].sort((a,b)=>b.n-a.n).slice(0,5).map(g=>({l:g.name,v:g.n,c:`var(${(ROLES.find(r=>r.key===g.role)||{tok:'--role-ec'}).tok})`,tip:g.name+': '+g.n+' response'+(g.n===1?'':'s')}));
  const totalSent=rateRows.reduce((a,r)=>a+r.sent,0),totalDone=rateRows.reduce((a,r)=>a+r.done,0),mid=med(all),fast=timeRows[0],slow=timeRows[timeRows.length-1];
  const stat=(l,v,sub)=>`<div class="oi-st"><span class="eyebrow">${l}</span><b>${v}</b><small class="muted">${sub}</small></div>`;
  const strip=`<div class="oi-strip">${stat('Response rate',totalSent?Math.round(totalDone/totalSent*100)+'%':'–',`${totalDone} of ${totalSent} requests answered`)}${stat('Typical response time',mid===null?'–':ovcDur(mid),'median, instruction to first response')}${stat('Fastest team',fast?esc(fast.l):'–',fast?'about '+ovcDur(fast.v)+' on average':'no responses yet')}${stat('Needs attention',slow&&timeRows.length>1?esc(slow.l):(rateRows.length?esc(rateRows[rateRows.length-1].l):'–'),slow&&timeRows.length>1?'slowest, about '+ovcDur(slow.v):(rateRows.length?'lowest response rate':'nothing to compare yet'))}</div>`;
  const card=(t,sub,body,cls)=>`<section class="panel oi-card ${cls||''}"><div><h2>${t}</h2><p class="muted" style="font-size:.85rem">${sub}</p></div>${body}</section>`;
  const donutCard=(parts,top,sub,legend)=>`<div class="cust">${donut(parts,top,sub)}<div class="legend">${legend}</div></div>`;
  const completion=full+part+none?donutCard([{v:full,c:OVC.teal,l:'Fully answered'},{v:part,c:OVC.orange,l:'Partly answered'},{v:none,c:OVC.soft,l:'No response yet'}],String(full+part+none),'instructions',`<div><i style="background:${OVC.teal}"></i><b>${full}</b> fully answered</div><div><i style="background:${OVC.orange}"></i><b>${part}</b> partly answered</div><div><i style="background:${OVC.soft}"></i><b>${none}</b> no response yet</div>`):'<p class="muted">No instructions in this selection.</p>';
  const mix=kTot?donutCard(Object.keys(kinds).filter(k=>kinds[k]).map(k=>({v:kinds[k],c:kCol[k],l:k})),String(kTot),'files',Object.keys(kinds).filter(k=>kinds[k]).map(k=>`<div><i style="background:${kCol[k]}"></i><b>${kinds[k]}</b> ${k.toLowerCase()}</div>`).join('')):'<p class="muted">No files received in this selection.</p>';
  return `<div class="oi">${strip}
    <div class="oi-grid wide">${card('Activity, last 12 weeks','Responses received each week against instructions sent.',ovcActivity(ins,subs),'span2')}${card('Response rate by team','Share of requests each team has answered.',rateRows.length?ovcRows(rateRows,r=>r.v+'%  ('+r.done+'/'+r.sent+')'):'<p class="muted">No instructions sent yet.</p>')}</div>
    <div class="oi-grid">${card('How fast they respond','Average time from sending to the first response.',timeRows.length?ovcRows(timeRows,r=>ovcDur(r.v)):'<p class="muted">No responses yet.</p>')}${card('Instruction progress','How far each instruction has been answered.',completion)}${card('What comes in','Types of files received.',mix)}${card('Most active people','Responses sent, top five.',top.length?ovcRows(top):'<p class="muted">No responses yet.</p>')}</div></div>`;
}
function ovRender(){$('#view').innerHTML=overviewHTML();ovSpy()}

function ovSetHash(id){try{history.replaceState(null,'','#home'+(id?':'+id:''))}catch(e){}}
let ovLock=0;
function ovMark(id){S.ovSec=id;document.querySelectorAll('.ovtabs button').forEach(b=>{const on=b.dataset.sec===id;b.classList.toggle('on',on);if(on){b.setAttribute('aria-current','true');const bar=b.parentNode;if(bar.scrollWidth>bar.clientWidth)bar.scrollTo({left:b.offsetLeft-bar.clientWidth/2+b.offsetWidth/2,behavior:'smooth'})}else b.removeAttribute('aria-current')})}
function ovSpy(){
  if(S.route!=='home'||!isAdmin())return;
  const bar=document.querySelector('.ovtabs');if(!bar)return;
  const ids=[...bar.querySelectorAll('button')].map(b=>b.dataset.sec);
  if(S.ovPending){const id=S.ovPending;S.ovPending=null;const el=document.getElementById(id);if(el){ovMark(id);requestAnimationFrame(()=>el.scrollIntoView());return}}
  const keep=S.ovSec;S.ovSec=null;ovLock=0;ovOnScroll();if(!S.ovSec)ovMark(ids.includes(keep)?keep:ids[0])
}
function ovOnScroll(){
  if(Date.now()<ovLock||S.route!=='home'||!isAdmin())return;
  const bar=document.querySelector('.ovtabs');if(!bar)return;
  const line=bar.getBoundingClientRect().bottom+30;let cur=null;
  document.querySelectorAll('.ovsec').forEach(el=>{if(el.getBoundingClientRect().top<=line)cur=el.id});
  if((window.innerHeight+window.scrollY)>=document.documentElement.scrollHeight-4){const all=document.querySelectorAll('.ovsec');cur=all[all.length-1].id}
  if(!cur)cur=document.querySelector('.ovsec')?.id;
  if(cur&&cur!==S.ovSec){ovMark(cur);ovSetHash(cur===document.querySelector('.ovsec').id?'':cur)}
}
let ovTick=0;window.addEventListener('scroll',()=>{if(ovTick)return;ovTick=requestAnimationFrame(()=>{ovTick=0;ovOnScroll()})},{passive:true});
/* ---- Instructions: deadline, priority and a guided brief ---- */
const PRI={urgent:['Urgent',0],high:['High',1],normal:['Normal',2]};
const isoDay=ms=>{const d=new Date(ms);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const dayLabel=ms=>new Date(ms).toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'});
const isLate=(i,uid)=>!!i.dueAt&&i.dueAt<Date.now()&&!responded(i.id,uid);
function dueTag(i,done){
  if(!i.dueAt)return '';
  if(done)return `<span class="pill due">Due ${esc(dayLabel(i.dueAt))}</span>`;
  const ms=i.dueAt-Date.now();
  if(ms<0){const d=Math.floor(-ms/864e5);return `<span class="pill late">Overdue${d?' by '+d+(d===1?' day':' days'):''}</span>`}
  const d=Math.round((new Date(isoDay(i.dueAt)+'T12:00').getTime()-new Date(isoDay(Date.now())+'T12:00').getTime())/864e5);
  return `<span class="pill ${d<=1?'soon':'due'}">${d<=0?'Due today':d===1?'Due tomorrow':'Due in '+d+' days'}</span>`;
}
const priTag=i=>i.priority&&i.priority!=='normal'&&PRI[i.priority]?`<span class="pill ${i.priority}">${PRI[i.priority][0]}</span>`:'';
const BRIEF_TPL={
  design:['Design','Goal (what this design must achieve): \n\nWhat to deliver (how many designs, for which platform): \n\nSizes and format: \n\nText that must appear, word for word: \n\nProducts, prices and offer: \n\nReferences (links or examples of the style): \n\nDone when: '],
  ads:['Ad campaign','Goal and the number to hit (sales, cost per purchase, reach): \n\nProduct or offer: \n\nAudience: \n\nBudget and dates: \n\nCreative to use: \n\nSend back: results after 3 days with spend, purchases and cost per purchase.'],
  content:['Content','Goal (what the viewer should do or feel): \n\nWhat to deliver (reel, post, story; how many): \n\nKey message and the words that must be said: \n\nProducts to show: \n\nLength and format: \n\nReferences (links): \n\nDone when: '],
  sales:['Sales follow-up','Goal (amount to sell or collect): \n\nCustomers to contact: \n\nWhat to offer or ask for: \n\nWhat to do if they say no: \n\nSend back: a list with each customer, the result and the next date.'],
  report:['Report','Question this report must answer: \n\nPeriod and data to use: \n\nFormat (table, chart, one page): \n\nWho will read it: \n\nDone when: ']};
function briefChecks(title,body,due){
  const b=String(body||''),blank=(b.match(/:[ \t]*(\n|$)/g)||[]).length;
  return [
    [title.trim().length>=12,'Make the title say the task, for example "Three story designs for Friday\'s offer".'],
    [/goal|so that|in order to|objective|purpose|هدف/i.test(b)&&b.length>40,'Say the goal: what result you want and why it matters.'],
    [/deliver|send back|format|size|file|post|reel|video|design|report|list|table|photo|story/i.test(b),'Say exactly what to send back (how many, which format and size).'],
    [/\d/.test(b),'Add a number: a quantity, a target, a price or a size.'],
    [!!due||/deadline|before|by (sun|mon|tue|wed|thu|fri|sat|tomorrow|today|\d)/i.test(b),'Set a deadline so it does not drift.'],
    [/https?:|reference|example|attached|like the|same as|مثال/i.test(b),'Add a reference: a link or an example of what good looks like.'],
    [b.trim().length>=120&&!blank,blank?'Fill in the empty lines of the template ('+blank+' left).':'Add more detail; short briefs come back wrong and cost a second round.']];
}
function briefQ(){
  const el=$('#in-q');if(!el)return;
  const c=briefChecks($('#in-t').value,$('#in-b').value,$('#in-due').value),ok=c.filter(x=>x[0]).length,pc=Math.round(ok/c.length*100),miss=c.filter(x=>!x[0]);
  const lab=pc>=85?'Clear brief':pc>=55?'Almost there':'Too thin',col=pc>=85?'var(--ok)':pc>=55?'var(--warn)':'var(--danger)';
  el.innerHTML=`<div class="bq-top"><span class="eyebrow">Brief quality</span><b style="color:${col}">${lab}</b><span class="mono muted">${ok} of ${c.length}</span></div><div class="bar"><i style="width:${pc}%;background:${col}"></i></div>${miss.length?`<ul>${miss.slice(0,3).map(x=>`<li>${esc(x[1])}</li>`).join('')}</ul>`:'<p class="muted">Everything a good brief needs is here.</p>'}`;
}
function sendStats(){
  const ins=S.instructions;if(!ins.length)return '';
  let open=0,late=0,asked=0,done=0;const times=[];
  for(const i of ins){const rec=recipients(i);let waiting=0;for(const u of rec){asked++;const first=S.subs.filter(s=>s.instructionId===i.id&&s.userId===u.id).sort((a,b)=>a.createdAt-b.createdAt)[0];if(first){done++;times.push(first.createdAt-i.createdAt)}else waiting++}if(waiting){open++;if(i.dueAt&&i.dueAt<Date.now())late++}}
  times.sort((a,b)=>a-b);const med=times.length?times[Math.floor(times.length/2)]:null;
  const st=(l,v,s,c)=>`<div class="stat"><div class="eyebrow">${l}</div><div class="n"${c?` style="color:${c}"`:''}>${v}</div><span class="muted mono" style="font-size:.75rem">${s}</span></div>`;
  return `<div class="stats">${st('Still open',open,'of '+ins.length+' sent')}${st('Past deadline',late,late?'chase these first':'none late',late?'var(--danger)':'')}${st('Answered',asked?Math.round(done/asked*100)+'%':'–',done+' of '+asked+' requests')}${st('Typical reply time',med===null?'–':ovcDur(med),'from sending to first reply')}</div>`;
}
function insRowAdmin(i){
  const rec=recipients(i);const done=rec.filter(u=>responded(i.id,u.id)).length;const pct=rec.length?Math.round(done/rec.length*100):0;
  return `<button class="item" data-act="go" data-route="ins" data-param="${i.id}"><div class="item-top"><h3>${esc(i.title)}</h3><span class="mono muted">${fmtDate(i.createdAt)}</span></div>
    <div class="row">${priTag(i)}${dueTag(i,done===rec.length&&rec.length>0)}${targetChips(i)}</div><div class="row" style="gap:12px"><div class="bar" style="flex:1;min-width:120px"><i style="width:${pct}%"></i></div><span class="mono muted">${done}/${rec.length} responded</span></div></button>`;
}
function inboxHTML(){
  const list=myInstructions();
  if(!list.length)return empty('No instructions yet','When the Super Admin sends you a brief, it shows up here.');
  const pr=i=>(PRI[i.priority]||PRI.normal)[1],todo=list.filter(i=>!responded(i.id)),late=todo.filter(i=>isLate(i)).length;
  const sorted=list.slice().sort((a,b)=>responded(a.id)-responded(b.id)||pr(a)-pr(b)||(a.dueAt||Infinity)-(b.dueAt||Infinity)||b.createdAt-a.createdAt);
  return `<div class="stats"><div class="stat"><div class="eyebrow">To do</div><div class="n">${todo.length}</div></div><div class="stat"><div class="eyebrow">Past deadline</div><div class="n"${late?' style="color:var(--danger)"':''}>${late}</div></div><div class="stat"><div class="eyebrow">Done</div><div class="n">${list.length-todo.length}</div></div></div>
  <div class="list">${sorted.map(i=>{const d=responded(i.id);return `<button class="item${!d&&isLate(i)?' late':''}" data-act="go" data-route="ins" data-param="${i.id}"><div class="item-top"><h3>${esc(i.title)}</h3><span class="row" style="gap:6px">${priTag(i)}${dueTag(i,d)}<span class="pill ${d?'done':'new'}">${d?'Responded':'To do'}</span></span></div><p class="snippet">${esc(i.body)}</p><span class="mono muted">Sent ${fmtDate(i.createdAt)}</span></button>`}).join('')}</div>`;
}
function allNotes(){return S.comments.filter(c=>c.userId!==S.me.id).sort((a,b)=>b.createdAt-a.createdAt)}
function unreadNotes(){return allNotes().filter(c=>!S.reads.has(c.id))}
function notesHTML(){
  const l=allNotes(),u=unreadNotes().length;
  if(!l.length)return empty('No notifications yet',isAdmin()?'When a team member replies to a comment, it shows here.':'When the Super Admin comments on your tasks, it shows here.');
  return `<div class="row" style="justify-content:space-between"><span class="muted">${u?u+' unread':'All read'}</span>${u?'<button class="btn sm" data-act="note-all">Mark all as read</button>':''}</div><div class="list">${l.map(c=>{
    const sub=S.subs.find(x=>x.id===c.submissionId);const ins=sub&&sub.instructionId&&S.instructions.find(i=>i.id===sub.instructionId);
    const on=!S.reads.has(c.id);
    const where=!sub?'a deleted task':sub.instructionId?`"${esc(ins?ins.title:'deleted instruction')}"`:'an upload';
    const who=isAdmin()&&sub?` · task by ${esc(sub.username)}`:'';
    return `<button class="item note${on?' unread':''}" data-act="open-note" data-id="${c.id}"><div class="item-top"><span><b>${esc(c.username)}</b> commented on ${where}${who}</span><span class="mono muted">${fmtDate(c.createdAt)}</span></div><p class="body-text note-snip">${esc(c.body.length>160?c.body.slice(0,160)+'…':c.body)}</p><span class="muted" style="font-size:.85rem">${on?'New · ':''}Click to open the conversation</span></button>`}).join('')}</div>`;
}
async function markRead(ids){ids=ids.filter(i=>!S.reads.has(i));if(!ids.length)return;ids.forEach(i=>S.reads.add(i));S.lastJson='';try{await api('POST','/api/submissions',{action:'read',ids})}catch(e){}}
function notifyNew(){
  const n=unreadNotes().length;
  document.title=(n?'('+n+') ':'')+document.title.replace(/^\(\d+\) /,'');
  if(S.seenUnread!==null&&n>S.seenUnread)toast('New comment — open Notifications');
  S.seenUnread=n;
}
function updateIns(){
  const i=S.instructions.find(x=>x.id===S.param);
  if(!i){$('#live').innerHTML=empty('Instruction not found','It may have been deleted.');$('#live2').innerHTML='';document.querySelectorAll('[data-form="up-resp"]').forEach(f=>f.closest('.panel').hidden=true);return}
  const head=`<div class="panel"><div class="item-top"><div style="display:grid;gap:6px;min-width:0"><span class="eyebrow">Instruction · ${fmtDate(i.createdAt)}</span><h1>${esc(i.title)}</h1></div>
    ${isAdmin()?`<button class="btn sm danger" data-act="del-ins" data-id="${i.id}">Delete</button>`:''}</div><p class="body-text">${esc(i.body)}</p>${i.dueAt||priTag(i)?`<div class="row"><span class="eyebrow">Deadline</span>${i.dueAt?`<b>${esc(dayLabel(i.dueAt))}</b>`:'<span class="muted">none</span>'}${dueTag(i,!isAdmin()&&responded(i.id))}${priTag(i)}</div>`:''}<div class="row"><span class="eyebrow">Sent to</span>${targetChips(i)}</div></div>`;
  if(isAdmin()){
    const rec=recipients(i);const subs=S.subs.filter(s=>s.instructionId===i.id);
    $('#live').innerHTML=head+`<div class="panel"><h2>Who has responded</h2>${rec.length?`<div class="checks">${rec.map(u=>`<span class="check" style="cursor:default">${responded(i.id,u.id)?'<span class="pill done">Done</span>':isLate(i,u.id)?'<span class="pill late">Late</span>':'<span class="pill new">Waiting</span>'}<span class="mono">${esc(u.username)}</span></span>`).join('')}</div>`:'<p class="muted">Nobody currently holds the roles or names this was sent to.</p>'}</div>`;
    $('#live2').innerHTML=`<section style="display:grid;gap:12px"><h2>Responses (${subs.length})</h2>${listOrEmpty(subs,'No responses yet','Files sent back for this instruction appear here.',true)}</section>`;
  }else{
    $('#live').innerHTML=head;
    $('#live2').innerHTML=`<section style="display:grid;gap:12px"><h2>Your responses</h2>${listOrEmpty(S.subs.filter(s=>s.instructionId===i.id&&s.userId===S.me.id),'You have not responded yet','Use the form above to send your files.',true)}</section>`;
  }
}
function teamHTML(){
  return `<div class="roles">${ROLES.map(r=>{const us=S.users.filter(u=>u.role===r.key);return `<div class="role-card" style="--rc:var(${r.tok})"><div class="item-top"><h3>${r.label}</h3><span class="mono muted">${us.length}</span></div>${us.length?`<ul>${us.map(u=>`<li>${esc(u.username)}${S.me.id===u.id?' <span class="muted">(you)</span>':''}</li>`).join('')}</ul>`:'<p class="muted" style="font-size:.85rem">No one in this role yet.</p>'}</div>`}).join('')}</div>`;
}
function updateSend(){
  const ppl=S.users.filter(u=>u.role!=='super_admin');
  $('#in-people').innerHTML=ppl.length?`<div class="people">${ppl.map(u=>`<label class="check"><span class="row" style="gap:8px"><input type="checkbox" id="pu-${u.id}" value="${u.id}" data-act="pick-user" ${S.sendUsers.has(u.id)?'checked':''}><span class="mono">${esc(u.username)}</span></span>${roleChip(u.role)}</label>`).join('')}</div>`:'<p class="muted">Add team members on the Users page first.</p>';
  updateSendCount();
  if(S.sendDraft){const d=S.sendDraft;S.sendDraft=null;$('#in-t').value=d.title;$('#in-b').value=d.body;$('#in-pri').value=d.priority||'normal';if(d.days)$('#in-due').value=isoDay(Date.now()+d.days*864e5)}
  briefQ();
  $('#live').innerHTML=sendStats()+`<section style="display:grid;gap:12px"><h2>Sent instructions</h2>${S.instructions.length?`<div class="list">${S.instructions.map(insRowAdmin).join('')}</div>`:empty('Nothing sent yet','Instructions you send appear here with their response progress.')}</section>`;
}
function updateSendCount(){
  const n=recipients({roles:[...S.sendRoles],userIds:[...S.sendUsers]}).length;
  const el=$('#in-count');if(el)el.textContent=n?`Reaches ${n} ${n===1?'person':'people'}`:'Choose at least one role or person';
}
function updateContent(){
  const fu=$('#f-user');const opts=S.users.filter(u=>u.role!=='super_admin'&&(!S.fRole||u.role===S.fRole));
  if(S.fUser&&!opts.some(u=>u.id===S.fUser))S.fUser='';
  fu.innerHTML=`<option value="">Everyone</option>`+opts.map(u=>`<option value="${u.id}" ${S.fUser===u.id?'selected':''}>${esc(u.username)}</option>`).join('');
  const list=S.subs.filter(s=>(!S.fRole||s.role===S.fRole)&&(!S.fUser||s.userId===S.fUser)&&(!S.fKind||(S.fKind==='resp'?!!s.instructionId:!s.instructionId)));
  $('#live').innerHTML=listOrEmpty(list,'Nothing matches','Change the filters, or wait for your team to upload.');
}
// ---------- User privileges: detailed, per person, down to single Odoo tabs ----------
const PR_ODOO=[
  ['brief','Executive brief','Management report',[['brief','Executive brief','Health score, priorities, growth, cash and the statements in one report']]],
  ['supply','Supply','Buying and stock',[['suppliers','Suppliers','Who you buy from, how much and price changes'],['raw','Raw materials','Raw material stock and use'],['packaging','Packaging','Packaging stock and use'],['finished','Finished goods','Finished product stock and cover'],['inventory','All stock','Every product in stock with value']]],
  ['sales','Sales','Customers and team',[['policy','Sales plan & KPIs','Monthly targets, KPIs and pay for each channel, salesperson, district and distributor'],['prices','Price list','Every product with its barcode, price and the price after each distributor and pharmacy slab'],['live','Live tracker','Today and this month for each salesperson, against target'],['sales','Sales','Sales, top products and top customers'],['distributors','Distributors','Each distributor\'s orders and trend'],['people','Salespeople','Each salesperson\'s results and targets']]],
  ['field','BLESS field','Field force from BLESS\'s Odoo',[['plan','Targets & plan','Suggested and edited monthly and yearly targets, and each person\'s plan to reach them'],['org','Channels & teams','Sales by channel, manager, team and rep, with targets and new clients'],['visits','Visits','Visits made against target, strike rate, shelf checks, out-of-stock items, coaching'],['customers','Customers & zones','Zones, pinned shops, overdue visits, customer types'],['delivery','Delivery & cars','Car runs, failed deliveries, collections, packing queue, trackers'],['deals','Discounts & bonus','Discount bands, monthly levels and customers\' bonus'],['quality','Cancels, returns & checks','Cancellations, returns, rejected orders and suspicious GPS'],['online','Online','Shopify, noon (orders, fees, stock), ABC Cargo statements'],['app','Sales app','Who uses the sales and driver apps, work the phones sent'],['gifts','Gifts & samples','Gift budgets, requests and marketing materials'],['make','Production & stock count','Production plan batches, stocktake and warehouse differences'],['eta','E-invoicing (ETA)','Sales and VAT at the tax authority against Odoo']]],
  ['finance','Finance','Money and statements',[['profit','Cost & profit','Margins by product and customer'],['cash','Cash flow','Cash in and out, and what each distributor paid and still owes'],['in','Money in','Customer invoices and what is owed'],['out','Money out','Supplier bills and payments'],['trial','Trial balance','Every account\'s balance'],['pnl','Profit & loss','Income statement'],['balance','Balance sheet','Assets, debts and equity']]],
  ['team','Team','People',[['hr','Employees','Staff list from Odoo']]],
];
const PR_TABS=PR_ODOO.flatMap(g=>g[3].map(t=>t[0]));
const PR_TOP=[
  ['dash','Dashboards','All together page: Shopify, Odoo and Meta Ads side by side. Includes all three reports.','dash'],
  ['shop','Shopify','Online store sales, funnel, products, customers and profit.','shop'],
  ['meta','Meta Ads','Facebook and Instagram campaigns, spend and results.','meta'],
];
const PR_PRESETS=[
  ['sales','Sales view',['odoo:brief','odoo:sales','odoo:distributors','odoo:people']],
  ['supply','Supply view',['odoo:suppliers','odoo:raw','odoo:packaging','odoo:finished','odoo:inventory']],
  ['finance','Finance view',['odoo:brief','odoo:profit','odoo:in','odoo:out','odoo:trial','odoo:pnl','odoo:balance']],
  ['marketing','Marketing view',['shop','meta']],
  ['all','Everything',['dash','shop','odoo','meta','act']],
];
const PR_ALWAYS=[['Instructions','Their inbox, replies and uploads'],['Catalogue','View products, codes and design files'],['Bless Game','Play and see the leaderboard'],['Notifications','Comments on their work'],['Their avatar','Make and edit it']];
const PR_ADMIN=[['Team overview','Everyone\'s work and progress'],['Evaluation','Monthly ratings'],['All content','Every file uploaded'],['Users & privileges','Accounts, roles and passwords'],['Growth radar','Hidden sales opportunities'],['Order forecast','What to order and how much'],['Catalogue editing','Change products and files']];
S.pr=S.pr||{open:new Set(),q:'',role:''};
// what a person can open, worked out from their saved list
function prState(u){
  const have=new Set(Array.isArray(u.reports)?u.reports:[]),ceo=u.role==='ceo';
  const dash=ceo||have.has('dash'),odooAll=dash||have.has('odoo');
  const tab=t=>odooAll||have.has('odoo:'+t);
  return {have,ceo,dash,odooAll,tab,quote:have.has('quote'),shop:dash||have.has('shop'),meta:dash||have.has('meta'),act:have.has('act'),sheet:have.has('sheet'),mkt:ceo||have.has('mkt')||have.has('mkt_edit'),mktEdit:have.has('mkt_edit'),mon:have.has('monitor'),monShots:have.has('monitor_screens'),nTabs:PR_TABS.filter(tab).length};
}
// keep the stored list tidy: every tab ticked becomes plain 'odoo'
function prNormal(set){
  const tabs=PR_TABS.filter(t=>set.has('odoo:'+t));
  if(set.has('odoo')||tabs.length===PR_TABS.length){PR_TABS.forEach(t=>set.delete('odoo:'+t));set.add('odoo')}
  return [...set];
}
function prToggle(u,key,on){
  const st=prState(u),set=new Set(st.have);
  const expandOdoo=()=>{if(set.has('odoo')){set.delete('odoo');PR_TABS.forEach(t=>set.add('odoo:'+t))}};
  if(key==='odoo'){PR_TABS.forEach(t=>set.delete('odoo:'+t));on?set.add('odoo'):set.delete('odoo')}
  else if(key.startsWith('grp:')){const g=PR_ODOO.find(x=>x[0]===key.slice(4));expandOdoo();g[3].forEach(([t])=>on?set.add('odoo:'+t):set.delete('odoo:'+t))}
  else if(key.startsWith('odoo:')){expandOdoo();on?set.add(key):set.delete(key)}
  else on?set.add(key):set.delete(key);
  privSave(u.id,prNormal(set));
}
const PR_ICO={mkt:'<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1Z"/><path d="M15 9a3 3 0 0 1 0 6"/>',monitor:'<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',quotes:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h4"/>',quote:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h6M9 16h4"/>',dash:'<path d="M4 13h6V4H4zM14 20h6v-9h-6zM14 4v4h6V4zM4 20h6v-4H4z"/>',shop:'<path d="M5 8h14l-1.4 11.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',meta:'<path d="M3 12c2-5 5-6 7-2s5 7 8 2 1-7-2-5-6 9-9 9-4-2-4-4z"/>',odoo:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',act:'<path d="M3 12h4l3 7 4-14 3 7h4"/>',sheet:'<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.500 4 4"/>',lock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',ok:'<path d="m5 12 4 4 10-10"/>'};
const prIco=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PR_ICO[k]||''}</svg>`;
function prSwitch(u,key,on,locked,title,desc,ico,warn){
  return `<label class="pr-sw${on?' on':''}${locked?' locked':''}${warn?' warn':''}"><span class="pr-ic">${prIco(ico)}</span><span class="pr-tx"><b>${title}</b><small>${desc}</small></span><input type="checkbox" data-pr="${u.id}" data-k="${key}" ${on?'checked':''} ${locked?'disabled':''}><i class="pr-tg" aria-hidden="true"></i></label>`;
}
function prCard(u){
  const st=prState(u),open=S.pr.open.has(u.id);
  const chips=[];
  if(st.dash)chips.push(['Dashboards','dash']);else{if(st.shop)chips.push(['Shopify','shop']);if(st.meta)chips.push(['Meta Ads','meta'])}
  if(!st.dash&&st.nTabs)chips.push([st.odooAll?'Odoo: all tabs':`Odoo: ${st.nTabs} of ${PR_TABS.length} tabs`,'odoo']);
  if(st.quote)chips.push(['Quotations','quote']);if(st.mktEdit)chips.push(['Edits marketing plan','mkt']);else if(st.mkt&&!st.ceo)chips.push(['Marketing plan','mkt']);if(st.mon)chips.push([st.monShots?'Team Monitor + screenshots':'Team Monitor','monitor']);if(st.act)chips.push(['Activity','act']);if(st.sheet)chips.push(['Edits courier sheet','sheet']);
  const total=3+PR_TABS.length+3,got=(st.shop?1:0)+(st.meta?1:0)+(st.dash?1:0)+st.nTabs+(st.act?1:0)+(st.sheet?1:0)+(st.quote?1:0);
  const pct=Math.round(got/total*100);
  const head=`<button type="button" class="pr-head" data-act="pr-open" data-id="${u.id}" aria-expanded="${open}">
    <span class="pr-av">${avatarSVG(u.avatar)}</span>
    <span class="pr-who"><span class="row" style="gap:8px"><b>${esc(u.username)}</b>${roleChip(u.role)}</span>
      <span class="pr-chips">${chips.length?chips.map(([t,k])=>`<span class="pr-chip k-${k}">${prIco(k)}${t}</span>`).join(''):'<span class="pr-none">No reports yet: only the everyday pages</span>'}</span></span>
    <span class="pr-meter"><span class="pr-ring" style="--p:${pct}"><b>${got}</b></span><small>of ${total} items</small></span>
    <span class="pr-chev" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span>
  </button>`;
  if(!open)return `<section class="pr-card" data-name="${esc(u.username.toLowerCase())}" data-role="${u.role}">${head}</section>`;
  const ceoNote=st.ceo?'Included with the CEO role':'';
  const odooGroups=PR_ODOO.map(([g,label,sub,tabs])=>{
    const n=tabs.filter(([t])=>st.tab(t)).length,all=n===tabs.length,some=n&&!all;
    return `<div class="pr-og${n?' on':''}"><label class="pr-ogh"><input type="checkbox" data-pr="${u.id}" data-k="grp:${g}" ${all?'checked':''} ${st.dash?'disabled':''} ${some?'data-mixed="1"':''}><span><b>${label}</b><small>${sub} · ${n} of ${tabs.length}</small></span></label>
      <div class="pr-tabs">${tabs.map(([t,tl,td])=>`<label class="pr-tab${st.tab(t)?' on':''}" title="${esc(td)}"><input type="checkbox" data-pr="${u.id}" data-k="odoo:${t}" ${st.tab(t)?'checked':''} ${st.dash?'disabled':''}><span class="pr-box">${prIco('ok')}</span><span><b>${tl}</b><small>${td}</small></span></label>`).join('')}</div></div>`;
  }).join('');
  const others=S.users.filter(x=>x.id!==u.id&&x.role!=='super_admin');
  return `<section class="pr-card open" data-name="${esc(u.username.toLowerCase())}" data-role="${u.role}">${head}
  <div class="pr-body">
    <div class="pr-tools">
      <div class="pr-presets"><span class="eyebrow">Quick set</span>${PR_PRESETS.map(([k,l])=>`<button type="button" class="pr-pre" data-act="pr-preset" data-id="${u.id}" data-p="${k}" ${st.ceo&&k!=='all'?'disabled':''}>${l}</button>`).join('')}<button type="button" class="pr-pre clear" data-act="pr-preset" data-id="${u.id}" data-p="none">Clear all</button></div>
      ${others.length?`<label class="pr-copy"><span class="eyebrow">Copy from</span><select class="select" data-prcopy="${u.id}"><option value="">Choose a person…</option>${others.map(x=>`<option value="${x.id}">${esc(x.username)}</option>`).join('')}</select></label>`:''}
    </div>
    <div class="pr-sec"><h4>Business reports <span>view only</span></h4><div class="pr-sws">
      ${PR_TOP.map(([k,t,d,ic])=>prSwitch(u,k,k==='dash'?st.dash:st[k],st.ceo||(k!=='dash'&&st.dash),t,st.ceo?ceoNote:(k!=='dash'&&st.dash?'Included with Dashboards':d),ic)).join('')}
    </div></div>
    <div class="pr-sec"><div class="pr-sech"><h4>Odoo <span>${st.nTabs} of ${PR_TABS.length} tabs · view only</span></h4>${prSwitch(u,'odoo',st.odooAll,st.ceo||st.dash,'Every Odoo tab',st.ceo?ceoNote:st.dash?'Included with Dashboards':'Also gives tabs added later','odoo')}</div>
      <div class="pr-ogs">${odooGroups}</div>
      <p class="pr-lock">${prIco('lock')}Growth radar and Order forecast stay Super Admin only.</p></div>
    <div class="pr-sec"><h4>Quotations</h4><div class="pr-sws">${prSwitch(u,'quote',st.quote,false,'Create quotations','Make quotations for distributors and customers, send them for approval and convert approved ones to invoices. They see only their own.','quotes')}<div class="pr-info">${u.role==='finance'||u.role==='ceo'?'<b>Approves quotations</b> as '+(u.role==='finance'?'Finance':'CEO')+' and sees every quotation and invoice.':u.role==='warehouse'?'<b>Warehouse role:</b> sees the warehouse queue and moves orders from ready to transferred.':'Approvals are done by Finance, the CEO and the Super Admin. The Warehouse role prepares invoices.'}</div></div></div>
    <div class="pr-two"><div class="pr-sec"><h4>Team</h4><div class="pr-sws">${prSwitch(u,'act',st.act,false,'Activity','Who used the hub, when, on which device and for how long.','act')}</div></div>
    <div class="pr-sec"><h4>Editing rights <span class="w">can change data</span></h4><div class="pr-sws">${prSwitch(u,'sheet',st.sheet,false,'Edit courier sheet','Add, change and delete orders in the courier sheet (Shopify profit). Give this only to the person who manages deliveries.','sheet',true)}</div></div></div>
    <div class="pr-two"><div class="pr-sec"><h4>Marketing plan</h4><div class="pr-sws">${prSwitch(u,'mkt',st.mkt,st.ceo||st.mktEdit,'See the marketing plan',st.ceo?'The CEO always sees it.':st.mktEdit?'Included with Edit.':'Read the yearly plan: months, items, budget and results.','mkt')}${prSwitch(u,'mkt_edit',st.mktEdit,false,'Edit the marketing plan','Fill in and change months, quarters, items, budget and results. Customizing sections stays with you.','mkt',true)}</div></div>
    <div class="pr-sec"><h4>Team Monitor</h4><div class="pr-sws">${prSwitch(u,'monitor',st.mon,false,'Team Monitor','Live status, apps, websites and timelines of the team; nudge and clock out.','monitor')}${prSwitch(u,'monitor_screens',st.monShots,!st.mon,'See screenshots','Screenshots and instant snapshots (needs Team Monitor).','monitor',true)}</div></div></div>
    <div class="pr-fixed"><div><h4>${prIco('ok')}Always open to everyone</h4><ul>${PR_ALWAYS.map(([a,b])=>`<li><b>${a}</b><small>${b}</small></li>`).join('')}</ul></div><div><h4>${prIco('lock')}Super Admin only</h4><ul>${PR_ADMIN.map(([a,b])=>`<li><b>${a}</b><small>${b}</small></li>`).join('')}</ul></div></div>
  </div></section>`;
}
function privHTML(){
  const people=S.users.filter(u=>u.role!=='super_admin');
  if(!people.length)return empty('No users yet','Add people in Users, then choose what they can open here.');
  const P=S.pr,roles=[...new Set(people.map(u=>u.role))];
  const withAny=people.filter(u=>{const st=prState(u);return st.quote||st.dash||st.shop||st.meta||st.nTabs||st.act||st.sheet}).length;
  const editors=people.filter(u=>prState(u).sheet).length,odooP=people.filter(u=>prState(u).nTabs).length;
  const stats=[[people.length,'People'],[withAny,'Can open reports'],[odooP,'See Odoo'],[editors,'Can edit data']];
  return `<div class="pr-top"><div class="pr-stats">${stats.map(([n,l])=>`<div><b>${n}</b><small>${l}</small></div>`).join('')}</div>
    <div class="pr-filter"><input class="input" id="pr-q" placeholder="Search people…" value="${esc(P.q)}" autocomplete="off"><select class="select" id="pr-role"><option value="">All roles</option>${roles.map(r=>`<option value="${r}" ${P.role===r?'selected':''}>${esc((ROLE[r]||{}).label||r)}</option>`).join('')}</select><button type="button" class="btn sm" data-act="pr-expand">${P.open.size>=people.length?'Collapse all':'Expand all'}</button></div></div>
    <p class="muted pv-note">Super Admins always see everything. Everyone with a report can only view it, except the courier sheet editing right. Changes save at once and apply the next time the person opens the hub or reloads.</p>
    <div class="pr-list">${people.map(prCard).join('')}</div>`;
}
function prFilter(){
  const q=S.pr.q.trim().toLowerCase(),r=S.pr.role;
  document.querySelectorAll('.pr-card').forEach(c=>{c.hidden=!!((q&&!c.dataset.name.includes(q))||(r&&c.dataset.role!==r))});
  document.querySelectorAll('.pr-ogh input[data-mixed]').forEach(i=>i.indeterminate=true);
}
async function privSave(id,list){
  const u=userById(id);if(!u)return;const old=u.reports;u.reports=list;update();
  try{await api('PATCH','/api/users',{id,reports:list});await sync();toast(`Saved for ${u.username}`)}catch(x){u.reports=old;update();toast(x.message||'Could not save')}
}
function usersHTML(){
  const admins=S.users.filter(u=>u.role==='super_admin').length;
  return `<div class="tablewrap"><table><thead><tr><th>Username</th><th>Role</th><th>Password</th><th></th></tr></thead><tbody>${S.users.map(u=>{
    const self=u.id===S.me.id;const lastAdmin=u.role==='super_admin'&&admins<=1;
    return `<tr><td><span class="mono">${esc(u.username)}</span>${self?' <span class="muted">(you)</span>':''}</td>
    <td><select class="select" id="role-of-${u.id}" data-act="set-role" data-id="${u.id}" ${lastAdmin?'disabled title="The hub needs at least one Super Admin"':''} aria-label="Role for ${esc(u.username)}">${ROLES.map(r=>`<option value="${r.key}" ${u.role===r.key?'selected':''}>${r.label}</option>`).join('')}</select></td>
    <td>${S.pwOpen===u.id?`<form class="pwrow" data-form="pw" data-id="${u.id}"><input class="input" id="pw-${u.id}" type="text" minlength="4" placeholder="New password" autocomplete="off" required><button class="btn sm primary" type="submit">Save</button><button class="btn sm ghost" type="button" data-act="pw-close">Cancel</button></form>`:`<button class="btn sm" data-act="pw-open" data-id="${u.id}">Change password</button>`}</td>
    <td style="text-align:right">${self||lastAdmin?'':`<button class="btn sm danger" data-act="del-user" data-id="${u.id}">Remove</button>`}</td></tr>`}).join('')}</tbody></table></div>`;
}

/* ---------- submissions ---------- */
function empty(t,s){return `<div class="empty"><b>${esc(t)}</b><span>${esc(s)}</span></div>`}
function listOrEmpty(list,t,s,hideIns){return list.length?`<div class="list">${list.map(x=>subHTML(x,hideIns)).join('')}</div>`:empty(t,s)}
function subHTML(s,hideIns){
  const ins=s.instructionId&&S.instructions.find(i=>i.id===s.instructionId);
  const canDel=isAdmin()||s.userId===S.me.id;
  const ctx=hideIns?'':s.instructionId?`<button class="btn sm ghost" style="padding:0;justify-content:flex-start" data-act="go" data-route="ins" data-param="${s.instructionId}">Re: ${esc(ins?ins.title:'deleted instruction')}</button>`:'<span class="muted" style="font-size:.85rem">Upload without instruction</span>';
  return `<article class="item" id="sub-${s.id}"><div class="item-top"><div class="row" style="gap:8px"><span class="mono">${esc(s.username)}</span>${roleChip(s.role)}</div><div class="row" style="gap:8px"><span class="mono muted">${fmtDate(s.createdAt)}</span>${(s.files||[]).length>1?`<button class="btn sm" data-act="sel-sub" data-id="${s.id}">Select all files</button>`:''}${canDel?`<button class="btn sm danger" data-act="del-sub" data-id="${s.id}">Delete</button>`:''}</div></div>
    ${ctx}${s.note?`<p class="body-text">${esc(s.note)}</p>`:''}
    ${isAdmin()&&s.instructionId?`<div class="rate"><span class="eyebrow">Speed</span><input class="input ev-speed" type="number" min="0" max="100" placeholder="–" data-ins="${s.instructionId}" data-user="${s.userId}" value="${(()=>{const x=(S.speeds||[]).find(z=>z.instructionId===s.instructionId&&z.userId===s.userId);return x&&x.score!==null?x.score:''})()}" aria-label="Speed percentage"><span class="muted">%</span><button class="btn sm primary" data-act="ev-save-speed">Save</button></div>`:''}
    ${isAdmin()&&s.instructionId?`<div class="rate"><span class="eyebrow">Accuracy</span><input class="input ev-rate" type="number" min="0" max="100" placeholder="–" data-id="${s.id}" value="${s.rating===null||s.rating===undefined?'':s.rating}" aria-label="Accuracy percentage"><span class="muted">%</span>${[100,75,50,0].map(v=>`<button type="button" class="btn sm" data-act="ev-quick" data-v="${v}">${v}</button>`).join('')}<button class="btn sm primary" data-act="ev-save-rate">Save</button></div>`:''}
    ${(s.files||[]).length?`<div class="files">${s.files.map(fileHTML).join('')}</div>`:''}${threadHTML(s)}</article>`;
}
function threadHTML(s){
  const cs=S.comments.filter(c=>c.submissionId===s.id),rv=S.revs.filter(r=>r.submissionId===s.id).sort((a,b)=>b.savedAt-a.savedAt);
  const open=!!S.thr[s.id],mine=s.userId===S.me.id;
  const label=`Conversation${cs.length?' ('+cs.length+')':''}${rv.length?' · edited '+rv.length+'×':''}`;
  let h=`<button type="button" class="btn sm thr-btn" data-act="thr" data-id="${s.id}" aria-expanded="${open}">${open?'Hide':'Open'} ${label}</button>`;
  if(!open)return h;
  const msgs=cs.length?cs.map(c=>`<div class="cmt${c.userId===S.me.id?' me':''}"><div class="cmt-h"><b>${esc(c.username)}</b>${roleChip(c.role)}<span class="mono muted">${fmtDate(c.createdAt)}</span></div><p class="body-text">${esc(c.body)}</p></div>`).join(''):'<p class="muted" style="font-size:.9rem">No comments yet.</p>';
  const hist=rv.length?`<details class="hist"><summary>Earlier versions (${rv.length})</summary>${rv.map(r=>`<div class="rev"><span class="mono muted">Saved ${fmtDate(r.savedAt)}</span>${r.note?`<p class="body-text">${esc(r.note)}</p>`:'<p class="muted">(no note)</p>'}${(r.files||[]).length?`<div class="files">${r.files.map(fileHTML).join('')}</div>`:''}</div>`).join('')}</details>`:'';
  const amend=mine?(S.amend===s.id?`<div class="amend"><label class="eyebrow" for="am-n-${s.id}">Amend your task</label><textarea class="textarea" id="am-n-${s.id}" data-draft="am-${s.id}" style="min-height:70px">${esc(S.draft['am-'+s.id]!==undefined?S.draft['am-'+s.id]:s.note)}</textarea>
      <input type="file" multiple data-amfile="${s.id}" aria-label="Add files"><div class="err" id="am-e-${s.id}"></div>
      <div class="row"><button type="button" class="btn sm primary" data-act="am-save" data-id="${s.id}">Save changes</button><button type="button" class="btn sm ghost" data-act="am-cancel">Cancel</button><span class="muted" style="font-size:.85rem">The previous version stays in the history.</span></div></div>`
    :`<button type="button" class="btn sm" data-act="am-open" data-id="${s.id}">Amend this task</button>`):'';
  return h+`<div class="thread"><div class="cmts">${msgs}</div>
    <form class="cmt-form" data-form="cmt" data-id="${s.id}"><textarea class="textarea" data-draft="cm-${s.id}" style="min-height:56px" placeholder="${isAdmin()?'Comment on this task…':'Reply…'}" aria-label="Comment">${esc(S.draft['cm-'+s.id]||'')}</textarea><div class="row" style="justify-content:flex-end"><button class="btn sm primary" type="submit">Send comment</button></div></form>
    ${amend}${s.editedAt?`<span class="mono muted">Last edited ${fmtDate(s.editedAt)}</span>`:''}${hist}</div>`;
}
function fileHTML(f){
  const url=f.url;const ext=(f.name.split('.').pop()||'file').slice(0,5);
  const inner=f.type.startsWith('image/')?`<img src="${url}" alt="${esc(f.name)}" loading="lazy">`:f.type.startsWith('video/')?`<video src="${url}" muted preload="metadata"></video>`:`<span class="ext">${esc(ext)}</span>`;
  const on=S.sel.has(url);
  return `<div class="ftile${on?' on':''}"><a class="thumb" href="${url}" target="_blank" rel="noopener"><span class="frame">${inner}</span><span class="nm" title="${esc(f.name)}">${esc(f.name)}</span><span class="mono muted">${fmtSize(f.size||0)}</span></a>
    <label class="fsel" title="Select for bulk download"><input type="checkbox" data-act="sel-file" data-url="${esc(url)}" aria-label="Select ${esc(f.name)}" ${on?'checked':''}></label>
    <a class="fdl" href="${esc(dlUrl(url))}" download="${esc(f.name)}" title="Download ${esc(f.name)}" aria-label="Download ${esc(f.name)}"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2v8M4.5 7 8 10.5 11.5 7M3 13.5h10"/></svg></a></div>`;
}

/* ---------- Date range (shared by Shopify, Odoo and Meta Ads) ---------- */
const pad2=n=>String(n).padStart(2,'0');
const todayStr=()=>{const d=new Date();return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate())};
const lastDay=(y,m)=>new Date(y,m,0).getDate();
const MONTH_NAMES=['January','February','March','April','May','June','July','August','September','October','November','December'];
S.per={mode:'month',from:'',to:'',cmp:'smart',cfrom:'',cto:'',x:(()=>{try{return (localStorage.getItem('perx')||'').split(',').filter(k=>k==='hz'||k==='shop')}catch(e){return []}})()};
function perSet(mode,from,to){const t=todayStr();if(from>t)return false;S.per.mode=mode;S.per.from=from;S.per.to=to>t?t:to;return true}
function perMonth(y,m){return perSet('month',y+'-'+pad2(m)+'-01',y+'-'+pad2(m)+'-'+pad2(lastDay(y,m)))}
function perQuarter(y,q){const m=(q-1)*3+1;return perSet('quarter',y+'-'+pad2(m)+'-01',y+'-'+pad2(m+2)+'-'+pad2(lastDay(y,m+2)))}
(function(){const t=todayStr();perMonth(+t.slice(0,4),+t.slice(5,7))})();
/* Compare options. Shifted ones keep the same day numbers (or weekdays) so like is compared with like. */
const CMP_OPTS=[['smart','Smart pick'],['auto','Previous period'],['week','Same weekdays, week(s) before'],['month','Same days last month'],['year','Same days last year'],['custom','Another period…']];
function cmpShift(d,how,wk){
  const [y,m,dd]=d.split('-').map(Number);
  if(how==='week'){const t=new Date(Date.UTC(y,m-1,dd-7*(wk||1)));return t.toISOString().slice(0,10)}
  const Y=how==='year'?y-1:(m===1?y-1:y),M=how==='year'?m:(m===1?12:m-1);
  return Y+'-'+pad2(M)+'-'+pad2(Math.min(dd,lastDay(Y,M)))}
function cmpSmart(){
  const p=S.per,days=Math.round((Date.parse(p.to)-Date.parse(p.from))/864e5)+1,wd=new Date(p.from+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'long',timeZone:'UTC'});
  if(days===1)return ['week','same '+wd+' last week, because each weekday sells differently'];
  if(days<=7)return ['week','the same weekdays last week, so busy and quiet days line up'];
  if(p.mode==='quarter'||days>62)return ['year','the same dates last year, so seasons and holidays line up'];
  return ['month','the same dates last month, so the month-to-date pace lines up'];
}
function cmpRange(){
  const p=S.per;let how=p.cmp;
  if(how==='smart')how=cmpSmart()[0];
  if(how==='custom')return p.cfrom&&p.cto?[p.cfrom,p.cto]:null;
  if(how==='week'||how==='month'||how==='year'){const wk=Math.max(1,Math.ceil((Math.round((Date.parse(p.to)-Date.parse(p.from))/864e5)+1)/7));return [cmpShift(p.from,how,wk),cmpShift(p.to,how,wk)]}
  return null;
}
const odX=()=>S.route==='odoo'&&S.od&&['sales','distributors','people','profit'].includes(srvTab(S.od.tab));
function perQuery(){const p=S.per;let q='from='+p.from+'&to='+p.to;if(odX()&&p.x&&p.x.length)q+='&x='+p.x.join(',');if(p.mode!=='custom')q+='&kind='+p.mode;const c=cmpRange();if(c)q+='&cfrom='+c[0]+'&cto='+c[1];return q}
function perReload(refresh){S.route==='dash'?loadDash(!!refresh,true):S.route==='meta'?loadMeta(undefined,refresh):S.route==='odoo'?loadOdoo(undefined,refresh):loadShop()}
function curData(){return S.route==='dash'?S.dash.d.shop:S.route==='meta'?S.meta.data:S.route==='odoo'?S.od.data:(S.an.tab==='overview'?S.shop.data:S.an.data)}
function cmpText(){const d=curData();return (d&&d.compareText)||'the period before'}
function perMonthSel(){return S.per.mode==='month'?S.per.from.slice(0,7):''}
function dateBar(d){
  const p=S.per,t=todayStr(),Y=+t.slice(0,4),opt=(v,l,cur)=>`<option value="${v}" ${String(v)===String(cur)?'selected':''}>${esc(l)}</option>`;
  const years=n=>Array.from({length:n},(_,i)=>Y-i);
  let pick='';
  if(p.mode==='day')pick=`<input type="date" class="input" id="per-day" value="${p.from}" max="${t}" aria-label="Day">`;
  else if(p.mode==='month')pick=`<select class="select" id="per-m" aria-label="Month">${MONTH_NAMES.map((n,i)=>opt(i+1,n,+p.from.slice(5,7))).join('')}</select><select class="select" id="per-y" aria-label="Year">${years(6).map(y=>opt(y,y,p.from.slice(0,4))).join('')}</select>`;
  else if(p.mode==='quarter')pick=`<select class="select" id="per-q" aria-label="Quarter">${[1,2,3,4].map(q=>opt(q,'Q'+q,Math.floor((+p.from.slice(5,7)-1)/3)+1)).join('')}</select><select class="select" id="per-y" aria-label="Year">${years(6).map(y=>opt(y,y,p.from.slice(0,4))).join('')}</select>`;
  else pick=`<input type="date" class="input" id="per-from" value="${p.from}" max="${t}" aria-label="From"><span class="muted">to</span><input type="date" class="input" id="per-to" value="${p.to}" max="${t}" aria-label="To">`;
  const cust=p.cmp==='custom'?`<input type="date" class="input" id="per-cfrom" value="${p.cfrom}" max="${t}" aria-label="Compare from"><span class="muted">to</span><input type="date" class="input" id="per-cto" value="${p.cto}" max="${t}" aria-label="Compare to">`:'';
  const info=d&&d.period?`<span class="perinfo"><b>${esc(d.period.label)}</b> <span class="muted">(${d.period.days} day${d.period.days===1?'':'s'}) compared with</span> <b>${esc(d.compare.label)}</b>${d.period.clamped?' <span class="muted">· cut at today</span>':''}${p.cmp==='smart'?`<br><span class="muted">Smart pick: comparing with ${cmpSmart()[1]}.</span>`:''}</span>`:'';
  return `<div class="datebar"><div class="seg" role="tablist" aria-label="Period type">${[['day','Day'],['month','Month'],['quarter','Quarter'],['custom','Custom']].map(([k,l])=>`<button class="segb${p.mode===k?' on':''}" data-act="per-mode" data-mode="${k}" aria-pressed="${p.mode===k}">${l}</button>`).join('')}</div>
  <div class="row perpick">${pick}</div>
  <div class="row perpick"><label class="muted" for="per-cmp">Compare with</label><select class="select" id="per-cmp">${CMP_OPTS.map(([v,l])=>opt(v,l,p.cmp)).join('')}</select>${cust}</div>
  ${odX()?`<div class="row perpick perx"><span class="muted">Leave out</span>${[['hz','El Hafezeen'],['shop','Shopify orders (made by the Odoo bot)']].map(([k,l])=>`<label class="perx-c"><input type="checkbox" data-perx="${k}" ${(p.x||[]).includes(k)?'checked':''}> ${l}</label>`).join('')}</div>`:''}
  ${info}</div>`;
}
// product search in ranked tables: show the rows that match, hide the rest (rows past "show more" included)
document.addEventListener('input',ev=>{const t=ev.target;if(!t||!t.dataset||t.dataset.rkq===undefined)return;
  const id=t.dataset.rkq,q=t.value.trim().toLowerCase(),list=document.querySelector(`[data-rkl="${CSS.escape(id)}"]`);if(!list)return;
  let n=0;for(const r of list.querySelectorAll('.rkr[data-rkname]')){const ok=q?r.dataset.rkname.includes(q):!r.hasAttribute('data-more');r.hidden=!ok;if(ok&&q)n++;}
  const more=document.querySelector(`[data-act="see-more"][data-id="${CSS.escape(id)}"]`);if(more)more.style.display=q?'none':'';
  const c=document.querySelector(`[data-rkn="${CSS.escape(id)}"]`);if(c)c.textContent=q?(n?n+' found':'Nothing found'):'';});
function perChange(t){
  const p=S.per,v=t.value;
  if(t.id==='per-day'){if(!v)return;perSet('day',v,v)}
  else if(t.id==='per-m'||t.id==='per-y'){
    const m=t.id==='per-m'?+v:+document.getElementById('per-m').value,y=t.id==='per-y'?+v:+document.getElementById('per-y').value;
    if(!perMonth(y,m)){toast('That month has not started yet');return perRender()}}
  else if(t.id==='per-from'||t.id==='per-to'){
    let f=t.id==='per-from'?v:p.from,e=t.id==='per-to'?v:p.to;
    if(!f||!e)return;if(f>e){if(t.id==='per-from')e=f;else f=e}
    perSet('custom',f,e)}
  else if(t.dataset&&t.dataset.perx){const k=t.dataset.perx,x=new Set(p.x||[]);if(t.checked)x.add(k);else x.delete(k);p.x=[...x];try{localStorage.setItem('perx',p.x.join(','))}catch(e){}}
  else if(t.id==='per-cmp'){
    p.cmp=v;if(v==='custom'){const d=curData();p.cfrom=(d&&d.compare&&d.compare.from)||'';p.cto=(d&&d.compare&&d.compare.to)||''}}
  else if(t.id==='per-cfrom'||t.id==='per-cto'){
    let f=t.id==='per-cfrom'?v:p.cfrom,e=t.id==='per-cto'?v:p.cto;
    if(!f||!e)return;if(f>e){if(t.id==='per-cfrom')e=f;else f=e}
    p.cfrom=f;p.cto=e}
  perReload();
}
function perRender(){S.route==='dash'?dashFill():S.route==='meta'?renderMeta():S.route==='odoo'?renderOdoo():renderShop()}

/* ---------- Homepage + Dashboards (Shopify + Odoo + Meta together) ---------- */
const REPORTS=[
  {k:'dash',t:'Dashboards',d:'Shopify, Odoo and Meta Ads together in one report: sales, profit, ad spend and stock side by side.',ico:'dash',c:'#E8A598',feat:1,ceo:1},
  {k:'shop',t:'Shopify',d:'Sales, funnel, products, customers and retention.',ico:'shop',c:'#2DD4BF',ceo:1},
  {k:'odoo',t:'Odoo',d:'Supply, sales, stock and finance.',ico:'odoo',c:'#A78BFA',ceo:1},
  {k:'meta',t:'Meta Ads',d:'Facebook and Instagram ad spend and results.',ico:'meta',c:'#E8A598',ceo:1},
  {k:'home',t:'Team overview',d:'Needs attention, deliveries, and who is waiting.',ico:'home',c:'#F472B6'},
  {k:'eval',t:'Evaluation',d:'Monthly KPIs and team ranking.',ico:'eval',c:'#FBBF24'},
  {k:'content',t:'All content',d:'Every file and note your team added.',ico:'content',c:'#60A5FA'},
  {k:'act',t:'Activity',d:'Who used the hub, which pages and for how long.',ico:'act',c:'#34D399'},
  {k:'priv',t:'User privileges',d:'Choose exactly which reports each person can open.',ico:'users',c:'#C084FC',admin:1},
  {k:'mkt',t:'Marketing plan',d:'Every quarter and month: ideas, hero products, activations, content, budget and KPIs.',ico:'mkt',c:'#B9577D',ceo:1,mkt:1}
];
function hubHTML(){
  const list=REPORTS.filter(r=>r.admin?isAdmin():r.mkt?(isAdmin()||isCeo()||myReports().some(x=>x==='mkt'||x==='mkt_edit')):(isAdmin()||(isCeo()&&r.ceo)||canSee(r.k)&&GRANT.some(g=>g[0]===r.k)));
  const t=new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Cairo'});
  const tile=r=>`<button class="hub-t${r.feat?' feat':''}" style="--hc:${r.c}" data-act="go" data-route="${r.k}"><span class="kico" style="--kc:${r.c}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[r.ico]||NAV_ICON[r.ico]||''}</svg></span><span class="hub-tt">${r.t}</span><span class="hub-td">${r.d}</span><span class="hub-go">Open report <i>→</i></span></button>`;
  return `<div class="hub-bar">${brandHTML}<div class="row"><span class="muted">${esc(S.me.username)}</span>${roleChip(S.me.role)}<button class="btn sm so" data-act="theme-toggle">${theme()==='light'?'Dark':'Light'} mode</button><button class="btn sm so" data-act="logout">Sign out</button></div></div><div class="head"><div class="hub-hi"><button type="button" class="hub-av" data-act="avatar-edit" title="Edit my avatar">${avatarSVG(S.me.avatar)}</button><div><h1>Welcome, ${esc(S.me.username)}</h1><p>${t}. Choose a report to open.</p></div></div></div><div class="hub-grid">${list.map(tile).join('')}</div>`;
}
S.dash={d:{},err:{},done:{},busy:false,tok:0,at:0,focus:'all',trendM:'money',dayM:'revenue',dayCmp:true,off:{},prodBy:'revenue',prodQ:'',geo:'countries',campBy:'spend'};
const DC={shop:'#7FD1C0',odoo:'#B79CE0',meta:'#EE9F8E',good:'#6FCF9F',bad:'#F28B96',pink:'#E58FB0',blue:'#8FB4E8',amber:'#E8C27A'};
const DNAME={shop:'Shopify',meta:'Meta Ads',odoo:'Odoo profit',stock:'Odoo stock',sales:'Odoo sales',cash:'Odoo invoices'};
function dashJobs(){
  const q=perQuery();
  return [['shop','/api/shopify?only=summary&'+q],['meta','/api/meta?tab=overview&only=kpi,trend,campaigns,platform&'+q],
    ['odoo','/api/odoo?tab=profit&only=kpi,trend,cost&'+q],['stock','/api/odoo?tab=finished&only=kpi,sold&'+q],
    ['sales','/api/odoo?tab=sales&only=kpi&'+q],['cash','/api/odoo?tab=in&only=kpi,aging,overdue&'+q]];
}
async function dashGet(url,retry){
  try{const d=await api('GET',url,null,65000);if(d&&d.configured===false)throw new Error('Not connected yet. Add its keys in Vercel, then reload.');return d}
  catch(e){if(!retry&&/taking longer|Server error|went wrong|reach the server/i.test(e.message||'')){await new Promise(r=>setTimeout(r,4000));return dashGet(url,true)}throw e}
}
async function dashRun(key,force,tok){
  const D=S.dash,job=dashJobs().find(j=>j[0]===key);delete D.err[key];
  try{const d=await dashGet(job[1]+(force?'&refresh=1':''));if(tok!==D.tok)return;D.d[key]=d}
  catch(e){if(tok!==D.tok)return;D.err[key]=e.message||'Could not load'}
  D.done[key]=1;D.at=Date.now();dashFill();
}
async function loadDash(force,clear){
  const D=S.dash,tok=++D.tok;
  if(clear){D.d={};D.done={}}D.err={};D.busy=true;dashFill();
  const odooChain=async()=>{for(const k of ['odoo','stock','sales','cash'])await dashRun(k,force,tok)};
  await Promise.all([dashRun('shop',force,tok),dashRun('meta',force,tok),odooChain()]);
  if(tok===D.tok){D.busy=false;dashFill()}
}
let dashT=0;
function dashFill(){
  if(S.screen!=='app'||S.route!=='dash')return;const L=$('#live');if(!L)return;
  // Many answers can arrive within a moment of each other: draw once per frame.
  if(dashT)return;dashT=requestAnimationFrame(()=>{dashT=0;const y=window.scrollY,a=document.activeElement,aid=a&&a.id;L.innerHTML=dashHTML();dSizeCharts();window.scrollTo(0,y);if(aid){const n=document.getElementById(aid);if(n&&n.focus){n.focus();if(n.setSelectionRange&&typeof n.value==='string')n.setSelectionRange(n.value.length,n.value.length)}}});
}

/* ---- small helpers ---- */
const dSec=(d,id)=>((d&&d.sections)||[]).find(x=>x.id===id);
const dT=(d,l)=>pvTile(d,'kpi',l);
const dReady=k=>!!(S.dash.done[k]&&S.dash.d[k]);
const dCur=()=>{const D=S.dash.d;return (D.shop&&D.shop.currency)||(D.odoo&&D.odoo.currency)||(D.meta&&D.meta.currency)||''};
const dM=n=>pvCur(n,dCur());
const dMf=n=>{n=Number(n)||0;const c=dCur();try{return new Intl.NumberFormat('en-US',c?{style:'currency',currency:c,maximumFractionDigits:0}:{maximumFractionDigits:0}).format(n)}catch(e){return Math.round(n).toLocaleString()}};
const dMs=n=>{n=Number(n)||0;const c=dCur();try{return new Intl.NumberFormat('en-US',c?{style:'currency',currency:c,notation:'compact',maximumFractionDigits:1}:{notation:'compact',maximumFractionDigits:1}).format(n)}catch(e){return dN(n)}};
const dN=n=>{n=Number(n)||0;return Math.abs(n)>=1e6?(n/1e6).toFixed(1)+'M':Math.abs(n)>=1e4?(n/1e3).toFixed(1)+'K':Math.round(n).toLocaleString('en-US')};
const dX=n=>(Number(n)||0).toFixed(2)+'×';
const dP=n=>(Number(n)||0).toFixed(1)+'%';
const dDay=s=>new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const dWk=s=>new Date(s+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const dDaily=t=>!t||!t.daily?null:Array.isArray(t.daily)?{cur:t.daily,dates:null,prev:null}:t.daily;
const dDiv=(a,b)=>b?a/b:0;
const dIco=k=>`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]||NAV_ICON[k]||''}</svg>`;
function dGate(keys,fn,h){
  const D=S.dash;keys=[].concat(keys);const bad=keys.find(k=>D.err[k]);
  if(bad)return `<div class="dx-err"><b>Could not load ${DNAME[bad]||bad}.</b><span class="muted">${esc(D.err[bad])}</span><button class="btn sm" data-act="dash-retry" data-k="${bad}">Try again</button></div>`;
  if(!keys.every(dReady))return `<div class="dx-skel" style="height:${h||160}px"><span>Loading ${keys.filter(k=>!dReady(k)).map(k=>DNAME[k]).join(', ')}…</span></div>`;
  try{return fn()}catch(e){console.error(e);return '<p class="muted">This part could not be drawn with the data that came back.</p>'}
}
function dCard(title,sub,body,o={}){
  return `<section class="dx-card ${o.cls||''}" style="grid-column:span ${o.span||12}${o.color?';--dc:'+o.color:''}"><header class="dx-ch"><div><h3>${o.dot?`<i class="dx-dot" style="background:${o.dot}"></i>`:''}${title}</h3>${sub?`<p>${sub}</p>`:''}</div>${o.tools||''}</header>${body}</section>`;
}
function dStat(label,value,delta,goodDown,sub,color){
  return `<div class="dx-stat"${color?` style="--sc:${color}"`:''}><span>${label}</span><b class="${String(value).length>11?'long':String(value).length>9?'mid':''}">${value}</b><em>${delta===null||delta===undefined||!isFinite(delta)?'':chip(Math.round(delta*10)/10,goodDown)}${sub?`<small>${sub}</small>`:''}${Math.abs(delta||0)>400?'<small class="dx-warn" title="The period you compare with has very little data. Orders may not be synced that far back. Pick another comparison.">⚠ check comparison</small>':''}</em></div>`;
}
function dSeg(name,cur,opts){return `<div class="dx-seg" role="group">${opts.map(([v,l])=>`<button class="${cur===v?'on':''}" data-act="dx-set" data-k="${name}" data-v="${v}" aria-pressed="${cur===v}">${l}</button>`).join('')}</div>`}
const dClean=n=>{const m=String(n||'').match(/^\s*\[([^\]]+)\]\s*(.*)$/);return m?{code:m[1],name:m[2]||n}:{code:'',name:String(n||'')}};
function dTh(img,name,size,ph){
  if(!img)return ph&&name?`<span class="dx-th ph" style="--ts:${(size||34)}px" aria-hidden="true">${esc(String(name).trim().charAt(0).toUpperCase())}</span>`:'';size=size||34;const big=picUrl(img,1200),sm=picUrl(img,size*3);
  return `<button type="button" class="dx-th" style="--ts:${size}px" data-act="zoom" data-src="${esc(big)}" data-cap="${esc(name||'')}" aria-label="Enlarge picture of ${esc(name||'product')}" title="Click to enlarge"><img src="${esc(sm)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.closest('button').remove()"></button>`;
}
function zoomOpen(src,cap){
  zoomClose();const d=document.createElement('div');d.id='zoom';d.className='zoom';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label',cap||'Product picture');
  d.innerHTML=`<div class="zoom-box"><button type="button" class="zoom-x" data-act="zoom-close" aria-label="Close">✕</button><div class="zoom-img"><i class="pv-spin"></i><img src="${esc(src)}" alt="${esc(cap||'')}" referrerpolicy="no-referrer" onload="this.parentNode.classList.add('on')" onerror="this.parentNode.innerHTML='<p class=muted>The picture could not be loaded.</p>'"></div>${cap?`<p class="zoom-cap">${esc(cap)}</p>`:''}</div>`;
  d.addEventListener('click',e=>{if(e.target===d)zoomClose()});document.body.appendChild(d);document.body.classList.add('zoomed');
  const x=d.querySelector('.zoom-x');if(x)x.focus();
}
function dxModal(html,label){
  dxModalClose();const d=document.createElement('div');d.id='dxm';d.className='dxm';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');d.setAttribute('aria-label',label||'Details');
  d.innerHTML=`<div class="dxm-box"><button type="button" class="zoom-x" data-act="dxm-close" aria-label="Close">✕</button>${html}</div>`;
  d.addEventListener('click',e=>{if(e.target===d)dxModalClose()});document.body.appendChild(d);document.body.classList.add('zoomed');const x=d.querySelector('.zoom-x');if(x)x.focus();
}
function dxModalClose(){const d=document.getElementById('dxm');if(d)d.remove();if(!document.getElementById('zoom'))document.body.classList.remove('zoomed')}
const dAllBtn=(k,n,label)=>n>0?`<div class="dx-all"><button class="btn sm ghost" data-act="dx-all" data-k="${k}">View all${label?' '+label:''}${n?' ('+n+')':''} →</button></div>`:'';
function dAllModal(k){
  const m=dModel(),D=S.dash;let title='',sub='',body='';
  const bars=(rows,o)=>dBars(rows,o);
  if(k==='sold'){const sec=dSec(m.st,'sold'),rows=(sec&&sec.rows)||[];title='Best sellers in Odoo';sub='Every finished product sold in this period, all channels.';
    body=bars(rows.map(r=>({l:r.name,v:r.value,img:r.img,ph:1,ts:44,s:dN(r.units)+' units'})),{color:DC.odoo,rank:1})}
  else if(k==='shopprod'){const rows=(m.sh&&m.sh.bestByRevenue)||[],u=(m.sh&&m.sh.bestByUnits)||[];title='Shopify best sellers';sub='By revenue. Click a picture to enlarge it.';
    body=bars(rows.map(p=>({l:p.title,v:p.revenue,img:p.img,ph:1,ts:44,f:dMf(p.revenue),s:dN(p.units)+' units'})),{color:DC.shop,rank:1})}
  else if(k==='geo'){title='Where orders come from';sub='Shopify revenue by place.';
    const L=(rows,c)=>bars((rows||[]).map(r=>({l:r.name||'Unknown',v:r.revenue,c,s:dN(r.orders)+' orders'})),{rank:1});
    body=`<h3 class="dxm-h">Countries</h3>${L(m.sh.countries,DC.blue)}<h3 class="dxm-h">Cities</h3>${L(m.sh.cities,DC.pink)}`}
  else if(k==='camps'){const sec=dSec(m.mt,'campaigns'),rows=(sec&&sec.rows)||[];title='All campaigns';sub='Meta Ads, sorted by spend. Return = purchase value ÷ spend.';
    const pill=r=>{const v=Number(r.roas)||0;return `<span class="dx-pill ${v>=3?'good':v>=1.5?'mid':'bad'}">${dX(v)}</span>`};
    body=`<div class="dx-tbl"><div class="dx-tr dx-th"><span>Campaign</span><span>Spend</span><span>Buys</span><span>Return</span></div>${rows.map(r=>`<div class="dx-tr"><span class="dx-cn">${dTh(r.img,r.name,40,1)}<span dir="auto">${esc(r.name)}</span></span><span><b>${dM(r.spend)}</b></span><span>${dN(r.purchases)}</span><span>${pill(r)}</span></div>`).join('')}</div>`}
  else if(k==='margin'){const sec=dSec(m.od,'cost'),rows=((sec&&sec.rows)||[]).filter(r=>r.margin!==null&&r.margin!==undefined);title='Margin by product';sub='Odoo: sales, profit and margin for every product with a cost.';
    body=`<div class="dx-tbl m"><div class="dx-tr dx-th"><span>Product</span><span>Revenue</span><span>Profit</span><span>Margin</span></div>${rows.map(r=>{const c=r.margin>=50?DC.good:r.margin>=25?DC.amber:DC.bad,n=dClean(r.name);return `<div class="dx-tr"><span class="dx-cn">${dTh(r.img,n.name,40,1)}<span dir="auto">${esc(n.name)}${n.code?`<small class="mono" style="display:block">${esc(n.code)}</small>`:''}</span></span><span>${dM(r.net_sales)}</span><span>${dM(r.profit)}</span><span class="dx-mg"><i style="width:${Math.max(2,Math.min(100,r.margin))}%;background:${c}"></i><b>${Math.round(r.margin)}%</b></span></div>`}).join('')}</div>`}
  else return;
  dxModal(`<h2>${title}</h2><p class="muted">${sub}</p><div class="dxm-body">${body}</div>`,title);
}
function dStockModal(){
  const m=dModel(),oc=m.st&&m.st.currency;
  const rowsOf=t=>((t&&t.breakdown&&t.breakdown.rows)||[]);
  const sect=(title,color,rows,note)=>`<section class="dxm-s"><h3 style="color:${color}">${title} <span>${rows.length}</span></h3>${rows.length?`<div class="dxm-g">${rows.map(r=>{const c=dClean(r.name);return `<div class="dxm-i">${dTh(r.img,c.name,64,1)}<div><b title="${esc(c.name)}">${esc(c.name)}</b>${c.code?`<small class="mono">${esc(c.code)}</small>`:''}<span style="color:${color}">${Math.round(r.units||0).toLocaleString()} left</span>${r.unit?`<small>${pvCur(r.unit,oc)} each at cost</small>`:''}</div></div>`}).join('')}</div>`:'<p class="muted">None right now.</p>'}</section>`;
  const o=rowsOf(m.oos),l=rowsOf(m.low);
  dxModal(`<h2>Finished products to restock</h2><p class="muted">From Odoo, right now. Click a picture to enlarge it.</p>${sect('Out of stock',DC.bad,o)}${sect('Running low',DC.amber,l)}`,'Products to restock');
}
function zoomClose(){const d=document.getElementById('zoom');if(d)d.remove();document.body.classList.remove('zoomed')}
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(document.getElementById('zoom'))zoomClose();else dxModalClose()}if((e.key==='Enter'||e.key===' ')&&e.target&&e.target.dataset&&e.target.dataset.act==='dx-ins'){e.preventDefault();dStockModal()}});
function dBars(rows,o={}){
  if(!rows.length)return `<p class="muted dx-empty">${o.empty||'Nothing in this period.'}</p>`;
  const mx=Math.max(...rows.map(r=>Math.abs(r.v)),1);
  return `<ul class="dx-hb">${rows.map((r,i)=>`<li><span class="dx-hn">${o.rank?`<i>${i+1}</i>`:''}${dTh(r.img,dClean(r.l).name,r.ts||34,r.ph)}<span class="dx-nm" dir="auto">${esc(dClean(r.l).name)}${dClean(r.l).code?`<small class="mono">${esc(dClean(r.l).code)}</small>`:''}</span></span><span class="dx-hv"><b>${r.f||dM(r.v)}</b>${r.s?`<small>${r.s}</small>`:''}</span><span class="dx-ht"><i style="width:${Math.max(2,Math.abs(r.v)/mx*100)}%;background:${r.c||o.color||'var(--accent)'}"></i></span></li>`).join('')}</ul>`;
}
function dDonut(parts,center,sub){
  parts=parts.filter(p=>p.v>0);const tot=parts.reduce((a,p)=>a+p.v,0);
  if(!tot)return '<p class="muted dx-empty">Nothing to show for this period.</p>';
  const r=54,C=2*Math.PI*r;let off=0;
  const arcs=parts.map(p=>{const len=C*p.v/tot,s=`<circle cx="70" cy="70" r="${r}" fill="none" stroke="${p.c}" stroke-width="16" stroke-dasharray="${Math.max(0,len-2)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(p.l)}: ${Math.round(p.v/tot*100)}%</title></circle>`;off+=len;return s}).join('');
  return `<div class="dx-dn"><svg viewBox="0 0 140 140" aria-hidden="true"><circle cx="70" cy="70" r="${r}" fill="none" stroke="var(--line)" stroke-width="16"/>${arcs}<text x="70" y="68" text-anchor="middle" class="dx-dn-v">${center}</text><text x="70" y="86" text-anchor="middle" class="dx-dn-s">${sub||''}</text></svg><ul>${parts.map(p=>`<li><i style="background:${p.c}"></i><span>${esc(p.l)}</span><b>${Math.round(p.v/tot*100)}%</b><small>${p.f||dM(p.v)}</small></li>`).join('')}</ul></div>`;
}
function dRing(score,color){
  const r=46,C=2*Math.PI*r,len=C*Math.max(0,Math.min(100,score))/100;
  return `<svg class="dx-ring" viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="dxrg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${DC.pink}"/><stop offset="1" stop-color="${color}"/></linearGradient></defs><circle cx="60" cy="60" r="${r}" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="10"/><circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#dxrg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${len} ${C}" transform="rotate(-90 60 60)"/><text x="60" y="66" text-anchor="middle">${Math.round(score)}</text></svg>`;
}

/* ---- chart kit: bars + lines on one or two axes, drawn at the real width, with a hover read-out ---- */
const CH={};
function dLegend(id,series){return `<div class="dx-lg">${series.map((s,i)=>`<button class="${S.dash.off[id+':'+s.name]?'off':''}" data-act="ch-toggle" data-c="${id}" data-s="${esc(s.name)}"><i class="${s.type}" style="--lc:${s.color}"></i>${esc(s.name)}</button>`).join('')}</div>`}
function dChart(id,o){CH[id]=o;return `${o.legend===false?'':dLegend(id,o.series)}<div class="ch" data-c="${id}" style="height:${o.h||260}px"></div>`}
function dNice(m){if(!(m>0))return 1;const p=Math.pow(10,Math.floor(Math.log10(m))),f=m/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p}
function dChartSVG(id,el){
  const o=CH[id];if(!o)return;const W=Math.max(260,el.clientWidth),H=o.h||260,n=o.labels.length;
  const vis=o.series.filter(s=>!S.dash.off[id+':'+s.name]),hasR=vis.some(s=>s.axis==='r');
  const small=W<480,pl=small?44:58,pr=hasR?(small?44:58):12,pt=12,pb=26,iw=W-pl-pr,ih=H-pt-pb,bw=iw/Math.max(n,1);
  const ext=ax=>{const v=vis.filter(s=>(s.axis||'l')===ax).flatMap(s=>s.values.map(Number).filter(Number.isFinite));return v.length?Math.max(...v,0):0};
  const ml=dNice(ext('l')),mr=dNice(ext('r')),yl=v=>pt+ih-ih*(v/ml),yr=v=>pt+ih-ih*(v/mr),x=i=>pl+bw*i+bw/2;
  const fl=o.fmtL||dN,fr=o.fmtR||dN;
  let g='';
  for(let k=0;k<=4;k++){const y=pt+ih-ih*k/4;g+=`<line x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}" class="ch-g"/><text x="${pl-8}" y="${y+4}" text-anchor="end" class="ch-t">${fl(ml*k/4)}</text>${hasR?`<text x="${W-pr+8}" y="${y+4}" class="ch-t">${fr(mr*k/4)}</text>`:''}`}
  const step=Math.ceil(n/(small?5:9));
  o.labels.forEach((l,i)=>{if(i%step===0||(i===n-1&&(n-1)%step>=step*.6))g+=`<text x="${x(i)}" y="${H-8}" text-anchor="middle" class="ch-t">${esc(o.short?o.short(l):l)}</text>`});
  const bars=vis.filter(s=>s.type==='bar'),bwi=Math.min(38,bw*.72)/Math.max(bars.length,1);
  let marks='';
  bars.forEach((s,j)=>{const Y=s.axis==='r'?yr:yl;s.values.forEach((v,i)=>{v=Number(v)||0;if(v<=0)return;const bx=x(i)-bwi*bars.length/2+bwi*j,y=Y(v);marks+=`<rect x="${bx.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(1,bwi-1.5).toFixed(1)}" height="${(pt+ih-y).toFixed(1)}" rx="${Math.min(4,bwi/3).toFixed(1)}" fill="${s.color}" opacity="${s.dim?.45:.9}"/>`})});
  vis.filter(s=>s.type!=='bar').forEach((s,j)=>{
    const Y=s.axis==='r'?yr:yl,pts=s.values.map((v,i)=>v===null||v===undefined||!Number.isFinite(Number(v))?null:[x(i),Y(Number(v))]);
    const segs=[];let cur=[];pts.forEach(p=>{if(p)cur.push(p);else if(cur.length){segs.push(cur);cur=[]}});if(cur.length)segs.push(cur);
    const gid='cg'+id+j;
    segs.forEach(sg=>{const d=sg.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+','+p[1].toFixed(1)).join('');
      if(s.type==='area')marks+=`<path d="${d}L${sg[sg.length-1][0].toFixed(1)},${pt+ih}L${sg[0][0].toFixed(1)},${pt+ih}Z" fill="url(#${gid})"/>`;
      marks+=`<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.type==='dash'?1.8:2.6}" ${s.type==='dash'?'stroke-dasharray="5 5" opacity=".8"':''} stroke-linejoin="round" stroke-linecap="round"/>`;
      if(n<=16&&s.type!=='dash')sg.forEach(p=>marks+=`<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.2" fill="var(--card)" stroke="${s.color}" stroke-width="2"/>`)});
    if(s.type==='area')marks=`<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".32"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs>`+marks;
  });
  o.geo={pl,bw,n,W,H,pt,ih};
  el.innerHTML=`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title||'Chart')}">${g}${marks}<line class="ch-x" x1="0" x2="0" y1="${pt}" y2="${pt+ih}" style="display:none"/></svg><div class="ch-tip" hidden></div>`;
}
function dSizeCharts(){document.querySelectorAll('#live .ch').forEach(el=>dChartSVG(el.dataset.c,el))}
function dChartHover(el,ev){
  const id=el.dataset.c,o=CH[id];if(!o||!o.geo)return;const r=el.getBoundingClientRect(),px=ev.clientX-r.left,{pl,bw,n,pt,ih,W}=o.geo;
  const i=Math.floor((px-pl)/bw),tip=el.querySelector('.ch-tip'),ln=el.querySelector('.ch-x');
  if(i<0||i>=n){tip.hidden=true;if(ln)ln.style.display='none';return}
  const vis=o.series.filter(s=>!S.dash.off[id+':'+s.name]),cx=pl+bw*i+bw/2;
  if(ln){ln.setAttribute('x1',cx);ln.setAttribute('x2',cx);ln.style.display=''}
  tip.innerHTML=`<b>${esc(o.tipLabel?o.tipLabel(i):o.labels[i])}</b>${vis.map(s=>{const v=s.values[i];return `<span><i style="background:${s.color}"></i>${esc(s.name)}<em>${v===null||v===undefined?'–':(s.fmt||dN)(v)}</em></span>`}).join('')}`;
  tip.hidden=false;const tw=tip.offsetWidth;tip.style.left=Math.max(4,Math.min(W-tw-4,cx+(cx>W/2?-tw-14:14)))+'px';tip.style.top=(pt+8)+'px';
}
document.addEventListener('pointermove',e=>{const el=e.target.closest&&e.target.closest('.ch');if(el)dChartHover(el,e)});
function heatTip(e){
  const c=e.target.closest&&e.target.closest('.dx-hc'),root=document.querySelector('.dx-heat');if(!root)return;
  const tip=root.querySelector('.dx-htip');
  root.querySelectorAll('.hlx').forEach(x=>x.classList.remove('hlx'));
  if(!c){tip.hidden=true;return}
  const w=+c.dataset.w,x=+c.dataset.x,v=+c.dataset.v,d=JSON.parse(root.dataset.heat),FULL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const h12=n=>{n=((n%24)+24)%24;return (n%12||12)+(n<12?' AM':' PM')};
  const share=d.tot?v/d.tot*100:0,ratio=d.avg?v/d.avg:0;
  const verdict=!v?'No orders in this hour':ratio>=2?'Much busier than a typical hour':ratio>=1.2?'Busier than a typical hour':ratio>=.8?'About a typical hour':'Quieter than a typical hour';
  root.querySelectorAll(`[data-row="${w}"] .dx-hc,[data-x="${x}"]`).forEach(n=>n.classList.add('hlx'));
  const hw=root.querySelector(`[data-hw="${w}"]`);if(hw)hw.classList.add('hlx');const hh=root.querySelector(`[data-hh="${x}"]`);if(hh)hh.classList.add('hlx');
  tip.innerHTML=`<b>${FULL[w]}, ${h12(x)} – ${h12(x+1)}</b><span class="n">${v}<small> order${v===1?'':'s'}</small></span><em>${verdict}</em><small>${v?share.toFixed(1)+'% of all orders in this period':'Try boosting posts here only if other signals are strong'}</small><small>Typical hour: ${d.avg.toFixed(1)} orders</small>`;
  tip.hidden=false;const r=root.getBoundingClientRect(),cr=c.getBoundingClientRect(),tw=tip.offsetWidth,th=tip.offsetHeight;
  let L=cr.left-r.left+cr.width/2-tw/2;L=Math.max(0,Math.min(r.width-tw,L));let T=cr.top-r.top-th-10;if(T<0)T=cr.bottom-r.top+10;
  tip.style.left=L+'px';tip.style.top=T+'px';
}
document.addEventListener('pointermove',heatTip);
document.addEventListener('pointerout',e=>{const root=document.querySelector('.dx-heat');if(root&&!e.relatedTarget||(root&&e.relatedTarget&&!root.contains(e.relatedTarget)))heatTip({target:document.body})});
document.addEventListener('pointerout',e=>{const el=e.target.closest&&e.target.closest('.ch');if(el&&!el.contains(e.relatedTarget)){const t=el.querySelector('.ch-tip'),l=el.querySelector('.ch-x');if(t)t.hidden=true;if(l)l.style.display='none'}});
let dResizeT;window.addEventListener('resize',()=>{clearTimeout(dResizeT);dResizeT=setTimeout(()=>{if(S.route==='dash')dSizeCharts()},150)});

/* ---- the numbers everything below is built from ---- */
function dModel(){
  const D=S.dash.d,sh=D.shop,ss=sh&&sh.summary,od=D.odoo,mt=D.meta,st=D.stock,sa=D.sales,ca=D.cash;
  const t=(d,l)=>dT(d,l);
  return {sh,ss,od,mt,st,sa,ca,
    rev:t(od,'Net revenue'),cost:t(od,'Product cost'),gross:t(od,'Gross profit'),oads:t(od,'Ad spend (Meta)'),pro:t(od,'Profit after ads')||t(od,'Gross profit'),
    sp:t(mt,'Amount spent'),pu:t(mt,'Purchases'),pv:t(mt,'Purchase value'),ro:t(mt,'Return on ad spend'),cpp:t(mt,'Cost per purchase'),reach:t(mt,'People reached'),imp:t(mt,'Impressions'),clk:t(mt,'Link clicks'),ctr:t(mt,'Link click rate'),cpc:t(mt,'Cost per link click'),cpm:t(mt,'Cost per 1,000 views'),
    oos:t(st,'Out of stock'),low:t(st,'Running low'),sval:t(st,'Finished goods value (at cost)'),ssale:t(st,'Value at sale price'),sunits:t(st,'Units sold in this period'),
    owe:t(ca,'Customers owe you'),inv:t(ca,'Invoiced to customers'),paid:t(ca,'Payments received')};
}
function dHealth(m){
  const parts=[],clamp=v=>Math.max(0,Math.min(1,v));
  if(m.ss&&m.ss.change&&m.ss.change.revenue!==null&&m.ss.change.revenue!==undefined)parts.push(['Sales growth',clamp((m.ss.change.revenue+20)/40),`${m.ss.change.revenue>=0?'+':''}${m.ss.change.revenue}% Shopify revenue`]);
  if(m.ss&&m.sp&&m.sp.value)parts.push(['Ad efficiency',clamp((dDiv(m.ss.revenue,m.sp.value)-1)/5),dX(dDiv(m.ss.revenue,m.sp.value))+' store revenue per 1 on ads']);
  if(m.pro&&m.rev&&m.rev.value)parts.push(['Profit margin',clamp(dDiv(m.pro.value,m.rev.value)/.35),dP(dDiv(m.pro.value,m.rev.value)*100)+' of Odoo net revenue']);
  const prods=dT(m.st,'Products');if(m.oos&&prods&&prods.value)parts.push(['Stock availability',clamp(1-dDiv(m.oos.value,prods.value)/.2),`${m.oos.value} of ${prods.value} finished goods out of stock`]);
  if(!parts.length)return null;
  return {score:parts.reduce((a,p)=>a+p[1],0)/parts.length*100,parts};
}
function dInsights(m){
  const out=[],add=(tone,ico,html,img,name,act)=>out.push({tone,ico,html,img,name,act});
  const ss=m.ss;
  if(ss&&m.sp&&m.sp.prev){const rc=ss.change.revenue,sc=pvPct(m.sp.value,m.sp.prev);
    if(rc!==null&&sc!==null){if(rc-sc>5)add('good','trend',`Sales grew <b>${rc}%</b> while ad spend changed <b>${sc}%</b>. Every pound on ads is working harder than before.`);
      else if(sc-rc>5)add('bad','alert',`Ad spend rose <b>${sc}%</b> but sales only <b>${rc}%</b>. Ads are getting more expensive per sale; review the weakest campaigns below.`);
      else add('info','trend',`Sales (<b>${rc>=0?'+':''}${rc}%</b>) and ad spend (<b>${sc>=0?'+':''}${sc}%</b>) moved together.`)}}
  const dl=m.sh&&m.sh.daily&&m.sh.daily.cur;if(dl&&dl.revenue.some(v=>v)){const i=dl.revenue.indexOf(Math.max(...dl.revenue));add('good','star',`Best day was <b>${dWk(dl.dates[i])}</b> with <b>${dMf(dl.revenue[i])}</b> from ${dl.orders[i]} orders.`)}
  const tp=m.sh&&m.sh.bestByRevenue&&m.sh.bestByRevenue[0];if(tp&&tp.revenue)add('good','star',`Top seller: <b>${esc(tp.title)}</b> brought in <b>${dMf(tp.revenue)}</b> from ${dN(tp.units)} units${m.ss&&m.ss.revenue?` (${dP(dDiv(tp.revenue,m.ss.revenue)*100)} of sales)`:''}.`,tp.img,tp.title);
  const cs=dSec(m.mt,'campaigns');if(cs&&cs.rows&&cs.rows.length){const r=cs.rows.filter(x=>x.spend>0);const best=r.slice().sort((a,b)=>b.roas-a.roas)[0],worst=r.filter(x=>x.spend>=(m.sp?m.sp.value*.08:0)).sort((a,b)=>a.roas-b.roas)[0];
    if(best&&best.roas)add('good','meta',`Strongest campaign: <b>${esc(best.name)}</b> returned <b>${dX(best.roas)}</b> on ${dM(best.spend)}.`,best.img,best.name);
    if(worst&&worst!==best&&worst.roas<1.5)add('bad','meta',`<b>${esc(worst.name)}</b> spent ${dM(worst.spend)} for only <b>${dX(worst.roas)}</b>. Consider pausing it or changing the creative.`,worst.img,worst.name)}
  if(m.oos&&m.oos.value){const rows=(m.oos.breakdown&&m.oos.breakdown.rows)||[];add('bad','alert',`<b>${m.oos.value}</b> finished product${m.oos.value===1?' is':'s are'} out of stock${rows.length?`, including <b>${esc(dClean(rows[0].name).name)}</b>`:''}.${m.low&&m.low.value?` ${m.low.value} more running low.`:''} <u>See all</u>`,rows[0]&&rows[0].img,rows[0]&&dClean(rows[0].name).name,'stock')}
  else if(m.low&&m.low.value)add('info','alert',`<b>${m.low.value}</b> finished product${m.low.value===1?' is':'s are'} running low. Plan production before they sell out. <u>See all</u>`,null,null,'stock');
  const ag=dSec(m.ca,'aging');if(m.owe&&m.owe.value){const late=ag&&ag.rows?ag.rows.filter(r=>!/not yet|current|not due/i.test(r.name)).reduce((a,r)=>a+(Number(r.value)||0),0):0;add(late?'bad':'info','refund',`Customers owe you <b>${dMf(m.owe.value)}</b>${late?`, of which <b>${dMf(late)}</b> is overdue`:''}.`)}
  const hm=m.sh&&m.sh.heat;if(hm){let b=[0,0,0];hm.forEach((r,w)=>r.forEach((v,h)=>{if(v>b[0])b=[v,w,h]}));if(b[0]>1)add('info','chat',`Most orders arrive on <b>${['Mondays','Tuesdays','Wednesdays','Thursdays','Fridays','Saturdays','Sundays'][b[1]]}</b> around <b>${b[2]}:00</b>. Time posts and budget boosts for just before then.`)}
  if(ss&&m.sh.abandoned&&m.sh.abandoned.monthValue)add('info','bag',`<b>${dMf(m.sh.abandoned.monthValue)}</b> was left in ${m.sh.abandoned.monthCount} unfinished carts this period (${dP(m.sh.abandoned.monthRate)} of checkouts).`);
  return out;
}

/* ---- sections ---- */
function dHero(m){
  const H=dHealth(m),sh=m.ss;
  const metric=(label,keys,val,delta,goodDown,sub,spark,color)=>`<div class="dx-hm" style="--hc:${color}"><span class="dx-hl"><i style="background:${color}"></i>${label}</span>${[].concat(keys).every(dReady)?`<b>${val}</b><span class="dx-hd">${delta===null||delta===undefined||!isFinite(delta)?'':chip(Math.round(delta*10)/10,goodDown)}<small>${sub||''}</small></span>${spark||''}`:S.dash.err[[].concat(keys).find(k=>S.dash.err[k])]?`<b class="muted">–</b><small class="muted">Could not load</small>`:'<div class="pv-sk"><i></i><i></i></div>'}</div>`;
  const sd=m.sh&&m.sh.daily&&m.sh.daily.cur,md=dDaily(m.sp);
  const blend=sh&&m.sp&&m.sp.value?dDiv(sh.revenue,m.sp.value):null,blendPrev=sh&&m.sp&&m.sp.prev?dDiv(sh.previous.revenue,m.sp.prev):null;
  const per=(m.sh&&m.sh.period&&m.sh.period.label)||(m.od&&m.od.period&&m.od.period.label)||'';
  return `<section class="dx-hero"><div class="dx-hero-top"><div><span class="dx-eye">Bless · all systems${per?' · '+esc(per):''}</span><h2>${sh?dMf(sh.revenue):'…'}<small>in Shopify sales${sh&&sh.change.revenue!==null?` · ${sh.change.revenue>=0?'up':'down'} ${Math.abs(sh.change.revenue)}% on ${esc(m.sh.compareText||'the period before')}`:''}</small></h2></div>
    ${H?`<div class="dx-health" tabindex="0">${dRing(H.score,DC.good)}<div><span class="dx-eye">Business health</span><b>${H.score>=70?'Strong':H.score>=45?'Steady':'Needs attention'}</b><ul>${H.parts.map(p=>`<li><i style="width:${Math.round(p[1]*100)}%"></i><span>${p[0]}</span><small>${p[2]}</small></li>`).join('')}</ul></div></div>`:''}</div>
    <div class="dx-hgrid">
      ${metric('Orders','shop',sh?dN(sh.orders):'',sh&&sh.change.orders,false,sh?dMf(sh.aov)+' average':'',sd?pvSpark(sd.orders,DC.shop):'',DC.shop)}
      ${metric(m.pro?m.pro.label:'Profit after ads','odoo',m.pro?dMf(m.pro.value):'–',m.pro?pvPct(m.pro.value,m.pro.prev):null,false,m.pro&&m.rev&&m.rev.value?dP(dDiv(m.pro.value,m.rev.value)*100)+' margin in Odoo':'from Odoo',(()=>{const tr=dSec(m.od,'trend');return tr?pvSpark(tr.rows.map(r=>r.values.profit),DC.odoo):''})(),DC.odoo)}
      ${metric('Ad spend','meta',m.sp?dMf(m.sp.value):'–',m.sp?pvPct(m.sp.value,m.sp.prev):null,true,m.pu?dN(m.pu.value)+' purchases on Meta':'',md&&md.cur?pvSpark(md.cur,DC.meta):'',DC.meta)}
      ${metric('Store return on ads',['shop','meta'],blend!==null?dX(blend):'–',blend!==null&&blendPrev?pvPct(blend,blendPrev):null,false,'Shopify revenue ÷ Meta spend','',DC.pink)}
    </div></section>`;
}
function dInsightsHTML(m){
  const list=dInsights(m);if(!list.length)return '';
  return `<section class="dx-ins">${list.slice(0,8).map(x=>`<div class="dx-in ${x.tone}${x.act?' click':''}"${x.act?` role="button" tabindex="0" data-act="dx-ins" data-k="${x.act}" title="Click to see the full list"`:''}><span>${dIco(x.ico)}</span><p>${x.html}</p>${dTh(x.img,x.name,48)}</div>`).join('')}</section>`;
}
function dSalesHTML(m){
  const D=S.dash;
  const daily=dGate(['shop'],()=>{
    const dd=m.sh.daily;if(!dd||!dd.cur)return '<p class="muted dx-empty">Day-by-day sales are not available for this period (it is older than the synced orders). Pick a more recent period.</p>';
    const cur=dd.cur,prev=dd.prev,isR=D.dayM==='revenue',md=dDaily(m.sp),mpu=dDaily(m.pu);
    const mByDate=(t)=>{if(!t||!t.dates)return null;const mp=new Map(t.dates.map((d,i)=>[d,t.cur[i]]));return cur.dates.map(d=>mp.has(d)?mp.get(d):null)};
    const series=[{name:isR?'Shopify revenue':'Shopify orders',type:'bar',color:DC.shop,values:isR?cur.revenue:cur.orders,fmt:isR?dMf:dN}];
    if(D.dayCmp&&prev)series.push({name:'Previous period',type:'dash',color:'#94A3B8',values:cur.dates.map((_,i)=>(isR?prev.revenue:prev.orders)[i]??null),fmt:isR?dMf:dN});
    const ms=isR?mByDate(md):mByDate(mpu);if(ms)series.push({name:isR?'Meta ad spend':'Meta purchases',type:'line',color:DC.meta,values:ms,axis:isR?'r':'l',fmt:isR?dMf:dN});
    return dChart('daily',{h:340,labels:cur.dates,short:dDay,tipLabel:i=>dWk(cur.dates[i])+(prev&&prev.dates[i]?` · vs ${dDay(prev.dates[i])}`:''),series,fmtL:dN,fmtR:dN,title:'Sales by day'});
  },300);
  const tools=`<div class="row">${dSeg('dayM',D.dayM,[['revenue','Revenue'],['orders','Orders']])}<label class="dx-chk"><input type="checkbox" data-dx="dayCmp" ${D.dayCmp?'checked':''}> Compare</label></div>`;
  const stats=dGate(['shop'],()=>{const s=m.ss,p=s.previous||{};return `<div class="dx-stats">${dStat('Revenue',dMf(s.revenue),s.change.revenue,false,'',DC.shop)}${dStat('Orders',dN(s.orders),s.change.orders,false,'',DC.shop)}${dStat('Average order',dMf(s.aov),pvPct(s.aov,p.aov),false,'',DC.shop)}${dStat('Items sold',dN(s.units),s.change.units,false,'',DC.shop)}${dStat('Refunds',dMf(s.refunds),pvPct(s.refunds,p.refunds),true,dP(s.refundRate)+' of revenue',DC.bad)}${dStat('Cancelled',dN(s.cancelled||0),null,true,dP(s.cancelRate||0)+' of orders',DC.bad)}</div>`},120);
  const heat=dGate(['shop'],()=>{const h=m.sh.heat;if(!h)return '<p class="muted dx-empty">Not available for this period.</p>';
    const FULL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'],W=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
    const h12=x=>{const n=x%24;return (n%12||12)+(n<12?' AM':' PM')};
    const tot=h.flat().reduce((a,b)=>a+b,0),mx=Math.max(1,...h.flat()),avg=tot/168;
    const byDay=h.map(r=>r.reduce((a,b)=>a+b,0)),byHour=Array.from({length:24},(_,i)=>h.reduce((a,r)=>a+r[i],0));
    const bd=byDay.indexOf(Math.max(...byDay)),bh=byHour.indexOf(Math.max(...byHour)),qd=byDay.indexOf(Math.min(...byDay));
    let top=[0,0,0];h.forEach((r,w)=>r.forEach((v,x)=>{if(v>top[0])top=[v,w,x]}));
    const chips=tot?`<div class="dx-hchips"><span><small>Busiest day</small><b>${FULL[bd]}</b><em>${byDay[bd]} orders</em></span><span><small>Busiest hour</small><b>${h12(bh)}</b><em>${byHour[bh]} orders</em></span><span><small>Peak slot</small><b>${W[top[1]]} ${h12(top[2])}</b><em>${top[0]} orders</em></span><span><small>Quietest day</small><b>${FULL[qd]}</b><em>${byDay[qd]} orders</em></span></div>`:'';
    return `<p class="muted dx-note" style="margin:0 0 10px">Each square is one hour of one weekday, added up over the whole period. <b>Darker means more orders.</b> Point at a square for details.</p><div class="dx-heat" data-heat="${esc(JSON.stringify({h,tot,avg}))}"><div class="dx-hr"><span></span>${Array.from({length:24},(_,i)=>`<span class="dx-hh" data-hh="${i}">${i%3===0?h12(i).replace(' ',''):''}</span>`).join('')}</div>${h.map((r,w)=>`<div class="dx-hr" data-row="${w}"><span class="dx-hw" data-hw="${w}">${W[w]}</span>${r.map((v,hh)=>`<span class="dx-hc" data-w="${w}" data-x="${hh}" data-v="${v}" style="--a:${v?(.14+.86*v/mx).toFixed(2):0}"></span>`).join('')}</div>`).join('')}<div class="dx-hk"><span>Fewer</span><i></i><span>More orders</span></div><div class="dx-htip" hidden></div></div>${chips}`},200);
  const prods=dGate(['shop'],()=>`<div class="row dx-tl">${dSeg('prodBy',D.prodBy,[['revenue','By revenue'],['units','By units']])}<input class="input dx-q" id="dx-pq" data-dxq="prodQ" placeholder="Search products" value="${esc(D.prodQ)}"></div><div id="dx-prods">${dProdList(m)}</div>`,240);
  const geo=dGate(['shop'],()=>{const L=(rows,c)=>dBars((rows||[]).slice(0,5).map(r=>({l:r.name||r.country||r.city||'Unknown',v:r.revenue,c,s:dN(r.orders)+' orders'})),{rank:1});return `<h4 class="dx-h4" style="margin-top:0">Countries</h4>${L(m.sh.countries,DC.blue)}<h4 class="dx-h4">Cities</h4>${L(m.sh.cities,DC.pink)}${dAllBtn('geo',((m.sh.countries||[]).length>5||(m.sh.cities||[]).length>5)?(m.sh.countries||[]).length+(m.sh.cities||[]).length:0,'countries & cities')}`},240);
  const cust=dGate(['shop'],()=>{const c=m.sh.customers;if(!c)return '<p class="muted dx-empty">No customer data.</p>';return dDonut([{l:'Returning customers',v:c.repeat,c:DC.shop,f:dN(c.repeat)},{l:'First-time customers',v:c.fresh,c:DC.pink,f:dN(c.fresh)},{l:'Guest checkouts',v:c.guest,c:'#94A3B8',f:dN(c.guest)}],dP(c.repeatRate),'returning')},200);
  const carts=dGate(['shop'],()=>{const a=m.sh.abandoned;if(!a)return '<p class="muted dx-empty">No cart data.</p>';const ag=a.aging||[],tot=ag.reduce((x,b)=>x+b.value,0)||1,cc=[DC.good,DC.amber,'#FB923C',DC.bad];
    return `<div class="dx-stats">${dStat('Left this period',dMf(a.monthValue),null,true,dN(a.monthCount)+' carts · '+dP(a.monthRate),DC.amber)}${dStat('Still open (90 days)',dMf(a.openValue),null,true,dN(a.openCount)+' carts',DC.amber)}</div>
      <div class="dx-stk">${ag.map((b,i)=>`<i style="flex:${b.value/tot};background:${cc[i%4]}" title="${esc(b.label)}"></i>`).join('')}</div><ul class="dx-ol">${ag.map((b,i)=>`<li><span><i class="dx-sq" style="background:${cc[i%4]}"></i>${esc(b.label)}</span><b>${dM(b.value)}</b></li>`).join('')}</ul><button class="btn sm ghost" style="margin-top:12px" data-act="dtab" data-t="shop">Recover carts →</button>`},200);
  return `<div class="dx-block" id="dx-sales"><div class="dx-bh"><span class="dx-bi" style="--bc:${DC.shop}">${dIco('shop')}</span><div><h2>Sales</h2><p>Shopify store: what sold, when and to whom.</p></div></div><div class="dx-grid">
    ${dCard('Sales by day',m.sh&&m.sh.period?esc(m.sh.period.label):'',daily,{span:8,tools,dot:DC.shop})}
    ${dCard('At a glance','vs '+esc((m.sh&&m.sh.compareText)||'the period before'),stats,{span:4})}
    ${dCard('Best sellers','Shopify, this period',prods,{span:6})}
    ${dCard('Where orders come from','Shopify revenue by place',geo,{span:6})}
    ${dCard('When people order','Shopify orders by weekday and hour (Cairo time)',heat,{span:6})}
    ${dCard('Customers','Who bought this period',cust,{span:3})}
    ${dCard('Unfinished carts','Money left at checkout',carts,{span:3})}
  </div></div>`;
}
function dProdList(m){
  const D=S.dash;m=m||dModel();if(!m.sh)return '';const q=D.prodQ.trim().toLowerCase();
  const rows=((D.prodBy==='units'?m.sh.bestByUnits:m.sh.bestByRevenue)||[]).filter(p=>!q||String(p.title).toLowerCase().includes(q)).slice(0,8);
  return dBars(rows.map(p=>({l:p.title,img:p.img,ph:1,ts:40,v:D.prodBy==='units'?p.units:p.revenue,f:D.prodBy==='units'?dN(p.units)+' units':dMf(p.revenue),s:D.prodBy==='units'?dMf(p.revenue):dN(p.units)+' units'})),{color:DC.shop,rank:1,empty:q?'No product matches that search.':'No sales in this period.'})+dAllBtn('shopprod',((D.prodBy==='units'?m.sh.bestByUnits:m.sh.bestByRevenue)||[]).length>8?(m.sh.bestByRevenue||[]).length:0);
}
function dMarketingHTML(m){
  const D=S.dash;
  const funnel=dGate(['meta','shop'],()=>{
    const steps=[['People reached',m.reach&&m.reach.value],['Saw an ad (impressions)',m.imp&&m.imp.value],['Clicked through',m.clk&&m.clk.value],['Bought (Meta says)',m.pu&&m.pu.value],['Shopify orders (all sources)',m.ss&&m.ss.orders]].filter(s=>s[1]!==undefined&&s[1]!==null);
    const mx=Math.max(...steps.map(s=>s[1]),1),w=v=>v>0?12+88*Math.log10(v+1)/Math.log10(mx+1):4;
    const cols=[DC.meta,'#FB923C','#F472B6','#C084FC',DC.shop];
    return `<div class="dx-fn">${steps.map((s,i)=>{const prev=i?steps[i-1][1]:null,conv=prev&&i<4?dP(s[1]/prev*100):'';return `<div class="dx-fr"><div class="dx-fl"><span>${s[0]}</span><b>${dN(s[1])}</b></div><div class="dx-fb"><i style="width:${w(s[1])}%;background:${cols[i]}"></i></div>${conv?`<small>${conv} of the step before</small>`:''}</div>`}).join('')}</div><p class="muted dx-note">Bar lengths use a log scale so every step stays visible.</p>`;
  },260);
  const eff=dGate(['meta'],()=>`<div class="dx-stats">${[[m.ro,'Return on ad spend',dX,false],[m.cpp,'Cost per purchase',dMf,true],[m.ctr,'Click rate',dP,false],[m.cpc,'Cost per click',v=>pvCur(v,dCur()),true],[m.cpm,'Cost per 1,000 views',dMf,true],[m.pv,'Purchase value (Meta)',dMf,false]].filter(x=>x[0]).map(([t,l,f,gd])=>dStat(l,f(t.value),pvPct(t.value,t.prev),gd,'',DC.meta)).join('')}</div>`,200);
  const camps=dGate(['meta'],()=>{const s=dSec(m.mt,'campaigns');if(!s)return '<p class="muted dx-empty">No campaigns.</p>';if(s.error)return `<p class="muted">${esc(s.error)}</p>`;
    const by=D.campBy,rows=(s.rows||[]).slice().sort((a,b)=>(b[by]||0)-(a[by]||0)).slice(0,8),mx=Math.max(1,...rows.map(r=>r.spend));
    const pill=r=>{const v=Number(r.roas)||0,c=v>=3?'good':v>=1.5?'mid':'bad';return `<span class="dx-pill ${c}">${dX(v)}</span>`};
    return `<div class="row dx-tl">${dSeg('campBy',by,[['spend','Spend'],['roas','Return'],['purchases','Purchases']])}</div><div class="dx-tbl"><div class="dx-tr dx-th"><span>Campaign</span><span>Spend</span><span>Buys</span><span>Return</span></div>${rows.map(r=>`<div class="dx-tr"><span class="dx-cn">${dTh(r.img,r.name,36,1)}<span dir="auto">${esc(r.name)}</span></span><span class="dx-cs"><b>${dM(r.spend)}</b><i style="width:${r.spend/mx*100}%"></i>${r.change!==null&&r.change!==undefined?chip(r.change,true):''}</span><span>${dN(r.purchases)}</span><span>${pill(r)}</span></div>`).join('')}</div>${dAllBtn('camps',(s.rows||[]).length>8?s.rows.length:0)}`},280);
  const plat=dGate(['meta'],()=>{const s=dSec(m.mt,'platform');const cols=[DC.blue,DC.pink,DC.amber,DC.good,'#94A3B8','#C084FC'];return s&&s.rows?dDonut(s.rows.map((r,i)=>({l:r.name,v:r.spend,c:cols[i%cols.length],f:dM(r.spend)+(r.roas?' · '+dX(r.roas):'')})),dMs(m.sp?m.sp.value:0),'spent'):'<p class="muted dx-empty">No breakdown.</p>'},200);
  const dailyEff=dGate(['meta','shop'],()=>{const md=dDaily(m.sp),dd=m.sh.daily&&m.sh.daily.cur;if(!md||!md.dates||!dd)return '<p class="muted dx-empty">Not enough daily data for this period.</p>';
    const mp=new Map(md.dates.map((d,i)=>[d,md.cur[i]])),roas=dd.dates.map((d,i)=>{const s=mp.get(d);return s?dd.revenue[i]/s:null});
    const pr=dDaily(m.ro);const mr=pr&&pr.dates?(()=>{const q=new Map(pr.dates.map((d,i)=>[d,pr.cur[i]]));return dd.dates.map(d=>q.has(d)?q.get(d):null)})():null;
    return dChart('roas',{h:220,labels:dd.dates,short:dDay,tipLabel:i=>dWk(dd.dates[i]),fmtL:v=>(+v).toFixed(1)+'×',series:[{name:'Store revenue ÷ spend',type:'area',color:DC.pink,values:roas,fmt:dX},...(mr?[{name:'Meta-reported return',type:'line',color:DC.meta,values:mr,fmt:dX}]:[])]});
  },240);
  return `<div class="dx-block" id="dx-marketing"><div class="dx-bh"><span class="dx-bi" style="--bc:${DC.meta}">${dIco('meta')}</span><div><h2>Marketing</h2><p>Meta Ads checked against real Shopify sales.</p></div></div><div class="dx-grid">
    ${dCard('From ad to order','Meta funnel, ending in real Shopify orders',funnel,{span:6,dot:DC.meta})}
    ${dCard('Ad efficiency','vs the period before',eff,{span:6})}
    ${dCard('Campaigns','Sorted your way; the colour shows the return',camps,{span:8})}
    ${dCard('Where the money went','Spend by platform',plat,{span:4})}
    ${dCard('Return on ads, day by day','How many pounds of sales each pound of ads brought in',dailyEff,{span:12})}
  </div></div>`;
}
function dProfitHTML(m){
  const D=S.dash;
  const wf=dGate(['odoo'],()=>{
    if(!m.rev)return '<p class="muted dx-empty">No Odoo sales in this period.</p>';
    const R=m.rev.value,C=m.cost?m.cost.value:0,G=m.gross?m.gross.value:R-C,A=m.oads?m.oads.value:0,P=m.pro?m.pro.value:G-A;
    const steps=[['Net revenue',0,R,DC.odoo],['Product cost',G,R,DC.bad],['Gross profit',0,G,'#C084FC'],...(A?[['Ad spend',P,G,DC.meta],['Profit after ads',0,P,DC.good]]:[])];
    const mx=Math.max(R,1);
    return `<div class="dx-wf">${steps.map(([l,lo,hi,c],i)=>{const a=Math.min(lo,hi),b=Math.max(lo,hi);return `<div class="dx-wc"><b class="dx-wv">${i%2&&i<4?'−':''}${dN(Math.abs(hi-lo))}</b><div class="dx-wt"><i style="bottom:${Math.max(0,a)/mx*100}%;height:${Math.max(1,(b-a)/mx*100)}%;background:${c}"></i></div><span>${l}</span></div>`}).join('')}</div>`;
  },260);
  const trend=dGate(['odoo','meta','shop'],()=>{
    const ot=dSec(m.od,'trend'),mt=dSec(m.mt,'trend'),sm=m.sh.months||[];
    const keys=[...new Set([...(ot?ot.rows.map(r=>r.key):[]),...(mt&&mt.rows?mt.rows.map(r=>r.key):[]),...sm.map(r=>r.key)].filter(k=>/^\d{4}-\d{2}$/.test(k)))].sort().slice(-12);
    if(!keys.length)return '<p class="muted dx-empty">No monthly history yet.</p>';
    const by=(rows,f)=>{const mp=new Map((rows||[]).map(r=>[r.key,f(r)]));return keys.map(k=>mp.has(k)?mp.get(k):null)};
    const shR=by(sm,r=>r.revenue),shO=by(sm,r=>r.orders),odR=by(ot&&ot.rows,r=>r.values.revenue),odP=by(ot&&ot.rows,r=>r.values.profit),mS=by(mt&&mt.rows,r=>r.values.spend),mP=by(mt&&mt.rows,r=>r.values.purchases),mR=by(mt&&mt.rows,r=>r.values.roas);
    const lab=keys.map(k=>new Date(k+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'}));
    let series,fl=dN;
    if(D.trendM==='orders')series=[{name:'Shopify orders',type:'bar',color:DC.shop,values:shO,fmt:dN},{name:'Meta purchases',type:'line',color:DC.meta,values:mP,fmt:dN}],fl=dN;
    else if(D.trendM==='eff')series=[{name:'Store revenue ÷ Meta spend',type:'area',color:DC.pink,values:keys.map((_,i)=>shR[i]&&mS[i]?shR[i]/mS[i]:null),fmt:dX},{name:'Meta-reported return',type:'line',color:DC.meta,values:mR,fmt:dX},{name:'Odoo margin',type:'line',color:DC.odoo,values:keys.map((_,i)=>odR[i]?odP[i]/odR[i]*100:null),axis:'r',fmt:dP}],fl=v=>(+v).toFixed(1)+'×';
    else series=[{name:'Shopify revenue',type:'bar',color:DC.shop,values:shR,fmt:dMf},{name:'Odoo net revenue',type:'bar',color:DC.odoo,values:odR,fmt:dMf,dim:1},{name:'Odoo profit',type:'line',color:DC.good,values:odP,fmt:dMf},{name:'Meta ad spend',type:'line',color:DC.meta,values:mS,fmt:dMf}];
    return dChart('months',{h:300,labels:lab,series,fmtL:fl,fmtR:v=>Math.round(v)+'%',title:'Last 12 months'});
  },320);
  const costT=dGate(['odoo'],()=>{const s=dSec(m.od,'cost');const rows=(s&&s.rows||[]).filter(r=>r.margin!==null&&r.margin!==undefined).slice(0,8);
    if(!rows.length)return '<p class="muted dx-empty">No product costs for this period. Set a Cost on products in Odoo to see margins.</p>';
    return `<div class="dx-tbl m"><div class="dx-tr dx-th"><span>Product</span><span>Revenue</span><span>Profit</span><span>Margin</span></div>${rows.map(r=>{const c=r.margin>=50?DC.good:r.margin>=25?DC.amber:DC.bad;return `<div class="dx-tr"><span class="dx-cn">${dTh(r.img,dClean(r.name).name,36,1)}<span dir="auto">${esc(dClean(r.name).name)}</span></span><span>${dM(r.net_sales)}</span><span>${dM(r.profit)}</span><span class="dx-mg"><i style="width:${Math.max(2,Math.min(100,r.margin))}%;background:${c}"></i><b>${Math.round(r.margin)}%</b></span></div>`}).join('')}</div>${dAllBtn('margin',(s&&s.rows||[]).filter(r=>r.margin!==null&&r.margin!==undefined).length>8?(s.rows||[]).filter(r=>r.margin!==null&&r.margin!==undefined).length:0)}`},260);
  const orders=dGate(['sales'],()=>{const t=l=>dT(m.sa,l);return `<div class="dx-stats">${[['Confirmed orders',dN,false],['Order value',dMf,false],['Invoiced',dMf,false],['Open quotations',dN,false],['Waiting to be paid',dMf,true]].map(([l,f,gd])=>{const x=t(l);return x?dStat(l,f(x.value),x.prev!==undefined?pvPct(x.value,x.prev):null,gd,x.sub?esc(x.sub):'',DC.odoo):''}).join('')}</div>`},160);
  return `<div class="dx-block" id="dx-profit"><div class="dx-bh"><span class="dx-bi" style="--bc:${DC.odoo}">${dIco('odoo')}</span><div><h2>Profit</h2><p>Odoo's books with Meta's spend taken off.</p></div></div><div class="dx-grid">
    ${dCard('From revenue to profit','Odoo, this period'+(dCur()?' · in '+dCur():''),wf,{span:5,dot:DC.odoo})}
    ${dCard('Last 12 months','All three systems on one timeline',trend,{span:7,tools:dSeg('trendM',D.trendM,[['money','Money'],['orders','Orders'],['eff','Efficiency']])})}
    ${dCard('Margin by product','Odoo cost vs sale price',costT,{span:7})}
    ${dCard('Odoo sales orders','All channels booked in Odoo',orders,{span:5})}
  </div></div>`;
}
function dStockHTML(m){
  const stock=dGate(['stock'],()=>{const sale=m.ssale,val=m.sval;
    const list=(t,c)=>{const rows=(t&&t.breakdown&&t.breakdown.rows)||[];return rows.length?`<ul class="dx-ol">${rows.slice(0,8).map(r=>`<li><span class="dx-lt">${dTh(r.img,dClean(r.name).name,40,1)}<em dir="auto">${esc(dClean(r.name).name)}${dClean(r.name).code?`<small class="mono">${esc(dClean(r.name).code)}</small>`:''}</em></span><b style="color:${c}">${dN(r.units)} left</b></li>`).join('')}</ul>${rows.length>8?`<button class="btn sm ghost" style="margin-top:8px" data-act="dx-ins" data-k="stock">+${rows.length-8} more · see all →</button>`:''}`:'<p class="muted dx-empty">None 🎉</p>'};
    return `<div class="dx-stats">${val?dStat('Stock value at cost',dMf(val.value),null,false,val.sub?esc(val.sub):'',DC.odoo):''}${sale?dStat('Value at sale price',dMf(sale.value),null,false,sale.sub?esc(sale.sub):'',DC.good):''}${m.sunits?dStat('Units sold',dN(m.sunits.value),pvPct(m.sunits.value,m.sunits.prev),false,'',DC.odoo):''}</div>
      <div class="dx-two"><div><h4 class="dx-h4" style="color:${DC.bad}">Out of stock · ${m.oos?m.oos.value:0}</h4>${list(m.oos,DC.bad)}</div><div><h4 class="dx-h4" style="color:${DC.amber}">Running low · ${m.low?m.low.value:0}</h4>${list(m.low,DC.amber)}</div></div>`},260);
  const sold=dGate(['stock'],()=>{const s=dSec(m.st,'sold');const all=(s&&s.rows)||[];return dBars(all.slice(0,8).map(r=>({l:r.name,v:r.value,img:r.img,ph:1,ts:40,s:dN(r.units)+' units'})),{color:DC.odoo,rank:1})+dAllBtn('sold',all.length>8?all.length:0)},260);
  const cash=dGate(['cash'],()=>{const ag=dSec(m.ca,'aging'),ov=dSec(m.ca,'overdue');
    const cols=[DC.good,DC.amber,'#FB923C',DC.bad,'#DC2626'];
    const ovRows=(ov&&ov.rows||[]).slice(0,5),mcol=ov&&ov.columns?(ov.columns.find(c=>/money/.test(c.fmt))||{}).key:null,scol=ov&&ov.columns?(ov.columns.filter(c=>c.fmt==='str')[1]||{}).key:null;
    return `<div class="dx-stats">${[m.inv&&dStat('Invoiced to customers',dMf(m.inv.value),pvPct(m.inv.value,m.inv.prev),false,'',DC.odoo),m.paid&&dStat('Payments received',dMf(m.paid.value),null,false,'',DC.good),m.owe&&dStat('Customers owe you',dMf(m.owe.value),null,true,m.owe.sub?esc(m.owe.sub):'',DC.amber)].filter(Boolean).join('')}</div>
      ${ag&&ag.rows?`<div class="dx-two top"><div><h4 class="dx-h4" style="margin-top:0">Who owes you, by how late</h4>${dBars(ag.rows.map((r,i)=>({l:r.name,v:r.value,c:cols[Math.min(i,cols.length-1)],s:dN(r.count)+' invoices'})))}</div>`:'<div></div>'}
      ${ovRows.length&&mcol?`<div><h4 class="dx-h4" style="margin-top:0">Chase first</h4><ul class="dx-ol">${ovRows.map(r=>`<li><span dir="auto">${esc(r.name)}${scol&&r[scol]?` <small class="muted">${esc(r[scol])}</small>`:''}</span><b style="color:${DC.bad}">${dMf(r[mcol])}</b></li>`).join('')}</ul></div>`:'<div></div>'}</div>`},260);
  return `<div class="dx-block" id="dx-stock"><div class="dx-bh"><span class="dx-bi" style="--bc:${DC.good}">${dIco('box')}</span><div><h2>Stock & cash</h2><p>What is on the shelf and who still has to pay.</p></div></div><div class="dx-grid">
    ${dCard('Finished goods','Odoo stock right now',stock,{span:6,dot:DC.odoo})}
    ${dCard('Best sellers in Odoo','All channels, this period',sold,{span:6})}
    ${dCard('Money owed to you','Odoo invoices: who still has to pay and who to chase first',cash,{span:12,cls:'wide'})}
  </div></div>`;
}
function dashHTML(){
  const D=S.dash,m=dModel();
  const f=D.focus,show=k=>f==='all'||f===k;
  const loaded=Object.keys(DNAME).filter(dReady).length,total=Object.keys(DNAME).length;
  const status=D.busy||loaded<total?`<span class="dx-live"><i class="pv-spin"></i>Loading ${loaded} of ${total} sources…</span>`:`<span class="dx-live ok"><i></i>All ${total} sources up to date · ${pvAgo(D.at)}</span>`;
  return `${dashTabs()}<div class="dx-head"><div><span class="dx-eye">Shopify · Odoo · Meta Ads</span><h1>Dashboards</h1>${status}</div><div class="row"><button class="btn sm ghost" data-act="dash-csv">⤓ Export CSV</button><button class="btn sm ghost" data-act="dash-print">⎙ Print</button><button class="btn sm" data-act="dash-refresh">${D.busy?'Refreshing…':'↻ Refresh'}</button></div></div>
  <div class="dx-filters">${dateBar(m.sh||m.od||m.mt)}<div class="dx-focus" role="tablist" aria-label="Show">${[['all','Everything'],['sales','Sales'],['marketing','Marketing'],['profit','Profit'],['stock','Stock & cash']].map(([k,l])=>`<button class="${f===k?'on':''}" data-act="dx-set" data-k="focus" data-v="${k}" aria-pressed="${f===k}">${l}</button>`).join('')}</div></div>
  ${dHero(m)}
  ${dInsightsHTML(m)}
  ${show('sales')?dSalesHTML(m):''}
  ${show('marketing')?dMarketingHTML(m):''}
  ${show('profit')?dProfitHTML(m):''}
  ${show('stock')?dStockHTML(m):''}`;
}
function dashCSV(){
  const m=dModel(),rows=[['Source','Metric','This period','Previous period']],q=v=>'"'+String(v===null||v===undefined?'':v).replace(/"/g,'""')+'"';
  const per=(m.sh&&m.sh.period&&m.sh.period.label)||'';
  if(m.ss){const s=m.ss,p=s.previous||{};[['Revenue',s.revenue,p.revenue],['Orders',s.orders,p.orders],['Average order',Math.round(s.aov),Math.round(p.aov||0)],['Items sold',s.units,p.units],['Refunds',s.refunds,p.refunds]].forEach(r=>rows.push(['Shopify',...r]))}
  [['Meta Ads',m.mt],['Odoo profit',m.od],['Odoo stock',m.st],['Odoo sales',m.sa],['Odoo invoices',m.ca]].forEach(([n,d])=>{const s=dSec(d,'kpi');(s&&s.tiles||[]).forEach(t=>rows.push([n,t.label,typeof t.value==='number'?Math.round(t.value*100)/100:t.value,t.prev!==undefined?Math.round(t.prev*100)/100:'']))});
  const dd=m.sh&&m.sh.daily&&m.sh.daily.cur;if(dd){rows.push([]);rows.push(['Date','Shopify revenue','Shopify orders','Meta spend']);const md=dDaily(m.sp),mp=md&&md.dates?new Map(md.dates.map((d,i)=>[d,md.cur[i]])):new Map();dd.dates.forEach((d,i)=>rows.push([d,Math.round(dd.revenue[i]),dd.orders[i],mp.has(d)?Math.round(mp.get(d)*100)/100:'']))}
  const blob=new Blob(['﻿'+rows.map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download='bless-dashboards-'+(S.per.from||'')+'_'+(S.per.to||'')+'.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}

/* ---------- Shopify dashboard ---------- */
async function loadShop(fresh){
  if(S.an.tab!=='overview')return loadAn();
  const sh=S.shop;sh.loading=true;sh.err='';renderShop();
  try{sh.data=await api('GET','/api/shopify?'+perQuery()+(fresh?'&refresh=1':''))}
  catch(e){sh.err=e.message}
  sh.loading=false;renderShop();
}
async function runSync(){
  const sh=S.shop;if(sh.syncing)return;sh.syncing=true;sh.syncMsg='Starting…';sh.err='';renderShop();
  try{
    for(let i=0;i<300;i++){const j=await api('POST','/api/shopify-sync');sh.syncMsg=j.message||'';renderShop();if(j.done)break}
    sh.syncing=false;await loadShop(true);toast('Shopify data synced');
  }catch(e){sh.err=e.message;sh.syncing=false;renderShop()}
}
const fmtNum=n=>Math.round(n).toLocaleString();
function money(n){const c=(S.route==='meta'&&S.meta.data&&S.meta.data.currency)||(S.route==='odoo'&&S.od.data&&S.od.data.currency)||(S.shop.data&&S.shop.data.currency)||(S.an&&S.an.data&&S.an.data.currency);try{return new Intl.NumberFormat(undefined,c?{style:'currency',currency:c,maximumFractionDigits:0}:{maximumFractionDigits:0}).format(n)}catch(e){return fmtNum(n)}}
function money2(n){const c=(S.route==='meta'&&S.meta.data&&S.meta.data.currency)||(S.shop.data&&S.shop.data.currency);try{return new Intl.NumberFormat(undefined,c?{style:'currency',currency:c,minimumFractionDigits:2,maximumFractionDigits:2}:{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)}catch(e){return n.toFixed(2)}}
function shortNum(n){if(n<0)return '−'+shortNum(-n);return n>=1e6?(n/1e6).toFixed(1)+'M':n>=1e4?Math.round(n/1e3)+'k':n>=1e3?(n/1e3).toFixed(1)+'k':String(Math.round(n))}
function delta(v){if(v===null||v===undefined)return '';const up=v>=0;return `<span class="delta ${up?'up':'down'}">${up?'▲':'▼'} ${Math.abs(v)}% vs ${esc(cmpText())}</span>`}
function ageText(h){return h<48?h+' h':Math.round(h/24)+' days'}
function rankList(list,valFn,sub,pics){
  if(!list.length)return '<p class="muted">Nothing here yet.</p>';
  const max=Math.max(1,...list.map(valFn));
  return `<div class="ranks">${list.map((x,i)=>`<div class="rrow"><span class="rn mono">${i+1}</span><span class="rt${pics?' rtp':''}" title="${esc(x.title||x.name)}">${pics?dTh(x.img,x.title||x.name,40,1):''}<span dir="auto">${esc(x.title||x.name)}</span></span><span class="rbar"><i style="width:${Math.max(2,valFn(x)/max*100)}%"></i></span><span class="rv mono">${sub(x)}</span></div>`).join('')}</div>`;
}
function monthChart(ms,metric,sel){
  const f=metric==='revenue'?money:fmtNum;const max=Math.max(1,...ms.map(m=>m[metric]));
  return `<div class="mchart">${ms.map(m=>`<button class="mcol${m.key===sel?' on':''}${m.fromReports?' rep':''}" data-act="shop-month" data-m="${m.key}" title="${esc(m.label)}: ${esc(f(m[metric]))}"><span class="mval mono">${shortNum(m[metric])}</span><span class="mbar"><i style="height:${Math.max(2,m[metric]/max*100)}%"></i></span><span class="mlab">${esc(m.label.slice(0,3)+" '"+m.label.slice(-2))}</span></button>`).join('')}</div>`;
}
/* ---------- Team evaluation (monthly KPIs and ranking) ---------- */
S.ev={month:'',data:null,loading:false,err:'',open:new Set()};
async function loadEval(month,quiet){
  const ev=S.ev;if(month!==undefined)ev.month=month;if(!quiet){ev.loading=true;ev.err='';renderEval(true)}
  try{ev.data=await api('GET','/api/evaluation'+(ev.month?'?month='+encodeURIComponent(ev.month):''));ev.month=ev.data.month}
  catch(e){ev.err=e.message}
  ev.loading=false;renderEval(true);
}
async function evPost(body,msg){
  try{await api('POST','/api/evaluation',body);if(msg)toast(msg);await Promise.all([sync(),S.route==='eval'?loadEval(undefined,true):null])}
  catch(e){toast(e.message||'Could not save');if(S.route==='eval')renderEval(true)}
}
const scCls=v=>v===null||v===undefined?'':v>=85?'hi':v>=60?'mid':'lo';
const scPill=v=>v===null||v===undefined?'<span class="muted">–</span>':`<span class="sc ${scCls(v)}">${Math.round(v)}%</span>`;
function dur(h){if(h===null||h===undefined)return '–';if(h<1)return Math.max(1,Math.round(h*60))+' min';if(h<48)return (Math.round(h*10)/10)+' h';return (Math.round(h/24*10)/10)+' days'}
function moveChip(r){
  if(r.rank===null)return '';
  if(r.prevRank===null||r.prevRank===undefined)return '<span class="mv new">new</span>';
  const d=r.prevRank-r.rank;return d>0?`<span class="mv up">▲ ${d}</span>`:d<0?`<span class="mv down">▼ ${-d}</span>`:'<span class="mv same">–</span>';
}
const scCol=v=>v===null||v===undefined?'var(--line)':v>=85?'#3E9B5E':v>=60?'#F28D3A':'#C9453B';
function gauge(v,label,sub,size){
  size=size||64;const R=size/2-6,C=2*Math.PI*R,has=v!==null&&v!==undefined,len=has?Math.max(0,Math.min(100,v))/100*C:0;
  return `<div class="gauge" style="--gs:${size}px"><svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="7"/>${has?`<circle cx="${size/2}" cy="${size/2}" r="${R}" fill="none" stroke="${scCol(v)}" stroke-width="7" stroke-linecap="round" stroke-dasharray="${len} ${C}" transform="rotate(-90 ${size/2} ${size/2})"/>`:''}<text x="50%" y="52%" text-anchor="middle" dominant-baseline="middle" class="gv">${has?Math.round(v)+'%':'–'}</text></svg><span class="gl">${label}</span>${sub?`<small class="muted">${sub}</small>`:''}</div>`;
}
const initials=n=>String(n).trim().slice(0,2).toUpperCase();
function renderEval(force){
  if(S.screen!=='app'||S.route!=='eval')return;const L=$('#live');if(!L)return;
  const ae=document.activeElement;if(!force&&ae&&L.contains(ae)&&/INPUT|TEXTAREA|SELECT/.test(ae.tagName))return;
  const ev=S.ev,d=ev.data;
  if(!d){L.innerHTML=ev.err?`<div class="empty"><b>Could not load the evaluation</b><span>${esc(ev.err)}</span><button class="btn" data-act="ev-reload">Try again</button></div>`:empty('Loading…','Calculating this month.');return}
  const st=d.settings,w=st.weights,rows=d.rows,wsum=w.speed+w.accuracy+w.behaviour;
  const monthOpts=d.months.slice().reverse().map(m=>`<option value="${m.key}" ${m.key===d.month?'selected':''}>${esc(m.label)}</option>`).join('');
  const scored=rows.filter(r=>r.final!==null);
  const avgFinal=scored.length?scored.reduce((a,r)=>a+r.final,0)/scored.length:null;
  const best=scored.length?scored.reduce((a,r)=>r.final>a.final?r:a,scored[0]):null;
  const totalSlots=rows.reduce((a,r)=>a+r.tasks+r.items.reduce((x,i)=>x+i.responses.length,0)+1,0);
  const missing=d.unspeed+d.unrated+rows.filter(r=>r.behaviour===null).length;
  const donePct=totalSlots?Math.round((1-missing/totalSlots)*100):0;
  const hero=`<section class="ehero"><div class="ehero-top"><div><span class="eyebrow">Team evaluation</span><div class="hero-n sm">${esc(d.monthLabel)}</div>
      <p class="hero-sub">${rows.length?`${rows.length} team member${rows.length===1?'':'s'} · speed ${w.speed}% · accuracy ${w.accuracy}% · behaviour ${w.behaviour}%`:'No team members yet.'}</p></div>
      <div class="hero-actions"><select class="select" id="ev-month" aria-label="Month">${monthOpts}</select><button class="btn light" data-act="ev-csv">Download CSV</button></div></div>
    <div class="estats"><div class="mini"><span class="eyebrow">Team average</span><b>${avgFinal===null?'–':Math.round(avgFinal)+'%'}</b></div>
      <div class="mini"><span class="eyebrow">Top performer</span><b style="font-size:1.05rem">${best?esc(best.username)+' · '+Math.round(best.final)+'%':'–'}</b></div>
      <div class="mini wide"><span class="eyebrow">Ratings entered</span><b>${donePct}%</b><span class="eprog"><i style="width:${donePct}%"></i></span><small>${missing?missing+' still to enter':'everything is filled in'}</small></div></div></section>`;
  const medals=['#E0A526','#9AA3AD','#B9723A'];
  const top=rows.filter(r=>r.rank!==null&&r.rank<=3);
  const order=top.length>=3?[top[1],top[0],top[2]]:top;
  const podium=top.length?`<div class="podium">${order.map(r=>`<div class="pcard p${r.rank}">${r.rank===1?'<span class="crown" aria-hidden="true">♛</span>':''}<span class="avatar" style="--ac:${medals[r.rank-1]}">${esc(initials(r.username))}</span><span class="medal" style="background:${medals[r.rank-1]}">${r.rank}</span><b class="pn">${esc(r.username)}</b>${roleChip(r.role)}<div class="pf">${Math.round(r.final)}<small>%</small></div>${r.complete?'':'<span class="muted" style="font-size:.72rem">partial score</span>'}</div>`).join('')}</div>`:'';
  const rules=`<details class="panel rules"><summary><b>Scoring weights</b> <span class="muted">Speed ${w.speed}% · Accuracy ${w.accuracy}% · Behaviour ${w.behaviour}%</span></summary>
    <form id="ev-settings" class="rulegrid"><label>Speed weight (%)<input class="input" type="number" min="0" max="100" name="speed" value="${w.speed}"></label><label>Accuracy weight (%)<input class="input" type="number" min="0" max="100" name="accuracy" value="${w.accuracy}"></label><label>Behaviour weight (%)<input class="input" type="number" min="0" max="100" name="behaviour" value="${w.behaviour}"></label>
      <div class="rulenote"><p class="muted">You enter every percentage yourself. Speed: one percentage per instruction. Accuracy: one per response. Behaviour: one per person per month, from HR. A person's speed and accuracy are the averages of what you entered, and the final score is the weighted average of the parts that exist. The weights total ${wsum}%.</p><button class="btn primary" type="submit">Save weights</button></div></form></details>`;
  const cards=rows.map(r=>{
    const open=ev.open.has(r.userId);
    const tasks=open?(r.items.length?`<div class="tasks">${r.items.map(x=>`<div class="task">
      <div class="task-head"><button class="btn ghost sm" style="padding:0;font-weight:700" data-act="go" data-route="ins" data-param="${x.id}">${esc(x.title)}</button>
        <span class="muted mono">Sent ${fmtDate(x.createdAt)} · ${x.respondedAt?'responded '+fmtDate(x.respondedAt)+' · took '+dur(x.hours):'no response yet'}</span></div>
      <div class="rline"><span class="rlab">Speed</span><input class="input ev-speed" type="number" min="0" max="100" placeholder="–" data-ins="${x.id}" data-user="${r.userId}" value="${x.speed===null?'':x.speed}" aria-label="Speed percentage"><span class="muted">%</span><button class="btn sm primary" data-act="ev-save-speed">Save</button></div>
      ${x.responses.length?x.responses.map((s,k)=>`<div class="rline"><span class="rlab">Accuracy${x.responses.length>1?' #'+(k+1):''}</span><input class="input ev-rate" type="number" min="0" max="100" placeholder="–" data-id="${s.id}" value="${s.rating===null?'':s.rating}" aria-label="Accuracy percentage"><span class="muted">%</span><button class="btn sm primary" data-act="ev-save-rate">Save</button></div>`).join(''):'<div class="rline"><span class="rlab">Accuracy</span><span class="muted">Nothing to rate: no response sent.</span></div>'}</div>`).join('')}</div>`:'<p class="muted">No instructions were sent to this person this month.</p>'):'';
    return `<article class="mcard${r.rank===1?' first':''}">
      <div class="mc-top"><div class="mc-id"><span class="rk">${r.rank===null?'–':r.rank}</span><span class="avatar sm" style="--ac:${r.rank&&r.rank<=3?medals[r.rank-1]:'var(--accent)'}">${esc(initials(r.username))}</span>
          <div style="min-width:0"><b class="mc-name">${esc(r.username)}</b><div class="row" style="gap:6px">${roleChip(r.role)}${r.complete?'':'<span class="pill new" title="Some parts are not scored yet">Partial</span>'}</div></div></div>
        <div class="mc-final">${gauge(r.final,'Final','',92)}<div class="mc-move">${moveChip(r)}</div></div></div>
      <div class="gauges">${gauge(r.speed,'Speed',r.unspeed?r.unspeed+' to enter':r.tasks+' task'+(r.tasks===1?'':'s'))}${gauge(r.accuracy,'Accuracy',r.unrated?r.unrated+' to enter':'')}${gauge(r.behaviour,'Behaviour','HR · monthly')}</div>
      <div class="behrow"><span class="rlab">Behaviour</span><input class="input ev-beh" type="number" min="0" max="100" placeholder="–" data-user="${r.userId}" value="${r.behaviour===null?'':r.behaviour}" aria-label="Behaviour score for ${esc(r.username)}"><span class="muted">%</span><input class="input ev-note" type="text" maxlength="500" placeholder="HR note (optional)" value="${esc(r.behaviourNote||'')}" aria-label="HR note for ${esc(r.username)}"><button class="btn sm primary" data-act="ev-save-beh">Save</button></div>
      <button class="btn sm tasksbtn" data-act="ev-open" data-id="${r.userId}" aria-expanded="${open}">${open?'Hide tasks':'Tasks · '+r.answered+'/'+r.tasks+' answered'}</button>${tasks}</article>`;
  }).join('');
  L.innerHTML=`${hero}${d.unrated||d.unspeed?`<div class="panel" style="border-color:var(--warn);padding:12px 16px"><b style="color:var(--warn)">Still to enter: ${d.unspeed} speed and ${d.unrated} accuracy percentage${d.unspeed+d.unrated===1?'':'s'}.</b> <span class="muted">Open a person's Tasks and fill them in.</span></div>`:''}
    ${podium}${rules}
    <section style="display:grid;gap:12px"><div><h2>Ranking</h2><p class="muted">Ranked by final score. Behaviour is entered once per month; press Save on each box you change.</p></div>
    ${rows.length?`<div class="mcards">${cards}</div>`:'<p class="muted">Add team members on the Users page to start evaluating.</p>'}</section>`;
}
function evCsv(){
  const d=S.ev.data;if(!d)return;
  const q=v=>'"'+String(v===null||v===undefined?'':v).replace(/"/g,'""')+'"';
  const lines=[['Rank','Member','Role','Tasks','Answered','Speed %','Accuracy %','Behaviour %','Final %','HR note'].map(q).join(',')];
  d.rows.forEach(r=>lines.push([r.rank,r.username,(ROLE[r.role]||{label:r.role}).label,r.tasks,r.answered,r.speed,r.accuracy,r.behaviour,r.final,r.behaviourNote].map(q).join(',')));
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+lines.join('\n')],{type:'text/csv'}));a.download='team-evaluation-'+d.month+'.csv';document.body.appendChild(a);a.click();a.remove();
}

/* ---------- Shopify overview (rich layout) ---------- */
const ICON={
  refund:'<path d="M4 8h9a4 4 0 0 1 0 8H8M4 8l3-3M4 8l3 3"/>',
  cancel:'<circle cx="12" cy="12" r="8"/><path d="m9 9 6 6M15 9l-6 6"/>',
  repeat:'<path d="M17 4l3 3-3 3M20 7H8a4 4 0 0 0-4 4M7 20l-3-3 3-3M4 17h12a4 4 0 0 0 4-4"/>',
  cart:'<path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.2a1 1 0 0 0 1-.8L19 8H6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  bag:'<path d="M5 8h14l-1 12H6L5 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  box:'<path d="M4 8l8-4 8 4v8l-8 4-8-4V8Z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 19c0-3 3-5 6-5s6 2 6 5"/><path d="M16 5a3 3 0 0 1 0 6M18 14c2 .6 3 2.2 3 5"/>',
  send:'<path d="M21 3 3 10l7 3 3 7 8-17Z"/>',
  clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
  file:'<path d="M7 3h7l5 5v13H7V3Z"/><path d="M14 3v5h5"/>',
  alert:'<path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4M12 17.200v.1"/>',
  check:'<circle cx="12" cy="12" r="8.500"/><path d="m8.500 12.300 2.500 2.500 4.500-5"/>',
  eye:'<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12Z"/><circle cx="12" cy="12" r="2.800"/>',
  star:'<path d="m12 3.500 2.600 5.300 5.900.9-4.300 4.100 1 5.800L12 16.900 6.800 19.600l1-5.800-4.300-4.100 5.900-.9L12 3.500Z"/>',
  trend:'<path d="M3 17 9 11l4 4 8-8"/><path d="M15 7h6v6"/>',
  moon:'<path d="M21 12.800A9 9 0 1 1 11.200 3a7 7 0 0 0 9.800 9.800z"/>',
  chat:'<path d="M4 5h16v11H9l-5 4V5Z"/>',
  tag:'<path d="M3 12V4h8l10 10-8 8L3 12Z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
};
const ico=(k,c)=>`<span class="kico" style="--kc:${c||'var(--accent)'}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg></span>`;
function seg(key,cur,opts){return `<div class="seg" role="group">${opts.map(([v,l])=>`<button type="button" class="${cur===v?'on':''}" data-act="ov-seg" data-k="${key}" data-v="${v}">${l}</button>`).join('')}</div>`}
function chip(v,goodDown){if(v===null||v===undefined)return '';const good=goodDown?v<=0:v>=0;return `<span class="dchip ${good?'up':'down'}">${v>=0?'▲':'▼'} ${Math.abs(v)}%</span>`}
function areaSpark(vals,selIdx){
  const W=640,H=140,P=6,max=Math.max(1e-9,...vals),n=vals.length;
  const x=i=>P+(W-2*P)*(n>1?i/(n-1):0.5),y=v=>H-P-(H-2*P-10)*(v/max);
  const pts=vals.map((v,i)=>[x(i),y(v)]);
  let d='M'+pts[0][0]+','+pts[0][1];
  for(let i=1;i<pts.length;i++){const[x0,y0]=pts[i-1],[x1,y1]=pts[i],cx=(x0+x1)/2;d+=` C${cx},${y0} ${cx},${y1} ${x1},${y1}`}
  const sel=pts[selIdx];
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
  <path d="${d} L${pts[n-1][0]},${H} L${pts[0][0]},${H} Z" fill="url(#sg)"/><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linecap="round"/>
  ${sel?`<line x1="${sel[0]}" x2="${sel[0]}" y1="${sel[1]}" y2="${H}" stroke="currentColor" stroke-opacity=".5" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>`:''}</svg>`;
}
function donut(parts,centerTop,centerSub){
  const total=parts.reduce((a,p)=>a+p.v,0)||1,R=52,C=2*Math.PI*R;let off=0;
  const arcs=parts.map(p=>{const len=p.v/total*C,s=`<circle cx="70" cy="70" r="${R}" fill="none" stroke="${p.c}" class="dseg"${p.l?` data-tip="${esc(p.l)}: ${fmtNum(p.v)} (${(p.v/total*100).toFixed(1)}%)"`:''} stroke-width="16" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"/>`;off+=len;return s}).join('');
  return `<svg class="donut" viewBox="0 0 140 140" role="img" aria-label="${esc(centerTop+' '+centerSub)}"><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--surface-2)" stroke-width="16"/>${arcs}<text x="70" y="68" text-anchor="middle" class="dn">${esc(centerTop)}</text><text x="70" y="86" text-anchor="middle" class="ds">${esc(centerSub)}</text></svg>`;
}
function ovBody(d){
  const s=d.summary,a=d.abandoned,c=d.customers,sh=S.shop;
  const idx=d.months.findIndex(m=>m.key===d.month);
  const revs=d.months.map(m=>m.revenue);
  const mini=(l,v,ch,sub)=>`<div class="mini"><span class="eyebrow">${l}</span><b>${v}</b>${ch||''}${sub?`<small>${sub}</small>`:''}</div>`;
  const hero=`<section class="hero">
    <div class="hero-top"><div><span class="eyebrow">Revenue · ${esc(d.monthLabel)}</span><div class="hero-n">${money(s.revenue)}</div>${chip(s.change.revenue)}<span class="hero-vs"> vs last month</span></div>
      <div class="minis">${mini('Orders',fmtNum(s.orders),chip(s.change.orders))}${mini('Units sold',fmtNum(s.units),chip(s.change.units))}${mini('Average order',money(s.aov))}</div></div>
    ${areaSpark(revs,idx)}
    <div class="hero-foot"><span>${esc(d.months[0].label)}</span><span>12 months of revenue</span><span>${esc(d.months[d.months.length-1].label)}</span></div></section>`;
  const kpi=(k,color,l,v,sub)=>`<div class="kcard" style="--kc:${color}">${ico(k,color)}<div><span class="eyebrow">${l}</span><div class="kn">${v}</div><small class="muted">${sub}</small></div></div>`;
  const kpis=`<div class="kgrid">
    ${kpi('refund','#C2410C','Refunded',money(s.refunds),s.refundRate.toFixed(1)+'% of revenue')}
    ${kpi('cancel','#B3261E','Cancelled orders',fmtNum(s.cancelled),s.cancelRate.toFixed(1)+'% of orders')}
    ${kpi('repeat','#7B4FA0','Repeat customers',c.repeatRate.toFixed(0)+'%',fmtNum(c.repeat)+' of '+fmtNum(c.distinct)+' customers')}
    ${kpi('cart','#F28D3A','Left in carts',money(a.openValue),fmtNum(a.openCount)+' open carts')}</div>`;
  const metricName={revenue:'Revenue',orders:'Orders',units:'Units sold'}[sh.metric]||'Revenue';
  const chart=`<section class="panel"><div class="item-top"><div><h2>Last 12 months</h2><p class="muted">${metricName} by month. Click a month to open it.${d.months.some(m=>m.fromReports)?' Lighter bars come from Shopify reports.':''}</p></div>${seg('metric',sh.metric,[['revenue','Revenue'],['orders','Orders'],['units','Units']])}</div>
    ${monthChart(d.months,sh.metric,d.month)}</section>`;
  const best=sh.best==='revenue'?d.bestByRevenue:d.bestByUnits;
  const geo=sh.geo==='cities'?d.cities:d.countries;
  const geoTot=geo.reduce((x,y)=>x+y.revenue,0)||1;
  const lists=`<div class="two">
    <section class="panel"><div class="item-top"><h2>Best sellers</h2>${seg('best',sh.best||'units',[['units','By units'],['revenue','By revenue']])}</div>${rankList(best,x=>sh.best==='revenue'?x.revenue:x.units,x=>sh.best==='revenue'?money(x.revenue):fmtNum(x.units)+' units',1)}</section>
    <section class="panel"><div class="item-top"><h2>Where orders go</h2>${seg('geo',sh.geo||'countries',[['countries','Countries'],['cities','Cities']])}</div>${rankList(geo,x=>x.revenue,x=>Math.round(x.revenue/geoTot*100)+'% · '+fmtNum(x.orders)+' orders')}</section></div>`;
  const cust=`<section class="panel"><h2>Customers</h2>${c.distinct||c.guest?`<div class="cust">${donut([{v:c.fresh,c:'#F28D3A',l:'First-time customers'},{v:c.repeat,c:'#7B4FA0',l:'Returning customers'}],c.repeatRate.toFixed(0)+'%','returning')}
    <div class="legend"><div><i style="background:#F28D3A"></i><b>${fmtNum(c.fresh)}</b> first-time customers</div><div><i style="background:#7B4FA0"></i><b>${fmtNum(c.repeat)}</b> returning customers</div>${c.guest?`<div class="muted"><i style="background:var(--line)"></i>${fmtNum(c.guest)} orders without a customer record</div>`:''}
    <p class="muted" style="font-size:.82rem;margin:6px 0 0">Returning means the customer has more than one order with you in total.</p></div></div>`:'<p class="muted">No customer data for this month.</p>'}</section>`;
  const cols=['#F8D9BC','#F4B982','#F28D3A','#B4540F'];
  const totC=a.aging.reduce((x,y)=>x+y.count,0)||1;
  const stack=`<div class="stack" role="img" aria-label="Carts by waiting time">${a.aging.map((x,i)=>x.count?`<i style="flex:${x.count};background:${cols[i]}" title="${esc(x.label)}: ${x.count}"></i>`:'').join('')}</div>
    <div class="legend row-legend">${a.aging.map((x,i)=>`<div><i style="background:${cols[i]}"></i>${esc(x.label)} <b>${fmtNum(x.count)}</b> <span class="muted mono">${money(x.value)}</span></div>`).join('')}</div>`;
  const rows=a.oldest.map(x=>{const ph=(x.phone||'').replace(/[^\d]/g,'');return `<tr><td class="mono"><b>${money(x.total)}</b></td><td>${ageText(x.ageHours)}</td><td style="max-width:300px;overflow-wrap:anywhere">${esc(x.items)}</td><td style="overflow-wrap:anywhere">${x.name||x.email||x.phone?`${x.name?`<b>${esc(x.name)}</b><br>`:''}${x.email?`<span class="muted">${esc(x.email)}</span><br>`:''}${x.phone?`<span class="muted mono">${esc(x.phone)}</span>`:''}`:'<span class="muted">No contact saved</span>'}</td><td style="white-space:nowrap">${x.url&&x.linkFresh?`<a class="btn sm" href="${esc(x.url)}" target="_blank" rel="noopener">Open cart</a>`:'<span class="muted" style="font-size:.75rem">Cart link expired</span>'}${ph?` <a class="btn sm" href="https://wa.me/${ph}" target="_blank" rel="noopener">WhatsApp</a>`:''}</td></tr>`}).join('');
  const carts=`<section class="panel carts"><div class="item-top"><div><h2>Carts left behind</h2><p class="muted">Customers who added items and never checked out (last 90 days).</p></div></div>
    <div class="cart-hero"><div><span class="eyebrow">Money sitting in carts</span><div class="hero-n sm">${money(a.openValue)}</div><span class="muted">${fmtNum(a.openCount)} carts waiting</span></div>
      <div class="cart-side"><div><span class="eyebrow">Abandoned in ${esc(d.monthLabel)}</span><b>${fmtNum(a.monthCount)}</b> <span class="muted mono">${money(a.monthValue)}</span></div><div><span class="eyebrow">Abandonment rate</span><b>${a.monthRate.toFixed(0)}%</b> <span class="muted">carts vs orders</span></div></div></div>
    <div style="display:grid;gap:8px"><h3>How long they have been waiting</h3>${stack}</div>
    <div class="two"><div style="display:grid;gap:10px"><h3>Most left in carts</h3>${rankList(a.topProducts,x=>x.qty,x=>fmtNum(x.qty)+' in '+x.carts+' carts',1)}</div>
    <div class="callout"><b>Recovery tip</b><p>Carts under 10 days old still have a working link. For older ones, message the customer on WhatsApp or email and send the product directly.</p></div></div>
    ${a.oldest.length?`<div style="display:grid;gap:10px"><h3>Biggest carts to recover</h3><div class="tablewrap"><table style="min-width:640px"><thead><tr><th>Value</th><th>Waiting</th><th>Items</th><th>Customer</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div>`:''}</section>`;
  return hero+kpis+chart+lists+cust+carts;
}
function renderShop(){
  if(S.screen!=='app'||S.route!=='shop')return;const L=$('#live');if(!L)return;
  const sh=S.shop,d=sh.data;
  if(S.an.tab!=='overview'){renderAnalytics(L);return}
  if(!d){L.innerHTML=shopTabs()+(sh.err?`<div class="empty"><b>Could not load Shopify data</b><span>${esc(sh.err)}</span><button class="btn" data-act="shop-reload">Try again</button></div>`:empty('Loading…','Reading your Shopify numbers.'));return}
  if(d.configured===false){
    L.innerHTML=shopTabs()+`<div class="panel"><h2>Connect your Shopify store</h2><p class="muted">Add these in Vercel (Settings, Environment Variables), then redeploy:</p>
      <div class="list">${d.missing.map(m=>`<div class="item"><span class="mono">${esc(m)}</span></div>`).join('')}</div>
      <p class="muted">The README in the project lists the full steps, including the permissions the Shopify app needs.</p></div>`;return}
  const s=d.summary,a=d.abandoned,c=d.customers,sy=d.sync;
  const last=sy.lastSync?fmtDate(Date.parse(sy.lastSync)):'never';
  const stat=(l,v,x)=>`<div class="stat"><div class="eyebrow">${l}</div><div class="n">${v}</div>${x||''}</div>`;
  const small=t=>`<span class="muted mono" style="font-size:.75rem">${t}</span>`;
  L.innerHTML=shopTabs()+dateBar(d)+`
  <div class="row" style="justify-content:space-between;gap:12px">
    <div class="row" style="gap:10px">${sh.loading?'<span class="muted">Loading…</span>':''}</div>
    <div class="row" style="gap:10px"><span class="muted mono" style="font-size:.75rem">${sy.orders} orders stored · last sync ${esc(last)}</span><button class="btn primary" data-act="shop-sync" ${sh.syncing?'disabled':''}>${sh.syncing?'Syncing…':'Sync now'}</button></div>
  </div>
  ${sh.syncing?`<div class="panel" style="padding:12px 16px"><span class="mono">${esc(sh.syncMsg)}</span></div>`:''}
  ${sh.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Sync problem</b><p class="body-text">${esc(sh.err)}</p></div>`:''}
  ${sy.note?`<div class="panel" style="border-color:var(--warn)"><b style="color:var(--warn)">Heads up</b><p class="body-text">${esc(sy.note)}</p></div>`:''}
  ${sy.cartsError?`<div class="panel" style="border-color:var(--warn)"><b style="color:var(--warn)">Carts could not be read</b><p class="body-text">${esc(sy.cartsError)}</p></div>`:''}
  ${!sy.orders&&!sh.syncing?`<div class="empty"><b>No data yet</b><span>Press Sync now to pull your orders from Shopify. The first sync can take a few minutes.</span></div>`:''}

  ${d.fromReports?`<div class="panel" style="border-color:var(--warn)"><b style="color:var(--warn)">Older month</b><p class="body-text">Shopify only lets this site download the last 60 days of orders, so this month's totals come from Shopify's sales reports. Best sellers, areas, customers and carts are not available for it. Open the Sales tab for the full report.</p></div>`:''}
  ${d.reportsError?`<div class="panel" style="border-color:var(--warn)"><b style="color:var(--warn)">Older months could not be filled in</b><p class="body-text">${esc(d.reportsError)}</p></div>`:''}
  ${ovBody(d)}
  <p class="muted" style="font-size:.8rem">Months follow ${esc(d.tz)} time. Revenue counts all non-cancelled orders; best-seller revenue is before discounts.</p>`;
}

/* ---------- downloads ---------- */
const dlUrl=u=>u+(u.includes('?')?'&':'?')+'download=1';
function allFiles(){const m=new Map();S.subs.forEach(s=>(s.files||[]).forEach(f=>m.set(f.url,{...f,owner:s.username})));return m}
function pruneSel(){const all=allFiles();[...S.sel].forEach(u=>{if(!all.has(u))S.sel.delete(u)})}
function renderSelBar(){
  let bar=$('#selbar');if(!bar)return;
  pruneSel();
  const n=S.sel.size;
  if(!n||S.screen!=='app'){bar.hidden=true;return}
  bar.hidden=false;
  if(bar.dataset.busy)return;
  bar.innerHTML=`<span class="mono">${n} selected</span><span class="row" style="gap:8px"><button class="btn sm" data-act="sel-page">Select all on page</button><button class="btn sm ghost" data-act="sel-clear">Clear</button><button class="btn sm primary" data-act="dl-zip">Download ${n===1?'file':'as ZIP'}</button></span>`;
}
function syncChecks(){
  document.querySelectorAll('input[data-act="sel-file"]').forEach(c=>{const on=S.sel.has(c.dataset.url);c.checked=on;c.closest('.ftile')?.classList.toggle('on',on)});
  renderSelBar();
}
function saveBlob(blob,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
async function downloadSelected(){
  const bar=$('#selbar');const all=allFiles();const items=[...S.sel].map(u=>all.get(u)).filter(Boolean);
  if(!items.length)return;
  if(items.length===1){const f=items[0];const a=document.createElement('a');a.href=dlUrl(f.url);a.download=f.name;document.body.appendChild(a);a.click();a.remove();return}
  bar.dataset.busy='1';const files={},used=new Set(),failed=[];
  for(let i=0;i<items.length;i++){
    const f=items[i];bar.innerHTML=`<span class="mono">Preparing ${i+1} of ${items.length}…</span>`;
    try{
      const r=await fetch(f.url);if(!r.ok)throw new Error('http '+r.status);
      const data=new Uint8Array(await r.arrayBuffer());
      const base=(isAdmin()?f.owner+'/':'')+f.name;let path=base,n=2;
      while(used.has(path)){const d=base.lastIndexOf('.');path=d>base.lastIndexOf('/')?base.slice(0,d)+' ('+n+')'+base.slice(d):base+' ('+n+')';n++}
      used.add(path);files[path]=[data,{level:0}];
    }catch(e){failed.push(f.name)}
  }
  delete bar.dataset.busy;
  if(!Object.keys(files).length){
    toast('Could not build a ZIP, downloading the files one by one instead.');
    for(const f of items){const a=document.createElement('a');a.href=dlUrl(f.url);a.download=f.name;document.body.appendChild(a);a.click();a.remove();await new Promise(r=>setTimeout(r,500))}
    renderSelBar();return;
  }
  try{
    const zip=zipSync(files);
    saveBlob(new Blob([zip],{type:'application/zip'}),'bless-hub-files-'+new Date().toISOString().slice(0,10)+'.zip');
    toast(failed.length?`ZIP ready. ${failed.length} file(s) could not be added: ${failed.slice(0,3).join(', ')}`:`ZIP ready with ${Object.keys(files).length} files`);
  }catch(e){toast('Could not create the ZIP.')}
  renderSelBar();
}

/* ---------- upload form ---------- */
function uploadForm(kind){
  S.picked[kind]=[];
  return `<form data-form="up-${kind}" style="display:grid;gap:14px">
    <label class="drop" id="drop-${kind}"><input type="file" id="file-${kind}" multiple data-kind="${kind}"><b>Choose files or drop them here</b><span class="muted" style="font-size:.85rem">Images, video (MP4, WebM), PDF, TXT, CSV, MD, JSON · up to 20 MB each</span></label>
    <div class="picked" id="picked-${kind}"></div>
    <div class="field"><label for="note-${kind}">Note <span class="muted" style="font-weight:400">(optional)</span></label><textarea class="textarea" id="note-${kind}" style="min-height:70px" placeholder="Anything the Super Admin should know"></textarea></div>
    <div class="err" id="err-${kind}"></div>
    <div class="row" style="justify-content:flex-end"><button class="btn primary" type="submit" id="go-${kind}">${kind==='resp'?'Send response':'Upload'}</button></div></form>`;
}
function syncUploadAvail(){}
function addFiles(kind,files){
  const err=$('#err-'+kind);const bad=[];
  for(const f of files){const ext=(f.name.split('.').pop()||'').toLowerCase();const t=TYPES[ext];
    if(!t){bad.push(`${f.name} (type not supported)`);continue}
    if(f.size>(t==='image/svg+xml'?2:20)*1048576){bad.push(`${f.name} (too large)`);continue}
    S.picked[kind].push(f)}
  err.textContent=bad.length?'Skipped: '+bad.join(', ')+'. For PSD, AI or ZIP files, export to PDF or PNG first.':'';
  renderPicked(kind);
}
function renderPicked(kind){$('#picked-'+kind).innerHTML=S.picked[kind].map((f,i)=>`<div><span>${esc(f.name)} · <span class="muted">${fmtSize(f.size)}</span></span><button type="button" class="btn sm ghost" data-act="unpick" data-kind="${kind}" data-i="${i}">Remove</button></div>`).join('')}

async function submitUpload(kind){
  const err=$('#err-'+kind),btn=$('#go-'+kind),note=$('#note-'+kind).value.trim(),files=S.picked[kind];
  if(!files.length&&!note){err.textContent=kind==='resp'?'Add at least one file or a note.':'Choose at least one file.';return}
  if(kind==='free'&&!files.length){err.textContent='Choose at least one file.';return}
  if(files.length&&!S.assets){err.textContent='You cannot upload files with your current access.';return}
  btn.disabled=true;err.dataset.busy='1';err.textContent='';const done=[],failed=[];
  for(let i=0;i<files.length;i++){const f=files[i];btn.textContent=`Uploading ${i+1} of ${files.length}…`;
    const type=TYPES[(f.name.split('.').pop()||'').toLowerCase()];
    try{const r=await upload(f.name,f,{access:'public',handleUploadUrl:'/api/upload',contentType:type});done.push({url:r.url,name:f.name,type:type,size:f.size})}
    catch(e){failed.push(f.name+(e&&e.message?' ('+String(e.message).slice(0,80)+')':''))}}
  btn.textContent=kind==='resp'?'Send response':'Upload';btn.disabled=false;delete err.dataset.busy;
  if(!done.length&&!note){err.textContent='Upload failed: '+failed.join(', ');return}
  try{await api('POST','/api/submissions',{instructionId:kind==='resp'?S.param:'',note,files:done})}catch(e){err.textContent=e.message||'Could not save. Try again.';return}
  await sync();
  S.picked[kind]=[];renderPicked(kind);$('#note-'+kind).value='';
  if(failed.length)err.textContent='Saved, but these files failed: '+failed.join(', ');
  toast(kind==='resp'?'Response sent':'Uploaded');
}

/* ---------- Shopify analysis tabs ---------- */
const AN_TABS=[['overview','Overview'],['sales','Sales'],['profit','Profit'],['funnel','Funnel'],['products','Products'],['together','Bought together'],['experience','Customer experience'],['retention','Retention'],['delivery','Delivery'],['undelivered','Without delivery']];
S.an={tab:'overview',cache:{},loading:false,err:'',metric:{},saving:false};
function shopTabs(){return `<div class="subtabs" role="tablist">${AN_TABS.map(([k,l])=>`<button role="tab" class="subtab${S.an.tab===k?' on':''}" aria-selected="${S.an.tab===k}" data-act="an-tab" data-tab="${k}">${l}</button>`).join('')}</div>`}
async function loadAn(refresh){
  const an=S.an,sh=S.shop,tab=an.tab;if(tab==='overview')return;
  const key=tab+'|'+perQuery();if(!refresh&&an.cache[key]){an.last=key;renderShop();return}
  an.loading=true;an.err='';renderShop();
  try{
    const d=await api('GET','/api/analytics?tab='+tab+'&'+perQuery()+(refresh?'&refresh=1':''));
    an.cache[key]=d;an.last=key;
  }catch(e){an.err=e.message}
  an.loading=false;renderShop();
}
function fv(v,f){
  if(v===null||v===undefined||(typeof v==='number'&&!isFinite(v)))return '–';
  switch(f){
    case 'money':return money(v);case 'money2':return money2(v);case 'x':return v.toFixed(2)+'×';case 'int':return fmtNum(v);
    case 'pct':return v.toFixed(1)+'%';case 'num1':return v.toFixed(1);case 'num2':return v.toFixed(2);
    case 'ms':return v>=1000?(v/1000).toFixed(1)+' s':Math.round(v)+' ms';
    case 'days':return v>=100?fmtNum(v):v.toFixed(v%1?1:0)+' d';
    case 'hours':return v>=48?(v/24).toFixed(1)+' days':v.toFixed(1)+' h';
    case 'growth':return `<span class="delta ${v>=0?'up':'down'}">${v>=0?'▲':'▼'} ${Math.abs(v)}%</span>`;
    case 'link':return v&&v.href?`<a href="${esc(v.href)}" target="_blank" rel="noopener">${esc(v.text)}</a>`:esc(String(v||''));
    default:return esc(String(v));
  }
}
const noHtml=new Set(['growth','link']);
const ST_CLS={paid:'ok','in payment':'info',partial:'warn','partly paid':'warn','not paid':'bad',reversed:'mute',ok:'ok','running low':'warn','out of stock':'bad',delivered:'ok','in transit':'info',shipped:'info','out for delivery':'info','delivery attempted':'warn','partly shipped':'warn','on hold':'warn',scheduled:'warn',failed:'bad','not shipped':'bad',cancelled:'mute'};
const stTag=v=>{const s=String(v),k=ST_CLS[s.toLowerCase()];return k?`<span class="st st-${k}">${esc(s)}</span>`:esc(s)};
const cellText=(v,f)=>noHtml.has(f)?fv(v,f):f==='str'&&ST_CLS[String(v).toLowerCase()]?stTag(v):esc(fv(v,f)).replace(/&amp;/g,'&');
const KPAL=['#F28D3A','#7B4FA0','#0F766E','#C2410C','#1D4ED8','#A21CAF'];
function iconFor(label){
  const l=String(label).toLowerCase();
  if(/return|refund/.test(l))return 'refund';if(/cancel/.test(l))return 'cancel';
  if(/cart|checkout|abandon/.test(l))return 'cart';if(/customer|visitor|buyer|session/.test(l))return 'users';
  if(/unit|item|stock|product|search|page view/.test(l))return 'box';if(/order|purchase|payment|deliver|fulfill|shipped/.test(l))return 'bag';
  if(/day|hour|time|speed|response|between/.test(l))return 'clock';if(/rate|repeat|conversion|bounce/.test(l))return 'repeat';
  return 'tag';
}
/* Change pill: arrow + percent, green when it moved the good way, red when the bad way, grey when flat. */
function dp(g,goodDown){if(g===null||g===undefined||!isFinite(g))return '';if(Math.abs(g)<0.05)return '<span class="dp flat">– 0%</span>';const good=goodDown?g<0:g>0;return `<span class="dp ${good?'good':'bad'}"><i aria-hidden="true">${g>0?'▲':'▼'}</i>${Math.abs(g).toLocaleString(undefined,{maximumFractionDigits:1})}%<span class="vh">${good?' better':' worse'}</span></span>`}
function pctChange(v,p){return p?Math.round((v-p)/Math.abs(p)*1000)/10:null}
/* Small line chart for a card: this period solid, comparison dashed, end dot on the latest day. */
function sparkline(dl){
  const W=200,H=38,a=dl.cur,b=dl.prev||[],all=[...a,...b].filter(v=>typeof v==='number'&&isFinite(v)),mx=Math.max(1e-9,...all),mn=Math.min(0,...all);
  const X=(k,n)=>1+(n>1?k/(n-1):0.5)*(W-8),Y=v=>3+(1-(v-mn)/(mx-mn||1))*(H-8);
  const path=arr=>arr.map((v,k)=>(k?'L':'M')+X(k,arr.length).toFixed(1)+' '+Y(v).toFixed(1)).join('');
  const lx=X(a.length-1,a.length),ly=Y(a[a.length-1]);
  return `<svg class="spk" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="spk-p" d="${path(b)}"/><path class="spk-c" d="${path(a)}"/></svg>`;
}
/* Without a daily series: two bars, this period against the comparison, drawn on one shared scale. */
function pairBars(t){
  const v=Math.abs(t.value),p=Math.abs(t.prev),mx=Math.max(v,p,1e-9);
  return `<div class="pbars" aria-hidden="true"><i class="pb-c" style="width:${Math.max(2,v/mx*100)}%"></i><i class="pb-p" style="width:${Math.max(2,p/mx*100)}%"></i></div>`;
}
function tileCard(t){
  const g=t.prev!==undefined?pctChange(t.value,t.prev):null,hasD=t.daily&&t.daily.cur&&t.daily.cur.length>1;
  const vs=t.prev!==undefined?`<div class="mx-s">${g===null?'No earlier figure':'vs '+esc(cmpText())+' · was <b>'+esc(fv(t.prev,t.fmt))+'</b>'}</div>`:'';
  const viz=hasD?sparkline(t.daily):(t.prev!==undefined&&(t.value||t.prev)?pairBars(t):'');
  return `<div class="mx" data-detail tabindex="0" role="button" aria-expanded="false"><div class="mx-top"><span class="mx-l">${esc(t.label)}</span>${dp(g,t.goodDown)}</div><div class="mx-v${fv(t.value,t.fmt).length>13?' xl':fv(t.value,t.fmt).length>10?' lg':''}">${esc(fv(t.value,t.fmt))}</div>${vs}${viz}${t.sub?`<div class="mx-n">${esc(t.sub)}</div>`:''}<div class="rkdetail">${tileDetail(t)}</div></div>`;
}
/* The few things worth reading first: what improved most, what slipped most, the strongest day. */
function highlights(secs){
  const tiles=[];(secs||[]).forEach(x=>{if(!x.error&&(x.kind==='kpi'||x.kind==='funnel')&&x.tiles)x.tiles.forEach(t=>tiles.push(t))});
  const moved=tiles.filter(t=>t.prev!==undefined&&t.prev&&isFinite(t.value)).map(t=>{const g=pctChange(t.value,t.prev);return {t,g,score:t.goodDown?-g:g}});
  if(moved.length<2)return '';
  const best=moved.reduce((a,b)=>b.score>a.score?b:a),worst=moved.reduce((a,b)=>b.score<a.score?b:a);
  const card=(cls,title,m)=>`<div class="hl ${cls}"><span class="hl-t">${title}</span><b>${esc(m.t.label)}</b><span class="hl-d">${dp(m.g,m.t.goodDown)} <span class="muted">${esc(fv(m.t.prev,m.t.fmt))} → ${esc(fv(m.t.value,m.t.fmt))}</span></span></div>`;
  let h='';
  if(best.score>0)h+=card('good','Biggest improvement',best);
  if(worst.score<0&&worst!==best)h+=card('bad','Biggest drop',worst);
  const dt=tiles.find(t=>t.daily&&t.daily.cur&&t.daily.cur.length>2&&(t.fmt==='money'||t.fmt==='int'));
  if(dt){const a=dt.daily.cur,k=a.indexOf(Math.max(...a));if(a[k]>0){const nice=new Date(dt.daily.dates[k]+'T12:00:00Z').toLocaleDateString(undefined,{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});h+=`<div class="hl"><span class="hl-t">Strongest day</span><b>${esc(nice)}</b><span class="hl-d"><span class="muted">${esc(dt.label)}: ${esc(fv(a[k],dt.fmt))}</span></span></div>`}}
  return h?`<section class="hls" aria-label="Highlights">${h}</section>`:'';
}
function anKpi(sec){return `<div class="kgrid">${sec.tiles.map(tileCard).join('')}</div>`}
function anFunnel(sec){
  const top=Math.max(1,sec.steps[0].value),cols=['#F8C79A','#F6A25B','#F28D3A','#B4540F'];
  const steps=`<div class="funl">${sec.steps.map((s,i)=>{const prev=i?sec.steps[i-1].value:null,w=Math.max(22,s.value/top*100);
    return `<div class="fstep">${prev!==null?`<div class="fdrop"><span>▼ ${prev?(100-s.value/prev*100).toFixed(0):0}% left here</span></div>`:''}<div class="fbarc" style="width:${w}%;background:${cols[i%4]};color:${i>=2?'#fff':'#2B1D35'}"><b>${esc(s.label)}</b><span class="mono">${fmtNum(s.value)}<small> · ${(s.value/top*100).toFixed(s.value/top<0.1?1:0)}%</small></span></div></div>`}).join('')}</div>`;
  return steps+anKpi({tiles:sec.tiles});
}
function anTrend(sec){
  const od=S.route==='odoo',mt=S.route==='meta',id=sec.id+'|'+(od?'od-'+S.od.tab:mt?'meta-'+S.meta.tab:S.an.tab),m=S.an.metric[id]||sec.metrics[0].key,def=sec.metrics.find(x=>x.key===m)||sec.metrics[0];
  const max=Math.max(1e-9,...sec.rows.map(r=>r.values[def.key]));
  const sel=perMonthSel();
  return `<div class="item-top" style="margin-bottom:6px"><span></span><select class="select" data-act="an-metric" data-id="${esc(id)}" style="width:auto" aria-label="Metric">${sec.metrics.map(x=>`<option value="${x.key}" ${x.key===def.key?'selected':''}>${esc(x.label)}</option>`).join('')}</select></div>
  <div class="mchart">${sec.rows.map(r=>{const v=r.values[def.key];return `<button class="mcol${r.key===sel?' on':''}" data-act="${od?'od-month':mt?'meta-month':'shop-month'}" data-m="${r.key}" title="${esc(r.label)}: ${esc(fv(v,def.fmt))}"><span class="mval mono">${def.fmt==='pct'?v.toFixed(1)+'%':def.fmt==='x'?v.toFixed(1)+'×':def.fmt==='money2'?v.toFixed(v<10?2:0):shortNum(v)}</span><span class="mbar"><i style="height:${Math.max(2,v/max*100)}%"></i></span><span class="mlab">${esc(r.label.slice(0,3)+" '"+r.label.slice(-2))}</span></button>`}).join('')}</div>`;
}
function rateClass(v,r){return !r?'':v<=r[0]?'good':v<=r[1]?'mid':'bad'}
function rkChip(c,v){const cls=c.rate&&typeof v==='number'?' r-'+rateClass(v,c.rate):'';return `<span class="rkc${cls}"><em>${esc(c.label)}</em><b class="mono">${cellText(v,c.fmt)}</b></span>`}
/* ---------- click-to-open details (cards and table rows) ---------- */
function numFmt(fmt,v){return fmt==='growth'||fmt==='str'||fmt==='link'?null:fv(v,fmt)}
function diffLine(label,cur,prev,fmt){
  if(prev===undefined||prev===null||!isFinite(prev))return '';
  const d=cur-prev,g=prev?Math.round((cur-prev)/Math.abs(prev)*1000)/10:null,up=d>=0,f=fmt==='pct'?(x=>x.toFixed(1)+' pts'):(x=>fv(x,fmt));
  return `<div class="dl"><span>${esc(label)}</span><b class="mono">${esc(fv(prev,fmt))}</b></div><div class="dl"><span>Difference</span><b class="mono ${up?'up':'down'}">${up?'+':'−'}${esc(f(Math.abs(d)))}${g!==null?' ('+(up?'+':'−')+Math.abs(g)+'%)':''}</b></div>`;
}
function dailyChart(dl,fmt){
  const W=300,H=96,pl=4,pr=4,pt=8,pb=16,all=[...dl.cur,...(dl.prev||[])].filter(v=>typeof v==='number'&&isFinite(v)),mx=Math.max(1e-9,...all),mn=Math.min(0,...all);
  const X=(i,n)=>pl+(n>1?i/(n-1):0.5)*(W-pl-pr),Y=v=>pt+(1-(v-mn)/(mx-mn||1))*(H-pt-pb);
  const line=a=>a.map((v,i)=>(i?'L':'M')+X(i,a.length).toFixed(1)+' '+Y(v).toFixed(1)).join('');
  const dots=dl.cur.length<=62?dl.cur.map((v,i)=>`<circle cx="${X(i,dl.cur.length).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="5" fill="transparent" stroke="none" data-tip="${esc(dl.dates[i])}: ${esc(fv(v,fmt))}"></circle>`).join(''):'';
  const lo=dl.dates[0],hi=dl.dates[dl.dates.length-1];
  return `<div class="dchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Day by day chart" preserveAspectRatio="none"><path d="${line(dl.prev||[])}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 3" opacity=".8"/><path d="${line(dl.cur)}" fill="none" stroke="var(--accent-text)" stroke-width="2"/>${dots}<text x="${pl}" y="${H-3}" class="dax">${esc(lo.slice(5))}</text><text x="${W-pr}" y="${H-3}" text-anchor="end" class="dax">${esc(hi.slice(5))}</text></svg>
  <div class="dleg"><span><i style="background:var(--accent-text)"></i>This period</span><span><i style="background:var(--muted)"></i>Compared period</span><span class="muted">peak ${esc(fv(Math.max(...dl.cur),fmt))}</span></div></div>`;
}
/* ---------- charts that sit beside the tables ---------- */
const CAT=['#2a78d6','#eb6834','#1baf7a','#eda100','#e87ba4','#008300'],CAT_OTHER='#9b8aa8';
function short(t,n){t=String(t==null?'':t);return t.length>n?t.slice(0,n-1)+'…':t}
/* Share of the whole: biggest 6 slices plus "Other", every slice labelled with its percentage. */
function shareDonut(sec,col){
  if(!col||!['money','money2','int'].includes(col.fmt))return '';
  const items=sec.rows.map(r=>({n:String(r[sec.columns[0].key]&&r[sec.columns[0].key].text||r[sec.columns[0].key]||'Unknown'),v:Math.max(0,Number(r[col.key])||0)})).filter(x=>x.v>0);
  if(items.length<3)return '';
  items.sort((a,b)=>b.v-a.v);const top=items.slice(0,6),rest=items.slice(6).reduce((a,x)=>a+x.v,0);if(rest>0)top.push({n:'Other',v:rest});
  const total=top.reduce((a,x)=>a+x.v,0),R=52,C=2*Math.PI*R;let off=0;
  const arcs=top.map((x,i)=>{const len=x.v/total*C,col2=x.n==='Other'&&i===top.length-1&&rest>0?CAT_OTHER:CAT[i%CAT.length],a=`<circle cx="70" cy="70" r="${R}" fill="none" stroke="${col2}" class="dseg" data-tip="${esc(x.n)}: ${esc(fv(x.v,col.fmt))} (${(x.v/total*100).toFixed(1)}%)" stroke-width="22" stroke-dasharray="${Math.max(0,len-1.5).toFixed(2)} ${(C-Math.max(0,len-1.5)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 70 70)"></circle>`;off+=len;return a}).join('');
  const leg=top.map((x,i)=>`<li data-tip="${esc(x.n)}: ${esc(fv(x.v,col.fmt))} (${(x.v/total*100).toFixed(1)}%)"><i style="background:${x.n==='Other'&&rest>0&&i===top.length-1?CAT_OTHER:CAT[i%CAT.length]}"></i><span>${esc(short(x.n,26))}</span><b>${(x.v/total*100).toFixed(x.v/total<0.1?1:0)}%</b></li>`).join('');
  return `<aside class="viz" aria-label="Share chart"><div class="viz-t">Share of ${esc(col.label.toLowerCase())}</div><div class="donutw"><svg viewBox="0 0 140 140" role="img" aria-label="Share chart">${arcs}<text x="70" y="67" text-anchor="middle" class="dn1">${esc(fv(total,col.fmt==='int'?'int':'money'))}</text><text x="70" y="82" text-anchor="middle" class="dn2">listed</text></svg><ul class="dleg2">${leg}</ul></div></aside>`;
}
/* Horizontal bars for the biggest lines of a breakdown. */
function bkBars(b){
  const col=[...b.columns].reverse().find(c=>['money','int'].includes(c.fmt)&&c.key!=='units');if(!col||!b.rows.length)return '';
  const rows=b.rows.map(r=>({n:r[b.columns[0].key],v:Number(r[col.key])||0})).filter(x=>x.v>0).sort((a,c)=>c.v-a.v).slice(0,8);if(rows.length<2)return '';
  const mx=rows[0].v;
  return `<aside class="viz"><div class="viz-t">Biggest by ${esc(col.label.toLowerCase())}</div>${rows.map(x=>`<div class="hb" data-tip="${esc(String(x.n))}: ${esc(fv(x.v,col.fmt))}"><div class="hb-top"><span class="hb-n" title="${esc(x.n)}">${esc(short(x.n,28))}</span><b>${esc(fv(x.v,col.fmt))}</b></div><span class="hb-b"><i style="width:${Math.max(2,x.v/mx*100)}%"></i></span></div>`).join('')}</aside>`;
}
/* Revenue down to profit after ads as steps: totals in orange, deductions in plum. */
function waterfall(b){
  const st=b.rows;if(!st||st.length<3)return '';
  const W=320,H=190,pl=6,pt=22,pb=34,bw=Math.min(46,(W-pl*2)/st.length-14),top=Math.max(...st.map(x=>Math.abs(x.amount)),1);
  const Y=v=>pt+(1-Math.max(0,v)/top)*(H-pt-pb);let run=0,out='';
  st.forEach((x,i)=>{const cx=pl+(i+.5)*(W-pl*2)/st.length,tot=/^(Net revenue|Gross profit|Profit after ads)$/.test(x.step);let a,z;
    if(tot){run=x.amount;a=0;z=x.amount}else{a=run;run=run+x.amount;z=run}
    const y1=Y(Math.max(a,z)),y2=Y(Math.min(a,z));
    out+=`<rect x="${(cx-bw/2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2,y2-y1).toFixed(1)}" rx="3" fill="${tot?'var(--accent)':'var(--cmp)'}" opacity="${tot?1:.7}"><title>${esc(x.step)}: ${esc(fv(x.amount,'money'))}</title></rect><text x="${cx.toFixed(1)}" y="${(y1-5).toFixed(1)}" text-anchor="middle" class="wv">${esc(fv(x.amount,'money'))}</text><text x="${cx.toFixed(1)}" y="${H-18}" text-anchor="middle" class="wl">${esc(short(x.step.replace('Ad spend (Meta)','Ad spend').replace('Product cost','Cost').replace('Profit after ads','After ads'),13))}</text>`});
  return `<aside class="viz"><div class="viz-t">From revenue to profit</div><svg viewBox="0 0 ${W} ${H}" class="wf" role="img" aria-label="Revenue to profit steps">${out}</svg></aside>`;
}
/* One month at a time: pick the month and year; each bar shows its percentage of a base figure; hover a bar for its exact figure.
   rows: [{key:'2026-10', month:'Oct 2026', v:{figureKey:number}}], bars: [[figureKey,label,color]], base: figureKey, baseLabel */
S.mc={key:'',keys:[]};S.more={};
function monthBarsChart(rows,bars,base,baseLabel){
  const all=rows.filter(r=>r.key).sort((a,b)=>a.key<b.key?-1:1);if(!all.length)return '';
  S.mc.keys=all.map(r=>r.key);
  let key=S.mc.key;if(!all.some(r=>r.key===key))key=(all.find(r=>r.key===perMonthSel())||all[all.length-1]).key;
  const row=all.find(r=>r.key===key),yr=key.slice(0,4),years=[...new Set(all.map(r=>r.key.slice(0,4)))].reverse();
  const monthsOfYear=all.filter(r=>r.key.startsWith(yr));
  const W=560,H=250,pl=48,pr=10,pt=38,pb=34,vals=bars.map(b=>row.v[b[0]]||0),mx=Math.max(1,...vals),mn=Math.min(0,...vals),bv=row.v[base]||0;
  const Y=v=>pt+(1-(v-mn)/(mx-mn||1))*(H-pt-pb),gw=(W-pl-pr)/bars.length,bw=Math.min(70,gw-26);
  const grid=[0,.5,1].map(f=>{const v=mn+(mx-mn)*f;return `<line x1="${pl}" x2="${W-pr}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}" stroke="var(--paper-line)" stroke-width="1" opacity=".7"/><text x="${pl-6}" y="${(Y(v)+3).toFixed(1)}" text-anchor="end" class="wl">${esc(shortNum(v))}</text>`}).join('');
  const body=bars.map((b,k)=>{const v=row.v[b[0]]||0,x=pl+k*gw+(gw-bw)/2,y1=Y(Math.max(v,0)),y2=Y(Math.min(v,0)),p=bv?(v/bv*100).toFixed(1)+'%':'–';
    const tip=`${row.month} · ${b[1]}: ${fv(v,'money')}${bv&&b[0]!==base?' ('+p+' of '+baseLabel+')':''}`;
    return `<g data-tip="${esc(tip)}"><rect x="${(pl+k*gw).toFixed(1)}" y="${pt}" width="${gw.toFixed(1)}" height="${H-pt-pb}" fill="transparent"/><rect x="${x.toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2,y2-y1).toFixed(1)}" rx="4" fill="${b[2]}"/><text x="${(x+bw/2).toFixed(1)}" y="${(v>=0?y1-18:y2+13).toFixed(1)}" text-anchor="middle" class="wv">${esc(shortNum(v))}</text><text x="${(x+bw/2).toFixed(1)}" y="${(v>=0?y1-6:y2+25).toFixed(1)}" text-anchor="middle" class="wp">${p}</text><text x="${(x+bw/2).toFixed(1)}" y="${H-12}" text-anchor="middle" class="wl">${esc(b[1])}</text></g>`}).join('');
  const sel=(id,opts,cur,label)=>`<select class="select" id="${id}" aria-label="${label}">${opts.map(([v,l])=>`<option value="${esc(v)}" ${v===cur?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  const mname=r=>String(r.month).split(' ')[0];
  return `<div class="viz wide"><div class="viz-h"><div class="viz-t">${esc(row.month)}</div><div class="row" style="gap:8px">${sel('mc-m',monthsOfYear.map(r=>[r.key,mname(r)]),key,'Month')}${sel('mc-y',years.map(y=>[y,y]),yr,'Year')}</div></div>
  <svg viewBox="0 0 ${W} ${H}" class="mc2" role="img" aria-label="Figures for ${esc(row.month)}">${grid}${body}</svg><p class="muted dn">Percentages are shares of ${esc(baseLabel)}. Point at a bar to read its exact figure.</p></div>`;
}
function monthsChart(sec){
  const has=sec.columns.some(c=>c.key==='ads');
  const bars=[['revenue','Net revenue','#2a78d6'],['cost','Product cost','#eb6834'],...(has?[['ads','Ad spend','#eda100'],['profit','Profit after ads','#6250d6']]:[['gross','Gross profit','#6250d6']])];
  return monthBarsChart(sec.rows.map(r=>({key:r.key,month:r.month,v:r})),bars,'revenue',"the month's net revenue");
}
/* Odoo: the same one-month view for the trend sections that say which figures to draw. */
function trendMonthChart(sec){
  if(!sec.monthBars)return '';
  const pal=['#2a78d6','#1baf7a','#eb6834','#6250d6'],bars=sec.monthBars.keys.map((k,i)=>[k,(sec.metrics.find(m=>m.key===k)||{label:k}).label,pal[i%pal.length]]);
  const baseM=sec.metrics.find(m=>m.key===sec.monthBars.base)||{label:sec.monthBars.base};
  return monthBarsChart(sec.rows.map(r=>({key:r.key,month:r.label,v:r.values})),bars,sec.monthBars.base,baseM.label.toLowerCase());
}
/* hover tooltip for anything with data-tip */
(function(){
  let tip;const get=()=>tip||(tip=Object.assign(document.createElement('div'),{className:'tipbox',role:'tooltip'}),document.body.appendChild(tip),tip);
  const place=e=>{const t=get(),w=t.offsetWidth,x=Math.min(e.clientX+14,innerWidth-w-8);t.style.left=Math.max(8,x)+'px';t.style.top=(e.clientY+16)+'px'};
  document.addEventListener('mouseover',e=>{const g=e.target.closest&&e.target.closest('[data-tip]');if(!g)return;const t=get();t.textContent=g.dataset.tip;t.style.display='block';place(e)});
  document.addEventListener('mousemove',e=>{if(tip&&tip.style.display==='block')place(e)});
  document.addEventListener('mouseout',e=>{const g=e.target.closest&&e.target.closest('[data-tip]');if(g&&tip)tip.style.display='none'});
  document.addEventListener('click',e=>{const g=e.target.closest&&e.target.closest('[data-tip]');if(!g)return;const t=get();t.textContent=g.dataset.tip;t.style.display='block';place(e);setTimeout(()=>{if(tip)tip.style.display='none'},2500)});
})();
/* Breakdown behind a number: a few headline figures, then the lines it is made of. */
function breakdownHtml(b){
  if(!b)return '';
  const sum=(b.summary||[]).map(x=>`<span class="bk-s"><em>${esc(x.l)}</em><b>${esc(fv(x.v,x.f))}</b></span>`).join('');
  const head=b.columns.map(c=>`<th class="${c.fmt==='str'?'':'num'}">${esc(c.label)}</th>`).join('');
  const bkRow=(cols,r)=>`<tr>${cols.map((c,ci)=>{const v=r[c.key];const t=v===null||v===undefined?'–':c.fmt==='str'?stTag(v):cellText(v,c.fmt);return `<td class="${c.fmt==='str'?'':'num'}">${ci===0&&r.img?`<span class="pcell">${pic(r,32)}<span>${t}</span></span>`:t}</td>`}).join('')}</tr>`;
  const body=b.rows.map(r=>bkRow(b.columns,r)).join('');
  const chart=b.plain?'':b.columns[0].key==='step'?waterfall(b):bkBars(b);
  const tbl=b.rows.length?`<div><div class="bk-wrap"><table class="bk-t"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>${b.more?`<p class="muted dn">Showing the first ${b.rows.length}. ${b.more} more are not listed.</p>`:''}</div>`:'';
  const more=(b.extra||[]).map(x=>`<h4 class="bk-h">${esc(x.title)}</h4><div class="bk-wrap"><table class="bk-t"><thead><tr>${x.columns.map(c=>`<th class="${c.fmt==='str'?'':'num'}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${x.rows.map(r=>bkRow(x.columns,r)).join('')}</tbody></table></div>`).join('');
  return `<div class="bk">${sum?`<div class="bk-sum">${sum}</div>`:''}${b.note?`<p class="muted dn">${esc(b.note)}</p>`:''}<div class="${chart?'splitc':''}">${tbl}${chart}</div>${more}</div>`;
}
function tileDetail(t){
  const d=curData(),per=d&&d.period?d.period.label:'this period',cmp=d&&d.compare?d.compare.label:'';
  return `<div class="dl"><span>${esc(per)}</span><b class="mono">${esc(fv(t.value,t.fmt))}</b></div>${t.prev!==undefined?diffLine(cmp?'Compared with '+cmp:'Before',t.value,t.prev,t.fmt):'<p class="muted dn">No earlier figure is available for this one.</p>'}${t.sub?`<p class="muted dn">${esc(t.sub)}</p>`:''}${t.breakdown?breakdownHtml(t.breakdown):''}${t.daily&&t.daily.cur&&t.daily.cur.length>1?dailyChart(t.daily,t.fmt):''}`;
}
function rowDetail(sec,r,i,barCol,total){
  if(r.only&&r.breakdown)return breakdownHtml(r.breakdown);
  const cols=sec.columns,name=cols[0];let h=(r.img?`<a class="pbig"${/^https?:/.test(r.img)?` href="${esc(r.img)}" target="_blank" rel="noopener"`:''}><img src="${esc(picUrl(r.img,640))}" ${/^https:\/\/cdn\.shopify\.com\//.test(r.img)?`srcset="${esc(picUrl(r.img,640))} 1x, ${esc(picUrl(r.img,1280))} 2x"`:''} alt="${esc(String(r.name||''))}" loading="lazy" referrerpolicy="no-referrer"></a>`:'')+`<div class="dl"><span>Rank</span><b class="mono">#${i+1} of ${sec.rows.length}</b></div>`;
  for(const c of cols.slice(1)){const v=r[c.key];if(v===null||v===undefined||v==='')continue;h+=`<div class="dl"><span>${esc(c.label)}</span><b class="mono">${cellText(v,c.fmt)}</b></div>`}
  if(barCol&&total>0){const v=Number(r[barCol.key])||0;h+=`<div class="dl"><span>Share of the ${sec.rows.length} listed</span><b class="mono">${(v/total*100).toFixed(1)}%</b></div>`}
  const gc=cols.find(c=>c.fmt==='growth'),g=gc&&r[gc.key];
  if(barCol&&typeof g==='number'&&g>-100){const v=Number(r[barCol.key])||0,prev=v/(1+g/100);h+=diffLine('Was '+(curData()&&curData().compareText?'in '+curData().compareText:'before'),v,prev,barCol.fmt)}
  if(r.breakdown)h+=breakdownHtml(r.breakdown);
  return h;
}
/* Shopify serves the same picture at any width; ask for 2x and 3x so it stays sharp on high-density screens. */
function picUrl(u,w){return /^https:\/\/cdn\.shopify\.com\//.test(u)?u+(u.includes('?')?'&':'?')+'width='+w:u}
function pic(r,size){if(!r.img)return '';return `<img class="pimg" src="${esc(picUrl(r.img,size*2))}" ${/^https:\/\/cdn\.shopify\.com\//.test(r.img)?`srcset="${esc(picUrl(r.img,size*2))} 1x, ${esc(picUrl(r.img,size*3))} 1.5x, ${esc(picUrl(r.img,size*4))} 2x"`:''} width="${size}" height="${size}" data-act="zoom" data-src="${esc(picUrl(r.img,1200))}" data-cap="${esc(dClean(r.name||r.title||'').name)}" title="Click to enlarge" style="cursor:zoom-in" alt="${esc(String(r.name||''))}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.removeAttribute('srcset');this.removeAttribute('src');this.classList.add('ph')">`}
function anTable(sec){
  if(!sec.rows.length)return `<p class="muted">${esc(sec.empty||'No data for this period.')}</p>`;
  const cols=sec.columns,nameCol=cols[0],barCol=cols.find(c=>c.bar);
  if(barCol){
    const maxv=Math.max(1e-9,...sec.rows.map(r=>Number(r[barCol.key])||0));
    const rest=cols.filter(c=>c!==nameCol&&c!==barCol&&!(nameCol.fmt==='str'&&cols[1]&&cols[1].fmt==='str'&&c===cols[1]&&false));
    const total=sec.rows.reduce((a,r)=>a+(Number(r[barCol.key])||0),0);
    const anyPic=sec.rows.some(r=>r.img);
    const donut=barCol.barReverse?'':shareDonut(sec,barCol);
    const jump=!!sec.link&&S.route==='odoo'&&S.od.tab==='brief';
    const lim=sec.initial||0,open=!!S.more[sec.id],hide=lim&&!open&&sec.rows.length>lim?sec.rows.length-lim:0;
    const findable=/product|item/i.test(nameCol.label||'')&&sec.rows.length>5;
    const find=findable?`<div class="rk-find"><input class="input rk-q" type="search" data-rkq="${esc(sec.id)}" placeholder="Search a product by name or code…" autocomplete="off" aria-label="Search products"><span class="muted rk-qn" data-rkn="${esc(sec.id)}"></span></div>`:'';
    const list=`<div class="rkl" data-rkl="${esc(sec.id)}">${sec.rows.map((r,i)=>{const more=hide&&i>=lim;if(more&&!findable)return '';const v=Number(r[barCol.key])||0,w=barCol.barReverse?(1-Math.min(1,v/maxv)):v/maxv;
      return `<div class="rkr${anyPic?' hp':''}${jump?' jump':''}"${findable?` data-rkname="${esc(String(r[nameCol.key]||'').toLowerCase())}"${more?' data-more hidden':''}`:''} ${jump?`data-act="od-tab" data-tab="${esc(sec.link)}" title="Open the full details"`:'data-detail'} tabindex="0" role="button"${jump?'':' aria-expanded="false"'}><span class="rkn">${i+1}</span>${anyPic?(r.img?pic(r,52):'<span class="pimg ph" aria-hidden="true"></span>'):''}<div class="rkmain"><div class="rkt"><b title="${esc(String(r[nameCol.key]&&r[nameCol.key].text||r[nameCol.key]||''))}">${cellText(r[nameCol.key],nameCol.fmt)}</b><span class="rkv mono">${cellText(r[barCol.key],barCol.fmt)}</span></div><span class="rkbar"><i style="width:${Math.max(2,w*100)}%"></i></span>${rest.length?`<div class="rkchips">${rest.map(c=>rkChip(c,r[c.key])).join('')}</div>`:''}${jump?'<span class="rkgo" aria-hidden="true">Open details →</span>':`<div class="rkdetail">${rowDetail(sec,r,i,barCol,total)}</div>`}</div></div>`}).join('')}${lim&&sec.rows.length>lim?`<button class="btn sm seemore" data-act="see-more" data-id="${esc(sec.id)}">${hide?'See '+hide+' more':'Show less'}</button>`:''}</div>`;
    return find+(donut?`<div class="splitc">${list}${donut}</div>`:list);
  }
  if(cols.some(c=>c.rate)){
    return `<div class="mgrid">${sec.rows.map(r=>`<div class="mtile"><div class="rkt"><b>${cellText(r[nameCol.key],nameCol.fmt)}</b></div><div class="rkchips">${cols.slice(1).map(c=>rkChip(c,r[c.key])).join('')}</div></div>`).join('')}</div>`;
  }
  return `<div class="tablewrap"><table class="dt"><thead><tr>${cols.map(c=>`<th class="${c.fmt==='str'||c.fmt==='link'?'':'num'}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${sec.rows.map((r,i)=>r.style?`<tr class="stm stm-${r.style}">${cols.map((c,ci)=>{const v=r[c.key],isText=c.fmt==='str'||c.fmt==='link';return `<td class="${isText?'':'num mono'}">${r.style==='head'&&ci===0?'':cellText(v,c.fmt)}</td>`}).join('')}</tr>`:`<tr data-detail tabindex="0">${cols.map(c=>{const v=r[c.key],isText=c.fmt==='str'||c.fmt==='link';return `<td class="${isText?'':'num mono'}">${c===cols[0]&&r.img?`<span class="pcell">${pic(r,40)}<span>${cellText(v,c.fmt)}</span></span>`:cellText(v,c.fmt)}</td>`}).join('')}</tr><tr class="drow"><td colspan="${cols.length}"><div class="rkdetail">${rowDetail(sec,r,i,null,0)}</div></td></tr>`).join('')}</tbody></table></div>`;
}
function heroSpec(tab,secs){
  const by=id=>secs.find(s=>s.id===id&&!s.error);
  const mini=(l,v)=>({l,v});
  const gchip=t=>t&&t.prev!==undefined&&t.prev?chip(Math.round((t.value-t.prev)/t.prev*1000)/10,t.goodDown):'';
  if(tab==='sales'){const k=by('kpi'),m=by('monthly');if(!k)return {};const T=k.tiles;return {label:'Net revenue',value:fv(T[0].value,'money'),chip:gchip(T[0]),minis:[mini('Orders',fv(T[4].value,'int')),mini('Units sold',fv(T[5].value,'int')),mini('Average order',fv(T[6].value,'money'))],spark:m?m.rows.map(r=>r.values.net_sales):null,sel:m?m.rows.findIndex(r=>r.key===perMonthSel()):-1,foot:'12 months of net revenue'}}
  if(tab==='profit'){const k=by('kpi'),m=by('trend');if(!k)return {};const T=k.tiles,pr=T.find(t=>t.label==='Profit after ads')||T.find(t=>t.label==='Gross profit');return {label:pr.label,value:fv(pr.value,'money'),chip:gchip(pr),minis:[mini('Net revenue',fv(T[0].value,'money')),mini('Product cost',fv(T[1].value,'money')),...(T.find(t=>t.label==='Ad spend (Meta)')?[mini('Ad spend',fv(T.find(t=>t.label==='Ad spend (Meta)').value,'money'))]:[])],spark:m?m.rows.map(r=>r.values.profit):null,sel:m?m.rows.findIndex(r=>r.key===perMonthSel()):-1,foot:'12 months of '+pr.label.toLowerCase()}}
  if(tab==='funnel'){const f=by('funnel'),t=by('trend');if(!f)return {};const g=l=>f.tiles.find(x=>x.label===l);return {label:'Conversion rate',value:fv(g('Conversion rate').value,'pct'),minis:[mini('Sessions',fv(f.steps[0].value,'int')),mini('Cart abandonment',fv(g('Cart abandonment').value,'pct')),mini('Checkout abandonment',fv(g('Checkout abandonment').value,'pct'))],spark:t?t.rows.map(r=>r.values.conv):null,sel:t?t.rows.findIndex(r=>r.key===perMonthSel()):-1,foot:'12 months of conversion rate'}}
  if(tab==='products'){const b=by('best');if(!b||!b.rows.length)return {};const r=b.rows[0];return {label:'Best seller',value:esc(r.name),small:true,minis:[mini('Units sold',fv(r.units,'int')),mini('Net revenue',fv(r.revenue,'money'))]}}
  if(tab==='experience'){const dl=by('delivery'),rk=by('returnsKpi');if(!dl)return {};const T=dl.tiles;return {label:'Order to delivered (median)',value:fv(T[4].value,'hours'),minis:[mini('Delivered',fv(T[1].value,'int')),...(rk?[mini('Return rate',fv(rk.tiles[1].value,'pct')),mini('Cancellation rate',fv(rk.tiles[4].value,'pct'))]:[])]}}
  if(tab==='retention'){const k=by('kpi');if(!k)return {};const T=k.tiles;return {label:'Repeat purchase rate',value:fv(T[1].value,'pct'),minis:[mini('Customers',fv(T[0].value,'int')),mini('Orders each',fv(T[2].value,'num1')),mini('Average lifetime value',fv(T[4].value,'money'))]}}
  if(tab==='delivery'){const k=by('kpi');if(!k)return {};const T=k.tiles;return {label:'Delivered',value:fv(T[1].value,'int'),minis:[mini('Orders',fv(T[0].value,'int')),mini('On the way',fv(T[2].value,'int')),mini('Not shipped yet',fv(T[3].value,'int'))]}}
  if(tab==='undelivered'){const k=by('kpi');if(!k)return {};const T=k.tiles;return {label:'Orders without delivery',value:fv(T[0].value,'int'),minis:[mini('Value waiting',fv(T[1].value,'money')),mini('Over 3 days',fv(T[2].value,'int')),mini('Oldest (days)',fv(T[4].value,'num1'))]}}
  return {};
}
const TAB_INFO={profit:['Profit','Revenue, product cost and ad spend'],sales:['Sales','Revenue, orders, channels and profit'],funnel:['Website funnel','Where visitors drop off before buying'],products:['Products','What sells, what sits, and what needs work'],experience:['Customer experience','Delivery, returns and service'],retention:['Retention','Who comes back, and who to win back'],delivery:['Delivery','The delivery of every order, read live from Shopify'],undelivered:['Orders without delivery','Open orders that have not been shipped yet']};
function analyticsHero(tab,d){
  const sp=heroSpec(tab,d.sections),info=TAB_INFO[tab]||[tab,''];
  return `<section class="hero"><div class="hero-top"><div><span class="eyebrow">${esc(info[0])} · ${esc(d.monthLabel)}</span>${sp.value?`<div class="hero-n${sp.small?' sm':''}">${sp.value}</div><div><span class="hero-vs">${esc(sp.label)}</span> ${sp.chip||''}</div>`:`<div class="hero-n sm">${esc(info[1])}</div>`}</div>
    <div style="display:grid;gap:10px;justify-items:end"><div class="hero-actions"><button class="btn light" data-act="an-refresh" ${S.an.loading?'disabled':''}>${S.an.loading?'Loading…':'Refresh numbers'}</button></div>
      ${sp.minis?`<div class="minis">${sp.minis.map(m=>`<div class="mini"><span class="eyebrow">${esc(m.l)}</span><b>${m.v}</b></div>`).join('')}</div>`:''}</div></div>
    ${sp.spark&&sp.spark.length>1?areaSpark(sp.spark,sp.sel):''}${sp.foot?`<div class="hero-foot"><span>${esc(d.months[0].label)}</span><span>${esc(sp.foot)}</span><span>${esc(d.months[d.months.length-1].label)}</span></div>`:''}</section>`;
}
function anCohort(sec){
  if(!sec.rows.length)return `<p class="muted">${esc(sec.empty)}</p>`;
  const heat=v=>v===null?'':`style="background:color-mix(in srgb,var(--accent) ${Math.round(Math.min(100,v)*0.85+4)}%,transparent);color:var(--ink)"`;
  return `<div class="tablewrap"><table class="dt coh"><thead><tr><th>First purchase</th><th class="num">Customers</th>${Array.from({length:12},(_,i)=>`<th class="num">${i?'+'+i+' mo':'Month 0'}</th>`).join('')}</tr></thead><tbody>${sec.rows.map(r=>`<tr><td>${esc(r.label)}</td><td class="num mono">${fmtNum(r.size)}</td>${r.cells.map(c=>`<td class="num mono hc" ${heat(c)}>${c===null?'':Math.round(c)+'%'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function anAudit(sec){
  return `<div class="stats"><div class="stat"><div class="eyebrow">Active products</div><div class="n">${fmtNum(sec.total)}</div></div><div class="stat"><div class="eyebrow">Need attention</div><div class="n">${fmtNum(sec.withIssues)}</div><span class="muted mono" style="font-size:.75rem">${sec.total?Math.round(sec.withIssues/sec.total*100):0}% of products</span></div></div>
  ${sec.tally.length?`<h3 class="sub">Most common gaps</h3>${rankList(sec.tally.map(([name,n])=>({name,n})),x=>x.n,x=>fmtNum(x.n)+' products')}`:''}
  ${sec.worst.length?`<h3 class="sub">Products with the most gaps</h3><div class="tablewrap"><table class="dt"><tbody>${sec.worst.map(w=>`<tr><td title="${esc(w.name)}"><span class="ct">${esc(w.name)}</span></td><td>${w.issues.map(i=>`<span class="chip">${esc(i)}</span>`).join(' ')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Every active product passes the checklist.</p>'}`;
}
function anManual(sec){
  const v=sec.values||{};
  return `<form id="an-manual" class="manual">${sec.fields.map(f=>`<label class="mf"><span>${esc(f.label)}</span><input class="input" type="number" step="any" name="${f.key}" min="${f.min??0}" max="${f.max}" value="${v[f.key]??''}" inputmode="decimal"></label>`).join('')}
  <div class="row" style="gap:10px;grid-column:1/-1"><button class="btn primary" type="submit" ${S.an.saving?'disabled':''}>${S.an.saving?'Saving…':'Save for '+esc(sec.monthText||'this month')}</button><span class="muted" style="font-size:.8rem">Leave a box empty if you do not track it.</span></div></form>
  ${sec.history.length?`<h3 class="sub">Previous months</h3><div class="tablewrap"><table class="dt"><thead><tr><th>Month</th>${sec.fields.map(f=>`<th class="num">${esc(f.label.replace(/\s*\(.*\)/,''))}</th>`).join('')}</tr></thead><tbody>${sec.history.map(h=>`<tr><td>${esc(h.label)}</td>${sec.fields.map(f=>`<td class="num mono">${h.values[f.key]??'–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:''}`;
}

/* ---- courier sheet (profit tab) ---- */
function parseDelim(text){
  const first=(text.split(/\r?\n/).find(l=>l.trim())||'');const d=first.includes('\t')?'\t':(first.split(';').length>first.split(',').length?';':',');
  const rows=[];let row=[],cur='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){cur+='"';i++}else q=false}else cur+=c}
    else if(c==='"')q=true;else if(c===d){row.push(cur);cur=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(cur);cur='';rows.push(row);row=[]}else cur+=c}
  if(cur||row.length){row.push(cur);rows.push(row)}
  return rows;
}
function colIdx(ref){let n=0;for(const ch of ref.replace(/[0-9]/g,''))n=n*26+ch.charCodeAt(0)-64;return n-1}
function parseXlsx(buf){
  const z=unzipSync(new Uint8Array(buf)),dom=t=>new DOMParser().parseFromString(t,'application/xml');
  const names=Object.keys(z),sheetName=names.filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if(!sheetName)throw new Error('Could not read that Excel file.');
  const shared=z['xl/sharedStrings.xml']?[...dom(strFromU8(z['xl/sharedStrings.xml'])).getElementsByTagName('si')].map(si=>[...si.getElementsByTagName('t')].map(t=>t.textContent).join('')):[];
  const out=[];
  for(const r of dom(strFromU8(z[sheetName])).getElementsByTagName('row')){
    const row=[];
    for(const c of r.getElementsByTagName('c')){
      const i=colIdx(c.getAttribute('r')||'A1'),t=c.getAttribute('t'),v=c.getElementsByTagName('v')[0],is=c.getElementsByTagName('is')[0];
      row[i]=t==='s'&&v?(shared[+v.textContent]||''):t==='inlineStr'&&is?[...is.getElementsByTagName('t')].map(x=>x.textContent).join(''):v?v.textContent:'';
    }
    for(let k=0;k<row.length;k++)if(row[k]===undefined)row[k]='';
    out.push(row);
  }
  return out;
}
function shDefName(fileName){const el=document.getElementById('sh-name'),v=((el&&el.value)||'').trim();if(v)return v;if(fileName)return String(fileName).replace(/\.(xlsx|csv|tsv|txt)$/i,'');return 'Pasted '+new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}
async function sheetSend(rows,fileName){
  const name=shDefName(fileName);S.an.saving=true;renderShop();
  try{const r=await api('POST','/api/analytics',{action:'sheet',rows,name,replace:shS().replace});shS().replace=false;Object.keys(S.an.cache).forEach(k=>{if(k.startsWith('profit|'))delete S.an.cache[k]});S.an.saving=false;toast('Saved '+r.saved+' orders from the sheet');await loadAn(true)}
  catch(x){S.an.saving=false;toast(x.message||'Could not save the sheet');renderShop()}
}
async function shWrite(body,msg,done){
  try{await api('POST','/api/analytics',{action:'sheet',...body});if(done)done();Object.keys(S.an.cache).forEach(k=>{if(k.startsWith('profit|'))delete S.an.cache[k]});toast(msg);await loadAn(true)}
  catch(x){toast(x.message||'Could not save the change')}
}
const SH_FILTERS=[['all','All'],['delivered','Delivered'],['returned','Returned'],['other','Ignored'],['missing','Not in Shopify']];
function shS(){return S.an.sh||(S.an.sh={q:'',f:'all',sel:new Set(),edit:'',n:50,sheet:null,ren:'',imp:false,mode:'paste',replace:false,log:false})}
function shRows(sec){
  const H=shS(),q=H.q.trim().toLowerCase();
  return (sec.rows||[]).filter(r=>(H.sheet===null||(r.src||'')===H.sheet)&&(H.f==='all'||(H.f==='missing'?!r.matched:r.kind===H.f))&&(!q||(r.no+' '+r.status+' '+(r.src||'')).toLowerCase().includes(q)));
}
function shPill(r){
  const k=!r.matched?'miss':r.kind==='returned'?'ret':r.kind==='delivered'?'ok':'ign';
  const t=!r.matched?'Not in Shopify':r.kind==='returned'?'Returned':r.kind==='delivered'?'Delivered':'Ignored';
  return `<span class="sh-pill ${k}" title="${r.kind==='returned'?'Taken out of revenue and cost; the fee comes off profit':r.kind==='delivered'?'Counted; the fee comes off profit':r.matched?'Not counted in profit':'This order number was not found in Shopify, so it is not counted'}">${t}</span>`;
}
function shTable(sec){
  const H=shS(),all=shRows(sec),rows=all.slice(0,H.n),ed=canEditSheet(),sts=[...new Set((sec.rows||[]).map(r=>r.status).filter(Boolean))].slice(0,40);
  if(!all.length)return `<div class="empty"><b>No orders match</b><span>Try another word or choose All.</span></div>`;
  const allSel=rows.length&&rows.every(r=>H.sel.has(r.id));
  return `${ed&&H.sel.size?`<div class="sh-bulk"><b>${H.sel.size} selected</b><button class="btn sm danger" data-act="sh-del-sel">Delete selected</button><button class="btn sm ghost" data-act="sh-sel-none">Clear selection</button></div>`:''}
  <div class="tablewrap"><table class="dt sh-t"><thead><tr>${ed?`<th class="sh-c"><input type="checkbox" data-act="sh-sel-all" ${allSel?'checked':''} aria-label="Select all shown"></th>`:''}<th>Order</th><th>Date</th><th>Courier status</th><th>Sheet</th><th>Result</th><th class="num">Shipping fee</th>${ed?'<th class="num">Actions</th>':''}</tr></thead><tbody>${rows.map(r=>{
    if(ed&&H.edit===r.id)return `<tr class="sh-edit"><td></td><td><input class="input" id="she-no" value="${esc(r.no)}" aria-label="Order number"></td><td class="muted">${esc(r.date||'–')}</td><td><input class="input" id="she-status" list="sh-sts" value="${esc(r.status)}" placeholder="Courier status" aria-label="Courier status"><datalist id="sh-sts">${sts.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></td><td class="muted">${esc(r.src||'Earlier upload')}</td><td>${shPill(r)}</td><td class="num"><input class="input num" id="she-fee" type="number" min="0" step="0.01" value="${r.fee}" aria-label="Shipping fee"></td><td class="num"><div class="sh-act"><button class="btn sm primary" data-act="sh-edit-save" data-id="${esc(r.id)}">Save</button><button class="btn sm ghost" data-act="sh-edit-cancel">Cancel</button></div></td></tr>`;
    return `<tr class="${H.sel.has(r.id)?'sel':''}">${ed?`<td class="sh-c"><input type="checkbox" data-act="sh-sel" data-id="${esc(r.id)}" ${H.sel.has(r.id)?'checked':''} aria-label="Select order ${esc(r.no)}"></td>`:''}<td><b>${esc(r.no)}</b></td><td class="muted">${esc(r.date||'Not found')}</td><td class="sh-st" dir="auto">${esc(r.status||'–')}</td><td><span class="sh-src" title="Sheet this order came from">${esc(r.src||'Earlier upload')}</span></td><td>${shPill(r)}</td><td class="num">${esc(money(r.fee))}</td>${ed?`<td class="num"><div class="sh-act"><button class="btn sm" data-act="sh-edit" data-id="${esc(r.id)}">Edit</button><button class="btn sm danger" data-act="sh-del" data-id="${esc(r.id)}">Delete</button></div></td>`:''}</tr>`}).join('')}</tbody></table></div>
  <div class="sh-foot"><span class="muted">Showing ${fmtNum(rows.length)} of ${fmtNum(all.length)}${all.length!==(sec.rows||[]).length?' matching':''} orders</span>${all.length>rows.length?`<button class="btn sm" data-act="sh-more">Show ${Math.min(50,all.length-rows.length)} more</button>`:''}</div>`;
}
function shRender(){const t=document.getElementById('sh-tbl');if(t&&S.an.shSec)t.innerHTML=shTable(S.an.shSec);const c=document.getElementById('sh-chips');if(c&&S.an.shSec)c.innerHTML=shChips(S.an.shSec)}
function shChips(sec){
  const H=shS(),rows=sec.rows||[],n={all:rows.length,delivered:0,returned:0,other:0,missing:0};
  rows.forEach(r=>{if(r.kind in n)n[r.kind]++;if(!r.matched)n.missing++});
  return SH_FILTERS.map(([k,l])=>`<button type="button" class="segb${H.f===k?' on':''}" data-act="sh-filter" data-f="${k}">${l} <small>${n[k]}</small></button>`).join('');
}
function anSheet(sec){
  const H=shS(),ed=canEditSheet();S.an.shSec=sec;
  const T=sec.total||0,seg=(v,c)=>v?`<i style="flex:${v};background:${c}" title="${fmtNum(v)}"></i>`:'';
  const kp=[['Orders in the sheet',fmtNum(T),'',DC.blue],['Delivered',fmtNum(sec.delivered||0),'fees '+money(sec.deliveredFees||0),DC.good],['Returned to shipper',fmtNum(sec.returned||0),'fees '+money(sec.returnedFees||0),DC.bad],['Ignored',fmtNum(sec.other||0),'not counted',DC.amber],['Fees taken off profit',money(sec.fees||0),'delivered + returned',DC.pink],['Not found in Shopify',fmtNum(sec.unmatched||0),sec.unmatched?'check the order numbers':'all matched',sec.unmatched?DC.amber:DC.good]];
  const imp=!ed?'':`<section class="sh-imp"><button class="sh-imph" data-act="sh-imp" aria-expanded="${H.imp}"><span><b>Add or update orders</b><small>Paste from Excel or Google Sheets, upload a file, or type one order</small></span><i>${H.imp?'−':'+'}</i></button>${H.imp?`<div class="sh-impb">
    <div class="seg" role="group">${[['paste','Paste'],['file','Upload file'],['one','One order']].map(([k,l])=>`<button type="button" class="segb${H.mode===k?' on':''}" data-act="sh-mode" data-k="${k}">${l}</button>`).join('')}</div>
    <div class="field sh-nm"><label for="sh-name">Sheet name <small class="muted">for future reference</small></label><input class="input" id="sh-name" maxlength="80" placeholder="${H.mode==='file'?'Defaults to the file name':'e.g. Bosta · week 45 · Nov 2026'}" autocomplete="off"></div>
    ${H.mode==='paste'?`<textarea id="sheet-text" class="input" rows="5" placeholder="Paste the cells here. Column A order number, column B status, column E shipping fee." style="font-family:var(--f-mono)"></textarea>`:H.mode==='file'?`<label class="sh-drop" for="sheet-file"><b>Drop a file here or click to choose</b><span class="muted">.xlsx, .csv or .tsv · Column A order number, B status, E shipping fee</span><input id="sheet-file" type="file" accept=".xlsx,.csv,.tsv,.txt" hidden></label>`:`<div class="sh-one"><div class="field"><label for="sh1-no">Order number</label><input class="input" id="sh1-no" placeholder="#1234"></div><div class="field"><label for="sh1-status">Courier status</label><input class="input" id="sh1-status" list="sh-sts1" placeholder="Confirmed delivery"><datalist id="sh-sts1"><option value="Confirmed delivery"><option value="Returned to shipper confirmed">${[...new Set((sec.rows||[]).map(r=>r.status).filter(Boolean))].slice(0,30).map(x=>`<option value="${esc(x)}">`).join('')}</datalist></div><div class="field"><label for="sh1-fee">Shipping fee</label><input class="input" id="sh1-fee" type="number" min="0" step="0.01" placeholder="0"></div></div>`}
    <div class="row" style="gap:12px;flex-wrap:wrap;align-items:center"><label class="sh-rep"><input type="checkbox" data-act="sh-replace" ${H.replace?'checked':''}> Replace the whole saved sheet</label><span class="muted" style="font-size:.82rem">${H.replace?'Everything saved now is removed first.':'Orders already saved are kept; an order that appears again is updated.'}</span></div>
    <div class="row" style="gap:10px">${H.mode==='paste'?`<button class="btn primary" data-act="sheet-save" ${S.an.saving?'disabled':''}>${S.an.saving?'Saving…':'Save pasted sheet'}</button>`:H.mode==='one'?`<button class="btn primary" data-act="sh-one" ${S.an.saving?'disabled':''}>${S.an.saving?'Saving…':'Save order'}</button>`:''}</div>
  </div>`:''}</section>`;
  const shs=sec.sheets||[];
  const lib=shs.length?`<section class="sh-lib"><div class="sh-libh"><b>Saved sheets</b><small class="muted">${shs.length} sheet${shs.length===1?'':'s'} · click one to show only its orders</small></div><div class="sh-libg">${shs.map(g=>{const nm=g.name||'Earlier upload',on=H.sheet===g.name;
    if(ed&&H.ren===g.name)return `<div class="sh-sc on"><input class="input" id="sh-ren" value="${esc(g.name)}" maxlength="80" aria-label="New sheet name"><div class="sh-act"><button class="btn sm primary" data-act="sh-ren-save" data-n="${esc(g.name)}">Save</button><button class="btn sm ghost" data-act="sh-ren-cancel">Cancel</button></div></div>`;
    return `<div class="sh-sc${on?' on':''}"><button type="button" class="sh-scb" data-act="sh-pick" data-n="${esc(g.name)}" aria-pressed="${on}"><b>${esc(nm)}</b><small>${fmtNum(g.n)} order${g.n===1?'':'s'}${g.at?' · '+esc(actAt(g.at)):''}${g.by?' · '+esc(g.by):''}</small></button>${ed?`<div class="sh-act"><button class="btn sm" data-act="sh-ren" data-n="${esc(g.name)}">Rename</button><button class="btn sm danger" data-act="sh-del-sheet" data-n="${esc(g.name)}">Delete sheet</button></div>`:''}</div>`}).join('')}</div>${H.sheet!==null?`<button class="btn sm ghost" data-act="sh-pick-all">Show all sheets</button>`:''}</section>`:'';
  const log=(sec.log||[]).length?`<section class="sh-log"><button class="sh-imph" data-act="sh-log" aria-expanded="${H.log}"><span><b>Recent changes</b><small>Who changed the sheet and when</small></span><i>${H.log?'−':'+'}</i></button>${H.log?`<ul>${sec.log.map(l=>`<li><span class="mono">${actAt(l.at)}</span><b>${esc(l.who||'Someone')}</b> ${esc(l.action.toLowerCase())}${l.detail?` <span class="muted">· ${esc(l.detail)}</span>`:''}</li>`).join('')}</ul>`:''}</section>`:'';
  return `<div class="sheetbox sh">
  <div class="sh-rules"><div><i class="ok"></i><span><b>Confirmed delivery</b> The order stays. Its shipping fee comes off profit.</span></div><div><i class="bad"></i><span><b>Returned to shipper</b> The order leaves revenue and cost. Its shipping fee comes off profit.</span></div><div><i class="mut"></i><span><b>Anything else</b> Ignored, so cities and zones in column B never change your numbers.</span></div></div>
  ${imp}
  ${T?`${lib}<div class="sh-kpis">${kp.map(([l,v,sub,c])=>`<div class="sh-k" style="--kc:${c}"><span class="eyebrow">${l}</span><b>${v}</b><small>${sub}</small></div>`).join('')}</div>
  <div class="sh-bar" role="img" aria-label="Delivered, returned and ignored orders">${seg(sec.delivered,DC.good)}${seg(sec.returned,DC.bad)}${seg(sec.other,DC.amber)}</div>
  ${(sec.ignoredStatuses||[]).length?`<details class="sh-ign"><summary>${sec.other} ignored order${sec.other===1?'':'s'} · ${sec.ignoredStatuses.length} different status${sec.ignoredStatuses.length===1?'':'es'}</summary><p class="muted">${sec.ignoredStatuses.map(x=>esc(x.status)+' ('+x.n+')').join(' · ')}</p><p class="muted">If one of these should count, change its status to <b>Confirmed delivery</b> or <b>Returned to shipper confirmed</b> using Edit.</p></details>`:''}
  <div class="sh-tools"><input class="input sh-q" id="sh-q" type="search" placeholder="Search order number or status" value="${esc(H.q)}" aria-label="Search the sheet"><div class="seg" id="sh-chips" role="group" aria-label="Filter">${shChips(sec)}</div><div class="row" style="gap:8px"><button class="btn sm" data-act="sh-export">⤓ Export CSV</button>${ed?`<button class="btn sm danger" data-act="sheet-clear">Clear all</button>`:''}</div></div>
  <div id="sh-tbl">${shTable(sec)}</div>
  ${sec.more?`<p class="muted">The sheet holds ${fmtNum(sec.total)} orders. The first 3,000 are listed.</p>`:''}
  ${log}`:`<div class="empty"><b>No courier sheet saved yet</b><span>${ed?'Use Add or update orders above to paste or upload your courier sheet.':'Ask the Super Admin to add the courier sheet.'}</span></div>${log}`}
  </div>`;
}
/* ---- Executive brief: bridge chart (what moved a total from one figure to another) ---- */
function anBridge(sec){
  const st=(sec.steps||[]).filter(x=>x.total||Math.abs(x.amount)>=.5||x.n);if(st.length<3)return '<p class="muted">Not enough to compare in these two periods.</p>';
  let run=0;const bars=st.map(x=>{let a,z;if(x.total){a=0;z=x.amount;run=x.amount}else{a=run;run+=x.amount;z=run}return {...x,a,z}});
  const ends=bars.flatMap(b=>b.total?[b.z]:[b.a,b.z]),hi=Math.max(1,...ends),mn=Math.min(...ends),base=mn>0?Math.max(0,mn-(hi-mn)*.6):Math.min(0,mn);
  const W=780,H=270,pl=10,pt=30,pb=52,n=bars.length,slot=(W-pl*2)/n,bw=Math.min(78,slot-20),Y=v=>pt+(hi-Math.max(base,v))/(hi-base||1)*(H-pt-pb);
  const two=s=>{const w=String(s).split(' '),l=[''];w.forEach(x=>{if((l[l.length-1]+' '+x).trim().length>13&&l.length<2)l.push(x);else l[l.length-1]=(l[l.length-1]+' '+x).trim()});return l};
  let g='';
  bars.forEach((b,i)=>{const cx=pl+(i+.5)*slot,from=b.total?base:b.a,y1=Y(Math.max(from,b.z)),y2=Y(Math.min(from,b.z)),col=b.total?'var(--accent)':b.amount>=0?'var(--good)':'var(--bad)';
    g+=`<rect x="${(cx-bw/2).toFixed(1)}" y="${y1.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(2,y2-y1).toFixed(1)}" rx="4" fill="${col}" opacity="${b.total?1:.88}"><title>${esc(b.step)}: ${esc(fv(b.amount,'money'))}</title></rect>`
      +`<text x="${cx.toFixed(1)}" y="${(y1-7).toFixed(1)}" text-anchor="middle" class="xbr-v" fill="${b.total?'var(--ink)':col}">${b.total?'':b.amount>=0?'+':''}${esc(shortNum(Math.round(b.amount)))}</text>`
      +two(b.step).map((l,k)=>`<text x="${cx.toFixed(1)}" y="${H-pb+18+k*13}" text-anchor="middle" class="xbr-l">${esc(l)}</text>`).join('');
    if(i<n-1)g+=`<line x1="${(cx+bw/2).toFixed(1)}" x2="${(cx+slot-bw/2).toFixed(1)}" y1="${Y(b.z).toFixed(1)}" y2="${Y(b.z).toFixed(1)}" class="xbr-c"/>`});
  const start=bars[0].amount,rows=bars.map(b=>`<tr class="${b.total?'stm stm-total':''}"><td>${esc(b.step)}</td><td class="num mono" style="color:${b.total?'inherit':b.amount>=0?'var(--good)':'var(--bad)'}">${b.total?'':b.amount>=0?'+':''}${esc(fv(b.amount,'money'))}</td><td class="num mono">${b.total||!start?'':(b.amount/start*100).toFixed(1)+'%'}</td><td class="num mono">${b.n===undefined?'':fmtNum(b.n)}</td><td>${esc(b.who||'')}</td></tr>`).join('');
  return `<div class="xbr"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(sec.title)}">${g}</svg>${base>0?`<p class="muted xbr-n">The two end bars are cut at ${esc(fv(base,'money'))} so the changes between them are easy to see.</p>`:''}</div>
  <div class="tablewrap"><table class="dt"><thead><tr><th>Step</th><th class="num">Effect on sales</th><th class="num">Of the start</th><th class="num">${esc(sec.unit?sec.unit.charAt(0).toUpperCase()+sec.unit.slice(1):'Count')}</th><th>Mostly</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
/* ---- Executive brief: financial ratios with a benchmark and a verdict ---- */
function anRatios(sec){
  const groups=[...new Set(sec.ratios.map(r=>r.group))],lab={good:'Healthy',ok:'Watch',bad:'Weak'},tail={good:'Good news',ok:'What to do',bad:'What to do'};
  const bad=sec.ratios.filter(r=>r.status==='bad').length,ok=sec.ratios.filter(r=>r.status==='ok').length,good=sec.ratios.filter(r=>r.status==='good').length;
  const key=`<div class="rt-key"><b>How to read this</b><p>Each card answers one plain question about the business. The coloured top line is the verdict: <span class="rtk good">green is healthy</span>, <span class="rtk ok">amber means watch it</span>, <span class="rtk bad">red is weak</span>. "Was" is the earlier period, and the arrow shows whether the number moved the right way (green) or the wrong way (red). ${good+ok+bad?`Right now: ${good} healthy, ${ok} to watch, ${bad} weak.`:''}</p></div>`;
  return key+groups.map(gp=>`<h3 class="sub">${esc(gp)}</h3><div class="rt-grid">${sec.ratios.filter(r=>r.group===gp).map(r=>{
    if(r.na)return `<div class="rt na"><div class="rt-top"><span>${esc(r.l)}</span><i class="rt-st">Not available</i></div><p class="rt-q">${esc(r.ask)}</p><p class="rt-read">${esc(r.na)}</p></div>`;
    const ch=r.prev!==undefined&&r.f!=='money'?r.v-r.prev:null,moved=ch!==null&&Math.abs(ch)>=.05,better=moved&&(r.goodDown?ch<0:ch>0);
    return `<div class="rt ${r.status||''}"><div class="rt-top"><span>${esc(r.l)}</span>${r.status?`<i class="rt-st">${lab[r.status]}</i>`:''}</div><p class="rt-q">${esc(r.ask||'')}</p><b>${esc(fv(r.v,r.f))}</b>
      ${r.prev!==undefined?`<small>was ${esc(fv(r.prev,r.f))}${moved?` · <span class="${better?'up':'dn'}">${ch>0?'▲':'▼'} ${Math.abs(ch).toFixed(r.f==='x'?2:1)}${r.f==='pct'?' pts':''} ${better?'better':'worse'}</span>`:''}</small>`:''}
      ${r.read?`<p class="rt-read">${esc(r.read)}</p>`:''}${r.bench?`<p class="rt-b"><span>Rule of thumb</span> ${esc(r.bench)}</p>`:''}
      <details class="rt-more"><summary>Why it matters${r.fix?' and what to do':''}</summary>${r.why?`<p><b>Why it matters.</b> ${esc(r.why)}</p>`:''}${r.fix?`<p><b>${tail[r.status]||'What to do'}.</b> ${esc(r.fix)}</p>`:''}<p class="rt-h"><b>How it is worked out.</b> ${esc(r.how||'')}</p></details></div>`}).join('')}</div>`).join('');
}
/* ---- Executive brief: ranked actions with the money attached ---- */
const XB_TONE={bad:'Act now',warn:'Watch closely',info:'Improve',good:'Working well'};
function anActions(sec){
  const all=(sec.items||[]).map((x,i)=>({...x,i})),todo=all.filter(x=>x.tone!=='good'),good=all.filter(x=>x.tone==='good'),now=todo.filter(x=>x.tone==='bad').length;
  const card=(x,n)=>`<article class="xb-a ${x.tone}"><span class="xb-n">${n||'✓'}</span><div class="xb-main"><div class="xb-tags"><span class="xb-tag">${esc(x.area)}</span><span class="xb-tone">${XB_TONE[x.tone]||''}</span>${x.owner?`<span class="xb-own">With ${esc(x.owner)}</span>`:''}</div><h3>${esc(x.title)}</h3><p>${esc(x.detail)}</p>
    <div class="xb-btns">${x.tab?`<button class="btn sm" data-act="od-tab" data-tab="${esc(x.tab)}">Open the details</button>`:''}${isAdmin()&&x.tone!=='good'?`<button class="btn sm primary" data-act="xb-send" data-i="${x.i}">Send as instruction</button>`:''}</div>
    ${x.breakdown&&x.breakdown.rows.length?`<details class="xb-more"><summary>See the full list (${x.breakdown.rows.length})</summary>${breakdownHtml({...x.breakdown,plain:true})}</details>`:''}</div>
    ${x.impact!==null&&x.impact!==undefined?`<div class="xb-imp"><b>${esc(fv(x.impact,'money'))}</b><span>${esc(x.unit||'')}</span></div>`:''}</article>`;
  const sc=sec.score,has=sc!==null&&sc!==undefined,col=sc>=70?'var(--good)':sc>=45?'var(--warn)':'var(--bad)',tone=v=>v>=.7?'var(--good)':v>=.45?'var(--warn)':'var(--bad)';
  const top=`<div class="xb-top">${has?`<div class="xb-score" style="--sc:${col}"><svg viewBox="0 0 120 120" role="img" aria-label="Business health ${sc} out of 100"><circle cx="60" cy="60" r="52" class="xb-r0"/><circle cx="60" cy="60" r="52" class="xb-r1" stroke-dasharray="${(sc/100*326.7).toFixed(1)} 326.7" transform="rotate(-90 60 60)"/><text x="60" y="66" text-anchor="middle" class="xb-sn">${sc}</text><text x="60" y="84" text-anchor="middle" class="xb-sl">of 100</text></svg><div><span class="eyebrow">Business health</span><b>${sc>=70?'Strong':sc>=45?'Steady':'Needs attention'}</b><small>${now?now+' to act on now':todo.length?todo.length+' to review':'Nothing urgent'}</small></div></div>`:''}
    ${(sec.parts||[]).length?`<ul class="xb-parts">${sec.parts.map(p=>`<li><div><span>${esc(p.l)}</span><small>${esc(p.t)}</small></div><span class="xb-pb"><i style="width:${Math.max(3,Math.round(p.v*100))}%;background:${tone(p.v)}"></i></span></li>`).join('')}</ul>`:''}</div>`;
  const memo=(sec.memo||[]).length?`<div class="xb-memo"><span class="eyebrow">Management summary</span>${sec.memo.map(x=>`<p>${esc(x)}</p>`).join('')}</div>`:'';
  return top+memo+(todo.length?`<h3 class="sub">Priorities, ranked by the money attached</h3><div class="xb-list">${todo.map((x,k)=>card(x,k+1)).join('')}</div>`:'<p class="muted">Nothing needs your attention in this period.</p>')
    +(good.length?`<h3 class="sub">What is working</h3><div class="xb-list">${good.map(x=>card(x,0)).join('')}</div>`:'')
    +((sec.gaps||[]).length?`<p class="muted" style="font-size:.8rem">Not included, because Odoo did not return it: ${sec.gaps.map(esc).join(' · ')}</p>`:'');
}
function anSection(sec){
  const goTab=sec.link&&S.route==='odoo'&&S.od.tab==='brief',head=`<div class="sechead"><div><h2>${esc(sec.title)}</h2>${sec.note?`<p class="muted" style="font-size:.85rem">${esc(sec.note)}</p>`:''}</div>${goTab?`<button class="btn sm" data-act="od-tab" data-tab="${esc(sec.link)}">Open full details →</button>`:''}</div>`;
  if(sec.error)return `<section class="panel an" style="border-color:var(--warn)">${head}<p class="body-text"><b style="color:var(--warn)">This part could not be loaded.</b> ${esc(sec.error)}</p></section>`;
  let body='';
  try{
    body=sec.kind==='repdist'?anRepDist(sec):sec.kind==='actions'?anActions(sec):sec.kind==='bridge'?anBridge(sec):sec.kind==='ratios'?anRatios(sec):sec.kind==='kpi'?anKpi(sec):sec.kind==='funnel'?anFunnel(sec):sec.kind==='trend'?trendMonthChart(sec)+anTrend(sec):sec.kind==='table'?(sec.id==='months'?monthsChart(sec):'')+anTable(sec):sec.kind==='reps'?anReps(sec):sec.kind==='cohort'?anCohort(sec):sec.kind==='audit'?anAudit(sec):sec.kind==='together'?tgHtml(sec):sec.kind==='campaigns'?metaCampaigns(sec):sec.kind==='manual'?anManual(sec):sec.kind==='sheet'?anSheet(sec):sec.kind==='text'?`<ul class="gaps">${sec.items.map(i=>`<li>${esc(i)}</li>`).join('')}</ul>`:'';
  }catch(e){body=`<p class="muted">Could not show this part (${esc(e.message)}).</p>`}
  return `<section class="panel an${sec.kind==='text'?' soft':''}">${head}${body}</section>`;
}
/* ---------- Bless Game: Bundle Battle ---------- */
S.gm=S.gm||{streak:0,best:0,phase:'idle',q:[],i:0,score:0,ok:0,pick:-1,t0:0,board:null,err:'',busy:false,gain:0};
async function gmLoadBoard(){try{const j=await api('GET','/api/data?game=board');S.gm.board=j.board}catch(e){}if(S.route==='game')gmRender()}
async function gmStart(){
  const g=S.gm;g.busy=true;g.err='';gmRender();
  try{const j=await api('GET','/api/data?game=play');g.q=j.questions;g.board=j.board;g.i=0;g.score=0;g.ok=0;g.streak=0;g.pick=-1;g.phase='play';g.t0=Date.now()}
  catch(e){g.err=e.message;g.phase='idle'}
  g.busy=false;gmRender();
}
function gmPick(i){
  const g=S.gm;if(g.pick>=0)return;const q=g.q[g.i],secs=(Date.now()-g.t0)/1000;g.pick=i;g.gain=0;
  if(i===q.a){g.ok++;g.streak++;g.gain=10+Math.max(0,Math.min(5,Math.round(5-secs/2)))+(g.streak>=2?Math.min(5,g.streak-1):0);g.score+=g.gain}else g.streak=0;
  gmRender();
}
async function gmNext(){
  const g=S.gm;
  if(g.i+1<g.q.length){g.i++;g.pick=-1;g.t0=Date.now();gmRender();return}
  g.phase='done';g.busy=true;gmRender();
  try{const j=await api('POST','/api/data?game=1',{score:g.score,correct:g.ok});g.board=j.board}catch(e){g.err=e.message}
  g.busy=false;gmRender();
}
const gmImg=u=>u?`<img src="${esc(u)}" alt="" loading="lazy">`:'<span class="gm-ph"></span>';
function gmBoard(){
  const b=S.gm.board;if(!b)return '';
  const rows=b.rows.length?b.rows.map((r,i)=>`<div class="gm-lr${r.username===b.me?' me':''}"><span class="gm-rk">${['🥇','🥈','🥉'][i]||i+1}</span><b dir="auto">${esc(r.username)}</b><span class="muted">${r.plays} play${r.plays===1?'':'s'}</span><b class="gm-pt">${r.best}</b></div>`).join(''):'<p class="muted">No scores yet this month. Be the first.</p>';
  return `<section class="panel"><h2>Leaderboard this month</h2><p class="muted">Best round per person. Your best ever: <b>${b.mine.best}</b> points in ${b.mine.plays} round${b.mine.plays===1?'':'s'}.</p>${rows}</section>`;
}
function gmRender(){
  if(S.route!=='game')return;const L=$('#live');if(!L)return;const g=S.gm;
  if(!g.board&&!g.busy&&g.phase==='idle'&&!g.err){g.board=null;gmLoadBoard()}
  let main='';
  if(g.phase==='play'){
    const q=g.q[g.i],done=g.pick>=0;
    main=`<section class="panel gm"><div class="gm-top"><span>Question ${g.i+1} of ${g.q.length}</span><span>${g.streak>=2?'<span class="gm-fire">🔥 '+g.streak+' in a row</span> ':''}<b>${g.score} points</b></span></div><div class="gm-prog"><span style="width:${(g.i+(done?1:0))/g.q.length*100}%"></span></div>
    <div class="gm-q">${q.pi?gmImg(q.pi):''}<div><span class="gm-kind">${esc(q.k)}</span><h2 dir="auto">${esc(q.h)}</h2></div></div>
    <div class="gm-opts">${q.o.map((o,i)=>`<button type="button" class="gm-o${done?(i===q.a?' good':i===g.pick?' bad':' dim'):''}" data-act="gm-pick" data-i="${i}" ${done?'disabled':''}>${o.i===undefined?'':gmImg(o.i)}<span dir="auto">${esc(o.t)}</span></button>`).join('')}</div>
    ${done?`<div class="gm-fb ${g.pick===q.a?'good':'bad'}"><b>${g.pick===q.a?'Correct! +'+g.gain+' points':'Not this time.'}</b><span>${esc(q.f)}</span><button class="btn primary" data-act="gm-next">${g.i+1<g.q.length?'Next question':'See my score'}</button></div>`:'<p class="muted">Faster answers earn up to 5 bonus points. Several correct answers in a row earn a streak bonus.</p>'}</section>`;
  }else if(g.phase==='done'){
    const n=g.q.length,msg=g.ok>=n-1?'Bundle master! You know our customers.':g.ok>=n*0.6?'Nice work. Your instincts are good.':'Keep playing. The Bought together tab will teach you the pairs.';
    main=`<section class="panel gm gm-end"><h2>${g.ok} of ${n} correct</h2><div class="gm-big">${g.score}<span>points</span></div><p>${msg}</p>${g.err?`<p class="muted">Your score could not be saved: ${esc(g.err)}</p>`:''}<button class="btn primary" data-act="gm-start" ${g.busy?'disabled':''}>Play again</button></section>`;
  }else{
    main=`<section class="panel gm gm-start"><h2>Bless Quiz Battle</h2><p>${'Ten mixed questions about our real customers and products: what sells together, best sellers, prices, busy days and more. Correct answers earn 10 points, plus up to 5 for speed and a streak bonus for answers in a row.'}</p>${g.err?`<p style="color:var(--danger)">${esc(g.err)}</p>`:''}<button class="btn primary" data-act="gm-start" ${g.busy?'disabled':''}>${g.busy?'Getting your questions…':'Start playing'}</button></section>`;
  }
  L.innerHTML=main+(g.phase==='play'?'':gmBoard());
}
/* Frequently bought together: search, sort, and plain-language strength */
S.tg=S.tg||{q:'',sort:'n',n:15,sec:null};
function tgRows(){
  const sec=S.tg.sec;if(!sec)return [];const N=sec.orders||1;
  return sec.pairs.map(p=>{const pa=p.n/p.na*100,pb=p.n/p.nb*100,lift=p.n*N/(p.na*p.nb);return {...p,pa,pb,lift,top:Math.max(pa,pb)}});
}
function tgCtl(){const d=S.tg,b=(v,l)=>`<button type="button" class="qchip${d.sort===v?' on':''}" data-act="tg-sort" data-v="${v}">${l}</button>`;
  return `<div class="gr-dctl"><input type="search" class="gr-dq" data-tgq="1" placeholder="Find a product" value="${esc(d.q)}"><div class="gr-dbtns"><span class="muted">Sort</span>${b('n','Most orders together')}${b('top','Strongest link')}${b('lift','Surprising pairs')}</div></div>`}
function tgList(){
  const d=S.tg,q=d.q.trim().toLowerCase();
  let rows=tgRows().filter(x=>!q||(x.a+' '+x.b).toLowerCase().includes(q));
  rows.sort((x,y)=>d.sort==='top'?y.top-x.top||y.n-x.n:d.sort==='lift'?y.lift-x.lift||y.n-x.n:y.n-x.n);
  if(!rows.length)return '<p class="muted">Nothing matches that search.</p>';
  const mx=Math.max(...rows.map(x=>x.n)),shown=rows.slice(0,d.n);
  const pc=v=>(v>=10?Math.round(v):v.toFixed(1))+'%';
  const body=shown.map(x=>{
    const idea=x.top>=30&&x.n>=3?(x.pa>=x.pb?`${pc(x.pa)} of orders with “${x.a}” also have “${x.b}”: offer “${x.b}” at checkout.`:`${pc(x.pb)} of orders with “${x.b}” also have “${x.a}”: offer “${x.a}” at checkout.`):'';
    const th=u=>u?`<img class="tg-img" src="${esc(u)}" alt="" loading="lazy">`:'<span class="tg-img tg-no"></span>';
    return `<div class="tg-r"><div class="tg-pics">${th(x.ia)}<i>+</i>${th(x.ib)}</div><div class="tg-c"><div class="tg-p"><span dir="auto">${esc(x.a)}</span><i>+</i><span dir="auto">${esc(x.b)}</span></div><div class="tg-bar"><span style="width:${Math.max(4,x.n/mx*100)}%"></span></div><div class="tg-m"><b>${x.n}</b> orders together<span class="muted">${pc(x.pa)} of “${esc(grShort(x.a))}” orders · ${pc(x.pb)} of “${esc(grShort(x.b))}” orders${x.lift>=2?' · bought together '+x.lift.toFixed(1)+'× more than chance':''}</span>${idea?`<span class="tg-i">Idea: ${esc(idea)}</span>`:''}</div></div></div>`}).join('');
  return `<p class="muted gr-dcount">${rows.length} pair${rows.length===1?'':'s'} found.</p>${body}${rows.length>d.n?`<button type="button" class="btn" data-act="tg-more">Show 15 more</button>`:''}`;
}
function tgHtml(sec){
  S.tg.sec=sec;if(sec.error)return '';
  const share=sec.orders?Math.round(sec.multi/sec.orders*100):0;
  return `<p class="muted">${fmtNum(sec.orders)} orders in the last 12 months. ${fmtNum(sec.multi)} (${share}%) had two or more different products.</p><div id="tg-ctl">${tgCtl()}</div><div id="tg-list">${tgList()}</div>`;
}
function tgRefresh(all){const l=document.getElementById('tg-list');if(l)l.innerHTML=tgList();if(all){const c=document.getElementById('tg-ctl');if(c)c.innerHTML=tgCtl()}}
function renderAnalytics(L){
  const an=S.an,sh=S.shop,d=an.cache[an.tab+'|'+perQuery()]||an.cache[an.last];
  an.data=d;
  if(!d){L.innerHTML=shopTabs()+(an.err?`<div class="empty"><b>Could not load this tab</b><span>${esc(an.err)}</span><button class="btn" data-act="an-refresh">Try again</button></div>`:empty('Loading…','Asking Shopify for the numbers. This can take a few seconds.'));return}
  if(d.configured===false){L.innerHTML=shopTabs()+`<div class="panel"><h2>Connect your Shopify store first</h2><p class="muted">Missing: ${d.missing.map(esc).join(', ')}</p></div>`;return}
  const scrollY=window.scrollY;
  L.innerHTML=shopTabs()+dateBar(d)+analyticsHero(an.tab,d)+(an.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(an.err)}</p></div>`:'')+(d.scopes?`<div class="panel" style="border-color:var(--warn)"><b style="color:var(--warn)">Permissions this site currently has from Shopify</b><p class="body-text mono" style="font-size:.8rem">${d.scopes.length?d.scopes.map(esc).join(', '):'none returned'}</p><p class="muted" style="font-size:.8rem">Reports need read_reports in this list.</p></div>`:'')+highlights(d.sections)+d.sections.map(anSection).join('')+`<p class="muted" style="font-size:.78rem">Figures come straight from Shopify reports and are kept for 30 minutes. Press Refresh numbers to fetch them again. Times use ${esc(d.tz)}.</p>`;
  window.scrollTo(0,scrollY);
}


function odHeroSpec(tab,secs){
  if(tab==='profit')return heroSpec('profit',secs);
  const by=id=>secs.find(x=>x.id===id&&!x.error),k=by('kpi'),tr=by('trend');if(!k)return {};
  const T=k.tiles,g=l=>T.find(t=>t.label===l),mini=(l,t)=>t?{l,v:fv(t.value,t.fmt)}:null;
  const fixed={inventory:['Stock value (at cost)',['Stocked products','Out of stock','Running low']],sales:['Order value',['Confirmed orders','Invoiced','Waiting to be paid']],hr:['Employees',['Departments','Hours worked','Approved time off']]}[tab];
  const main=fixed?fixed[0]:T[0].label,m=g(main);if(!m)return {};
  const minis=(fixed?fixed[1]:T.slice(1,4).map(t=>t.label)).map(l=>mini(l,g(l))).filter(Boolean);
  const key=tab==='sales'?'orders':tr&&tr.metrics&&tr.metrics.length?tr.metrics[0].key:null,rows=tr&&key?tr.rows:null;
  return {label:main,value:fv(m.value,m.fmt),chip:m.prev!==undefined&&m.prev?chip(Math.round((m.value-m.prev)/m.prev*1000)/10,m.goodDown):'',minis,spark:rows?rows.map(r=>r.values[key]):null,sel:rows?rows.findIndex(r=>r.key===perMonthSel()):-1,rows};
}
function odooHero(d){
  const sp=odHeroSpec(d.tab,d.sections),info={brief:'Management report',suppliers:'Who you buy from and what you owe',raw:'Raw materials: stock and buying',packaging:'Packaging: stock and buying',finished:'Finished goods: stock and sales',inventory:'All stock, by type',sales:'Orders and invoices',distributors:'Your distributors and what they owe',people:'Sales per salesperson',profit:'Revenue, product cost and ad spend',in:'Invoices and what customers owe',out:'Bills and what you owe',trial:'Debit and credit by account',pnl:'Income, expenses and net profit',balance:'Assets, liabilities and equity at the end date',hr:'People and attendance'}[d.tab];
  const rows=sp.rows||(()=>{const t=d.sections.find(x=>x.id==='trend'&&!x.error);return t?t.rows:null})();
  return `<section class="hero"><div class="hero-top"><div><span class="eyebrow">Odoo${d.company?' · '+esc(d.company):''} · ${esc(d.monthLabel)}</span>${sp.value?`<div class="hero-n${sp.small?' sm':''}">${sp.value}</div><div><span class="hero-vs">${esc(sp.label)}</span> ${sp.chip||''}</div>`:`<div class="hero-n sm">${esc(info)}</div>`}${d.version?`<div><span class="hero-vs">Odoo ${esc(d.version)}</span></div>`:''}</div>
    <div style="display:grid;gap:10px;justify-items:end"><div class="hero-actions">${syncedNote(d)}<button class="btn light" data-act="od-refresh" ${S.od.loading?'disabled':''}>${S.od.loading?'Syncing…':'↻ Sync this page'}</button></div>
      ${sp.minis&&sp.minis.length?`<div class="minis">${sp.minis.map(m=>`<div class="mini"><span class="eyebrow">${esc(m.l)}</span><b>${m.v}</b></div>`).join('')}</div>`:''}</div></div>
    ${sp.spark&&sp.spark.length>1?areaSpark(sp.spark,sp.sel):''}${sp.spark&&sp.spark.length>1&&rows?`<div class="hero-foot"><span>${esc(rows[0].label)}</span><span>12 months of ${esc((sp.label||'').toLowerCase())}</span><span>${esc(rows[rows.length-1].label)}</span></div>`:''}</section>`;
}

/* Sales by salesperson: plain tables only. Click a line to see what is behind it. */
function targetBox(p){
  const t=p.monthlyTarget||0,pct=p.targetPct,w=Math.max(0,Math.min(100,pct||0)),canEdit=isAdmin();
  const form=canEdit?`<form class="tgform" data-form="rep-target" data-rep="${esc(p.name)}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px"><label class="muted" style="font-size:.85rem">Monthly target</label><input class="input" name="amount" type="number" min="0" step="100" value="${t||''}" placeholder="e.g. 500000" style="width:150px"><button class="btn sm primary" type="submit">Save target</button></form>`:'';
  if(!t)return `<div class="tgbox">${canEdit?`<p class="muted" style="font-size:.88rem;margin:0">No target set for ${esc(p.name)}.</p>${form}`:''}</div>`;
  const hit=pct>=100;
  return `<div class="tgbox"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><span><b>Monthly target: ${esc(fv(t,'money'))}</b> <span class="muted">(before VAT)</span>${Math.abs(p.periodTarget-t)>1?` <span class="muted">(${esc(fv(p.periodTarget,'money'))} for these dates)</span>`:''}</span><span><b style="color:var(--${hit?'ok':'warn'})">${Math.round(pct)}% achieved</b> · ${hit?`${esc(fv(p.cur.invoiced-p.periodTarget,'money'))} above target`:`${esc(fv(p.targetLeft,'money'))} to go`}</span></div><div class="bar" style="margin-top:6px"><i style="width:${w}%"></i></div><p class="muted" style="font-size:.8rem;margin:6px 0 0">Achieved is worked out on invoiced amounts before VAT (credit notes taken off), not on ordered sales.</p>${form}</div>`;
}
/* ---------- Growth radar: hidden sales opportunities, pictures and tasks per salesperson ---------- */
const GR_T={uninv:['Ordered, not invoiced yet','#4FA3C7'],reorder:['Late to reorder','#5B8DEF'],sleep:['Gone quiet','#9B7BE0'],white:['Best-sellers never bought','#2BB5A0'],dropped:['Products they stopped buying','#D9962B'],shrink:['Buying less than before','#E06A7C'],due:['Due to reorder now','#5B8DEF'],cash:['Overdue invoices','#8A8F98']};
const grShort=n=>String(n||'').replace(/^\s*\[[^\]]*\]\s*/,'').replace(/^BLESS\s+/i,'');
function grData(sec,rep){
  const f=a=>(a||[]).filter(x=>!rep||x.rep===rep),ro=f(sec.reorder);
  return {late:ro.filter(x=>x.status==='late'),due:ro.filter(x=>x.status==='due'),sleep:ro.filter(x=>x.status==='sleep'),white:f(sec.white&&sec.white.gaps),dropped:f(sec.dropped),shrink:f(sec.shrink),uninv:f(sec.uninv),unpaid:f(sec.unpaid)};
}
/* invoices and orders open in Odoo in a new tab */
const grLink=(model,id,text)=>{const g=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='growth'),b=g&&g.odoo;return b&&id?{t:text,href:`${b}/web#id=${id}&model=${model}&view_type=form`}:text};
const grCell=c=>c&&typeof c==='object'?(c.href?`<a class="gr-ol" href="${esc(c.href)}" target="_blank" rel="noopener" title="Open in Odoo">${esc(c.t)}<span aria-hidden="true"> ↗</span></a>`:esc(c.t)):esc(c);
const grCellT=c=>c&&typeof c==='object'?c.t:c;
function grTasks(D){
  const T=[],M=v=>fv(v,'money'),sum=a=>a.reduce((t,x)=>t+x.value,0),short=(a,k,n)=>{const u=[...new Set(a.map(k))];return u.slice(0,n||3).join(', ')+(u.length>(n||3)?` and ${u.length-(n||3)} more (open the task to see all)`:'')};
  const grp=(list,key)=>{const m=new Map();list.forEach(x=>{const k=key(x);if(!m.has(k))m.set(k,[]);m.get(k).push(x)});return [...m.values()]};
  const dd=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/864e5);
  /* order history with the gap before each order: the proof of a rhythm */
  const rhythm=x=>{const h=x.hist||[],rows=h.map((o,i)=>[o.d,i?dd(h[i-1].d,o.d)+' days':'–',M(o.v)]);const gaps=h.slice(1).map((o,i)=>dd(h[i].d,o.d));
    return {head:['Order date','Days since the order before','Order value (before tax)'],rows,note:gaps.length?`Gaps between these orders, in days: ${gaps.join(', ')}. The middle value is ${x.gap} days, and that is the usual rhythm. The last order was ${x.since} days ago, on ${x.last}.`:`Only ${x.orders} order${x.orders===1?'':'s'} in 12 months.`}};
  grp(D.uninv,x=>x.rep).forEach(g=>T.push({type:'uninv',rep:g[0].rep,cust:'',value:sum(g),title:`Get ${g.length} order${g.length===1?'':'s'} invoiced`,why:`${M(sum(g))} is confirmed but not invoiced yet (${short(g,x=>x.order+' '+x.cust,2)}). The oldest has waited ${Math.max(...g.map(x=>x.age))} days. The target only counts invoiced sales.`,
    proof:{head:['Order','Distributor','Order date','Days waiting','Not invoiced (before tax)'],rows:g.map(x=>[grLink('sale.order',x.oid,x.order),x.cust,x.date,x.age,M(x.value)]),note:'Confirmed in Odoo, with no invoice yet. Invoice them in Odoo and they start counting towards the target.'}}));
  D.late.forEach(x=>T.push({type:'reorder',rep:x.rep,cust:x.cust,value:x.value,title:`Call ${x.cust}: late to reorder`,why:`Usually orders every ${x.gap} days, but the last order was ${x.since} days ago (${x.last}). A normal order is about ${M(x.value)}.`,proof:{...rhythm(x),note:rhythm(x).note+` Late means more than 1.5 times the usual gap. A normal order is the middle value of the last six: ${M(x.value)}.`}}));
  D.due.forEach(x=>T.push({type:'due',rep:x.rep,cust:x.cust,value:x.value,title:`Call ${x.cust}: due to reorder now`,why:`Orders about every ${x.gap} days and the last one was ${x.since} days ago. Call before they run out; a normal order is about ${M(x.value)}.`,proof:{...rhythm(x),note:rhythm(x).note+' Due means they are close to their usual gap but have not ordered yet. A normal order is '+M(x.value)+'.'}}));
  D.sleep.forEach(x=>T.push({type:'sleep',rep:x.rep,cust:x.cust,value:x.value,title:`Win back ${x.cust}`,why:`No order for ${x.since} days after ${x.orders} orders this year. Find out why they stopped; an order used to be about ${M(x.value)}.`,proof:{...rhythm(x),note:rhythm(x).note+` Quiet means no order for more than 120 days.`}}));
  grp(D.white,x=>x.rep+'|'+x.cust).forEach(g=>T.push({type:'white',rep:g[0].rep,cust:g[0].cust,value:sum(g),title:`Offer ${g.length} best-seller${g.length===1?'':'s'} to ${g[0].cust}`,why:`They have never bought: ${short(g,x=>grShort(x.prod),2)}. Most other distributors buy ${g.length===1?'it':'them'}. Estimated ${M(sum(g))} over six months.`,
    proof:{head:['Product','Active distributors who buy it','Typical 6-month spend of a buyer','Estimate for this distributor'],rows:g.map(x=>[grShort(x.prod),`${x.pen}% (${x.buyers} of ${(S.od.data&&(S.od.data.sections.find(z=>z.kind==='growth')||{}).white||{}).active||'all'})`,M(x.med),M(x.value)]),note:`${g[0].cust} has not bought any of these in 12 months. The estimate is what a typical buyer spends in six months, adjusted to the size of this distributor (${g[0].size}× the typical size).`}}));
  grp(D.dropped,x=>x.rep+'|'+x.cust).forEach(g=>T.push({type:'dropped',rep:g[0].rep,cust:g[0].cust,value:sum(g),title:`Ask ${g[0].cust} why they stopped ${g.length} product${g.length===1?'':'s'}`,why:`They still order, but no longer buy: ${short(g,x=>grShort(x.prod),2)}. That used to be about ${M(sum(g))} every four months.`,
    proof:{head:['Product','Orders with it before','Last bought','Days ago','Used to be worth per 4 months','Dates bought (latest)'],rows:g.map(x=>[grShort(x.prod),x.times,x.last,x.since,M(x.value),(x.dates||[]).join(', ')]),note:`Proof that ${g[0].cust} is still ordering: last order ${g[0].lastOrder}, and ${g[0].recentOrders} order days in the last 120 days. These products were bought on at least two orders before and nothing for more than 120 days.`}}));
  D.shrink.forEach(x=>T.push({type:'shrink',rep:x.rep,cust:x.cust,value:x.value,title:`Visit ${x.cust}: buying ${x.drop}% less`,why:`${M(x.last90)} in the last 90 days against ${M(x.prior)} in the 90 days before. Find out what changed (stock, price, a competitor).`,
    proof:{head:['Order date','Value (before tax)','Period'],rows:(x.hist||[]).map(h=>[h.d,M(h.v),h.p==='last'?'Last 90 days':'The 90 days before']),note:`Last 90 days: ${M(x.last90)}. The 90 days before: ${M(x.prior)}. That is ${x.drop}% less, ${M(x.value)} of sales missing.`}}));
  grp(D.unpaid,x=>x.rep).forEach(g=>T.push({type:'cash',cash:true,rep:g[0].rep,cust:'',value:sum(g),title:`Collect ${g.length} overdue invoice${g.length===1?'':'s'}`,why:`${M(sum(g))} is past its due date (${short(g,x=>x.cust,2)}). The oldest is ${Math.max(...g.map(x=>x.late))} days late.`,
    proof:{head:['Invoice','Distributor','Due date','Days late','Still owed'],rows:g.map(x=>[grLink('account.move',x.id,x.name),x.cust,x.due,x.late,M(x.value)]),note:'Posted invoices that are past their due date and not fully paid.'}}));
  T.sort((a,b)=>b.value-a.value);T.forEach((t,i)=>{t.id=i;t.key=[t.type,t.rep,t.cust||''].join('|')});return T;
}
const grProofHtml=p=>p?`<div class="gr-proof"><div class="gr-pw"><table class="gr-pt"><thead><tr>${p.head.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${p.rows.map(r=>`<tr>${r.map(c=>`<td>${grCell(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${p.note?`<p class="muted">${esc(p.note)}</p>`:''}</div>`:'';
const grNoteBox=t=>{const n=(S.grNotes||{})[t.key],when=n&&n.at?new Date(n.at).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}):'';return `<form class="gr-note" data-form="gr-note" data-key="${esc(t.key)}"><label>Meeting notes${when?` <span class="muted">(saved ${esc(when)})</span>`:''}</label><textarea name="note" rows="2" maxlength="5000" placeholder="What was said in the meeting, what was agreed, next step...">${esc(n?n.note:'')}</textarea><div><button class="btn sm" type="submit">Save note</button></div></form>`};
const grProofText=t=>t.proof?t.proof.rows.map(r=>'   - '+r.map(grCellT).join(' | ')).join('\n')+(t.proof.note?'\n   '+t.proof.note:''):'';
/* Stopped-products list: search, group by distributor or product, sort */
S.grDrop=S.grDrop||{q:'',by:'cust',sort:'value',n:8};
function grDropRows(){const gs=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='growth');return gs&&!gs.error?grData(gs,S.od.grep||'').dropped:[]}
function grDropCtl(){const d=S.grDrop,b=(act,v,l,on)=>`<button type="button" class="qchip${on?' on':''}" data-act="${act}" data-v="${v}">${l}</button>`;
  return `<div class="gr-dctl"><input type="search" class="gr-dq" data-grdq="1" placeholder="Find a distributor, product or salesperson" value="${esc(d.q)}"><div class="gr-dbtns"><span class="muted">Group by</span>${b('gr-drop-by','cust','Distributor',d.by==='cust')}${b('gr-drop-by','prod','Product',d.by==='prod')}<span class="muted" style="margin-left:10px">Sort</span>${b('gr-drop-sort','value','Biggest first',d.sort==='value')}${b('gr-drop-sort','name','A to Z',d.sort==='name')}${b('gr-drop-sort','old','Stopped longest',d.sort==='old')}</div></div>`}
function grDropList(){
  const d=S.grDrop,M=v=>fv(v,'money'),q=d.q.trim().toLowerCase(),by=d.by;
  const rows=grDropRows().filter(x=>!q||(x.cust+' '+x.prod+' '+x.rep).toLowerCase().includes(q));
  if(!rows.length)return '<p class="muted">Nothing matches that search.</p>';
  const m=new Map();rows.forEach(x=>{const k=by==='cust'?x.cust:x.prod;if(!m.has(k))m.set(k,[]);m.get(k).push(x)});
  let G=[...m.entries()].map(([k,a])=>({k,a:a.sort((x,y)=>y.value-x.value),v:a.reduce((t,x)=>t+x.value,0),old:Math.max(...a.map(x=>x.since))}));
  G.sort(d.sort==='name'?(x,y)=>x.k.localeCompare(y.k):d.sort==='old'?(x,y)=>y.old-x.old:(x,y)=>y.v-x.v);
  const total=G.length,shown=G.slice(0,d.n);
  const row=x=>by==='cust'
    ?`<div class="gr-dr"><span dir="auto" class="gr-dn">${esc(grShort(x.prod))}</span><span class="gr-dm">Bought on ${x.times} orders</span><span class="gr-dm">Last ${esc(x.last)} (${x.since} days ago)</span><b>${esc(M(x.value))}</b></div>`
    :`<div class="gr-dr"><span dir="auto" class="gr-dn">${esc(x.cust)}</span><span class="gr-dm">${esc(x.rep)}</span><span class="gr-dm">Last ${esc(x.last)} (${x.since} days ago)</span><b>${esc(M(x.value))}</b></div>`;
  return `<p class="muted gr-dcount">${rows.length} stopped product${rows.length===1?'':'s'} across ${total} ${by==='cust'?'distributor':'product'}${total===1?'':'s'}. Worth is what they used to buy every four months.</p>`+shown.map(g=>`<div class="gr-dg"><div class="gr-dh"><div><b dir="auto">${esc(by==='cust'?g.k:grShort(g.k))}</b><span class="muted">${by==='cust'?esc(g.a[0].rep)+' · '+g.a.length+' product'+(g.a.length===1?'':'s'):g.a.length+' distributor'+(g.a.length===1?'':'s')+' stopped it'}</span></div><b class="gr-dv">${esc(M(g.v))}</b></div>${g.a.map(row).join('')}</div>`).join('')+(total>shown.length?`<button type="button" class="btn sm" data-act="gr-drop-more">Show ${Math.min(8,total-shown.length)} more of ${total-shown.length} left</button>`:'');
}
function grDropRefresh(all){const l=document.getElementById('gr-drop-list');if(l)l.innerHTML=grDropList();if(all){const c=document.getElementById('gr-drop-ctl');if(c)c.innerHTML=grDropCtl()}}
/* Order timing: weekday x week of the month, for any salesperson and date range */
S.grTm=S.grTm||{rep:'',from:'',to:''};
function grTmCalc(sec){
  const tm=sec.timing,f=S.grTm,dn=d=>Math.round(Date.parse(d+'T00:00:00Z')/864e5),a=f.from?dn(f.from):-1e9,b=f.to?dn(f.to):1e9,ri=f.rep?tm.reps.indexOf(f.rep):-1;
  const grid=Array.from({length:5},()=>Array(7).fill(0));let total=0,monthEnd=0,first=0,lo=1e9,hi=-1e9;
  for(const [n,i,v] of (tm.rows||[])){if(n<a||n>b||(f.rep&&i!==ri))continue;const d=new Date(n*864e5),dom=d.getUTCDate(),wd=(d.getUTCDay()+1)%7,ld=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();
    grid[Math.min(4,Math.floor((dom-1)/7))][wd]+=v;total+=v;if(dom>ld-7)monthEnd+=v;if(dom<=7)first+=v;lo=Math.min(lo,n);hi=Math.max(hi,n)}
  return {grid,total,max:Math.max(1,...grid.flat()),monthEndShare:total?Math.round(monthEnd/total*100):0,firstWeekShare:total?Math.round(first/total*100):0,days:tm.days,lo,hi};
}
function grTmCtl(sec){
  const tm=sec.timing,f=S.grTm,end=sec.asOf,sh=m=>{const d=new Date(end+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-m);d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10)};
  const rng=[['3 months',sh(3)],['6 months',sh(6)],['12 months','']],b=(act,v,l,on)=>`<button type="button" class="qchip${on?' on':''}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`;
  const isR=v=>f.to===''&&f.from===v;
  return `<div class="gr-tmctl"><div class="gr-dbtns"><span class="muted">Salesperson</span>${b('gr-tm-rep','','Everyone',!f.rep)}${(tm.reps||[]).map(r=>b('gr-tm-rep',r,r,f.rep===r)).join('')}</div><div class="gr-dbtns"><span class="muted">Dates</span>${rng.map(([l,v])=>b('gr-tm-rng',v,'Last '+l,isR(v))).join('')}<label class="gr-dl">From <input type="date" data-grtm="from" value="${esc(f.from)}" max="${esc(end)}"></label><label class="gr-dl">To <input type="date" data-grtm="to" value="${esc(f.to)}" max="${esc(end)}"></label></div></div>`;
}
function grTimingHtml(sec,headHtml){
  const base=sec.timing;if(!(base&&base.total>0))return '';
  const M=v=>fv(v,'money'),tm=grTmCalc(sec),f=S.grTm,who=f.rep||'all salespeople',span=tm.total?`${tm.lo>-1e8?new Date(tm.lo*864e5).toISOString().slice(0,10):''} to ${new Date(tm.hi*864e5).toISOString().slice(0,10)}`:'';
  const ctl=`<div id="gr-tm-ctl">${grTmCtl(sec)}</div>`;
  const how=`<div class="gr-how"><b>How to read it</b><p>Each square adds up every order placed on that weekday within those dates of the month. The big number is the sales, the small number is its share of the total. The three strongest squares are outlined. The last row, “Days 29–31”, has only a few days, so it is always smaller. Friday is the weekend.</p></div>`;
  return `<section class="panel" id="gr-timing">${headHtml}${how}${ctl}<div id="gr-tm-body">${grTimingBody(tm,who,span,M)}</div></section>`;
}
function grTimingBody(tm,who,span,M){
  if(!(tm.total>0))return '<p class="muted">No orders for that salesperson in those dates.</p>';
  const W=['Days 1–7','Days 8–14','Days 15–21','Days 22–28','Days 29–31'],pc=v=>Math.round(v/tm.total*100),rowT=tm.grid.map(r=>r.reduce((a,b)=>a+b,0)),colT=tm.days.map((_,c)=>tm.grid.reduce((a,r)=>a+r[c],0));
  const cells=[];tm.grid.forEach((r,ri)=>r.forEach((v,ci)=>{if(ri<4&&ci<6)cells.push([v,ri,ci])}));const top3=new Set(cells.sort((a,b)=>b[0]-a[0]).slice(0,3).map(x=>x[1]+'-'+x[2]));
  const bw=rowT.indexOf(Math.max(...rowT.slice(0,4))),bd=colT.indexOf(Math.max(...colT)),quiet=tm.days[colT.map((v,i)=>[v,i]).filter(([,i])=>i!==6).sort((a,b)=>a[0]-b[0])[0][1]];
  const grid=`<div class="gr-heat"><span></span>${tm.days.map(d=>`<em${d==='Fri'?' class="wk"':''}>${d}${d==='Fri'?'<small>weekend</small>':''}</em>`).join('')}<em class="tot">Whole week</em>${tm.grid.map((row,ri)=>`<em>${W[ri]}${ri===4?'<small>short week</small>':''}</em>${row.map((v,ci)=>`<i class="${top3.has(ri+'-'+ci)?'best':''}" style="background:color-mix(in srgb,var(--accent) ${Math.round(v/tm.max*100)}%,var(--surface-2))" title="${esc(tm.days[ci])}, ${W[ri]}: ${esc(M(v))} (${pc(v)}% of the total)">${v>0?`<b>${esc(kfmt(v))}</b><small>${pc(v)}%</small>`:''}</i>`).join('')}<em class="tot"><b>${esc(kfmt(rowT[ri]))}</b><small>${pc(rowT[ri])}%</small></em>`).join('')}<em class="tot">Whole month</em>${colT.map(v=>`<em class="tot"><b>${esc(kfmt(v))}</b><small>${pc(v)}%</small></em>`).join('')}<em class="tot"><b>${esc(kfmt(tm.total))}</b><small>100%</small></em></div>`;
  const pts=`<li><b>Best weekday: ${tm.days[bd]}.</b> ${pc(colT[bd])}% of sales (${esc(M(colT[bd]))}) land on ${tm.days[bd]}s.</li><li><b>Best part of the month: ${W[bw].toLowerCase()}.</b> ${pc(rowT[bw])}% of sales. ${tm.monthEndShare>=tm.firstWeekShare?`The last 7 days of the month bring ${tm.monthEndShare}% and the first 7 only ${tm.firstWeekShare}%.`:`The first 7 days of the month bring ${tm.firstWeekShare}% and the last 7 only ${tm.monthEndShare}%.`}</li><li><b>Quietest working day: ${quiet}.</b> Only ${pc(colT[tm.days.indexOf(quiet)])}% of sales.</li>`;
  const act=`<li>Book visits and meetings on <b>${quiet}</b>: distributors are less busy and nothing is lost.</li><li>Call distributors in the days <b>before ${W[bw].toLowerCase()}</b> so their order is placed in the strongest part of the month.</li><li>If a distributor usually orders on a ${tm.days[bd]} and has not, that is the day to chase.</li>`;
  return `<p class="muted gr-dcount">Showing ${esc(who)}, ${esc(span)}: ${esc(M(tm.total))} before tax.</p>${grid}<div class="gr-tmcols"><div><b>What the numbers say</b><ul>${pts}</ul></div><div><b>What to do with it</b><ul>${act}</ul></div></div>`;
}
function grTmRefresh(all){const gs=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='growth');if(!gs||gs.error)return;const t=document.getElementById('gr-tm-body');if(t){const M=v=>fv(v,'money'),tm=grTmCalc(gs),f=S.grTm;t.innerHTML=grTimingBody(tm,f.rep||'all salespeople',tm.total?`${new Date(tm.lo*864e5).toISOString().slice(0,10)} to ${new Date(tm.hi*864e5).toISOString().slice(0,10)}`:'',M)}if(all){const c=document.getElementById('gr-tm-ctl');if(c)c.innerHTML=grTmCtl(gs)}}
/* Where the sales are: ranked cities, filter by salesperson, sort */
S.grCity=S.grCity||{rep:'',sort:'sales',n:12};
function grCityRows(sec){const f=S.grCity;return f.rep?(sec.cityRows||[]).filter(c=>c.rep===f.rep):(sec.cities||[])}
function grCityCtl(sec){const f=S.grCity,reps=[...new Set((sec.cityRows||[]).map(c=>c.rep))].sort(),b=(act,v,l,on)=>`<button type="button" class="qchip${on?' on':''}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`;
  return `<div class="gr-tmctl"><div class="gr-dbtns"><span class="muted">Salesperson</span>${b('gr-city-rep','','Everyone',!f.rep)}${reps.map(r=>b('gr-city-rep',r,r,f.rep===r)).join('')}</div><div class="gr-dbtns"><span class="muted">Sort</span>${b('gr-city-sort','sales','Biggest sales',f.sort==='sales')}${b('gr-city-sort','up','Growing fastest',f.sort==='up')}${b('gr-city-sort','down','Shrinking most',f.sort==='down')}${b('gr-city-sort','name','A to Z',f.sort==='name')}</div></div>`}
function grCityList(sec){
  const f=S.grCity,M=v=>fv(v,'money');let rows=grCityRows(sec).filter(c=>c.sales>0);
  if(!rows.length)return '<p class="muted">No sales for that salesperson.</p>';
  const tot=rows.reduce((a,c)=>a+c.sales,0),mx=Math.max(1,...rows.map(c=>c.sales));
  rows=rows.slice().sort(f.sort==='name'?(a,b)=>a.name.localeCompare(b.name):f.sort==='up'?(a,b)=>(b.change===null?-1e9:b.change)-(a.change===null?-1e9:a.change)||b.sales-a.sales:f.sort==='down'?(a,b)=>(a.change===null?1e9:a.change)-(b.change===null?1e9:b.change)||b.sales-a.sales:(a,b)=>b.sales-a.sales);
  const shown=rows.slice(0,f.n),noCity=rows.find(c=>c.name==='No city set');
  const trend=c=>{if(c.change===null)return `<span class="muted">${c.last90>0?'New':'No sales'}</span>`;const up=c.change>=0,v=Math.abs(c.change);return `<span class="${up?'ok':'bad'}">${up?'▲':'▼'} ${v>500?'over 500':v}%</span><small class="muted">${esc(kfmt(c.prior90))} → ${esc(kfmt(c.last90))}</small>`};
  const risk=c=>c.dists===0?'<span class="pill late">No active distributor</span>':c.dists===1?'<span class="pill new">Depends on one</span>':c.topShare>=70?`<span class="pill new">${c.topShare}% from one</span>`:'';
  const line=c=>`<div class="gr-cr${c.name==='No city set'?' dim':''}"><div class="gr-cn"><b dir="auto">${esc(c.name)}</b>${f.rep?'':''}</div><div class="gr-cb"><i style="width:${(c.sales/mx*100).toFixed(1)}%"></i><span><b>${esc(M(c.sales))}</b> <small class="muted">${Math.round(c.sales/tot*100)}%</small></span></div><div class="gr-ct">${trend(c)}</div><div class="gr-cd"><span>${c.dists} active</span>${risk(c)}</div></div>`;
  return `<p class="muted gr-dcount">${rows.length} cities, ${esc(M(tot))} before tax${f.rep?' for '+esc(f.rep):''}.</p><div class="gr-chead"><span>City</span><span>Sales, last 12 months</span><span>Last 90 days vs before</span><span>Active distributors</span></div>${shown.map(line).join('')}${rows.length>shown.length?`<button type="button" class="btn sm" data-act="gr-city-more">Show more (${rows.length-shown.length} left)</button>`:''}${noCity&&shown.includes(noCity)?'<p class="muted" style="font-size:.8rem;margin:8px 0 0">“No city set” are customers with no city on their Odoo record. Filling it in makes this table more accurate.</p>':''}`;
}
function grCitiesHtml(sec,headHtml){if(!(sec.cities&&sec.cities.length))return '';return `<section class="panel" id="gr-cities-sec">${headHtml}<div id="gr-city-ctl">${grCityCtl(sec)}</div><div id="gr-city-list">${grCityList(sec)}</div></section>`}
function grCityRefresh(all){const gs=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='growth');if(!gs||gs.error)return;const l=document.getElementById('gr-city-list');if(l)l.innerHTML=grCityList(gs);if(all){const c=document.getElementById('gr-city-ctl');if(c)c.innerHTML=grCityCtl(gs)}}
/* ---------- Order forecast (Super Admin only) ---------- */
const FC_KEY='bless-fc';
S.fc=Object.assign({lead:30,cover:30,z:1.65,round:1,q:'',st:'all',cat:'',sort:'urgent',n:25,open:null},(()=>{try{const v=JSON.parse(localStorage.getItem(FC_KEY)||'{}');return {lead:+v.lead||30,cover:+v.cover||30,z:+v.z||1.65,round:+v.round||1}}catch(e){return {}}})());
const fcSave=()=>{try{localStorage.setItem(FC_KEY,JSON.stringify({lead:S.fc.lead,cover:S.fc.cover,z:S.fc.z,round:S.fc.round}))}catch(e){}};
const fcSec=()=>{const s=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='forecast');return s&&!s.error?s:null};
const fcDate=(iso,add)=>new Date(Date.parse(iso+'T00:00:00Z')+add*864e5).toISOString().slice(0,10);
const fcDay=iso=>new Date(iso+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const fcMon=ym=>new Date(ym+'-01T00:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'});
const fcU=v=>fmtNum(Math.round(v));
const FC_ST={now:['Order now','late'],soon:['Order soon','soon'],ok:['Enough for now','done'],over:['Too much stock','due'],dead:['Not selling','due'],nt:['Stock not tracked','due']};
const FC_LV=[[1.28,'Lean','90%'],[1.65,'Balanced','95%'],[2.05,'Safe','98%']];
/* every one of the next 400 days: which forecast month it falls in, and 1 / days in that month */
function fcDays(sec){
  if(sec._days)return sec._days;const out=[];
  for(let k=1;k<=400;k++){const d=fcDate(sec.asOf,k),ym=d.slice(0,7);let i=sec.fMonths.indexOf(ym);if(i<0)i=sec.fMonths.length-1;out.push([i,1/new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5,7),0)).getUTCDate()])}
  return sec._days=out;
}
function fcCalc(sec,p){
  const D=fcDays(sec),f=p.f,L=S.fc.lead,C=S.fc.cover,H=L+C,pos=p.tracked?p.pos:0;
  let dem=0,d30=0,cum=0,cover=null;
  for(let k=0;k<D.length;k++){const r=f[D[k][0]]*D[k][1];if(k<H)dem+=r;if(k<30)d30+=r;if(cover===null){cum+=r;if(cum>pos+1e-9)cover=k}}
  if(cover===null)cover=cum>0?400:Infinity;
  const selling=f[0]+f[1]+f[2]+f[3]>0.05,safety=selling?Math.min(S.fc.z*(p.sigma||0)*Math.sqrt(L/30),dem):0,need=dem+safety-pos,rd=Math.max(1,S.fc.round),qty=selling&&need>0.5?Math.ceil(need/rd-1e-9)*rd:0;
  const st=!selling?'dead':!p.tracked?'nt':cover<L?'now':cover<L+14?'soon':cover>180&&qty===0?'over':'ok';
  return {dem,d30,safety,pos,need,qty,cover,st,value:qty*(p.cost||0),orderBy:isFinite(cover)&&cover<400?fcDate(sec.asOf,Math.max(0,cover-L)):null,runOut:isFinite(cover)&&cover<400?fcDate(sec.asOf,cover):null};
}
const fcAll=sec=>sec.items.map(p=>({p,c:fcCalc(sec,p)}));
/* monthly bars: history solid, forecast light; the current month shows what is sold so far inside the forecast bar */
function fcBars(hist,months,f,fMonths,cur,h,small){
  const n=hist.length+f.length,W=small?520:920,H=h||190,pb=small?16:22,pt=14,bw=W/n,mx=Math.max(1,...hist,...f,cur||0),Y=v=>pt+(H-pt-pb)*(1-v/mx);
  let s='';
  hist.forEach((v,i)=>{s+=`<rect class="h" x="${(i*bw+1.5).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw-3).toFixed(1)}" height="${Math.max(0,H-pb-Y(v)).toFixed(1)}" rx="2"><title>${fcMon(months[i])}: ${fcU(v)} units sold</title></rect>`});
  f.forEach((v,j)=>{const i=hist.length+j,x=(i*bw+1.5).toFixed(1);s+=`<rect class="f" x="${x}" y="${Y(v).toFixed(1)}" width="${(bw-3).toFixed(1)}" height="${Math.max(0,H-pb-Y(v)).toFixed(1)}" rx="2"><title>${fcMon(fMonths[j])}: about ${fcU(v)} units expected${j===0?' ('+fcU(cur||0)+' sold so far)':''}</title></rect>`;
    if(j===0&&cur>0)s+=`<rect class="h" x="${x}" y="${Y(Math.min(cur,mx)).toFixed(1)}" width="${(bw-3).toFixed(1)}" height="${Math.max(0,H-pb-Y(Math.min(cur,mx))).toFixed(1)}" rx="2"><title>${fcMon(fMonths[0])}: ${fcU(cur)} sold so far</title></rect>`});
  const x0=hist.length*bw;s+=`<line class="now" x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="2" y2="${H-pb}"/><text class="lb" x="${(x0+4).toFixed(1)}" y="10">forecast →</text>`;
  const all=[...months,...fMonths],step=small?4:n>24?3:2;all.forEach((m,i)=>{if(i%step===0)s+=`<text class="ax" x="${(i===0?1:i*bw+bw/2).toFixed(1)}" y="${H-4}" text-anchor="${i===0?'start':i===n-1?'end':'middle'}">${fcMon(m)}</text>`});
  return `<svg class="fc-bars" viewBox="0 0 ${W} ${H}" role="img" aria-label="Units sold each month and the forecast">${s}</svg>`;
}
function fcSpark(p){const a=[...p.hist.slice(-12)],mx=Math.max(1,...a,...p.f.slice(0,3)),W=96,H=26,n=15,bw=W/n;let s='';a.forEach((v,i)=>{const h=Math.max(v>0?1.5:0,v/mx*H);s+=`<rect class="h" x="${(i*bw+.5).toFixed(1)}" y="${(H-h).toFixed(1)}" width="${(bw-1).toFixed(1)}" height="${h.toFixed(1)}"/>`});p.f.slice(0,3).forEach((v,j)=>{const h=Math.max(v>0?1.5:0,v/mx*H);s+=`<rect class="f" x="${((12+j)*bw+.5).toFixed(1)}" y="${(H-h).toFixed(1)}" width="${(bw-1).toFixed(1)}" height="${h.toFixed(1)}"/>`});return `<svg class="fc-spark" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`}
function fcHero(sec){
  const A=fcAll(sec),M=v=>fv(v,'money'),by=k=>A.filter(x=>x.c.st===k),ord=A.filter(x=>x.c.qty>0&&x.c.st!=='nt'),val=ord.reduce((t,x)=>t+x.c.value,0),units=ord.reduce((t,x)=>t+x.c.qty,0),d30=A.reduce((t,x)=>t+x.c.d30,0),l30=sec.items.reduce((t,p)=>t+p.l30,0),noCost=ord.filter(x=>!(x.p.cost>0)).length;
  const chip=(k,extra)=>{const n=by(k).length;return n?`<button type="button" class="fc-chip ${FC_ST[k][1]}${S.fc.st===k?' on':''}" data-act="fc-st" data-v="${k}"><b>${n}</b> ${FC_ST[k][0].toLowerCase()}${extra||''}</button>`:''};
  return `<span class="eyebrow">Order forecast · sales up to ${esc(fcDay(sec.asOf))} · only you can see this</span>
  <div class="gr-big">${val>0?esc(M(val)):esc(fcU(units))+' units'}</div>
  <p class="gr-sub">${ord.length?`to order across <b>${ord.length}</b> product${ord.length===1?'':'s'} (<b>${esc(fcU(units))}</b> units), so stock lasts through the next ${S.fc.lead+S.fc.cover} days. ${by('now').length?`<b>${by('now').length}</b> will run out before a new order could arrive.`:'Nothing runs out before a new order could arrive.'}`:'Nothing needs ordering with these settings.'}${noCost?` ${noCost} of these have no cost in Odoo, so their value is counted as zero.`:''}</p>
  <div class="fc-chips">${chip('now')}${chip('soon')}${chip('ok')}${chip('over')}${chip('dead')}${chip('nt')}</div>
  <p class="muted" style="margin:0;font-size:.86rem">Expected sales in the next 30 days: about <b>${esc(fcU(d30))}</b> units (the last 30 days: ${esc(fcU(l30))}).${sec.accuracy.total!==null?` In testing, the monthly total was off by ${sec.accuracy.total}% on average.`:''}</p>`;
}
function fcSet(){
  const f=S.fc,num=(k,l,h,min,max)=>`<label class="fc-in"><span>${l}</span><input type="number" inputmode="numeric" min="${min}" max="${max}" step="1" data-fc="${k}" value="${f[k]}"><small class="muted">${h}</small></label>`;
  return `<div class="fc-set">${num('lead','Days until an order arrives','from placing the order to stock on the shelf',1,365)}${num('cover','Days each order should cover','how long the new stock should last after it arrives',1,365)}${num('round','Round up to packs of','1 = no rounding',1,10000)}<div class="fc-in"><span>Safety margin</span><div class="gr-dbtns">${FC_LV.map(([z,l,pc])=>`<button type="button" class="qchip${Math.abs(f.z-z)<.01?' on':''}" data-act="fc-z" data-v="${z}">${l} ${pc}</button>`).join('')}</div><small class="muted">how sure you want to be of not running out while waiting</small></div></div>`;
}
function fcListCtl(sec){
  const f=S.fc,cats=[...new Set(sec.items.map(p=>p.cat))].sort(),b=(act,v,l,on)=>`<button type="button" class="qchip${on?' on':''}" data-act="${act}" data-v="${esc(v)}">${esc(l)}</button>`;
  return `<div class="gr-tmctl"><div class="fc-top"><input type="search" class="gr-dq" data-fc="q" placeholder="Find a product or code" value="${esc(f.q)}">${cats.length>1?`<select class="fc-sel" data-fc="cat"><option value="">All categories</option>${cats.map(c=>`<option${f.cat===c?' selected':''}>${esc(c)}</option>`).join('')}</select>`:''}<button type="button" class="btn sm" data-act="fc-csv">Download the order list</button></div>
  <div class="gr-dbtns"><span class="muted">Show</span>${b('fc-st','all','All',f.st==='all')}${Object.keys(FC_ST).map(k=>b('fc-st',k,FC_ST[k][0],f.st===k)).join('')}</div>
  <div class="gr-dbtns"><span class="muted">Sort</span>${b('fc-sort','urgent','Most urgent',f.sort==='urgent')}${b('fc-sort','value','Biggest order',f.sort==='value')}${b('fc-sort','sales','Best sellers',f.sort==='sales')}${b('fc-sort','name','A to Z',f.sort==='name')}</div></div>`;
}
function fcRows(sec){
  const f=S.fc,q=f.q.trim().toLowerCase(),ord=['now','soon','ok','over','dead','nt'];
  let A=fcAll(sec).filter(x=>(f.st==='all'||x.c.st===f.st)&&(!f.cat||x.p.cat===f.cat)&&(!q||(x.p.name+' '+x.p.code).toLowerCase().includes(q)));
  A.sort(f.sort==='name'?(a,b)=>a.p.name.localeCompare(b.p.name):f.sort==='value'?(a,b)=>b.c.value-a.c.value||b.c.qty-a.c.qty:f.sort==='sales'?(a,b)=>b.p.rev12-a.p.rev12:(a,b)=>ord.indexOf(a.c.st)-ord.indexOf(b.c.st)||a.c.cover-b.c.cover||b.p.rev12-a.p.rev12);
  return A;
}
/* ---------- The story of one product's number, as six small pictures ---------- */
const FC_RULE={ma3:'Average of the last 3 months',ma6:'Average of the last 6 months',ma12:'Average of the last 12 months',wma:'Last 6 months, recent ones count more',ses3:'Slow-moving level',ses6:'Fast-moving level',holt:'Recent level plus its trend',seas:'Last 3 months, adjusted for the season'};
const fcSv=(W,H,inner,label)=>`<svg class="fc-sv" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${inner}</svg>`;
const fcAx=(x,y,t,a)=>`<text class="axl" x="${x.toFixed(1)}" y="${y}" text-anchor="${a||'middle'}">${esc(t)}</text>`;
/* 1. what sold each month; one-off giant months in red */
function fcS1(sec,p){
  const all=p.hist,first=Math.max(0,Math.min(all.findIndex(v=>v>0),all.length-6)),h=all.slice(first),m=sec.months.slice(first),n=h.length,W=640,H=176,pb=22,pt=24,bw=W/n,cap=new Map((p.capped||[]).map(c=>[c.m,c])),
    mx=Math.max(1,...h.filter((v,i)=>!cap.has(m[i])),...(p.capped||[]).map(c=>c.to))*(cap.size?1.35:1),Y=v=>pt+(H-pt-pb)*(1-Math.min(v,mx)/mx),sel=S.fc.mon&&S.fc.mon.pid===p.pid?S.fc.mon.m:'',K=v=>v>=10000?(v/1000).toFixed(v>=100000?0:1).replace(/\.0$/,'')+'k':fcU(v);
  let s='',line='';
  h.forEach((v,i)=>{const x=(i*bw+2).toFixed(1),w=(bw-4).toFixed(1),c=cap.get(m[i]),cl=(c?'sp':'h')+(m[i]===sel?' sel':'');
    s+=`<rect class="${cl}" x="${x}" y="${Y(v).toFixed(1)}" width="${w}" height="${Math.max(0,H-pb-Y(v)).toFixed(1)}" rx="2"><title>${fcMon(m[i])}: ${fcU(v)} units sold${c?' (one-off, counted as '+fcU(c.to)+')':''}. Click to see who bought.</title></rect>`;
    if(c){s+=`<rect class="h" x="${x}" y="${Y(c.to).toFixed(1)}" width="${w}" height="${Math.max(0,H-pb-Y(c.to)).toFixed(1)}" rx="2"/><path class="brk" d="M${(i*bw+2).toFixed(1)} ${(pt+9).toFixed(1)}l${((bw-4)/2).toFixed(1)} -4l${((bw-4)/2).toFixed(1)} 4"/><text class="vl bad" x="${(i*bw+bw/2).toFixed(1)}" y="${(pt-8).toFixed(1)}" text-anchor="middle">${K(v)} sold</text>`;if(!line)line=`<line class="capl" x1="0" x2="${W}" y1="${Y(c.to).toFixed(1)}" y2="${Y(c.to).toFixed(1)}"/>${fcAx(W-2,Y(c.to)-4,'counted at most as '+fcU(c.to),'end')}`}
    else if(v>0&&v>=mx*.25)s+=`<text class="vl" x="${(i*bw+bw/2).toFixed(1)}" y="${(Y(v)-3).toFixed(1)}" text-anchor="middle">${K(v)}</text>`;
    s+=`<rect class="hit" data-act="fc-mon" data-pid="${p.pid}" data-m="${m[i]}" x="${(i*bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H-pb}" tabindex="0" role="button" aria-label="${fcMon(m[i])}: ${fcU(v)} units. Show who bought"/>`});
  m.forEach((mm,i)=>{if(i%3===0)s+=fcAx(i*bw+bw/2,H-5,fcMon(mm))});
  return fcSv(W,H,s+line,'Units sold each month. Click a month to see who bought.')+`<p class="muted" style="margin:0;font-size:.76rem">Click any month to see who bought it.</p><div id="fc-mp-${p.pid}">${fcMonPanel(sec,p)}</div>`
}
/* click a month: who bought that product in it (read from Odoo on demand) */
function fcMonPanel(sec,p){
  const mo=S.fc.mon;if(!mo||mo.pid!==p.pid)return '';
  const M=v=>fv(v,'money'),c=(p.capped||[]).find(x=>x.m===mo.m),d=(S.fcMon||{})[p.pid+'|'+mo.m],head=`<div class="fc-mph"><b>${fcMon(mo.m)}</b><button type="button" class="btn sm" data-act="fc-mon-x">Close</button></div>`;
  if(!d)return `<div class="fc-mp">${head}<p class="muted">Reading the orders from Odoo…</p></div>`;
  if(d.error)return `<div class="fc-mp">${head}<p class="muted" style="color:var(--danger)">${esc(d.error)}</p></div>`;
  const mi=sec.months.indexOf(mo.m),avg=(()=>{const a=p.hist.filter(v=>v>0);return a.length?a.slice().sort((x,y)=>x-y)[Math.floor(a.length/2)]:0})();
  if(!d.buyers.length)return `<div class="fc-mp">${head}<p class="muted">No confirmed orders for this product in that month.</p></div>`;
  const top=d.buyers[0],share=d.units>0?Math.round(top.units/d.units*100):0;
  return `<div class="fc-mp">${head}<p class="muted"><b>${fcU(d.units)} units</b> on ${d.orders} order${d.orders===1?'':'s'}, from ${d.buyers.length}${d.buyers.length>=20?'+':''} distributor${d.buyers.length===1?'':'s'}. ${share>=50?`<b>${esc(top.cust)}</b> alone bought ${share}% of it.`:`The biggest buyer, ${esc(top.cust)}, took ${share}%.`} ${avg>0?`A usual month for this product is about ${fcU(avg)}.`:''} ${c?`This month was counted as ${fcU(c.to)}, not ${fcU(c.a)}, in the forecast.`:''}</p>
  <div class="gr-pw"><table class="gr-pt"><thead><tr><th>Distributor</th><th>Orders</th><th>Units</th><th>Share</th><th>Value (before tax)</th></tr></thead><tbody>${d.buyers.map(b=>`<tr><td dir="auto">${esc(b.cust)}</td><td>${b.orders}</td><td>${fcU(b.units)}</td><td>${d.units>0?Math.round(b.units/d.units*100):0}%</td><td>${esc(M(b.value))}</td></tr>`).join('')}</tbody></table></div>
  <details class="fc-nums"><summary>Show the ${d.list.length} order${d.list.length===1?'':'s'}${d.orders>d.list.length?' (first '+d.list.length+')':''}</summary><div class="gr-pw"><table class="gr-pt"><thead><tr><th>Order</th><th>Date</th><th>Distributor</th><th>Salesperson</th><th>Units</th><th>Value</th></tr></thead><tbody>${d.list.map(r=>`<tr><td>${esc(r.order)}</td><td>${esc(r.date)}</td><td dir="auto">${esc(r.cust)}</td><td>${esc(r.rep)}</td><td>${fcU(r.units)}</td><td>${esc(M(r.value))}</td></tr>`).join('')}</tbody></table></div></details></div>`
}
async function fcMonOpen(pid,m){
  S.fc.mon={pid,m};S.fcMon=S.fcMon||{};const k=pid+'|'+m;fcRefresh('list');
  if(S.fcMon[k]&&!S.fcMon[k].error)return;
  try{S.fcMon[k]=await api('GET',`/api/odoo?fcmonth=1&pid=${pid}&m=${m}`)}catch(e){S.fcMon[k]={error:e.message||'Could not read the orders.'}}
  if(S.fc.mon&&S.fc.mon.pid===pid&&S.fc.mon.m===m)fcRefresh('list')
}
/* 2. the rules and their guesses */
function fcS2(sec,p){
  const mix=p.mix||[];
  if(!mix.length)return `<p class="muted">${p.method==='none'?'Nothing sold recently, so nothing is expected.':'There is too little history to test rules, so a plain average of the recent months is used.'}</p>`;
  const mx=Math.max(1,...mix.map(r=>r.v||0),p.f[0]);
  const row=(l,v,x,c)=>`<div class="fc-hb ${c||''}"><span class="fc-hl">${esc(l)}</span><span class="fc-ht"><i style="width:${Math.max(1,v/mx*100).toFixed(1)}%"></i></span><b>${fcU(v)}</b><small class="muted">${esc(x||'')}</small></div>`;
  return `<div class="fc-hbs">${mix.map(r=>row(FC_RULE[r.k]||r.k,r.v||0,r.w+'% weight')).join('')}${row('Mixed guess for this month',p.f[0],'what we use','fin')}</div>`
}
/* 3. the test: bars = what really sold, circles = the guess made before the month */
function fcS3(sec,p){
  if(!p.tested||!p.bt.length)return `<p class="muted">Not enough months of sales to run the test, so this guess is rough and the safety margin is wide.</p>`;
  const b=p.bt,n=b.length,W=640,H=176,pb=22,pt=26,bw=W/n,mx=Math.max(1,...b.map(x=>Math.max(x.a,x.f))),Y=v=>pt+(H-pt-pb)*(1-v/mx);let s='';
  b.forEach((x,i)=>{const cx=i*bw+bw/2,x0=(i*bw+bw*.22).toFixed(1),w=(bw*.56).toFixed(1);
    s+=`<rect class="h" x="${x0}" y="${Y(x.a).toFixed(1)}" width="${w}" height="${Math.max(0,H-pb-Y(x.a)).toFixed(1)}" rx="2"><title>${fcMon(x.m)}: really sold ${fcU(x.a)}, our guess was ${fcU(x.f)}</title></rect>`
     +`<line class="miss" x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${Y(x.a).toFixed(1)}" y2="${Y(x.f).toFixed(1)}"/><circle class="gs" cx="${cx.toFixed(1)}" cy="${Y(x.f).toFixed(1)}" r="5.5"/>`
     +`<text class="vl" x="${cx.toFixed(1)}" y="${(Math.min(Y(x.a),Y(x.f))-8).toFixed(1)}" text-anchor="middle">${fcU(x.a)}</text>`+fcAx(cx,H-5,fcMon(x.m))});
  return fcSv(W,H,s,'Test months: what sold against the guess')+`<div class="fc-lg"><span><i class="bx"></i>really sold</span><span><i class="ci"></i>our guess, made before that month</span></div>`
}
/* 4. the next months, with the usual miss as a line on each bar */
function fcS4(sec,p){
  const f=p.f,n=f.length,W=640,H=170,pb=22,pt=16,bw=W/n,sg=p.sigma||0,mx=Math.max(1,...f.map(v=>v+sg)),Y=v=>pt+(H-pt-pb)*(1-Math.min(v,mx)/mx);let s='';
  f.forEach((v,i)=>{const cx=i*bw+bw/2,x0=(i*bw+bw*.18).toFixed(1),w=(bw*.64).toFixed(1);
    s+=`<rect class="f" x="${x0}" y="${Y(v).toFixed(1)}" width="${w}" height="${Math.max(0,H-pb-Y(v)).toFixed(1)}" rx="3"><title>${fcMon(sec.fMonths[i])}: about ${fcU(v)} units, usually within about ${fcU(sg)} either way</title></rect>`;
    if(i===0&&p.cur>0)s+=`<rect class="h" x="${x0}" y="${Y(Math.min(p.cur,v)).toFixed(1)}" width="${w}" height="${Math.max(0,H-pb-Y(Math.min(p.cur,v))).toFixed(1)}" rx="3"/>`;
    s+=`<line class="whk" x1="${cx.toFixed(1)}" x2="${cx.toFixed(1)}" y1="${Y(Math.max(0,v-sg)).toFixed(1)}" y2="${Y(v+sg).toFixed(1)}"/><line class="whk" x1="${(cx-6).toFixed(1)}" x2="${(cx+6).toFixed(1)}" y1="${Y(v+sg).toFixed(1)}" y2="${Y(v+sg).toFixed(1)}"/><line class="whk" x1="${(cx-6).toFixed(1)}" x2="${(cx+6).toFixed(1)}" y1="${Y(Math.max(0,v-sg)).toFixed(1)}" y2="${Y(Math.max(0,v-sg)).toFixed(1)}"/>`
     +`<text class="vl" x="${cx.toFixed(1)}" y="${(Y(v+sg)-5).toFixed(1)}" text-anchor="middle">${fcU(v)}</text>`+fcAx(cx,H-5,fcMon(sec.fMonths[i])+(i===0?' (now)':''))});
  return fcSv(W,H,s,'Forecast for the next months')+`<div class="fc-lg"><span><i class="bx f"></i>expected</span>${p.cur>0?'<span><i class="bx"></i>sold so far this month</span>':''}<span><i class="wk"></i>usual miss (about ±${fcU(sg)})</span></div>`
}
/* 5. the shelf over the next days, with and without the order */
function fcS5(sec,p,c){
  const D=fcDays(sec),f=p.f,L=S.fc.lead,Hd=L+S.fc.cover,pos=c.pos,q=c.qty,cum=[0];
  for(let k=0;k<Hd;k++)cum.push(cum[k]+f[D[k][0]]*D[k][1]);
  const A=k=>pos-cum[k],B=k=>pos+(k>=L?q:0)-cum[k];let hi=1,lo=0;
  for(let k=0;k<=Hd;k++){hi=Math.max(hi,A(k),B(k));lo=Math.min(lo,A(k),B(k))}
  const W=640,H=210,pl=46,pr=14,pt=22,pb=30,X=k=>pl+(W-pl-pr)*k/Hd,Y=v=>pt+(H-pt-pb)*(hi-v)/((hi-lo)||1);
  const pts=(fn,a,b)=>{let d='';for(let k=a;k<=b;k++)d+=(k===a?'M':'L')+X(k).toFixed(1)+' '+Y(fn(k)).toFixed(1);return d};
  let neg='';for(let k=0;k<=L;k++){if(A(k)<0)neg+=(neg?'L':'M')+X(k).toFixed(1)+' '+Y(A(k)).toFixed(1)}
  if(neg){const ks=[];for(let k=0;k<=L;k++)if(A(k)<0)ks.push(k);neg+=`L${X(ks[ks.length-1]).toFixed(1)} ${Y(0).toFixed(1)}L${X(ks[0]).toFixed(1)} ${Y(0).toFixed(1)}Z`}
  let s=`<line class="zero" x1="${pl}" x2="${W-pr}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}"/>`;
  if(neg)s+=`<path class="miss-a" d="${neg}"/>`;
  if(q>0){s+=`<path class="noord" d="${pts(A,L,Hd)}"/><line class="arr" x1="${X(L).toFixed(1)}" x2="${X(L).toFixed(1)}" y1="${Y(0).toFixed(1)}" y2="${(pt-6)}"/><line class="jump" x1="${X(L).toFixed(1)}" x2="${X(L).toFixed(1)}" y1="${Y(A(L)).toFixed(1)}" y2="${Y(B(L)).toFixed(1)}"/>`+fcAx(X(L),pt-9,'order arrives (day '+L+')')}
  s+=`<path class="stk" d="${pts(B,0,L)}"/>${q>0?`<path class="stk" d="${pts(B,L,Hd)}"/>`:`<path class="stk" d="${pts(B,0,Hd)}"/>`}`;
  const run=isFinite(c.cover)&&c.cover<Hd?c.cover:null;
  if(run!==null&&q>0&&run<L)s+=`<circle class="out" cx="${X(run).toFixed(1)}" cy="${Y(0).toFixed(1)}" r="5"/>`+fcAx(X(run),Y(0)-9,'runs out (day '+run+')');
  s+=`<circle class="end" cx="${X(Hd).toFixed(1)}" cy="${Y(B(Hd)).toFixed(1)}" r="5"/>`+fcAx(X(Hd)-8,Y(B(Hd))-18,'ends with '+fcU(Math.max(0,B(Hd)))+(q>0?' = safety margin':' left'),'end');
  s+=fcAx(pl-6,Y(hi)+4,fcU(hi),'end')+fcAx(pl-6,Y(0)+4,'0','end')+(lo<0?fcAx(pl-6,Y(lo)+4,fcU(lo),'end'):'')+fcAx(pl,H-8,'Today','start')+fcAx(X(L),H-8,'day '+L)+fcAx(W-pr,H-8,'day '+Hd,'end');
  return fcSv(W,H,s,'Stock over the next days')+`<div class="fc-lg"><span><i class="ln"></i>units on the shelf</span>${q>0?'<span><i class="ln dash"></i>if you do not order</span>':''}${neg?'<span><i class="bx bad"></i>sales you would miss</span>':''}</div>`
}
/* 6. the sum, as a waterfall */
function fcS6(sec,p,c){
  const a=c.dem,b=c.safety,d=Math.min(c.pos,a+b),r=Math.max(0,c.need),top=Math.max(1,a+b),W=640,H=210,pt=26,pb=44,Y=v=>pt+(H-pt-pb)*(1-v/top),cw=W/4,bw=cw*.56;
  const bar=(i,v0,v1,cls,val,l1,l2)=>{const lo=Math.min(v0,v1),hi=Math.max(v0,v1),x=(i*cw+(cw-bw)/2).toFixed(1);return `<rect class="${cls}" x="${x}" y="${Y(hi).toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1,Y(lo)-Y(hi)).toFixed(1)}" rx="3"/><text class="vl big" x="${(i*cw+cw/2).toFixed(1)}" y="${(Y(hi)-6).toFixed(1)}" text-anchor="middle">${val}</text><text class="axl" x="${(i*cw+cw/2).toFixed(1)}" y="${H-24}" text-anchor="middle">${esc(l1)}</text><text class="axl" x="${(i*cw+cw/2).toFixed(1)}" y="${H-10}" text-anchor="middle">${esc(l2)}</text>`};
  const cn=(i,v)=>`<line class="conn" x1="${(i*cw+(cw+bw)/2).toFixed(1)}" x2="${((i+1)*cw+(cw-bw)/2).toFixed(1)}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`;
  return fcSv(W,H,bar(0,0,a,'wf1',fcU(a),'Expected sales',`next ${S.fc.lead+S.fc.cover} days`)+cn(0,a)+bar(1,a,a+b,'wf2','+ '+fcU(b),'Safety margin','for the usual miss')+cn(1,a+b)+bar(2,a+b,a+b-d,'wf3','− '+fcU(c.pos),'Stock you can','count on')+cn(2,a+b-d)+bar(3,0,r,'wf4',c.qty?fcU(c.qty):'0','To order',S.fc.round>1&&c.qty?'rounded to packs of '+S.fc.round:''),'How the order is worked out')
}
function fcStory(sec,p,c){
  const L=S.fc.lead,C=S.fc.cover,M=v=>fv(v,'money'),st=(n,t,cap,body)=>`<div class="fc-st"><div class="fc-sh"><span class="fc-sn">${n}</span><div><b>${t}</b><p class="muted">${cap}</p></div></div>${body}</div>`;
  const cp=p.capped||[],spk=cp.length?`Red bar${cp.length>1?'s are':' is'} one-off giant month${cp.length>1?'s':''} (${cp.map(x=>fcMon(x.m)+': '+fcU(x.a)).join(', ')}). They are counted at most as ${fcU(cp[0].to)}, so one huge order does not inflate the forecast.`:'Nothing unusual here, so every month counts as it is.';
  const s1=st(1,'What sold each month',`Units from confirmed sales orders. This is all the forecast learns from. ${spk}`,fcS1(sec,p));
  if(c.st==='dead')return `<div class="fc-story">${s1}</div><p class="muted" style="margin:6px 0 0">No sales in the last 6 months, so none are expected and there is nothing to order.${p.onHand>0?` ${fcU(p.onHand)} units are in stock${p.cost>0?' (about '+esc(M(p.onHand*p.cost))+' at cost)':''}.`:''}</p>`;
  const miss=p.wape!==null?` On average the guess was ${p.wape===0?'exact':'off by '+p.wape+'%'}${p.bias!==null&&Math.abs(p.bias)>=10?', and tended to be too '+(p.bias>0?'high':'low'):''}.`:'';
  const run=c.st==='nt'?'Odoo does not track the stock of this product, so it is counted as zero: check the real stock first.':c.pos<=0?'There is no free stock now.':!isFinite(c.cover)||c.cover>=400?'The stock lasts more than a year at this rate.':c.cover<L?`The stock runs out on day ${c.cover}, but an order takes ${L} days, so about ${L-c.cover} days with nothing to sell.`:`The stock lasts until day ${c.cover}. Order by ${esc(fcDay(c.orderBy))} to avoid a gap.`;
  return `<div class="fc-story">${s1}
  ${st(2,'Several rules guess this month','Each rule looks at the past differently. The better a rule did in the test (next picture), the more it counts in the mix.',fcS2(sec,p))}
  ${st(3,'Test: would the guess have been right?',`Each of the last months is pretended to be today. The rules guess it without seeing it, then we compare with what really sold.${miss}`,fcS3(sec,p))}
  ${st(4,'Forecast for the coming months',`Expected units for this month and the next six. The line on each bar is the usual miss in the test: that is what the safety margin covers.`,fcS4(sec,p))}
  ${st(5,`The shelf over the next ${L+C} days`,`Stock falls as units sell. If you order today, the order arrives on day ${L}, and the shelf should end at the safety margin. ${run}`,fcS5(sec,p,c))}
  ${st(6,'What to order',`Expected sales over ${L+C} days (${L} waiting for the order + ${C} it should cover), plus the safety margin, minus the stock you can count on (${p.tracked?fcU(p.onHand)+' on hand + '+fcU(p.incoming)+' coming − '+fcU(p.outgoing)+' sold, not delivered':'not tracked'}).${c.qty&&p.cost>0?' At cost: '+esc(M(c.value))+'.':''}`,fcS6(sec,p,c))}</div>`
}
function fcDetail(sec,p,c){
  const M=v=>fv(v,'money'),L=S.fc.lead,C=S.fc.cover,lv=FC_LV.find(x=>Math.abs(x[0]-S.fc.z)<.01)||FC_LV[1],mx=(p.mix||[]).map(m=>`${esc(sec.methods[m.k]||m.k)}${p.mix.length>1?' ('+m.w+'%)':''}`).join('; ');
  const calc=c.st==='dead'?`<p class="muted">No sales are expected, so there is nothing to order.${p.onHand>0?` ${fcU(p.onHand)} units are sitting in stock${p.cost>0?' (about '+esc(M(p.onHand*p.cost))+' at cost)':''}${p.last?', last sold on '+esc(fcDay(p.last)):''}.`:''}</p>`:
  `<table class="gr-pt fc-calc"><tbody>
  <tr><td>Expected sales in the next ${L+C} days <small class="muted">(${L} days waiting for the order + ${C} days it should cover)</small></td><td>${fcU(c.dem)}</td></tr>
  <tr><td>+ Safety margin <small class="muted">(${lv[1]} ${lv[2]}: based on how far the forecast missed in testing)</small></td><td>${fcU(c.safety)}</td></tr>
  <tr><td>− Stock you can count on <small class="muted">${p.tracked?`(${fcU(p.onHand)} on hand + ${fcU(p.incoming)} already coming − ${fcU(p.outgoing)} sold but not delivered yet)`:'(Odoo does not track stock for this product, so it is counted as zero)'}</small></td><td>${fcU(c.pos)}</td></tr>
  <tr class="tot"><td>= To order${S.fc.round>1&&c.qty?` <small class="muted">(rounded up to packs of ${S.fc.round})</small>`:''}</td><td>${c.qty?fcU(c.qty):'Nothing yet'}</td></tr></tbody></table>
  <p class="muted">${c.st==='nt'?'Check the real stock before ordering.':c.pos<=0?'There is no free stock now.':!isFinite(c.cover)||c.cover>=400?'The stock lasts more than a year at this rate.':`The stock lasts about ${c.cover===1?'1 day':c.cover+' days'}, until ${esc(fcDay(c.runOut))}. ${c.cover<L?`A new order takes ${L} days, so there will be about ${L-c.cover} days with nothing to sell even if you order today.`:`To avoid running out, place the order by <b>${esc(fcDay(c.orderBy))}</b>.`}`}${c.qty&&p.cost>0?` Order value at cost: ${esc(M(c.value))}.`:''}</p>`;
  const months=`<div class="gr-pw"><table class="gr-pt"><thead><tr><th>Month</th>${sec.fMonths.map((m,i)=>`<th>${fcMon(m)}${i===0?' (this month)':''}</th>`).join('')}</tr></thead><tbody><tr><td>Expected units</td>${p.f.map(v=>`<td>${fcU(v)}</td>`).join('')}</tr><tr><td>Sold so far</td><td>${fcU(p.cur)}</td>${p.f.slice(1).map(()=>'<td></td>').join('')}</tr></tbody></table></div>`;
  const spk=(p.capped||[]).length?`<p class="muted"><b>One-off big months were not counted as normal demand:</b> ${p.capped.map(c=>`${fcMon(c.m)} (${fcU(c.a)} units, counted as ${fcU(c.to)})`).join('; ')}. Otherwise a single huge order would push the forecast, and the order, far above what this product normally sells.</p>`:'';
  const test=p.tested?`<div class="gr-pw"><table class="gr-pt"><thead><tr><th>Test month</th>${p.bt.map(b=>`<th>${fcMon(b.m)}</th>`).join('')}</tr></thead><tbody><tr><td>Forecast (made without seeing that month)</td>${p.bt.map(b=>`<td>${fcU(b.f)}</td>`).join('')}</tr><tr><td>Really sold</td>${p.bt.map(b=>`<td>${fcU(b.a)}</td>`).join('')}</tr></tbody></table></div><p class="muted">${p.wape!==null?`Across these months the forecast was off by ${p.wape}% of sales on average${p.bias!==null&&Math.abs(p.bias)>=10?`, and tended to be too ${p.bias>0?'high':'low'}`:''}. `:''}${p.lumpy?'This product sells in bursts with empty months between, so a single month is hard to call: trust the average over several months, and the safety margin is wider. ':''}</p>`:`<p class="muted">${p.method==='none'?'No sales in the last '+sec.months.length+' months.':'This product has too little history to test ('+(p.n||'under 1')+' month'+(p.n===1?'':'s')+'), so the forecast is rough and the safety margin is wide.'}</p>`;
  return `<div class="fc-det">${fcStory(sec,p,c)}<details class="fc-nums"><summary>Show the same numbers as tables</summary>${spk}<div class="fc-dcols"><div><h4>How the order was worked out</h4>${calc}</div><div><h4>Sold each month, and the forecast</h4>${fcBars(p.hist,sec.months,p.f,sec.fMonths,p.cur,150,true)}</div></div><h4>Forecast by month</h4>${months}<h4>How it was forecast, and how it tested</h4>${mx?`<p class="muted">Method: ${mx}.</p>`:''}${test}</details></div>`;
}
function fcList(sec){
  const A=fcRows(sec),M=v=>fv(v,'money'),L=S.fc.lead;
  if(!A.length)return '<p class="muted">No product matches.</p>';
  const row=({p,c})=>{const open=S.fc.open===p.pid,st=FC_ST[c.st];
    const lasts=c.st==='dead'?'<b>–</b>':c.st==='nt'?'<b>?</b>':c.pos<=0?'<b class="bad">Out now</b>':!isFinite(c.cover)||c.cover>=400?'<b>1 year +</b>':`<b class="${c.cover<L?'bad':''}">${c.cover<1?'Under a day':c.cover===1?'1 day':c.cover+' days'}</b><small class="muted">until ${esc(fcDay(c.runOut))}</small>`;
    return `<div class="fc-row${open?' open':''}" data-act="fc-open" data-pid="${p.pid}" role="button" tabindex="0" aria-expanded="${open}">
    <div class="fc-name"><b dir="auto">${esc(p.name)}</b><small class="muted">${esc([p.code,p.cat].filter(Boolean).join(' · '))}</small><span class="pill ${st[1]}">${st[0]}</span></div>
    <div class="fc-c">${fcSpark(p)}<small class="muted">${p.trend===null?'':(p.trend>=0?'▲ ':'▼ ')+Math.min(999,Math.abs(p.trend))+'% vs 3 months before'}</small></div>
    <div class="fc-c"><b>${fcU(c.d30)}</b><small class="muted">last 30 days: ${fcU(p.l30)}</small></div>
    <div class="fc-c"><b>${p.tracked?fcU(p.onHand):'?'}</b><small class="muted">${p.tracked?(p.incoming>0?'+'+fcU(p.incoming)+' coming ':'')+(p.outgoing>0?'−'+fcU(p.outgoing)+' sold':'')||'on hand':'not tracked'}</small></div>
    <div class="fc-c">${lasts}</div>
    <div class="fc-c fc-q">${c.qty?`<b>${fcU(c.qty)}</b><small class="muted">${p.cost>0?esc(M(c.value)):'no cost in Odoo'}</small>`:'<b class="muted">–</b>'}</div></div>${open?fcDetail(sec,p,c):''}`};
  const shown=A.slice(0,S.fc.n);
  return `<p class="muted gr-dcount">${A.length} product${A.length===1?'':'s'}. Click a product to see how its number was worked out.</p><div class="fc-head"><span>Product</span><span>Last 12 months + forecast</span><span>Expected, next 30 days</span><span>In stock</span><span>Stock lasts</span><span>To order</span></div>${shown.map(row).join('')}${A.length>shown.length?`<button type="button" class="btn sm" data-act="fc-more" style="margin-top:10px">Show ${Math.min(25,A.length-shown.length)} more (${A.length-shown.length} left)</button>`:''}`;
}
function fcAbout(sec){
  const a=sec.accuracy,n=sec.months.length;
  return `<section class="panel"><div class="sechead"><div><h2>How this forecast is made, and how far to trust it</h2></div></div><div class="fc-about">
  <div><b>What it reads</b><p class="muted">Every confirmed sales order in Odoo for the last ${n} months, added up per product per month, plus today's stock: what is on hand, what is already on its way in, and what is sold but not delivered yet.</p>
  <b>How it forecasts</b><p class="muted">Eight methods compete for every product: simple and weighted averages, smoothed levels, a trend that fades out${sec.seasonal?', and a season adjustment taken from the same months last year':''}. Each one is tested by forecasting past months without seeing them. The three that tested best are mixed, and the better one counts more. Products that sell in bursts only use slow averages.</p>
  <b>How the order is sized</b><p class="muted">Expected sales while you wait for the order and for the days it should cover, plus a safety margin sized from how far the forecast missed in testing, minus the stock you can count on.</p></div>
  <div><b>How it tested on your real sales</b>${a.months.length?`<div class="gr-pw"><table class="gr-pt"><thead><tr><th>Month</th>${a.months.map(m=>`<th>${fcMon(m.m)}</th>`).join('')}</tr></thead><tbody><tr><td>Forecast</td>${a.months.map(m=>`<td>${esc(kfmt(m.f))}</td>`).join('')}</tr><tr><td>Really sold</td>${a.months.map(m=>`<td>${esc(kfmt(m.a))}</td>`).join('')}</tr></tbody></table></div><p class="muted">All products together, the forecast was off by <b>${a.total}%</b> a month on average. Product by product it was off by <b>${a.items}%</b>: one product in one month is always harder to call than the total, and that is what the safety margin is for. The best methods were picked on these same months, so expect the miss on future months to be a little larger. ${a.tested} products had enough history to test.</p>`:'<p class="muted">There is not enough history yet to test it.</p>'}
  <b>What it cannot know</b><p class="muted">Offers, price changes, new distributors or a launch you are planning: raise the order yourself for those. Months when a product was out of stock look like low demand, so a product that often runs out is probably under-forecast. Check the days-until-arrival setting against your real supplier or production time.</p></div></div></section>`;
}
function forecastPage(sec){
  if(sec.error)return `<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">The order forecast could not be built</b><p class="body-text">${esc(sec.error)}</p></div>`;
  if(!sec.items||!sec.items.length)return empty('No finished products with sales','Odoo returned no confirmed sales of finished products in the last 12 months.');
  const notes=(sec.notes||[]).length?`<div class="panel"><p class="muted" style="margin:0">${sec.notes.map(esc).join(' ')}</p></div>`:'';
  return `<div class="gr fc"><section class="gr-hero" id="fc-hero">${fcHero(sec)}</section>${notes}
  <section class="panel"><div class="sechead"><div><h2>Your ordering rules</h2><p class="muted" style="font-size:.85rem">Change these and every number on the page recalculates. They are remembered on this device.</p></div></div><div id="fc-set">${fcSet()}</div></section>
  <section class="panel"><div class="sechead"><div><h2>All finished products together</h2><p class="muted" style="font-size:.85rem">Units sold each month (dark) and what is expected next (light). In the current month, the dark part is what is sold so far.</p></div></div>${fcBars(sec.histTot,sec.months,sec.fTot,sec.fMonths,sec.curTot)}</section>
  <section class="panel"><div class="sechead"><div><h2>What to order, product by product</h2></div></div><div id="fc-lctl">${fcListCtl(sec)}</div><div id="fc-list">${fcList(sec)}</div></section>
  ${fcAbout(sec)}</div>`;
}
function fcRefresh(what){const sec=fcSec();if(!sec)return;const put=(id,h)=>{const e=document.getElementById(id);if(e)e.innerHTML=h};put('fc-list',fcList(sec));if(what!=='list')put('fc-hero',fcHero(sec));if(what==='all'){put('fc-set',fcSet());put('fc-lctl',fcListCtl(sec))}if(what==='ctl')put('fc-lctl',fcListCtl(sec))}
function fcCsv(){
  const sec=fcSec();if(!sec)return;const A=fcAll(sec).filter(x=>x.c.qty>0).sort((a,b)=>b.c.value-a.c.value),q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const rows=[['Code','Product','Category','Status','To order (units)','Unit cost','Order value','On hand','Coming','Sold not delivered','Expected next 30 days','Stock lasts (days)','Order by'],...A.map(({p,c})=>[p.code,p.name,p.cat,FC_ST[c.st][0],c.qty,p.cost||'',Math.round(c.value)||'',p.onHand,p.incoming,p.outgoing,Math.round(c.d30),isFinite(c.cover)&&c.cover<400?c.cover:'',c.orderBy||''])];
  const blob=new Blob(['﻿'+rows.map(r=>r.map(q).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),u=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=u;a.download=`order-list-${sec.asOf}-lead${S.fc.lead}-cover${S.fc.cover}.csv`;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
document.addEventListener('input',e=>{const t=e.target,k=t&&t.dataset&&t.dataset.fc;if(!k)return;
  if(k==='q'){S.fc.q=t.value;S.fc.n=25;fcRefresh('list');return}
  if(k==='cat'){S.fc.cat=t.value;S.fc.n=25;fcRefresh('list');return}
  const v=Math.round(Number(t.value));if(!(v>=1))return;S.fc[k]=Math.min(k==='round'?10000:365,v);fcSave();fcRefresh('hero')});
function growthPage(sec){
  if(sec.error)return `<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">The Growth radar could not be built</b><p class="body-text">${esc(sec.error)}</p></div>`;
  const M=v=>fv(v,'money'),sum=a=>a.reduce((t,x)=>t+x.value,0),rep=S.od.grep&&sec.reps.some(r=>r.name===S.od.grep)?S.od.grep:'';
  const D=grData(sec,rep),tasks=grTasks(D);
  const tot={uninv:sum(D.uninv),reorder:sum(D.late),sleep:sum(D.sleep),white:sum(D.white),dropped:sum(D.dropped),shrink:sum(D.shrink)},all=Object.values(tot).reduce((a,b)=>a+b,0);
  const dot=k=>`<i class="gr-dot" style="background:${GR_T[k][1]}"></i>`;
  const head=(id,k,title,sub)=>`<div class="gr-h" id="gr-${id}">${k?dot(k):''}<div><h3>${esc(title)}</h3><p class="muted">${sub}</p></div></div>`;
  /* hero */
  const segs=Object.entries(tot).filter(([,v])=>v>0);
  const hero=`<section class="gr-hero"><span class="eyebrow">Growth radar · last 12 months up to ${esc(sec.asOf)}${rep?' · '+esc(rep):''}</span>
    <div class="gr-big">${esc(M(all))}</div><p class="gr-sub">of extra sales within reach, found in ${fmtNum(sec.counts.orders)} orders from ${fmtNum(sec.counts.distributors)} distributors. Click a colour to see where it is.</p>
    ${all>0?`<div class="gr-stack">${segs.map(([k,v])=>`<button type="button" data-act="gr-jump" data-k="${k}" style="flex:${Math.max(v/all,.03)};background:${GR_T[k][1]}" title="${esc(GR_T[k][0])}: ${esc(M(v))}"><span>${Math.round(v/all*100)}%</span></button>`).join('')}</div>
    <div class="gr-legend">${segs.map(([k,v])=>`<button type="button" data-act="gr-jump" data-k="${k}">${dot(k)}<span>${esc(GR_T[k][0])}</span><b>${esc(M(v))}</b></button>`).join('')}</div>`:'<p class="gr-sub">Nothing found for this selection.</p>'}</section>`;
  const chips=`<div class="gr-reps"><span class="muted">Show:</span><button type="button" class="qchip${rep?'':' on'}" data-act="gr-rep" data-rep="">Everyone</button>${sec.reps.map(r=>`<button type="button" class="qchip${rep===r.name?' on':''}" data-act="gr-rep" data-rep="${esc(r.name)}">${esc(r.name)}</button>`).join('')}</div>`;
  /* discoveries */
  const disc=[];
  if(D.uninv.length)disc.push([GR_T.uninv[1],M(tot.uninv),`is confirmed in ${D.uninv.length} order${D.uninv.length===1?'':'s'} but not invoiced yet. Targets count invoiced sales only, so this is the fastest win.`]);
  if(D.late.length)disc.push([GR_T.reorder[1],String(D.late.length),`distributor${D.late.length===1?' is':'s are'} late to reorder. Their normal orders add up to ${M(tot.reorder)}.`]);
  if(D.white.length){const m=new Map();D.white.forEach(x=>m.set(x.prod,(m.get(x.prod)||0)+1));const [pn,k]=[...m.entries()].sort((a,b)=>b[1]-a[1])[0],pp=sec.white.products.find(x=>x.name===pn);disc.push([GR_T.white[1],(pp?pp.pen:0)+'%',`of active distributors buy ${grShort(pn)}, but ${k} ${k===1?'has':'have'} never bought it.`])}
  if(D.sleep.length)disc.push([GR_T.sleep[1],String(D.sleep.length),`distributor${D.sleep.length===1?' has':'s have'} not ordered for four months or more, after buying regularly.`]);
  if(D.dropped.length)disc.push([GR_T.dropped[1],String(D.dropped.length),`time${D.dropped.length===1?'':'s'} a distributor quietly stopped buying a product they used to reorder, while still ordering other things.`]);
  if(D.shrink.length)disc.push([GR_T.shrink[1],String(D.shrink.length),`distributor${D.shrink.length===1?' is':'s are'} buying at least 30% less than in the 90 days before: ${M(tot.shrink)} less.`]);
  const tm=sec.timing;if(tm&&tm.total>0)disc.push(['var(--accent)',tm.monthEndShare>=35?tm.monthEndShare+'%':tm.bestDay,tm.monthEndShare>=35?`of sales arrive in the last 7 days of the month. Earlier orders would smooth production and cash.`:`is the strongest day for orders (${tm.bestShare}% of sales).${tm.quietDay?' '+tm.quietDay+' is the quietest working day: a good day for visits.':''}`]);
  const frag=(sec.cities||[]).find(c=>c.dists<=1&&c.sales>0&&c.name!=='No city set');if(frag)disc.push(['var(--accent)',frag.name,`depends on a single active distributor (${frag.top||'none active'}). A second distributor there would protect and grow it.`]);
  const discHtml=disc.length?`<div class="gr-disc">${disc.slice(0,8).map(d=>`<div class="gr-card" style="--gc:${d[0]}"><b>${esc(d[1])}</b><p>${esc(d[2])}</p></div>`).join('')}</div>`:'';
  /* task board */
  const byRep=new Map();tasks.forEach(t=>{if(!byRep.has(t.rep))byRep.set(t.rep,[]);byRep.get(t.rep).push(t)});
  const cap=rep?20:6,board=[...byRep.entries()].map(([r,ts])=>[r,ts,sum(ts.filter(t=>!t.cash))]).sort((a,b)=>b[2]-a[2]).map(([r,ts,v])=>`<div class="gr-rep"><div class="gr-rep-h"><div><b>${esc(r)}</b><span class="muted">${ts.length} task${ts.length===1?'':'s'} · ${esc(M(v))} within reach</span></div>${isAdmin()?`<button class="btn sm primary" data-act="gr-send" data-rep="${esc(r)}">Send as instruction</button>`:''}</div>
    <ol>${ts.slice(0,cap).map(t=>`<li>${dot(t.type)}<details class="gr-t"><summary><b>${esc(t.title)}</b><p>${esc(t.why)}</p><span class="gr-more">Show the details</span>${(S.grNotes||{})[t.key]?'<span class="gr-flag">Has a meeting note</span>':''}</summary>${grProofHtml(t.proof)}</details>${grNoteBox(t)}<div class="gr-side"><span class="gr-val">${esc(M(t.value))}</span>${isAdmin()?`<button class="btn sm" data-act="gr-send1" data-i="${t.id}">Send as instruction</button>`:''}</div></li>`).join('')}</ol>${ts.length>cap?`<button type="button" class="btn sm" data-act="gr-rep" data-rep="${esc(r)}">See all ${ts.length} tasks for ${esc(r)}</button>`:''}</div>`).join('');
  const boardHtml=`<section class="panel">${head('tasks','', 'Tasks for the salespeople','The biggest opportunities first, written so they can be sent as they are.')}${board?`<div class="gr-board">${board}</div>`:'<p class="muted">No tasks for this selection.</p>'}</section>`;
  /* reorder clock */
  const clock=[...D.late,...D.due].sort((a,b)=>(b.status==='late')-(a.status==='late')||b.value-a.value).slice(0,14).map(x=>{const sc=Math.max(x.since,x.gap)*1.12,late=x.status==='late';
    return `<div class="gr-row"><div class="gr-name"><b>${esc(x.cust)}</b><span class="muted">${esc(x.rep)}</span></div><div class="gr-track" title="Usually every ${x.gap} days; last order ${x.since} days ago"><i class="${late?'late':'due'}" style="width:${Math.min(100,x.since/sc*100).toFixed(1)}%"></i><u style="left:${(x.gap/sc*100).toFixed(1)}%"></u></div><div class="gr-num"><b>${x.since} days</b><span class="muted">usually ${x.gap}</span></div><span class="gr-val">${esc(M(x.value))}</span></div>`}).join('');
  const sleepHtml=D.sleep.length?`<h4 class="gr-h4" id="gr-sleep">${dot('sleep')}Gone quiet for four months or more</h4><div class="gr-chips">${D.sleep.slice(0,18).map(x=>`<div><b>${esc(x.cust)}</b><span class="muted">${x.since} days quiet · ${x.orders} orders before · ${esc(M(x.value))} an order · ${esc(x.rep)}</span></div>`).join('')}</div>`:'';
  const clockHtml=`<section class="panel">${head('reorder','reorder','The reorder clock','Every distributor has a rhythm. The bar is the days since their last order; the line is their usual gap. Past the line means late.')}${clock?`<div class="gr-legend2"><span><i class="gr-sw late"></i>Late</span><span><i class="gr-sw due"></i>Due now</span><span><u class="gr-sw-line"></u>Usual gap</span></div><div class="gr-rows">${clock}</div>`:'<p class="muted">Nobody is late or due right now.</p>'}${sleepHtml}</section>`;
  /* white-space map */
  const W=sec.white||{products:[],rows:[]},rowsW=W.rows.filter(r=>!rep||r.rep===rep);
  const cell=c=>c===0?'<td><i class="gr-c never" title="Never bought">+</i></td>':c===1?'<td><i class="gr-c drop" title="Bought before, not in the last 6 months"></i></td>':`<td><i class="gr-c buy" style="opacity:${[.3,.5,.75,1][c-2]}" title="Buying"></i></td>`;
  const mapHtml=`<section class="panel">${head('white','white','The product gap map','Rows are your biggest active distributors, columns are the products most distributors buy. Every “+” is a best-seller that distributor has never bought.')}${W.products.length&&rowsW.length?`<div class="gr-legend2"><span><i class="gr-c buy"></i>Buying (darker = more)</span><span><i class="gr-c drop"></i>Stopped</span><span><i class="gr-c never">+</i>Never bought: offer it</span></div><div class="tablewrap gr-mapwrap"><table class="gr-map"><thead><tr><th></th>${W.products.map(p=>`<th title="${esc(p.name)}"><span>${esc(grShort(p.name))}</span><em>${p.pen}% buy it</em></th>`).join('')}</tr></thead><tbody>${rowsW.map(r=>`<tr><th title="${esc(r.rep)}">${esc(r.cust)}</th>${r.cells.map(cell).join('')}</tr>`).join('')}</tbody></table></div>`:'<p class="muted">Not enough active distributors or shared products to draw the map.</p>'}</section>`;
  /* dropped products */
  const dropHtml=`<section class="panel">${head('dropped','dropped','Products they quietly stopped buying','The distributor still orders, but a product they used to reorder has not appeared for four months.')}${D.dropped.length?`<div id="gr-drop-ctl">${grDropCtl()}</div><div id="gr-drop-list">${grDropList()}</div>`:'<p class="muted">Nothing found.</p>'}</section>`;
  /* shrinking */
  const smax=Math.max(1,...D.shrink.map(x=>x.prior));
  const shrinkHtml=`<section class="panel">${head('shrink','shrink','Buying less than before','Last 90 days against the 90 days before, for distributors who are still ordering.')}${D.shrink.length?`<div class="gr-rows">${D.shrink.slice(0,12).map(x=>`<div class="gr-row"><div class="gr-name"><b>${esc(x.cust)}</b><span class="muted">${esc(x.rep)}</span></div><div class="gr-two"><i class="was" style="width:${(x.prior/smax*100).toFixed(1)}%" title="90 days before: ${esc(M(x.prior))}"></i><i class="now" style="width:${(x.last90/smax*100).toFixed(1)}%" title="Last 90 days: ${esc(M(x.last90))}"></i></div><div class="gr-num"><b class="bad">▼ ${x.drop}%</b><span class="muted">${esc(kfmt(x.prior))} → ${esc(kfmt(x.last90))}</span></div><span class="gr-val">${esc(M(x.value))}</span></div>`).join('')}</div>`:'<p class="muted">Nobody is clearly buying less.</p>'}</section>`;
  /* ordered, not invoiced */
  const ur=new Map();D.uninv.forEach(x=>ur.set(x.rep,(ur.get(x.rep)||0)+x.value));const urs=[...ur.entries()].sort((a,b)=>b[1]-a[1]),umax=Math.max(1,...urs.map(x=>x[1]));
  const uninvHtml=`<section class="panel">${head('uninv','uninv','Ordered, but not invoiced yet','Confirmed orders (before tax) that are still waiting for an invoice. Until they are invoiced they do not count towards the target.')}${D.uninv.length?`${urs.length>1?`<div class="gr-rows">${urs.slice(0,10).map(([r,v])=>`<div class="gr-row"><div class="gr-name"><b>${esc(r)}</b></div><div class="gr-two"><i class="now" style="width:${(v/umax*100).toFixed(1)}%;background:${GR_T.uninv[1]}"></i></div><span class="gr-val">${esc(M(v))}</span></div>`).join('')}</div>`:''}${grProofHtml({head:['Order','Distributor','Salesperson','Order date','Days waiting','Not invoiced (before tax)'],rows:D.uninv.slice(0,20).map(x=>[grLink('sale.order',x.oid,x.order),x.cust,x.rep,x.date,x.age,fv(x.value,'money')]),note:''})}${sec.uninvExact?'':'<p class="muted" style="font-size:.8rem">Your Odoo does not give the exact amount still to invoice, so the whole order is shown for orders marked “to invoice”.</p>'}`:'<p class="muted">Every order has been invoiced.</p>'}</section>`;
  /* timing */
  const tmHtml=grTimingHtml(sec,head('timing','','Which days and weeks bring the orders','How much was ordered (before tax) on each weekday, split by the week of the month it fell in. Darker means more sales.'));
  /* cities */
  const cityHtml=grCitiesHtml(sec,head('cities','','Where the sales are','Sales by city over the last 12 months, and whether each city is growing or shrinking (last 90 days against the 90 before).'));
  /* cash */
  const cashHtml=sec.unpaid===null?'':`<section class="panel">${head('cash','cash','Money already earned but not collected','Invoices past their due date. This is cash, not new sales, so it is not in the total at the top.')}${D.unpaid.length?`<p class="body-text" style="margin:0"><b>${esc(M(sum(D.unpaid)))}</b> overdue in ${D.unpaid.length} invoice${D.unpaid.length===1?'':'s'}.</p>${grProofHtml({head:['Invoice','Distributor','Salesperson','Due date','Days late','Still owed'],rows:D.unpaid.slice(0,20).map(x=>[grLink('account.move',x.id,x.name),x.cust,x.rep,x.due,x.late,fv(x.value,'money')]),note:''})}`:'<p class="muted">No overdue invoices.</p>'}</section>`;
  const foot=`<p class="muted" style="font-size:.8rem">How the money is estimated: late and quiet distributors count one normal order (the middle value of their last six). A best-seller never bought counts what a typical buyer spends on it in six months, scaled to the distributor's size. A stopped product counts what they used to spend on it in four months. Buying less counts the fall between the two 90-day periods. Not invoiced is the exact order amount before tax. These are estimates to rank the work, not a forecast. Read live from Odoo and kept for 10 minutes.${(sec.notes||[]).length?' '+sec.notes.map(esc).join(' '):''}</p>`;
  return `<div class="gr">${hero}${chips}${discHtml}${boardHtml}${uninvHtml}${clockHtml}${mapHtml}${dropHtml}${shrinkHtml}${tmHtml}${cityHtml}${cashHtml}${foot}</div>`;
}
/* Quick ranges for the salesperson analysis page: one click instead of picking dates. */
function quickRanges(){
  const t=todayStr(),Y=+t.slice(0,4),M=+t.slice(5,7),first=n=>{const d=new Date(Y,M-1-n,1);return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-01'};
  const lm=new Date(Y,M-2,1),lmY=lm.getFullYear(),lmM=lm.getMonth()+1;
  return [['this','This month','month',first(0),t],['last','Last month','month',lmY+'-'+pad2(lmM)+'-01',lmY+'-'+pad2(lmM)+'-'+pad2(lastDay(lmY,lmM))],
    ['3','Last 3 months','custom',first(2),t],['6','Last 6 months','custom',first(5),t],['ytd','Year to date','custom',Y+'-01-01',t],['12','Last 12 months','custom',first(11),t]];
}
function quickBar(){
  const P=S.per;
  return `<div class="sp-quick"><span class="muted">Quick ranges:</span>${quickRanges().map(r=>`<button type="button" class="qchip${P.from===r[3]&&P.to===r[4]?' on':''}" data-act="per-quick" data-k="${r[0]}">${esc(r[1])}</button>`).join('')}</div>`;
}
/* ---------- One salesperson: full analysis page (opened from the Salespeople tab) ---------- */
const kfmt=v=>{v=Number(v)||0;return v>=1e6?(v/1e6).toFixed(1).replace(/\.0$/,'')+'M':v>=1e3?Math.round(v/1e3)+'k':String(Math.round(v))};
function repPage(sec,p){
  const c=p.cur,pv=p.prev||{sales:0,orders:0},rank=sec.people.findIndex(x=>x.name===p.name)+1,t=p.monthlyTarget||0,hit=t>0&&(p.targetPct||0)>=100;
  const plain=(cols,rows,empty)=>anTable({columns:cols,rows:(rows||[]).map(r=>r.breakdown?{...r,only:true}:r),empty});
  const col=(key,label,fmt)=>({key,label,fmt});
  const dl=(a,b)=>b>0?Math.round((a-b)/b*100):null;
  const gS=dl(c.sales,pv.sales),gO=dl(c.orders,pv.orders);
  const delta=g=>g===null?['No earlier period to compare','mute']:[`${g>=0?'▲':'▼'} ${Math.abs(g)}% vs earlier period`,g>=0?'ok':'bad'];
  const unpaid=(p.invoices||[]).filter(i=>['not paid','partial','partly paid'].includes(String(i.status||'').toLowerCase()));
  const unpaidSum=unpaid.reduce((a,i)=>a+(Number(i.amount)||0),0);
  const avg=c.orders?c.sales/c.orders:null,topC=(p.customers||[])[0],topShare=topC&&c.sales>0?Math.round(topC.sales/c.sales*100):0;
  const kpi=(l,v,n,k)=>`<div class="sp-kpi"><span>${esc(l)}</span><b>${esc(v)}</b><em class="${k||'mute'}">${esc(n)}</em></div>`;
  const [sN,sK]=delta(gS),[oN,oK]=delta(gO);
  const gI=dl(c.invoiced,pv.invoiced),[iN,iK]=delta(gI);
  const kpis=[kpi('Sales (ordered, before tax)',fv(c.sales,'money'),sN,sK),
    kpi('Invoiced (before tax)',fv(c.invoiced,'money'),iN,iK),
    t?kpi('Target achieved (on invoiced)',Math.round(p.targetPct||0)+'%',hit?`${fv(c.invoiced-p.periodTarget,'money')} above target`:`${fv(p.targetLeft,'money')} still to invoice`,hit?'ok':'warn'):kpi('Target achieved','No target','Set a monthly target below','mute'),
    kpi('Orders',fmtNum(c.orders),oN,oK),kpi('Distributors',fmtNum(p.distributors),`${fmtNum(p.productsCount)} products sold`,'mute'),
    kpi('Average order (before tax)',avg===null?'–':fv(avg,'money'),`${fmtNum(c.units)} units in total`,'mute')].join('');
  const words=`<b>${esc(p.name)}</b> sold <b>${esc(fv(c.sales,'money'))}</b> in orders before tax${pv.sales>0?` (${Math.abs(gS)}% ${gS>=0?'more':'less'} than the earlier period)`:''} and invoiced <b>${esc(fv(c.invoiced,'money'))}</b> before tax${pv.invoiced>0?` (${Math.abs(gI)}% ${gI>=0?'more':'less'} than the earlier period)`:''}.`
    +(t?` The target for these dates is ${esc(fv(p.periodTarget,'money'))} (before VAT) and it is measured on what was invoiced: ${hit?`it has been reached, by ${esc(fv(c.invoiced-p.periodTarget,'money'))}`:`${esc(fv(p.targetLeft,'money'))} is still to be invoiced`}.`:'')
    +(unpaid.length?` ${unpaid.length} invoice${unpaid.length===1?'':'s'} worth <b>${esc(fv(unpaidSum,'money'))}</b> ${unpaid.length===1?'has':'have'} not been paid yet, so collecting that money is the quickest way to improve the result.`:'')
    +(topShare>=30?` ${esc(topC.name)} makes up ${topShare}% of the sales, which is a lot to depend on one distributor.`:'');
  const months=p.months||[],mx=Math.max(1,t,...months.map(m=>m.invoiced)),H=200;
  const bars=months.map(m=>`<div class="sp-col"><span class="sp-v">${esc(kfmt(m.invoiced))}</span><i class="${!t||m.invoiced>=t?'hit':'low'}" style="height:${Math.max(2,Math.round(Math.max(0,m.invoiced)/mx*H))}px"></i></div>`).join('');
  const labels=months.map(m=>`<span>${esc(String(m.label).slice(0,3))}</span>`).join('');
  const acts=[];
  if(unpaid.length)acts.push(['bad',fv(unpaidSum,'money'),`Collect ${unpaid.length} unpaid invoice${unpaid.length===1?'':'s'}`,`Not paid yet: ${[...new Set(unpaid.map(i=>i.customer))].slice(0,3).map(esc).join(', ')}. Call them this week.`]);
  if(t&&!hit)acts.push(['warn',fv(p.targetLeft,'money'),'Reach the target',`${esc(p.name)} has invoiced ${Math.round(p.targetPct||0)}% of the target for these dates. The rest still has to be invoiced.`]);
  if(t&&hit)acts.push(['ok','On target','Target reached','Keep the pace and look at what worked.']);
  if(gS!==null&&gS<=-10)acts.push(['warn',gS+'%','Sales are down','Find out which distributors ordered less than before and ask what changed.']);
  if(gS!==null&&gS>=10)acts.push(['ok','+'+gS+'%','Sales are up','Find out what is working and share it with the team.']);
  if(topShare>=30)acts.push(['warn',topShare+'%','One distributor is most of the sales',`${esc(topC.name)}. Grow the others so one late order does not hurt.`]);
  if(!t&&isAdmin())acts.push(['info','Idea','Set a monthly target','Use the box below, then this page shows progress against it.']);
  const actHtml=(acts.slice(0,4).map(a=>`<div class="sp-act"><div><b>${a[2]}</b><span class="pill ${a[0]==='bad'?'late':a[0]==='ok'?'done':'new'}">${esc(a[1])}</span></div><p>${a[3]}</p></div>`).join(''))||'<p class="muted">Nothing needs attention for these dates.</p>';
  const pmax=Math.max(1,...(p.products||[]).map(x=>x.units));
  const prods=(p.products||[]).slice(0,8).map(x=>`<div class="sp-pr"><div><span>${esc(x.name)}</span><span class="muted">${fmtNum(x.units)} units · ${fmtNum(x.distributors)} distributors</span></div><div class="sp-meter"><i style="width:${Math.round(x.units/pmax*100)}%"></i></div></div>`).join('')||'<p class="muted">No sales in this period.</p>';
  const cities=(p.cities||[]).map(x=>`<div class="sp-city"><b>${esc(x.name)}</b><span class="muted">${fmtNum(x.distributors)} distributor${x.distributors===1?'':'s'} · ${esc(fv(x.sales,'money'))}</span></div>`).join('')||'<p class="muted">No sales in this period.</p>';
  const send=isAdmin()?`<button class="btn sm" data-act="rep-send" data-rep="${esc(p.name)}">Send as instruction</button>`:'';
  return `<div class="sp">
    <button class="btn sm" data-act="rep-close">← All salespeople</button>
    <div class="sp-head"><div class="sp-who"><span class="sp-av" aria-hidden="true">${esc(String(p.name).trim().charAt(0).toUpperCase())}</span><div><h2>${esc(p.name)}</h2><p class="muted">${rank?`Number ${rank} of ${sec.people.length} salespeople by sales · `:''}${fmtNum(p.distributors)} distributors · ${fmtNum(c.orders)} orders</p></div></div>${send}</div>
    <div class="sp-kpis">${kpis}</div><p class="muted" style="font-size:.82rem;margin:-6px 2px 0">All amounts are before VAT. <b>Sales</b> are confirmed orders; <b>Invoiced</b> is posted invoices minus credit notes. The target and its percentage are measured on <b>Invoiced</b>.</p>
    <div class="sp-words"><span class="eyebrow">In plain words</span><p>${words}</p></div>
    <div class="sp-two"><div class="panel"><h3>Invoiced by month${t?' vs target':''} (before tax)</h3><div class="sp-plot" style="height:${H+20}px">${t?`<div class="sp-tl" style="bottom:${Math.round(t/mx*H)}px" title="Target ${esc(fv(t,'money'))}"></div>`:''}<div class="sp-bars">${bars}</div></div><div class="sp-labels">${labels}</div><p class="muted" style="font-size:.8rem;margin:0">${t?`Bars show invoiced amounts before VAT. The dashed line is the monthly target of ${esc(fv(t,'money'))}, also before VAT; bars in the strong colour reached it.`:'No target is set for this person.'} Figures are shortened (k = thousand).</p>${targetBox(p)}</div>
    <div class="panel"><h3>What to do next</h3>${actHtml}</div></div>
    <div class="sp-two"><div class="panel"><h3>Products sold</h3><p class="muted" style="font-size:.85rem;margin:0">Ranked by units, with how many distributors bought each</p>${prods}</div><div class="panel"><h3>Cities covered</h3><div class="sp-cities">${cities}</div></div></div>
    <div class="panel"><h3>Distributors (${fmtNum(p.distributors)})</h3><p class="muted" style="font-size:.85rem;margin:0">Click a row to see its invoices and units per product</p>${plain([col('name','Distributor','str'),col('city','City','str'),col('orders','Orders','int'),col('units','Units','int'),col('sales','Sales (before tax)','money'),col('invoices','Invoices','int'),col('invoiced','Invoiced (before tax)','money')],p.customers,'No sales in this period.')}</div>
    <div class="sp-two"><div class="panel"><h3>Invoices and payment</h3>${plain([col('name','Invoice','str'),col('customer','Distributor','str'),col('date','Date','str'),col('amount','Amount (before tax)','money'),col('status','Payment','str')],p.invoices,'No invoices in this period.')}</div>
    <div class="panel"><h3>Latest orders</h3>${plain([col('name','Order','str'),col('date','Date','str'),col('customer','Distributor','str'),col('amount','Amount (before tax)','money')],p.orders,'No orders in this period.')}</div></div>
    <div class="panel"><h3>Sales month by month</h3>${plain([col('label','Month','str'),col('sales','Sales (before tax)','money'),col('orders','Orders','int'),col('units','Units','int'),col('invoiced','Invoiced (before tax)','money'),...(t?[col('target','Monthly target (before VAT)','money'),col('targetPct','Achieved (on invoiced)','pct')]:[])],months.slice().reverse(),'No sales.')}</div>
  </div>`;
}
function anReps(sec){
  if(!sec.people.length)return `<p class="muted">${esc(sec.empty)}</p>`;
  if(S.od.rep){const one=sec.people.find(x=>x.name===S.od.rep);if(one)return repPage(sec,one)}
  const plain=(cols,rows,empty)=>anTable({columns:cols,rows:rows.map(r=>r.breakdown?{...r,only:true}:r),empty});
  const col=(key,label,fmt)=>({key,label,fmt}),hasT=sec.people.some(x=>x.monthlyTarget>0);
  const team=plain([col('name','Salesperson','str'),col('sales','Sales (before tax)','money'),col('orders','Orders','int'),col('units','Units','int'),col('distributors','Distributors','int'),col('invoices','Invoices','int'),col('invoiced','Invoiced (before tax)','money'),...(hasT?[col('monthlyTarget','Monthly target (before VAT)','money'),col('targetPct','Achieved (on invoiced)','pct')]:[])],
    sec.people.map(x=>({name:x.name,sales:x.cur.sales,orders:x.cur.orders,units:x.cur.units,distributors:x.distributors,invoices:x.cur.invoices,invoiced:x.cur.invoiced,monthlyTarget:x.monthlyTarget||null,targetPct:x.targetPct,breakdown:x.breakdown})));
  const one=(p,n)=>{
    const c=p.cur,stat=(l,v,k)=>`<button type="button" class="rs" data-act="rep-stat" data-k="${k}" aria-expanded="false"><em>${esc(l)}</em><b>${esc(v)}</b></button>`;
    return `<details class="repbox"${n===0?' open':''}><summary><b>${esc(p.name)}</b><span class="muted">${esc(fv(c.sales,'money'))} · ${fmtNum(c.orders)} orders · ${fmtNum(c.units)} units${p.targetPct!==null&&p.targetPct!==undefined?` · <b>${Math.round(p.targetPct)}% achieved</b>`:''}</span></summary>
    <div class="repin"><button type="button" class="btn sm primary" data-act="rep-open" data-rep="${esc(p.name)}">Open full analysis →</button>${targetBox(p)}<div class="repsum">${stat('Sales',fv(c.sales,'money'),'months')}${stat('Orders',fmtNum(c.orders),'orders')}${stat('Units',fmtNum(c.units),'units')}${stat('Distributors',fmtNum(p.distributors),'dist')}${stat('Invoices',fmtNum(c.invoices),'invoices')}${stat('Invoiced',fv(c.invoiced,'money'),'invoices')}</div>
    <div class="repdet" data-k="orders" hidden><h3 class="sub">Orders (${fmtNum(c.orders)})</h3>${plain([col('name','Order','str'),col('date','Date','str'),col('customer','Distributor','str'),col('city','City','str'),col('amount','Amount','money')],p.orders||[],'No orders in this period.')}</div>
    <div class="repdet" data-k="units" hidden><h3 class="sub">Units per product (${fmtNum(c.units)})</h3>${plain([col('name','Product','str'),col('units','Units','int'),col('distributors','Distributors','int'),col('orders','Orders','int'),col('sales','Sales','money')],p.products,'No sales in this period.')}</div>
    <div class="repdet" data-k="dist" hidden><h3 class="sub">Distributors (${fmtNum(p.distributors)})</h3>${plain([col('name','Distributor','str'),col('city','City','str'),col('orders','Orders','int'),col('units','Units','int'),col('sales','Sales','money'),col('invoices','Invoices','int'),col('invoiced','Invoiced','money')],p.customers,'No sales in this period.')}</div>
    <div class="repdet" data-k="invoices" hidden><h3 class="sub">Invoices (${fmtNum(c.invoices)}) · ${esc(fv(c.invoiced,'money'))}</h3>${plain([col('name','Invoice','str'),col('customer','Distributor','str'),col('date','Date','str'),col('amount','Amount','money'),col('status','Payment','str')],p.invoices,'No invoices in this period.')}</div>
    <div class="repdet" data-k="months" hidden><h3 class="sub">Sales month by month</h3>${plain([col('label','Month','str'),col('sales','Sales','money'),col('orders','Orders','int'),col('units','Units','int'),col('invoiced','Invoiced','money'),...(p.monthlyTarget?[col('target','Monthly target (before VAT)','money'),col('targetPct','Achieved (on invoiced)','pct')]:[])],p.months.slice().reverse(),'No sales.')}</div>
    <h3 class="sub">Products</h3>${plain([col('name','Product','str'),col('units','Units','int'),col('distributors','Distributors','int'),col('orders','Orders','int'),col('sales','Sales','money')],p.products,'No sales in this period.')}
    <h3 class="sub">Distributors</h3>${plain([col('name','Distributor','str'),col('city','City','str'),col('invoices','Invoices','int'),col('invoiced','Invoiced','money'),col('units','Units','int'),col('orders','Orders','int'),col('sales','Sales','money')],p.customers,'No sales in this period.')}
    <h3 class="sub">Cities</h3>${plain([col('name','City','str'),col('distributors','Distributors','int'),col('units','Units','int'),col('orders','Orders','int'),col('sales','Sales','money')],p.cities,'No sales in this period.')}
    <h3 class="sub">Month by month</h3>${plain([col('label','Month','str'),col('sales','Sales','money'),col('orders','Orders','int'),col('units','Units','int'),col('invoiced','Invoiced','money'),...(p.monthlyTarget?[col('target','Target (before VAT)','money'),col('targetPct','Of target (invoiced)','pct')]:[])],p.months.slice().reverse(),'No sales.')}
    <h3 class="sub">Invoices</h3>${plain([col('name','Invoice','str'),col('customer','Distributor','str'),col('date','Date','str'),col('amount','Amount','money'),col('status','Payment','str')],p.invoices,'No invoices in this period.')}</div></details>`;
  };
  const stale=isAdmin()&&sec.staleReps&&sec.staleReps.length?`<div class="panel" style="margin:10px 0 14px"><h3 class="sub" style="margin-top:0">Names changed in Odoo?</h3><p class="muted" style="font-size:.88rem;margin:0 0 10px">These names still have a saved target or meeting notes in the Hub, but no salesperson in Odoo has them now. Pick the new name and everything moves over.</p>${sec.staleReps.map(n=>`<form class="tgform" data-form="rep-rename" data-from="${esc(n)}" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px"><b style="min-width:170px">${esc(n)}</b><span class="muted">is now</span><select class="select" name="to" required style="min-width:190px"><option value="">Choose the new name…</option>${(sec.currentNames||[]).filter(x=>x!=='No salesperson').map(x=>`<option>${esc(x)}</option>`).join('')}</select><button class="btn sm primary" type="submit">Move target and notes</button></form>`).join('')}</div>`:'';
  return `${sec.source?`<p class="muted" style="font-size:.85rem">${esc(sec.source)}</p>`:''}${stale}<div class="sp-open sp-open-top"><b>Full analysis page:</b>${sec.people.filter(x=>!x.orphan).map(x=>`<button type="button" class="btn primary" data-act="rep-open" data-rep="${esc(x.name)}">${esc(x.name)} →</button>`).join('')}</div><h3 class="sub">Everyone</h3>${team}<h3 class="sub" style="margin-top:22px">Each salesperson</h3><p class="muted" style="font-size:.85rem">Click any line to see the detail behind it.</p>${sec.people.map(one).join('')}`;
}
/* ---------- Odoo ---------- */
const OD_GROUPS=[['brief','Executive brief',[['brief','Executive brief']]],['supply','Supply',[['suppliers','Suppliers'],['raw','Raw materials'],['packaging','Packaging'],['finished','Finished goods'],['inventory','All stock'],['forecast','Order forecast']]],['sales','Sales',[['policy','Sales plan'],['prices','Price list'],['live','Live tracker'],['sales','Sales'],['distributors','Distributors'],['people','Salespeople'],['growth','Growth radar'],['review','Sales review'],['fkpi','Field KPIs']]],['field','BLESS field',[['plan','Targets & plan'],['org','Channels & teams'],['visits','Visits'],['customers','Customers & zones'],['delivery','Delivery & cars'],['deals','Discounts & bonus'],['quality','Cancels, returns & checks'],['online','Online'],['app','Sales app'],['gifts','Gifts & samples'],['make','Production & stock count'],['eta','E-invoicing (ETA)']]],['finance','Finance',[['profit','Cost & profit'],['cash','Cash flow'],['salaries',"Employees' salaries"],['in','Money in'],['out','Money out'],['trial','Trial balance'],['pnl','Profit & loss'],['balance','Balance sheet']]],['team','Team',[['hr','Employees']]]];
/* The Growth radar is for the Super Admin only: everyone else does not get the tab. */
/* The Growth radar and the Sales review are for the Super Admin only. */
const OD_ADMIN=new Set(['growth','review','fkpi','pay','salaries','c-today','c-team','c-cust','c-money']);
/* The Super Admin's Odoo page opens on a Commercial home, in the order a commercial manager works: Today, Team,
   Customers, Money, Monthly review, Targets & plan. Every other report folds under "More reports".
   Everyone else keeps the groups they had (OD_GROUPS). The c- tabs are views of the Field KPIs data (tab fkpi). */
const OD_COMMERCIAL=['commercial','Commercial',[['c-today','Today'],['c-team','Team'],['c-cust','Customers'],['c-money','Money'],['pay','Pay · الحوافز'],['review','Monthly review'],['policy','Targets & plan']]];
const OD_GROUPS_ADMIN=[OD_COMMERCIAL,...OD_GROUPS.map(([g,l,ps])=>[g,l,ps.filter(x=>!['policy','review','fkpi','pay'].includes(x[0]))])];
const srvTab=t=>String(t||'').startsWith('c-')||t==='fkpi'?'fkpi':t;
initReview({money:v=>money(v),esc,rerender:()=>renderOdoo()});
initKpi({money:v=>money(v),esc,rerender:()=>renderOdoo()});
initPay({api,esc,toast,rerender:()=>renderOdoo(),reload:()=>loadOdoo(null,true),setMonth:m=>{S.pay.m=m;loadOdoo()}});
initCash({money:v=>money(v),esc,rerender:()=>renderOdoo()});
initSalaries({money:v=>money(v),esc,rerender:()=>renderOdoo()});
initMarketing({api,esc,users:()=>S.users||[],route:()=>S.route,toast});
initWeekplan({api,esc,route:()=>S.route,toast});
initMeeting({upload:(f,type)=>upload('meeting/'+f.name.replace(/[^\w.\-\u0600-\u06ff ]+/g,'_'),f,{access:'public',handleUploadUrl:'/api/upload',contentType:type}),api,esc,users:()=>S.users||[],route:()=>S.route,toast});
initCheck({api,esc,route:()=>S.route});
initMonitor({api,esc,avatar:a=>avatarSVG(a),roles:ROLES,users:()=>S.users||[],route:()=>S.route,toast});
const OD_CEO=new Set(['forecast']); // Super Admin and CEO only
const odTabOk=t=>isAdmin()||isCeo()||myReports().includes('dash')||myReports().includes('odoo')||myReports().includes('odoo:'+t);
const odGroups=()=>isAdmin()?OD_GROUPS_ADMIN:OD_GROUPS.map(([g,l,ps])=>[g,l,ps.filter(x=>!OD_ADMIN.has(x[0])&&(!OD_CEO.has(x[0])||isCeo())&&odTabOk(x[0]))]).filter(g=>g[2].length);
const odGroup=t=>odGroups().find(g=>g[2].some(x=>x[0]===t))||odGroups()[0];
S.od={tab:'brief',month:'',cache:{},loading:false,err:'',data:null};
async function loadOdoo(_m,refresh){
  const od=S.od;
  if(!od.started){od.started=1;if(isAdmin()&&od.tab==='brief')od.tab='c-today'}
  if(isAdmin()&&od.tab==='fkpi')od.tab='c-today';
  if((OD_ADMIN.has(od.tab)||(OD_CEO.has(od.tab)&&!isCeo())||!odTabOk(od.tab))&&!isAdmin()){const f=odGroups()[0];od.tab=f?f[2][0][0]:'brief'}
  const pq=od.tab==='pay'?(S.pay.m?'pm='+S.pay.m:''):od.tab==='policy'?(S.pol.m?'pm='+S.pol.m:''):od.tab==='prices'?(S.pr2.m?'pm='+S.pr2.m:''):OD_ADMIN.has(od.tab)||OD_CEO.has(od.tab)||od.tab==='plan'||od.tab==='cash'?'':od.tab==='live'?[S.lv&&S.lv.m==='prev'?'lvm=prev':'',S.lv&&S.lv.x==='sales'?'lvx=sales':''].filter(Boolean).join('&'):perQuery(),key=srvTab(od.tab)+'|'+pq;
  if(!refresh&&od.cache[key]){od.data=od.cache[key];od.loading=false;renderOdoo();return}
  const want=od.tab; // the tab this request is for: a slow answer must not replace a tab opened after it
  od.loading=true;od.err='';renderOdoo();
  try{
    const d=await api('GET','/api/odoo?tab='+srvTab(want)+(pq?'&'+pq:'')+(refresh?'&refresh=1':''));
    od.cache[key]=d; // always kept, so coming back to that tab is instant
    if(od.tab!==want)return;
    od.data=d;
    if(want==='growth'){try{S.grNotes=(await api('GET','/api/odoo?notes=1')).notes||{}}catch(e){S.grNotes=S.grNotes||{}}}
  }catch(e){if(od.tab!==want)return;od.err=e.message}
  od.loading=false;renderOdoo();
}
function odooSetup(missing){
  return `<section class="panel"><h2>Connect Odoo</h2><p class="body-text">This site is not connected to Odoo yet. Add these settings in Vercel (Project, Settings, Environment Variables), then redeploy:</p>
  <ul class="gaps"><li><b>ODOO_URL</b>: your Odoo address, for example https://yourcompany.odoo.com</li><li><b>ODOO_DB</b>: the database name (on Odoo Online it is usually the part before .odoo.com)</li><li><b>ODOO_LOGIN</b>: the email of the Odoo user the dashboard should read as</li><li><b>ODOO_API_KEY</b>: an API key made in Odoo (your avatar, My Profile, Account Security, New API Key)</li></ul>
  <p class="muted">Still missing: ${missing.map(esc).join(', ')}</p></section>`;
}
function renderOdoo(){
  if(S.screen!=='app'||S.route!=='odoo')return;const L=$('#live');if(!L)return;
  const od=S.od,d=od.data,grp=odGroup(od.tab),gBtn=([g,l,ps])=>`<button role="tab" class="subtab${grp[0]===g?' on':''}" aria-selected="${grp[0]===g}" data-act="od-tab" data-tab="${(od.last&&od.last[g])||ps[0][0]}">${l}</button>`,gs0=odGroups(),com=isAdmin()&&gs0[0]&&gs0[0][0]==='commercial',open=com&&(od.more||grp[0]!=='commercial'),tabs=(com?`<div class="subtabs od-top" role="tablist">${gBtn(gs0[0])}<button type="button" class="btn sm od-more" data-act="od-more" aria-expanded="${open}">More reports ${open?'▴':'▾'}</button></div>${open?`<div class="subtabs od-others" role="tablist" aria-label="More reports">${gs0.slice(1).map(gBtn).join('')}</div>`:''}`:`<div class="subtabs" role="tablist">${gs0.map(gBtn).join('')}</div>`)+`${grp[2].length>1?`<div class="subtabs pills" role="tablist" aria-label="${grp[1]}">${grp[2].map(([k,l])=>`<button role="tab" class="subtab${od.tab===k?' on':''}" aria-selected="${od.tab===k}" data-act="od-tab" data-tab="${k}">${l}</button>`).join('')}</div>`:''}`;
  if(!d||d.tab!==srvTab(od.tab)){L.innerHTML=tabs+(od.err?`<div class="empty"><b>Could not reach Odoo</b><span>${esc(od.err)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`:empty('Loading…','Asking Odoo for the numbers. This can take a few seconds.'));return}
  if(d.configured===false){L.innerHTML=tabs+odooSetup(d.missing);return}
  if(d.tab==='growth'){const gs=d.sections.find(x=>x.kind==='growth'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?growthPage(gs):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh from Odoo'}</button></p>`;window.scrollTo(0,y0);return}
  if(d.tab==='review'){const gs=d.sections.find(x=>x.kind==='review'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?reviewPage(gs):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh numbers'}</button></p>`;window.scrollTo(0,y0);return}
  if(d.tab==='pay'){const gs=d.sections.find(x=>x.kind==='pay'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?payPage(gs):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh numbers'}</button></p>`;window.scrollTo(0,y0);return}
  if(d.tab==='fkpi'){const gs=d.sections.find(x=>x.kind==='fkpi'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?kpiPage(gs,od.tab.startsWith('c-')?od.tab.slice(2):'today'):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh numbers'}</button></p>`;window.scrollTo(0,y0);return}
  if(d.tab==='cash'){const gs=d.sections.find(x=>x.kind==='cash'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?cashPage(gs):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh numbers'}</button></p>`;window.scrollTo(0,y0);return}
  if(d.tab==='salaries'){const gs=d.sections.find(x=>x.kind==='salaries'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?salariesPage(gs):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh numbers'}</button></p>`;window.scrollTo(0,y0);return}
  if(d.tab==='prices'){const gs=d.sections.find(x=>x.kind==='prices'),y0=window.scrollY;L.innerHTML=tabs+(gs&&gs.error?`<div class="empty"><b>Could not build the price list</b><span>${esc(gs.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`:gs?pricesPage(gs):empty('Nothing to show',''));window.scrollTo(0,y0);return}
  if(d.tab==='policy'){const gs=d.sections.find(x=>x.kind==='policy'),y0=window.scrollY;L.innerHTML=tabs+(gs&&gs.error?`<div class="empty"><b>Could not build the sales plan</b><span>${esc(gs.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`:gs?policyPage(gs):empty('Nothing to show',''));window.scrollTo(0,y0);return}
  if(d.tab==='plan'){const gs=d.sections.find(x=>x.kind==='plan'),y0=window.scrollY;L.innerHTML=tabs+(gs&&gs.error?`<div class="empty"><b>Could not build the plan</b><span>${esc(gs.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`:gs?planPage(gs):empty('Nothing to show',''));window.scrollTo(0,y0);return}
  if(d.tab==='live'){const gs=d.sections.find(x=>x.kind==='live'),y0=window.scrollY;L.innerHTML=tabs+(gs&&gs.error?`<div class="empty"><b>Could not build the live tracker</b><span>${esc(gs.error)}</span><button class="btn" data-act="od-refresh">Try again</button></div>`:gs?livePage(gs):empty('Nothing to show','The tracker came back empty.'));window.scrollTo(0,y0);return}
  if(d.tab==='forecast'){const gs=d.sections.find(x=>x.kind==='forecast'),y0=window.scrollY;L.innerHTML=tabs+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(gs?forecastPage(gs):empty('Nothing to show','The report came back empty.'))+`<p><button class="btn sm" data-act="od-refresh" ${od.loading?'disabled':''}>${od.loading?'Loading…':'Refresh from Odoo'}</button></p>`;window.scrollTo(0,y0);return}
  if(od.tab==='people'&&od.rep){
    const sec=d.sections.find(x=>x.kind==='reps'),one=sec&&sec.people&&sec.people.find(x=>x.name===od.rep);
    if(one){const y0=window.scrollY;L.innerHTML=tabs+`<div class="sp-sticky">${dateBar(d)}${quickBar()}</div>`+(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+repPage(sec,one);window.scrollTo(0,y0);return}
  }
  const y=window.scrollY;
  L.innerHTML=tabs+dateBar(d)+odooHero(d)
    +(od.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(od.err)}</p></div>`:'')+(d.tab==='brief'?briefBody(d):highlights(d.sections)+d.sections.map(anSection).join(''));
  window.scrollTo(0,y);
}
/* The brief reads like a report: numbered chapters with a contents bar. */
function briefBody(d){
  const ch=[];d.sections.forEach(s=>{const c=s.chapter||'Report';let g=ch.find(x=>x[0]===c);if(!g)ch.push(g=[c,[]]);g[1].push(s)});
  const no=i=>String(i+1).padStart(2,'0');
  return `<nav class="xb-nav" aria-label="Report contents">${ch.map((c,i)=>`<button data-act="xb-jump" data-i="${i}"><i>${no(i)}</i>${esc(c[0])}</button>`).join('')}</nav>`
    +ch.map((c,i)=>`<h2 class="xb-ch" id="xb-ch-${i}"><i>${no(i)}</i>${esc(c[0])}</h2>${c[1].map(anSection).join('')}`).join('')
    +`<p class="muted" style="font-size:.78rem">Read live from Odoo and kept for 10 minutes. Sales are confirmed orders before tax; financial figures are posted journal entries.</p>`;
}

/* ---------- Meta Ads ---------- */
const META_TABS=[['overview','Overview'],['campaigns','Campaigns']];
S.meta={tab:'overview',month:'',cache:{},loading:false,busy:false,err:'',data:null};
async function loadMeta(_m,refresh){
  const m=S.meta;
  const key=m.tab+'|'+perQuery();
  if(!refresh&&m.cache[key]){m.data=m.cache[key];renderMeta();return}
  m.loading=true;m.err='';renderMeta();
  try{
    const d=await api('GET','/api/meta?tab='+m.tab+'&'+perQuery()+(refresh?'&refresh=1':''));
    m.cache[key]=d;m.data=d;
  }catch(e){m.err=e.message}
  m.loading=false;renderMeta();
}
async function metaWrite(body,msg){
  const m=S.meta;m.busy=true;
  try{await api('POST','/api/meta',body);toast(msg);m.cache={};await loadMeta(undefined,true)}
  catch(e){toast(e.message||'Could not change the campaign');renderMeta()}
  m.busy=false;
}
function metaSetup(missing){
  return `<section class="panel"><h2>Connect Meta Ads</h2><p class="body-text">This site is not connected to your Meta ad account yet. Create a token in Meta Business Settings, then add the settings in Vercel (Project, Settings, Environment Variables) and redeploy:</p>
  <ol class="gaps"><li>Open <b>business.facebook.com</b>, then Business Settings, Users, <b>System users</b>, and add a system user with the Admin role.</li><li>Under <b>Add assets</b>, give that user your ad account. Choose "Manage campaigns" if you want to pause campaigns and change budgets from here, or "View performance" for reports only.</li><li>Press <b>Generate new token</b>, pick your Meta app, and tick <b>ads_read</b> (add <b>ads_management</b> to allow changes). Copy the token.</li></ol>
  <ul class="gaps"><li><b>META_ACCESS_TOKEN</b>: the token you just copied</li><li><b>META_AD_ACCOUNT_ID</b>: your ad account number, shown in Ads Manager (with or without the act_ in front)</li><li><b>META_API_VERSION</b> (optional): defaults to v23.0</li></ul>
  <p class="muted">Still missing: ${missing.map(esc).join(', ')}</p></section>`;
}
const META_STATUS=s=>String(s||'').replace(/_/g,' ').toLowerCase().replace(/^./,c=>c.toUpperCase());
function metaCampaigns(sec){
  if(!sec.rows.length)return `<p class="muted">${esc(sec.empty)}</p>`;
  const busy=S.meta.busy?'disabled':'';
  const rows=sec.rows.map(r=>{
    const live=r.status==='ACTIVE'&&r.effective==='ACTIVE';
    const pill=`<span class="pill ${live?'done':'new'}">${esc(r.status==='PAUSED'?'Paused':r.status==='ACTIVE'&&r.effective==='ACTIVE'?'Active':META_STATUS(r.effective||r.status))}</span>`;
    const budget=r.dailyBudget!==null&&r.dailyBudget!==undefined
      ?`<span class="mcell"><input class="input mbud" type="number" min="1" step="any" inputmode="decimal" value="${esc(r.dailyBudget)}" data-id="${esc(r.id)}" aria-label="Daily budget for ${esc(r.name)}"><button class="btn sm" data-act="meta-budget" data-id="${esc(r.id)}" ${busy}>Save</button></span>`
      :r.lifetimeBudget!==null&&r.lifetimeBudget!==undefined?`<span class="muted">Lifetime ${esc(money(r.lifetimeBudget))}</span>`:`<span class="muted">Set on each ad set</span>`;
    const act=r.canToggle?(r.status==='ACTIVE'?`<button class="btn sm danger" data-act="meta-toggle" data-id="${esc(r.id)}" data-to="PAUSED" ${busy}>Pause</button>`:`<button class="btn sm" data-act="meta-toggle" data-id="${esc(r.id)}" data-to="ACTIVE" ${busy}>Resume</button>`):'';
    return `<tr><td title="${esc(r.name)}">${r.img?`<span class="pcell">${pic(r,40)}<span><span class="ct">${esc(r.name)}</span>${r.objective?`<small class="muted">${esc(r.objective)}</small>`:''}</span></span>`:`<span class="ct">${esc(r.name)}</span>${r.objective?`<small class="muted">${esc(r.objective)}</small>`:''}`}</td><td>${pill}</td><td class="num">${budget}</td><td class="num mono">${esc(money(r.spend))}</td><td class="num mono">${esc(fmtNum(r.purchases))}</td><td class="num mono">${r.spend?esc(fv(r.roas,'x')):'–'}</td><td class="num mono">${r.purchases?esc(money2(r.cpp)):'–'}</td><td class="num">${act}</td></tr>`;
  }).join('');
  return `<div class="tablewrap"><table class="dt"><thead><tr><th>Campaign</th><th>Status</th><th class="num">Daily budget</th><th class="num">Spent</th><th class="num">Purchases</th><th class="num">Return</th><th class="num">Per purchase</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function renderMeta(){
  if(S.screen!=='app'||S.route!=='meta')return;const L=$('#live');if(!L)return;
  const m=S.meta,d=m.data,tabs=`<div class="subtabs" role="tablist">${META_TABS.map(([k,l])=>`<button role="tab" class="subtab${m.tab===k?' on':''}" aria-selected="${m.tab===k}" data-act="meta-tab" data-tab="${k}">${l}</button>`).join('')}</div>`;
  if(d&&d.configured===false){L.innerHTML=tabs+metaSetup(d.missing);return}
  if(!d||d.tab!==m.tab){L.innerHTML=tabs+(m.err?`<div class="empty"><b>Could not reach Meta</b><span>${esc(m.err)}</span><button class="btn" data-act="meta-refresh">Try again</button></div>`:empty('Loading…','Asking Meta for the numbers. This can take a few seconds.'));return}
  const info={overview:'Spend, results and what is working',campaigns:'Switch campaigns on or off and set budgets'}[d.tab];
  const warn=d.accountStatus&&d.accountStatus!=='Active'?`<div class="panel" style="border-color:var(--warn)"><b style="color:var(--warn)">This ad account is ${esc(d.accountStatus.toLowerCase())}</b><p class="body-text">Meta may not be delivering ads. Check Ads Manager.</p></div>`:'';
  const y=window.scrollY;
  L.innerHTML=tabs+dateBar(d)+`<section class="hero"><div class="hero-top"><div><span class="eyebrow">Meta Ads${d.account?' · '+esc(d.account):''} · ${esc(d.monthLabel)}</span><div class="hero-n sm">${esc(info)}</div><div><span class="hero-vs">${esc(d.currency)}${d.timezone?' · '+esc(d.timezone):''}</span></div></div>
    <div class="hero-actions">${syncedNote(m.data)}<button class="btn light" data-act="meta-refresh" ${m.loading?'disabled':''}>${m.loading?'Syncing…':'↻ Sync this page'}</button></div></div></section>`
    +warn+(m.err?`<div class="panel" style="border-color:var(--danger)"><b style="color:var(--danger)">Problem</b><p class="body-text">${esc(m.err)}</p></div>`:'')+highlights(d.sections)+d.sections.map(anSection).join('');
  window.scrollTo(0,y);
}


/* ---------- activity: tracking (every signed-in user) + report (admin) ---------- */
const AT={id:'',key:'',acc:0,mark:Date.now(),sent:-1,sentAt:0,act:Date.now()};
function atKey(){if(!S.me)return '';const r=S.route,t=r==='shop'?S.an.tab:r==='odoo'?S.od&&S.od.tab:r==='meta'?S.meta.tab:'';return t?r+':'+t:r}
function atSend(){
  if(!AT.id||!AT.key)return;const secs=Math.round(AT.acc);if(secs===AT.sent)return;AT.sent=secs;AT.sentAt=Date.now();
  try{fetch('/api/auth?action=ping',{method:'POST',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:AT.id,page:AT.key,secs}),credentials:'same-origin'}).catch(()=>{})}catch(e){}
}
function atTick(){
  if(!S.me){AT.id='';AT.key='';return}
  const now=Date.now(),dt=Math.min(now-AT.mark,15000);AT.mark=now;
  const key=atKey();
  if(key!==AT.key){atSend();AT.key=key;AT.id='v'+now.toString(36)+Math.random().toString(36).slice(2,7);AT.acc=0;AT.sent=-1;atSend();return}
  if(!document.hidden&&now-AT.act<60000)AT.acc+=dt/1000;
  if(now-AT.sentAt>=15000)atSend();
}
['mousemove','keydown','click','scroll','touchstart'].forEach(ev=>addEventListener(ev,()=>{AT.act=Date.now()},{passive:true,capture:true}));
document.addEventListener('visibilitychange',()=>{if(document.hidden){atTick();atSend()}else{AT.mark=Date.now();AT.act=Date.now()}});
addEventListener('pagehide',()=>{atTick();atSend()});
setInterval(atTick,4000);

S.act={days:30,data:null,loading:false,err:'',open:'',log:'20'};
const ACT_PAGES={hub:'Home',dash:'Dashboards',priv:'User privileges',instructions:'Instructions',home:'Team overview',send:'Send instruction',content:'All content',eval:'Evaluation',shop:'Shopify',odoo:'Odoo',meta:'Meta Ads',team:'Team by role',notes:'Notifications',users:'Users',act:'Activity',ins:'Instruction',uploads:'My uploads',login:'Signed in'};
function actPage(k){const [r,t]=String(k).split(':');const nm=ACT_PAGES[r]||r;if(!t)return nm;const tab=r==='shop'?(AN_TABS.find(x=>x[0]===t)||[])[1]:({pnl:'Profit & loss',trial:'Trial balance',balance:'Balance sheet',hr:'HR',in:'Stock in',out:'Stock out'})[t]||t;return nm+' · '+(tab||t).toString().replace(/^./,c=>c.toUpperCase())}
function actDur(sec){sec=Math.round(sec||0);if(sec<60)return sec+'s';const m=Math.floor(sec/60);if(m<60)return m+'m '+String(sec%60).padStart(2,'0')+'s';const h=Math.floor(m/60);return h+'h '+String(m%60).padStart(2,'0')+'m'}
function actAgo(t){if(!t)return 'Never';const d=Date.now()-t;if(d<90e3)return 'Just now';if(d<36e5)return Math.round(d/6e4)+' min ago';if(d<864e5)return Math.round(d/36e5)+' h ago';const n=Math.round(d/864e5);return n+(n===1?' day ago':' days ago')}
function actAt(t){return new Date(t).toLocaleString('en-GB',{timeZone:'Africa/Cairo',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:false})}
async function loadAct(silent){
  if(S.act.loading)return;S.act.loading=true;S.act.err='';if(S.route==='act'&&!silent)renderAct();
  try{S.act.data=await api('GET','/api/auth?action=activity&days='+S.act.days)}catch(e){S.act.err=e.message}
  S.act.loading=false;if(S.route==='act')renderAct();
}
const acPct=(a,b)=>b>0?Math.round((a-b)/b*1000)/10:(a>0?null:0);
const acDelta=(a,b)=>{const c=acPct(a,b);return c===null?'<span class="ac-new">new</span>':c===0&&!a?'':chip(c)};
const acInit=n=>String(n||'?').trim().charAt(0).toUpperCase();
function acSpark(vals,color,w,h){
  w=w||110;h=h||30;const mx=Math.max(1,...vals),n=vals.length,bw=w/n;
  return `<svg class="ac-sp" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true">${vals.map((v,i)=>v?`<rect x="${(i*bw+.5).toFixed(1)}" y="${(h-Math.max(2,h*v/mx)).toFixed(1)}" width="${Math.max(1,bw-1).toFixed(1)}" height="${Math.max(2,h*v/mx).toFixed(1)}" rx="1.5" fill="${color||'var(--accent)'}" opacity=".9"/>`:`<rect x="${(i*bw+.5).toFixed(1)}" y="${h-1.5}" width="${Math.max(1,bw-1).toFixed(1)}" height="1.5" fill="var(--line)"/>`).join('')}</svg>`;
}
/* bars for the chosen days, with the same-length period before drawn as a dashed line */
function acDaily(d,metric){
  const cur=d.daily.map(x=>metric==='secs'?Math.round(x.secs/60):metric==='users'?x.users:x.views),prev=d.prevDaily.map(x=>metric==='secs'?Math.round(x.secs/60):metric==='users'?x.users:x.views);
  const W=720,H=230,pl=40,pr=10,pt=14,pb=26,iw=W-pl-pr,ih=H-pt-pb,n=cur.length,bw=iw/n;
  const mx=dNice(Math.max(1,...cur,...prev)),y=v=>pt+ih-ih*v/mx,x=i=>pl+bw*i+bw/2;
  const unit=metric==='secs'?' min':'';let g='';
  for(let k=0;k<=4;k++){const yy=pt+ih-ih*k/4;g+=`<line x1="${pl}" x2="${W-pr}" y1="${yy}" y2="${yy}" class="ch-g"/><text x="${pl-7}" y="${yy+4}" text-anchor="end" class="ch-t">${dN(mx*k/4)}</text>`}
  const step=Math.ceil(n/9);
  const bars=cur.map((v,i)=>{const dd=d.daily[i],lab=dd.day.slice(5).replace('-','/');const L=(i%step===0||i===n-1&&(n-1)%step>=step*.6)?`<text x="${x(i)}" y="${H-8}" text-anchor="middle" class="ch-t">${lab}</text>`:'';
    return `<g class="ac-bar"><rect x="${(pl+bw*i).toFixed(1)}" y="${pt}" width="${bw.toFixed(1)}" height="${ih}" fill="transparent"><title>${dd.day} · ${dd.views} page views · ${dd.users} ${dd.users===1?'person':'people'} · ${actDur(dd.secs)} · ${dd.sessions} session${dd.sessions===1?'':'s'}</title></rect>${v?`<rect x="${(x(i)-Math.min(22,bw*.7)/2).toFixed(1)}" y="${y(v).toFixed(1)}" width="${Math.min(22,bw*.7).toFixed(1)}" height="${(pt+ih-y(v)).toFixed(1)}" rx="3.5" fill="var(--accent)" opacity=".92" pointer-events="none"/>`:''}${L}</g>`}).join('');
  const line=prev.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join('');
  return `<svg class="ac-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Activity per day">${g}${bars}${prev.some(v=>v)?`<path d="${line}" fill="none" stroke="var(--muted)" stroke-width="1.8" stroke-dasharray="5 5" opacity=".75" pointer-events="none"/>`:''}</svg>`;
}
function acHeat(d){
  const H=d.heat,mx=Math.max(1,...H.flat()),W=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'],FULL=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const h12=n=>(n%12||12)+(n<12?' AM':' PM'),tot=H.flat().reduce((a,b)=>a+b,0);
  if(!tot)return '<p class="muted">No page views in this range yet.</p>';
  return `<div class="ac-heat"><div class="ac-hr"><span></span>${Array.from({length:24},(_,i)=>`<span class="ac-hh">${i%3===0?h12(i).replace(' ',''):''}</span>`).join('')}</div>${H.map((r,w)=>`<div class="ac-hr"><span class="ac-hw">${W[w]}</span>${r.map((v,h)=>`<span class="ac-hc" style="--a:${v?(.16+.84*v/mx).toFixed(2):0}" title="${FULL[w]}, ${h12(h)} – ${h12((h+1)%24)}: ${v} page view${v===1?'':'s'}${v?' · '+actDur(d.heatSecs[w][h])+' on pages':''}"></span>`).join('')}</div>`).join('')}<div class="ac-hk"><span>Quiet</span><i></i><span>Busy</span></div></div>`;
}
function acRing(score){
  const c=score>=66?DC.good:score>=33?DC.amber:'#F87171',r=15,C=2*Math.PI*r;
  return `<span class="ac-ring" title="Engagement ${score} of 100: how often they come back, how much time they spend and how many sessions they have" style="--ac:${c}"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="${r}" fill="none" stroke="var(--line)" stroke-width="4"/><circle cx="20" cy="20" r="${r}" fill="none" stroke="${c}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${C*score/100} ${C}" transform="rotate(-90 20 20)"/></svg><b>${score}</b></span>`;
}
const acDev=k=>k==='mobile'?'Phone':k==='desktop'?'Computer':k||'–';
function actModal(d){
  const u=d.users.find(x=>x.id===S.act.open);if(!u)return '';
  const mx=Math.max(1,...u.pages.map(p=>p.secs)),mxh=Math.max(1,...u.hours);
  const kp=[['Page views',u.visits,acDelta(u.visits,u.prev.visits)],['Time spent',actDur(u.secs),acDelta(u.secs,u.prev.secs)],['Sessions',u.sessions,''],['Avg session',u.sessions?actDur(u.avgSession):'–',''],['Longest session',u.sessions?actDur(u.longestSession):'–',''],['Active days',u.activeDays+' / '+d.days,acDelta(u.activeDays,u.prev.activeDays)],['Sign-ins',u.logins,''],['Day streak',u.streak,'']];
  return `<div class="amod" data-act="act-close" role="dialog" aria-modal="true" aria-label="Activity of ${esc(u.username)}"><div class="amod-box" onclick="event.stopPropagation()">
    <div class="amod-h"><div class="ac-who"><span class="ac-av">${esc(acInit(u.username))}</span><div><h2>${esc(u.username)}</h2><div class="row">${roleChip(u.role)}<span class="muted">${u.online?'<span class="act-dot on"></span>Online now'+(u.current?' · '+esc(actPage(u.current.page)):''):u.lastSeen?'Last seen '+actAgo(u.lastSeen)+' · '+actAt(u.lastSeen):'Never opened the hub'}</span></div></div></div><button class="btn ghost" data-act="act-close" aria-label="Close">✕</button></div>
    <div class="ac-mk">${kp.map(([l,v,dl])=>`<div><span class="eyebrow">${l}</span><b>${v}</b>${dl?`<em>${dl}</em>`:''}</div>`).join('')}</div>
    <div class="ac-two"><div><h3>Page views per day</h3>${acSpark(u.spark,'var(--accent)',320,54)}<p class="muted ac-cap">Engagement score <b>${u.score}</b>/100 · ${u.pagesPerSession||0} pages per session · mostly on ${esc(acDev(u.device))}</p></div>
    <div><h3>Hours of the day (Cairo)</h3>${acSpark(u.hours,DC.blue,320,54)}<p class="muted ac-cap">${u.visits?'Most active around '+((h=>(h%12||12)+(h<12?' AM':' PM'))(u.hours.indexOf(mxh))):'No activity in this range'}</p></div></div>
    <h3>Pages opened · last ${d.days} days</h3>
    ${u.pages.length?`<div class="oi-hbs">${u.pages.map(p=>`<div class="oi-hb"><span class="oi-hl" title="${esc(actPage(p.page))}">${esc(actPage(p.page))}</span><span class="oi-ht"><i style="width:${p.secs/mx*100}%;background:var(--accent)"></i></span><span class="oi-hv">${p.visits}× · ${actDur(p.secs)}</span></div>`).join('')}</div>`:'<p class="muted">No pages opened in this range.</p>'}
    <h3>Sessions</h3>
    ${u.sessionList.length?`<div class="tablewrap amod-log"><table class="dt"><thead><tr><th>Started</th><th class="num">Length</th><th class="num">Pages</th><th>Visited</th><th>Device</th></tr></thead><tbody>${u.sessionList.map(x=>`<tr><td class="mono">${actAt(x.start)}</td><td class="num">${actDur(x.secs)}</td><td class="num">${x.views}</td><td class="ac-path">${x.pages.map(pg=>esc(actPage(pg))).join(' → ')||'–'}</td><td>${esc(acDev(x.device))}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">No sessions in this range.</p>'}
    <h3>Timeline</h3>
    <div class="tablewrap amod-log"><table class="dt"><thead><tr><th>When</th><th>What</th><th class="num">Time on page</th><th>Device</th></tr></thead><tbody>${(u.recent||[]).map(r=>`<tr><td class="mono">${actAt(r.at)}</td><td>${r.kind==='login'?'<b>Signed in</b>':esc(actPage(r.page))}</td><td class="num">${r.kind==='login'?'–':actDur(r.secs)}</td><td>${esc(acDev(r.device))}</td></tr>`).join('')||'<tr><td colspan="4" class="muted">Nothing recorded.</td></tr>'}</tbody></table></div>
  </div></div>`;
}
function renderAct(){
  const L=$('#live');if(!L)return;const A=S.act,d=A.data;
  const head=`<div class="head"><div><h1>Activity</h1><p>Who is using the hub, what they open and for how long. Times are Cairo time.${d?` <span class="ac-upd"><i></i>Updated ${actAgo(d.now)}</span>`:''}</p></div><div class="row"><div class="seg" role="group" aria-label="Range">${[[7,'7 days'],[30,'30 days'],[90,'90 days']].map(([n,l])=>`<button type="button" class="segb${A.days===n?' on':''}" data-act="act-days" data-n="${n}">${l}</button>`).join('')}</div><button class="btn" data-act="act-refresh">${A.loading?'Refreshing…':'Refresh'}</button></div></div>`;
  if(!d){L.innerHTML=head+(A.err?`<div class="empty"><b>Could not load activity</b><p>${esc(A.err)}</p><button class="btn" data-act="act-refresh">Try again</button></div>`:`<div class="empty"><p>Loading activity…</p></div>`);if(!A.loading&&!A.err)loadAct();return}
  const T=d.totals,P=d.prev,card=(t,sub,body,cls)=>`<section class="viz oi-card ${cls||''}"><div><h3>${t}</h3>${sub?`<p class="muted">${sub}</p>`:''}</div>${body}</section>`;
  // right now
  const on=d.users.filter(u=>u.online),lastAny=d.users.reduce((a,u)=>Math.max(a,u.lastSeen||0),0);
  const now=`<section class="ac-now"><div class="ac-nh"><span class="ac-pulse${on.length?' on':''}"></span><b>${on.length?on.length+' online right now':'Nobody online right now'}</b><span class="muted">${on.length?'seen in the last 3 minutes':lastAny?'last activity '+actAgo(lastAny):'no activity recorded yet'}</span></div>${on.length?`<div class="ac-nl">${on.map(u=>`<button class="ac-np" data-act="act-open" data-id="${u.id}"><span class="ac-av">${esc(acInit(u.username))}</span><span><b>${esc(u.username)}</b><small>${u.current?esc(actPage(u.current.page))+' · '+esc(acDev(u.current.device)):'Signed in'}</small></span></button>`).join('')}</div>`:''}</section>`;
  // headline numbers with comparison and a mini chart
  const kp=[['Page views',T.views,P.views,d.daily.map(x=>x.views),DC.odoo],['Active people',T.active+' / '+T.people,P.active,d.daily.map(x=>x.users),DC.shop,T.active],['Sessions',T.sessions,P.sessions,d.daily.map(x=>x.sessions),DC.meta],['Time spent',actDur(T.secs),P.secs,d.daily.map(x=>x.secs),DC.blue,T.secs],['Avg session',actDur(T.sessions?T.secs/T.sessions:0),P.sessions?P.secs/P.sessions:0,null,DC.pink,T.sessions?T.secs/T.sessions:0],['Sign-ins',T.logins,P.logins,d.daily.map(x=>x.logins),DC.amber]];
  const strip=`<div class="ac-kpis">${kp.map(([l,v,pv,sp,c,num])=>`<div class="ac-k" style="--kc:${c}"><span class="eyebrow">${l}</span><b>${v}</b><div class="ac-kf"><span>${acDelta(num!==undefined?num:(typeof v==='number'?v:0),pv)}<small>vs previous ${d.days} days</small></span>${sp?acSpark(sp,c,86,26):''}</div></div>`).join('')}</div>`;
  // plain-language findings
  const ins=[];const act=d.users.filter(u=>u.visits).sort((a,b)=>b.secs-a.secs);
  if(act[0])ins.push(['star',`<b>${esc(act[0].username)}</b> spent the most time: <b>${actDur(act[0].secs)}</b> over ${act[0].activeDays} day${act[0].activeDays===1?'':'s'}.`]);
  const ph=d.hours.indexOf(Math.max(...d.hours));if(Math.max(...d.hours)>0)ins.push(['clock',`The hub is busiest around <b>${(ph%12||12)+(ph<12?' AM':' PM')}</b> (Cairo).`]);
  if(d.pages[0])ins.push(['dash',`Most opened page: <b>${esc(actPage(d.pages[0].page))}</b> with ${d.pages[0].visits} views.`]);
  const quiet=d.users.filter(u=>u.role!=='super_admin'&&(!u.lastSeen||u.lastSeen<d.now-7*864e5));if(quiet.length)ins.push(['alert',`<b>${quiet.length}</b> ${quiet.length===1?'person has':'people have'} not opened the hub in 7+ days: ${quiet.slice(0,4).map(u=>esc(u.username)).join(', ')}${quiet.length>4?' and '+(quiet.length-4)+' more':''}.`]);
  const insHTML=ins.length?`<section class="ac-ins">${ins.map(([i,t])=>`<div class="ac-in"><span>${dIco(i)}</span><p>${t}</p></div>`).join('')}</section>`:'';
  // charts
  const metric=A.metric||'views';
  const daily=card('Activity per day',`Solid bars are this period. The dashed line is the ${d.days} days before it.`,`<div class="seg ac-tools" role="group">${[['views','Page views'],['users','People'],['secs','Minutes']].map(([k,l])=>`<button type="button" class="segb${metric===k?' on':''}" data-act="act-metric" data-k="${k}">${l}</button>`).join('')}</div>${acDaily(d,metric)}`);
  const heat=card('When people use the hub','Weekday and hour of day. Darker means more page views. Point at a square for the exact number.',acHeat(d));
  const mxP=Math.max(1,...d.pages.map(p=>p.visits));
  const pg=card('Most opened pages','Views, total time and the average stay per view.',d.pages.length?`<div class="ac-pl">${d.pages.slice(0,14).map(p=>`<div class="ac-pr"><span class="ac-pn" title="${esc(actPage(p.page))}">${esc(actPage(p.page))}</span><span class="oi-ht"><i style="width:${p.visits/mxP*100}%;background:var(--accent)"></i></span><span class="ac-pv"><b>${p.visits}</b> views · ${actDur(p.secs)} · ${p.users} ${p.users===1?'person':'people'} ${acDelta(p.visits,p.prev)}</span></div>`).join('')}</div>`:'<p class="muted">No page views yet.</p>');
  const devs=Object.entries(d.devices||{});const devC={mobile:DC.pink,desktop:DC.blue};
  const dev=card('Devices','Where page views come from.',devs.length?dDonut(devs.map(([k,v])=>({l:acDev(k),v,c:devC[k]||DC.amber,f:v+' views'})),d.totals.views,'views'):'<p class="muted">No data yet.</p>');
  const roleT={};d.users.forEach(u=>{if(u.secs){const r=(ROLE[u.role]||{label:u.role}).label;roleT[r]=(roleT[r]||0)+u.secs}});const rr=Object.entries(roleT).sort((a,b)=>b[1]-a[1]),mxr=Math.max(1,...rr.map(x=>x[1]));
  const roles=card('Time by role','Which teams spend the most time in the hub.',rr.length?`<div class="oi-hbs">${rr.map(([l,v])=>`<div class="oi-hb"><span class="oi-hl">${esc(l)}</span><span class="oi-ht"><i style="width:${v/mxr*100}%;background:${DC.odoo}"></i></span><span class="oi-hv">${actDur(v)}</span></div>`).join('')}</div>`:'<p class="muted">No time recorded yet.</p>');
  // people
  const sort=A.sort||'secs';const people=d.users.slice().sort((a,b)=>sort==='name'?a.username.localeCompare(b.username):sort==='last'?(b.lastSeen||0)-(a.lastSeen||0):sort==='score'?b.score-a.score:sort==='visits'?b.visits-a.visits:b.secs-a.secs);
  const rows=people.map(u=>{
    const top=u.pages[0],st=u.online?'<span class="act-dot on"></span>Online':u.lastSeen?`<span class="act-dot"></span>${actAgo(u.lastSeen)}`:'<span class="act-dot off"></span>Never opened';
    return `<tr class="actrow" data-act="act-open" data-id="${u.id}" tabindex="0"><td><span class="ac-who"><span class="ac-av sm">${esc(acInit(u.username))}</span><span><b>${esc(u.username)}</b><br>${roleChip(u.role)}</span></span></td><td>${st}</td><td>${acRing(u.score)}</td><td class="num">${u.visits} ${acDelta(u.visits,u.prev.visits)}</td><td class="num">${actDur(u.secs)}</td><td class="num">${u.sessions}</td><td class="num">${u.sessions?actDur(u.avgSession):'–'}</td><td class="num">${u.activeDays}</td><td>${acSpark(u.spark,'var(--accent)',90,24)}</td><td>${top?esc(actPage(top.page)):'–'}</td><td>${u.device?esc(acDev(u.device)):'–'}</td></tr>`;
  }).join('');
  const sortSel=`<select class="select ac-sort" id="act-sort" aria-label="Sort people">${[['secs','Most time'],['visits','Most page views'],['score','Engagement'],['last','Last seen'],['name','Name']].map(([k,l])=>`<option value="${k}" ${sort===k?'selected':''}>Sort: ${l}</option>`).join('')}</select>`;
  const users=`<section class="viz"><div class="row" style="justify-content:space-between"><div><h3>People</h3><p class="muted">Click a person for their sessions, pages and full timeline. The ring is an engagement score out of 100.</p></div>${sortSel}</div><div class="tablewrap"><table class="dt acttable"><thead><tr><th>Person</th><th>Status</th><th>Engagement</th><th class="num">Page views</th><th class="num">Time spent</th><th class="num">Sessions</th><th class="num">Avg session</th><th class="num">Active days</th><th>Trend</th><th>Favourite page</th><th>Device</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  // timeline
  const nlog=Number(A.log),uf=A.user||'',kf=A.kind||'';
  let all=d.recent.filter(r=>(!uf||r.userId===uf)&&(!kf||(kf==='login'?r.kind==='login':r.kind!=='login')));const log=all.slice(0,nlog);
  const filt=`<select class="select ac-sort" id="act-user" aria-label="Filter by person"><option value="">Everyone</option>${d.users.map(u=>`<option value="${u.id}" ${uf===u.id?'selected':''}>${esc(u.username)}</option>`).join('')}</select><select class="select ac-sort" id="act-kind" aria-label="Filter by type"><option value="">All events</option><option value="login" ${kf==='login'?'selected':''}>Sign-ins</option><option value="view" ${kf==='view'?'selected':''}>Page views</option></select>`;
  const logT=`<section class="viz"><div class="row" style="justify-content:space-between"><div><h3>Latest activity</h3><p class="muted">Most recent sign-ins and pages opened.</p></div><div class="row">${filt}<div class="seg" role="group">${['20','50','150'].map(n=>`<button type="button" class="segb${A.log===n?' on':''}" data-act="act-log" data-n="${n}">${n}</button>`).join('')}</div></div></div><div class="tablewrap"><table class="dt"><thead><tr><th>When</th><th>Person</th><th>What</th><th class="num">Time on page</th><th>Device</th></tr></thead><tbody>${log.map(r=>`<tr><td class="mono">${actAt(r.at)}</td><td>${esc(r.username)}</td><td>${r.kind==='login'?'<b>Signed in</b>':esc(actPage(r.page))}</td><td class="num">${r.kind==='login'?'–':actDur(r.secs)}</td><td>${esc(acDev(r.device))}</td></tr>`).join('')||'<tr><td colspan="5" class="muted">Nothing matches.</td></tr>'}</tbody></table></div></section>`;
  L.innerHTML=head+now+strip+insHTML+`<div class="ac-grid">${daily}${heat}${pg}<div class="ac-side">${dev}${roles}</div></div>`+users+logT+(d.truncated?'<p class="muted">Showing the most recent 80,000 events.</p>':'')+actModal(d);
}

/* ---------- events ---------- */
function arm(btn){if(btn.dataset.armed)return true;btn.dataset.armed='1';btn.classList.add('armed');const t=btn.textContent;btn.textContent='Click again to confirm';setTimeout(()=>{if(btn.isConnected){delete btn.dataset.armed;btn.classList.remove('armed');btn.textContent=t}},4000);return false}

function toggleDetail(r){const o=!r.classList.contains('open');r.classList.toggle('open',o);r.setAttribute('aria-expanded',String(o))}
document.addEventListener('click',e=>{const r=e.target.closest('[data-detail]');if(!r||e.target.closest('a,button,input,select,textarea,[data-act],.rkdetail'))return;toggleDetail(r)});
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('[data-detail]')){e.preventDefault();toggleDetail(e.target)}else if((e.key==='Enter'||e.key===' ')&&e.target.matches&&e.target.matches('.rkr.jump')){e.preventDefault();e.target.click()}});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;const a=b.dataset.act;
  if(a==='go'){e.preventDefault();if(b.closest('.tabbar')&&navigator.vibrate)try{navigator.vibrate(6)}catch(x){}go(b.dataset.route,b.dataset.param)}
  else if(a==='sheet-open'){sheetOpen()}
  else if(a==='sheet-close'){sheetClose()}
  else if(a==='side-toggle')toggleSide();
  else if(a==='pv-retry')b.dataset.k.split(',').forEach(k=>pvRun(k,true));
  else if(a==='dtab'){const t=b.dataset.t;go(t,null,t!=='dash')}
  else if(a==='dash-retry')b.dataset.k.split(',').forEach(k=>dashRun(k,true,S.dash.tok));
  else if(a==='dash-refresh')loadDash(true,false);
  else if(a==='priv-all'||a==='priv-none'){const u=userById(b.dataset.id);if(u)privSave(u.id,a==='priv-all'?GRANT.map(g=>g[0]):[])}
  else if(a==='zoom'){e.preventDefault();e.stopPropagation();zoomOpen(b.dataset.src,b.dataset.cap)}
  else if(a==='zoom-close')zoomClose();
  else if(a==='dx-all')dAllModal(b.dataset.k);
  else if(a==='dx-ins'){if(b.dataset.k==='stock')dStockModal()}
  else if(a==='dxm-close')dxModalClose();
  else if(a==='dash-csv')dashCSV();
  else if(a==='dash-print')window.print();
  else if(a==='dx-set'){S.dash[b.dataset.k]=b.dataset.v;dashFill()}
  else if(a==='ch-toggle'){const k=b.dataset.c+':'+b.dataset.s;S.dash.off[k]=!S.dash.off[k];dashFill()}
  else if(a==='pv-refresh')loadPulse(true).then(()=>{});
  else if(a==='act-days'){S.act.days=Number(b.dataset.n);S.act.data=null;loadAct()}
  else if(a==='act-refresh'){S.act.data=null;loadAct()}
  else if(a==='act-open'){S.act.open=b.dataset.id;renderAct()}
  else if(a==='act-close'){S.act.open='';renderAct()}
  else if(a==='act-log'){S.act.log=b.dataset.n;renderAct()}
  else if(a==='act-metric'){S.act.metric=b.dataset.k;renderAct()}
  else if(a==='theme-toggle')toggleTheme();
  else if(a==='ov-kpi'){S.ov.open=S.ov.open===b.dataset.k?'':b.dataset.k;S.ov.q='';S.ov.f='';S.ov.who='';S.ov.d='';S.ov.sk='';ovRender()}
  else if(a==='ov-sort'){const i=b.dataset.i;if(String(S.ov.sk)===i)S.ov.sd=S.ov.sd==='asc'?'desc':'asc';else{S.ov.sk=i;S.ov.sd='asc'}ovRender()}
  else if(a==='ov-export'){const L=S.ovLast;if(!L)return;const csv=[L.head,...L.rows].map(r=>r.map(c=>'"'+String(c).replace(/"/g,'""')+'"').join(',')).join('\n'),a2=document.createElement('a');a2.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a2.download='overview-'+L.name+'.csv';a2.click();setTimeout(()=>URL.revokeObjectURL(a2.href),2000)}
  else if(a==='ov-clear-sub'){S.ov.q='';S.ov.f='';S.ov.who='';S.ov.d='';S.ov.sk='';ovRender()}
  else if(a==='ov-reset'){S.ov.role='';S.ov.period='all';ovRender()}
  else if(a==='ov-tab'){const id=b.dataset.sec,el=document.getElementById(id);if(!el)return;ovLock=Date.now()+900;ovMark(id);ovSetHash(id);el.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})}
  else if(a==='pwa-install')pwaInstall();
  else if(a==='sync-all')syncAll();
  else if(a==='logout'){document.body.classList.remove('sheet-on');logout()}
  else if(a==='pw-toggle')togglePw(b);
  else if(a==='pr-open'){const id=b.dataset.id;S.pr.open.has(id)?S.pr.open.delete(id):S.pr.open.add(id);update()}
  else if(a==='pr-expand'){const ppl=S.users.filter(u=>u.role!=='super_admin');if(S.pr.open.size>=ppl.length)S.pr.open.clear();else ppl.forEach(u=>S.pr.open.add(u.id));update()}
  else if(a==='pr-preset'){const u=userById(b.dataset.id);if(u){const p=PR_PRESETS.find(x=>x[0]===b.dataset.p);const keep=(u.reports||[]).filter(k=>k==='sheet'||k==='quote');privSave(u.id,p?prNormal(new Set([...p[2],...keep])):[])}}
  else if(a==='avatar-edit'){document.body.classList.remove('sheet-on');showAvatarMaker(false)}
  else if(a==='av-tab'){S.av.tab=b.dataset.t;renderAv()}
  else if(a==='av-set'){S.av.cfg[b.dataset.k]=b.dataset.v;if(b.dataset.k==='g')avGender(b.dataset.v);renderAv()}
  else if(a==='av-rand'){S.av.cfg=randomAvatar(S.av.cfg.g);renderAv()}
  else if(a==='av-undo'){if(S.av.hist.length){S.av.cfg=S.av.hist.pop();renderAv(true)}}
  else if(a==='av-save')saveAvatar(b);
  else if(a==='av-cancel'){S.av=null;S.lastJson='';showApp()}
  else if(a==='shop-sync')runSync();
  else if(a==='ev-reload')loadEval();
  else if(a==='ev-csv')evCsv();
  else if(a==='ev-open'){const id=b.dataset.id;S.ev.open.has(id)?S.ev.open.delete(id):S.ev.open.add(id);renderEval(true)}
  else if(a==='ev-quick'){const i=b.closest('.rate').querySelector('.ev-rate');i.value=b.dataset.v;i.focus()}
  else if(a==='ev-save-speed'){const i=b.parentElement.querySelector('.ev-speed');evPost({action:'speed',instructionId:i.dataset.ins,userId:i.dataset.user,score:i.value===''?null:i.value},'Speed saved')}
  else if(a==='ev-save-rate'){const i=b.parentElement.querySelector('.ev-rate');evPost({action:'rate',submissionId:i.dataset.id,rating:i.value===''?null:i.value},'Accuracy saved')}
  else if(a==='ev-save-beh'){const tr=b.closest('.behrow'),sc=tr.querySelector('.ev-beh'),nt=tr.querySelector('.ev-note');evPost({action:'behaviour',month:S.ev.month,userId:sc.dataset.user,score:sc.value===''?null:sc.value,note:nt.value},'Behaviour saved')}
  else if(a==='shop-reload')loadShop();
  else if(a==='shop-month'||a==='od-month'||a==='meta-month'){const [y,m]=b.dataset.m.split('-').map(Number);if(perMonth(y,m))perReload()}
  else if(a==='per-mode'){const md=b.dataset.mode,P=S.per,t=todayStr(),e=P.to||t,y=+e.slice(0,4),m=+e.slice(5,7);
    if(md==='day')perSet('day',e,e);else if(md==='month')perMonth(y,m);else if(md==='quarter')perQuarter(y,Math.floor((m-1)/3)+1);else{P.mode='custom'}
    perReload()}
  else if(a==='note-all'){await markRead(unreadNotes().map(c=>c.id));update()}
  else if(a==='open-note'){
    const c=S.comments.find(x=>x.id===b.dataset.id);if(!c)return;const sub=S.subs.find(x=>x.id===c.submissionId);
    markRead([c.id]);if(!sub){toast('That task was deleted');update();return}
    S.thr[sub.id]=true;if(sub.instructionId)go('ins',sub.instructionId);else go(isAdmin()?'content':'uploads');update();
    setTimeout(()=>{const el=document.getElementById('sub-'+sub.id);if(el){el.scrollIntoView({behavior:'smooth',block:'center'});el.classList.add('flash');setTimeout(()=>el.classList.remove('flash'),2500)}},80);
  }
  else if(a==='thr'){S.thr[b.dataset.id]=!S.thr[b.dataset.id];update()}
  else if(a==='am-open'){S.amend=b.dataset.id;update()}
  else if(a==='am-cancel'){delete S.draft['am-'+S.amend];S.amend=null;update()}
  else if(a==='am-save'){
    const id=b.dataset.id,err=$('#am-e-'+id),note=$('#am-n-'+id).value.trim(),inp=document.querySelector('[data-amfile="'+id+'"]'),files=[...(inp.files||[])];
    const bad=files.filter(f=>{const t=TYPES[(f.name.split('.').pop()||'').toLowerCase()];return !t||f.size>(t==='image/svg+xml'?2:20)*1048576});
    if(bad.length){err.textContent='Not supported or too large: '+bad.map(f=>f.name).join(', ');return}
    b.disabled=true;const done=[];
    try{
      for(let i=0;i<files.length;i++){b.textContent=`Uploading ${i+1} of ${files.length}…`;const f=files[i],type=TYPES[(f.name.split('.').pop()||'').toLowerCase()];const r=await upload(f.name,f,{access:'public',handleUploadUrl:'/api/upload',contentType:type});done.push({url:r.url,name:f.name,type,size:f.size})}
      await api('PUT','/api/submissions',{id,note,addFiles:done});
      delete S.draft['am-'+id];S.amend=null;S.lastJson='';await sync();update();toast('Task amended. The old version is kept in the history.');
    }catch(x){err.textContent=x.message||'Could not save. Try again.';b.disabled=false;b.textContent='Save changes'}
  }
  else if(a==='rep-stat'){const box=b.closest('.repin'),k=b.dataset.k,det=box.querySelector('.repdet[data-k="'+k+'"]'),was=det&&!det.hidden;
    box.querySelectorAll('.repdet').forEach(d=>d.hidden=true);box.querySelectorAll('.rs').forEach(x=>{x.classList.remove('on');x.setAttribute('aria-expanded','false')});
    if(det&&!was){det.hidden=false;b.classList.add('on');b.setAttribute('aria-expanded','true');box.querySelectorAll('.rs[data-k="'+(k==='invoices'?'invoices':k)+'"]').forEach(x=>x.classList.add('on'))}}
  else if(a==='see-more'){S.more[b.dataset.id]=!S.more[b.dataset.id];S.route==='meta'?renderMeta():S.route==='odoo'?renderOdoo():renderShop()}
  else if(a==='xb-jump'){const el=document.getElementById('xb-ch-'+b.dataset.i);if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'})}
  else if(a==='xb-send'){const sec=((S.od.data&&S.od.data.sections)||[]).find(x=>x.id==='actions'),x=sec&&sec.items[+b.dataset.i];if(x){S.sendDraft={title:String(x.brief?x.brief.title:x.title).slice(0,120),body:x.brief?x.brief.body:x.detail,priority:x.tone==='bad'?'urgent':'high',days:3};go('send')}}
  else if(a==='tpl'){const el=$('#in-b'),tp=BRIEF_TPL[b.dataset.k];if(el&&tp&&(!el.value.trim()||arm(b))){el.value=tp[1];delete b.dataset.armed;b.classList.remove('armed');b.textContent=tp[0];el.focus();briefQ()}}
  else if(a==='gr-rep'){S.od.grep=b.dataset.rep||'';renderOdoo();const el=document.getElementById(b.closest('.gr-rep')?'gr-tasks':'');if(el&&el.scrollIntoView)el.scrollIntoView({block:'start'})}
  else if(a==='gr-jump'){const el=document.getElementById('gr-'+b.dataset.k);if(el&&el.scrollIntoView)el.scrollIntoView({behavior:'smooth',block:'start'})}
  else if(a==='gm-start')gmStart();
  else if(a==='gm-pick')gmPick(+b.dataset.i);
  else if(a==='gm-next')gmNext();
  else if(a==='tg-sort'){S.tg.sort=b.dataset.v;S.tg.n=15;tgRefresh(true)}
  else if(a==='tg-more'){S.tg.n+=15;tgRefresh()}
  else if(a==='gr-drop-by'){S.grDrop.by=b.dataset.v;S.grDrop.n=8;grDropRefresh(true)}
  else if(a==='gr-drop-sort'){S.grDrop.sort=b.dataset.v;S.grDrop.n=8;grDropRefresh(true)}
  else if(a==='gr-drop-more'){S.grDrop.n+=8;grDropRefresh()}
  else if(a==='gr-tm-rep'){S.grTm.rep=b.dataset.v;grTmRefresh(true)}
  else if(a==='gr-tm-rng'){S.grTm.from=b.dataset.v;S.grTm.to='';grTmRefresh(true)}
  else if(a==='gr-city-rep'){S.grCity.rep=b.dataset.v;S.grCity.n=12;grCityRefresh(true)}
  else if(a==='gr-city-sort'){S.grCity.sort=b.dataset.v;S.grCity.n=12;grCityRefresh(true)}
  else if(a==='gr-city-more'){S.grCity.n+=12;grCityRefresh()}
  else if(a==='fc-mon'){fcMonOpen(Number(b.dataset.pid),b.dataset.m)}
  else if(a==='fc-mon-x'){S.fc.mon=null;fcRefresh('list')}
  else if(a==='fc-st'){S.fc.st=b.dataset.v;S.fc.n=25;S.fc.open=null;fcRefresh('ctl')}
  else if(a==='fc-sort'){S.fc.sort=b.dataset.v;S.fc.n=25;fcRefresh('ctl')}
  else if(a==='fc-z'){S.fc.z=Number(b.dataset.v)||1.65;fcSave();fcRefresh('all')}
  else if(a==='fc-open'){const id=Number(b.dataset.pid);S.fc.open=S.fc.open===id?null:id;fcRefresh('list')}
  else if(a==='fc-more'){S.fc.n+=25;fcRefresh('list')}
  else if(a==='fc-csv'){fcCsv()}
  else if(a==='gr-send1'){const gs=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='growth');if(gs&&!gs.error){const t=grTasks(grData(gs,S.od.grep||'')).find(x=>x.id===+b.dataset.i);if(t){S.sendDraft={title:t.title.slice(0,120),body:`Task for ${t.rep}, found in the Odoo numbers on ${gs.asOf} (worth about ${fv(t.value,'money')}).\n\n${t.why}\n\nThe numbers behind it:\n${grProofText(t)}${(S.grNotes||{})[t.key]?'\n\nMeeting notes so far:\n'+S.grNotes[t.key].note:''}\n\nPlease do it and reply with what happened.`,priority:t.cash?'normal':'high',days:5};go('send')}}}
  else if(a==='gr-send'){const gs=((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='growth'),r=b.dataset.rep;if(gs&&!gs.error){const ts=grTasks(grData(gs,r)).filter(t=>t.rep===r).slice(0,8);if(ts.length){S.sendDraft={title:('Growth tasks for '+r).slice(0,120),body:`These are the biggest sales opportunities for ${r}, found in the Odoo numbers on ${gs.asOf}. Please work through them in this order and reply with what happened on each one.\n\n`+ts.map((t,i)=>`${i+1}. ${t.title} (${fv(t.value,'money')})\n   ${t.why}`).join('\n\n'),priority:'high',days:7};go('send')}}}
  else if(a==='per-quick'){const r=quickRanges().find(x=>x[0]===b.dataset.k);if(r&&perSet(r[2],r[3],r[4]))perReload()}
  else if(a==='rep-open'){S.od.rep=b.dataset.rep;renderOdoo();window.scrollTo(0,0)}
  else if(a==='rep-close'){S.od.rep='';renderOdoo();window.scrollTo(0,0)}
  else if(a==='rep-send'){const pp=((S.od.data&&S.od.data.sections)||[]).flatMap(x=>x.people||[]).find(x=>x.name===b.dataset.rep);if(pp){const g=pp.targetPct!==null&&pp.targetPct!==undefined;S.sendDraft={title:('Follow up: '+pp.name).slice(0,120),body:`Please review the numbers for ${pp.name}: ${fmtNum(pp.cur.orders)} orders, ${fmtNum(pp.distributors)} distributors${g?', '+Math.round(pp.targetPct)+'% of target':''}. Agree the next steps and report back.`,priority:'high',days:3};go('send')}}
  else if(a==='od-more'){S.od.more=!S.od.more;renderOdoo()}
  else if(a==='od-tab'){S.od.rep='';S.od.tab=b.dataset.tab;(S.od.last=S.od.last||{})[odGroup(S.od.tab)[0]]=S.od.tab;S.od.err='';loadOdoo()}
  else if(a==='od-refresh')loadOdoo(undefined,true);
  else if(a==='trk-start')trkConsent();
  else if(a==='trk-later'){S.trk.later=true;trkPill()}
  else if(a==='mp-person'){S.mp.sel=b.dataset.id;S.mp.date=S.mp.today||'';mpLoadDay();mpRender()}
  else if(a==='mp-car'){const c=(S.mp.data&&S.mp.data.cars||[]).find(x=>x.id===b.dataset.id);if(c&&S.mp.map&&(c.lat||c.lng))S.mp.map.setView([c.lat,c.lng],15)}
  else if(a==='mp-back'){S.mp.sel='';S.mp.day=null;mpRender();mpDraw()}
  else if(a==='mp-stop'){const st=S.mp.day&&S.mp.day.stops[+b.dataset.i];if(st&&S.mp.map)S.mp.map.setView([st.lat,st.lng],16)}
  else if(a==='lv-open'){const k=b.dataset.rep;S.lv.open.has(k)?S.lv.open.delete(k):S.lv.open.add(k);renderOdoo()}
  else if(a==='rd-open'){const k=b.dataset.rep;S.rd.open.has(k)?S.rd.open.delete(k):S.rd.open.add(k);renderOdoo()}
  else if(a==='rd-f'){S.rd.f[b.dataset.rep]=b.dataset.f;renderOdoo()}
  else if(a==='pl-growth'){S.pl.g=+b.dataset.g;renderOdoo()}
  else if(a==='pl-open'){const k=b.dataset.rep;S.pl.open.has(k)?S.pl.open.delete(k):S.pl.open.add(k);renderOdoo()}
  else if(a==='pl-acts'){const k=b.dataset.rep;S.pl.acts.has(k)?S.pl.acts.delete(k):S.pl.acts.add(k);renderOdoo()}
  else if(a==='pl-suggest')plSuggest(b.dataset.rep);
  else if(a==='pl-save')plSave(b.dataset.rep,b);
  else if(a==='po-month'){S.pol.m=b.dataset.m;S.pol.edit=false;S.pol.draft=null;loadOdoo()}
  else if(a==='po-edit'){const sec=poSec();if(sec){S.pol.draft=JSON.parse(JSON.stringify(sec.policy));S.pol.edit=true;renderOdoo()}}
  else if(a==='po-cancel'){S.pol.edit=false;S.pol.draft=null;renderOdoo()}
  else if(a==='po-save')poSave(b);
  else if(a==='po-add'){S.pol.draft.people.push({name:'New person',channel:(S.pol.draft.channels[0]||{}).key||'ground',target:0,odoo:''});renderOdoo()}
  else if(a==='po-del'){S.pol.draft.people.splice(+b.dataset.i,1);renderOdoo()}
  else if(a==='po-view'){S.pol.view=b.dataset.v;const y=window.scrollY;renderOdoo();window.scrollTo(0,y)}
  else if(a==='po-send')poSend(b.dataset.n);
  else if(a==='pr2-month'){S.pr2.m=b.dataset.m;loadOdoo()}
  else if(a==='pr2-view'||a==='pr2-show'){S.pr2[a==='pr2-view'?'view':'show']=b.dataset.v;const y=window.scrollY;renderOdoo();window.scrollTo(0,y)}
  else if(a==='pr2-bonus')prBonus(b.dataset.k,b);
  else if(a==='pr2-csv')prCsv();
  else if(a==='pl-send')plSend(b.dataset.rep);
  else if(a==='lv-month'){S.lv.m=b.dataset.m;loadOdoo()}
  else if(a==='lv-meas'){S.lv.x=b.dataset.x;loadOdoo()}
  else if(a==='lv-sort'){S.lv.sort=b.dataset.s;renderOdoo()}
  else if(a==='lv-feed'){S.lv.feed=b.dataset.f;renderOdoo()}
  else if(a==='meta-tab'){S.meta.tab=b.dataset.tab;S.meta.err='';loadMeta()}
  else if(a==='meta-refresh')loadMeta(undefined,true);
  else if(a==='meta-toggle'){if(S.meta.busy||!arm(b))return;await metaWrite({action:'status',id:b.dataset.id,status:b.dataset.to},b.dataset.to==='PAUSED'?'Campaign paused':'Campaign resumed')}
  else if(a==='meta-budget'){if(S.meta.busy)return;const i=document.querySelector('.mbud[data-id="'+b.dataset.id+'"]');if(!i||!(Number(i.value)>0)){toast('Enter a daily budget above zero');return}if(!arm(b))return;await metaWrite({action:'budget',id:b.dataset.id,amount:Number(i.value)},'Daily budget saved')}
  else if(a==='ov-seg'){S.shop[b.dataset.k]=b.dataset.v;const y=window.scrollY;renderShop();window.scrollTo(0,y)}
  else if(a==='sheet-save'){const t=(document.getElementById('sheet-text')||{}).value||'';if(!t.trim()){toast('Paste the sheet first');return}sheetSend(parseDelim(t),'')}
  else if(a==='sheet-clear'){if(!arm(b))return;shWrite({clear:true},'The sheet was cleared')}
  else if(a==='sh-imp'){shS().imp=!shS().imp;renderShop()}
  else if(a==='sh-log'){shS().log=!shS().log;renderShop()}
  else if(a==='sh-pick'){const H=shS();H.sheet=H.sheet===b.dataset.n?null:b.dataset.n;H.n=50;H.sel.clear();renderShop()}
  else if(a==='sh-pick-all'){const H=shS();H.sheet=null;H.n=50;renderShop()}
  else if(a==='sh-ren'){shS().ren=b.dataset.n;renderShop();setTimeout(()=>{const i=document.getElementById('sh-ren');if(i){i.focus();i.select()}},0)}
  else if(a==='sh-ren-cancel'){shS().ren='';renderShop()}
  else if(a==='sh-ren-save'){const to=((document.getElementById('sh-ren')||{}).value||'').trim();if(!to){toast('Type a name');return}const H=shS(),from=b.dataset.n;shWrite({renameSheet:{from,to}},'Sheet renamed',()=>{H.ren='';if(H.sheet===from)H.sheet=to})}
  else if(a==='sh-del-sheet'){if(!arm(b))return;const H=shS(),n=b.dataset.n;shWrite({removeSheet:n},'Sheet deleted',()=>{if(H.sheet===n)H.sheet=null;H.sel.clear()})}
  else if(a==='sh-mode'){shS().mode=b.dataset.k;renderShop()}
  else if(a==='sh-replace'){shS().replace=b.checked;renderShop()}
  else if(a==='sh-filter'){const H=shS();H.f=b.dataset.f;H.n=50;shRender()}
  else if(a==='sh-more'){shS().n+=50;shRender()}
  else if(a==='sh-sel'){const H=shS();b.checked?H.sel.add(b.dataset.id):H.sel.delete(b.dataset.id);shRender()}
  else if(a==='sh-sel-all'){const H=shS();shRows(S.an.shSec).slice(0,H.n).forEach(r=>b.checked?H.sel.add(r.id):H.sel.delete(r.id));shRender()}
  else if(a==='sh-sel-none'){shS().sel.clear();shRender()}
  else if(a==='sh-edit'){shS().edit=b.dataset.id;shRender();const i=document.getElementById('she-status');if(i)i.focus()}
  else if(a==='sh-edit-cancel'){shS().edit='';shRender()}
  else if(a==='sh-edit-save'){const g=i=>(document.getElementById(i)||{}).value;shWrite({edit:{id:b.dataset.id,label:g('she-no'),status:g('she-status'),fee:g('she-fee')}},'Order updated',()=>{shS().edit=''})}
  else if(a==='sh-del'){if(!arm(b))return;shWrite({remove:[b.dataset.id]},'Order deleted',()=>shS().sel.delete(b.dataset.id))}
  else if(a==='sh-del-sel'){const ids=[...shS().sel];if(!ids.length)return;if(!arm(b))return;shWrite({remove:ids},ids.length===1?'Order deleted':ids.length+' orders deleted',()=>shS().sel.clear())}
  else if(a==='sh-one'){const g=i=>((document.getElementById(i)||{}).value||'').trim();if(!g('sh1-no')){toast('Type the order number');return}sheetSend([[g('sh1-no'),g('sh1-status'),'','',g('sh1-fee')]],'')}
  else if(a==='sh-export'){const rows=(S.an.shSec&&S.an.shSec.rows)||[];const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';const csv='﻿'+['Order,Date,Courier status,Sheet,Result,Shipping fee,In Shopify',...rows.map(r=>[q(r.no),q(r.date),q(r.status),q(r.src||'Earlier upload'),q(r.result),r.fee,r.matched?'yes':'no'].join(','))].join('\r\n');const u=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const l=document.createElement('a');l.href=u;l.download='courier-sheet.csv';document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
  else if(a==='an-tab'){S.an.tab=b.dataset.tab;S.an.err='';if(S.an.tab==='overview'){if(!S.shop.data)loadShop();else renderShop()}else loadAn()}
  else if(a==='an-refresh')loadAn(true);
  else if(a==='sel-file'){b.checked?S.sel.add(b.dataset.url):S.sel.delete(b.dataset.url);syncChecks()}
  else if(a==='sel-sub'){const s=S.subs.find(x=>x.id===b.dataset.id);if(s){const urls=(s.files||[]).map(f=>f.url);const allOn=urls.every(u=>S.sel.has(u));urls.forEach(u=>allOn?S.sel.delete(u):S.sel.add(u));syncChecks()}}
  else if(a==='sel-page'){document.querySelectorAll('input[data-act="sel-file"]').forEach(c=>S.sel.add(c.dataset.url));syncChecks()}
  else if(a==='sel-clear'){S.sel.clear();syncChecks()}
  else if(a==='dl-zip')downloadSelected();
  else if(a==='unpick'){S.picked[b.dataset.kind].splice(+b.dataset.i,1);renderPicked(b.dataset.kind)}
  else if(a==='pick-role'){b.checked?S.sendRoles.add(b.value):S.sendRoles.delete(b.value);updateSendCount()}
  else if(a==='pick-user'){b.checked?S.sendUsers.add(b.value):S.sendUsers.delete(b.value);updateSendCount()}
  else if(a==='pw-open'){S.pwOpen=b.dataset.id;update();$('#pw-'+b.dataset.id)?.focus()}
  else if(a==='pw-close'){S.pwOpen=null;update()}
  else if(a==='del-user'){if(!arm(b))return;try{await api('DELETE','/api/users?id='+encodeURIComponent(b.dataset.id));await sync();toast('User removed')}catch(x){toast(x.message||'Could not remove the user')}}
  else if(a==='del-ins'){if(!arm(b))return;try{await api('DELETE','/api/instructions?id='+encodeURIComponent(b.dataset.id));await sync();toast('Instruction deleted');go('send')}catch(x){toast(x.message||'Could not delete')}}
  else if(a==='del-sub'){if(!arm(b))return;try{await api('DELETE','/api/submissions?id='+encodeURIComponent(b.dataset.id));await sync();toast('Deleted')}catch(x){toast(x.message||'Could not delete')}}
});
document.addEventListener('submit',async e=>{
  if(e.target.id==='ev-settings'){e.preventDefault();const f=new FormData(e.target);evPost({action:'settings',weights:{speed:f.get('speed'),accuracy:f.get('accuracy'),behaviour:f.get('behaviour')}},'Weights saved');return}
  if(e.target.id!=='an-manual')return;e.preventDefault();
  const values={};new FormData(e.target).forEach((v,k)=>{values[k]=v});
  S.an.saving=true;renderShop();
  try{await api('POST','/api/analytics',{month:S.an.data&&S.an.data.month,values});Object.keys(S.an.cache).forEach(k=>{if(k.startsWith('experience|'))delete S.an.cache[k]});S.an.saving=false;toast('Saved');await loadAn(false)}
  catch(x){S.an.saving=false;toast(x.message||'Could not save');renderShop()}
});
document.addEventListener('keydown',e=>{
  if(e.key!=='Enter')return;const el=e.target;if(!el.matches||!el.matches('.ev-speed,.ev-rate,.ev-beh,.ev-note'))return;
  e.preventDefault();const host=el.closest('.rline,.rate,.behrow');const btn=host&&host.querySelector('[data-act^="ev-save"]');if(btn)btn.click();
});
document.addEventListener('change',async e=>{
  const t=e.target;
  if(t.id==='sheet-file'&&t.files&&t.files[0]){const f=t.files[0];try{const rows=/\.xlsx$/i.test(f.name)?parseXlsx(await f.arrayBuffer()):parseDelim(await f.text());t.value='';sheetSend(rows,f.name)}catch(x){toast(x.message||'Could not read that file')}return}
  if(t.matches('input[type=file][data-kind]')){addFiles(t.dataset.kind,[...t.files]);t.value=''}
  else if(t.id==='mc-m'||t.id==='mc-y'){if(t.id==='mc-m')S.mc.key=t.value;else{const k=S.mc.keys.filter(k=>k.startsWith(t.value)).sort();const cur=(S.mc.key||perMonthSel()||'').slice(5);S.mc.key=k.find(x=>x.slice(5)===cur)||k[k.length-1]||S.mc.key}S.route==='odoo'?renderOdoo():renderShop()}
  else if(t.dataset&&t.dataset.perx){perChange(t)}
  else if(t.id&&t.id.startsWith('per-')){if((t.id==='per-q'||t.id==='per-y')&&S.per.mode==='quarter'){const q=+(document.getElementById('per-q').value),y=+(document.getElementById('per-y').value);if(!perQuarter(y,q)){toast('That quarter has not started yet');perRender();return}perReload()}else perChange(t)}
  else if(t.id==='ev-month'){loadEval(t.value)}
  else if(t.id==='shop-metric'){S.shop.metric=t.value;renderShop()}
  else if(t.dataset.act==='an-metric'){S.an.metric[t.dataset.id]=t.value;S.route==='meta'?renderMeta():S.route==='odoo'?renderOdoo():renderShop()}
  else if(t.id==='act-sort'){S.act.sort=t.value;renderAct()}
  else if(t.id==='act-user'){S.act.user=t.value;renderAct()}
  else if(t.id==='act-kind'){S.act.kind=t.value;renderAct()}
  else if(t.id==='f-role'){S.fRole=t.value;update()}
  else if(t.id==='f-user'){S.fUser=t.value;update()}
  else if(t.id==='f-kind'){S.fKind=t.value;update()}
  else if(t.dataset.pr){const u=userById(t.dataset.pr);if(u)prToggle(u,t.dataset.k,t.checked)}
  else if(t.dataset.prcopy){const u=userById(t.dataset.prcopy),src=userById(t.value);if(u&&src){privSave(u.id,[...(src.reports||[])]);toast(`Copied ${src.username}'s access`)}}
  else if(t.id==='pr-role'){S.pr.role=t.value;prFilter()}
  else if(t.dataset.priv){const u=userById(t.dataset.priv);if(u){const set=new Set(Array.isArray(u.reports)?u.reports:[]);t.checked?set.add(t.dataset.k):set.delete(t.dataset.k);privSave(u.id,[...set])}}
  else if(t.dataset.act==='set-role'){const u=userById(t.dataset.id);try{await api('PATCH','/api/users',{id:t.dataset.id,role:t.value});await sync();toast(`${u.username} is now ${ROLE[t.value].label}`)}catch(x){toast(x.message||'Could not change the role');update()}}
});
['dragover','dragleave','drop'].forEach(ev=>document.addEventListener(ev,e=>{const d=e.target.closest&&e.target.closest('.drop');if(!d)return;e.preventDefault();
  if(ev==='dragover')d.classList.add('over');else d.classList.remove('over');
  if(ev==='drop'&&S.assets)addFiles(d.id.replace('drop-',''),[...e.dataTransfer.files])}));
document.addEventListener('error',e=>{if(e.target.tagName==='IMG')e.target.closest('.thumb')?.classList.add('broken')},true);

document.addEventListener('input',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.dxq&&S.route==='dash'){S.dash[t.dataset.dxq]=t.value;const L=document.getElementById('dx-prods');if(L)L.innerHTML=dProdList();return}if(t&&t.dataset&&t.dataset.dx&&S.route==='dash'){S.dash[t.dataset.dx]=t.type==='checkbox'?t.checked:t.value;dashFill();return}if(t.dataset&&t.dataset.draft)S.draft[t.dataset.draft]=t.value});
document.addEventListener('submit',async e=>{
  const f=e.target.closest('[data-form]');if(!f)return;e.preventDefault();const k=f.dataset.form;
  if(k==='gr-note'){const key=f.dataset.key,note=String(new FormData(f).get('note')||'').trim();api('POST','/api/odoo',{action:'note',key,note}).then(()=>{S.grNotes=S.grNotes||{};if(note)S.grNotes[key]={note,at:Date.now()};else delete S.grNotes[key];toast(note?'Note saved':'Note removed');const li=f.closest('li'),sm=li&&li.querySelector('summary'),fl=sm&&sm.querySelector('.gr-flag');if(sm&&note&&!fl)sm.insertAdjacentHTML('beforeend','<span class="gr-flag">Has a meeting note</span>');else if(fl&&!note)fl.remove()}).catch(x=>toast(x.message||'Could not save the note'));return}
  if(k==='rep-rename'){const to=String(new FormData(f).get('to')||'');if(!to)return;api('POST','/api/odoo',{action:'rename-rep',from:f.dataset.from,to}).then(()=>{S.od.cache={};S.grNotes=null;toast('Moved to '+to);loadOdoo(undefined,true)}).catch(x=>toast(x.message||'Could not move'));return}
  if(k==='rep-target'){const amount=Number(new FormData(f).get('amount')||0);api('POST','/api/odoo',{action:'target',rep:f.dataset.rep,amount}).then(()=>{S.od.cache={};toast(amount?'Target saved':'Target removed');loadOdoo(undefined,true)}).catch(x=>toast(x.message||'Could not save'));return}
  if(k==='setup'){
    const u=$('#su-u').value.trim().replace(/\s+/g,' '),p=$('#su-p').value,p2=$('#su-p2').value,err=$('#su-err');
    if(!validName(u))return err.textContent='Use 2 to 40 characters.';
    if(p.length<4)return err.textContent='Use at least 4 characters.';
    if(p!==p2)return err.textContent='The passwords do not match.';
    err.textContent='';
    try{await api('POST','/api/auth?action=setup',{username:u,password:p});S.lastJson='';S.route='hub';await sync()}catch(x){err.textContent=x.message}
  }
  else if(k==='login'){
    const u=$('#li-u').value.trim().replace(/\s+/g,' '),p=$('#li-p').value,err=$('#li-err');
    err.textContent='';
    if(!u||!p){err.textContent='Enter your username and password.';return}
    const go=f.querySelector('.au-go');if(go){go.disabled=true;go.classList.add('busy')}
    try{await api('POST','/api/auth?action=login',{username:u,password:p});S.lastJson='';S.route='hub';await sync()}catch(x){err.textContent=x.message;f.classList.remove('shake');void f.offsetWidth;f.classList.add('shake')}
    finally{if(go&&go.isConnected){go.disabled=false;go.classList.remove('busy')}}
  }
  else if(k==='cmt'){
    const id=f.dataset.id,t=f.querySelector('textarea'),body=t.value.trim();if(!body)return;
    try{await api('POST','/api/submissions',{action:'comment',submissionId:id,body});delete S.draft['cm-'+id];S.lastJson='';await sync();update()}
    catch(x){toast(x.message||'Could not send')}
  }
  else if(k==='send'){
    const title=$('#in-t').value.trim(),body=$('#in-b').value.trim(),err=$('#in-err');
    if(!S.sendRoles.size&&!S.sendUsers.size)return err.textContent='Choose at least one role or person.';
    const due=$('#in-due').value,dueAt=due?new Date(due+'T23:59:00').getTime():null;
    try{await api('POST','/api/instructions',{title,body,roles:[...S.sendRoles],userIds:[...S.sendUsers],dueAt,priority:$('#in-pri').value});await sync();
      S.sendRoles.clear();S.sendUsers.clear();$('#in-t').value='';$('#in-b').value='';$('#in-due').value='';$('#in-pri').value='normal';briefQ();err.textContent='';f.querySelectorAll('input[type=checkbox]').forEach(c=>c.checked=false);updateSendCount();toast('Instruction sent')}
    catch(x){err.textContent=x.message||'Could not send. Try again.'}
  }
  else if(k==='adduser'){
    const u=$('#nu-u').value.trim().replace(/\s+/g,' '),p=$('#nu-p').value,role=$('#nu-r').value,err=$('#nu-err');
    if(!validName(u))return err.textContent='Use 2 to 40 characters.';
    if(S.users.some(x=>x.usernameLower===u.toLowerCase()))return err.textContent='That username is taken.';
    if(p.length<4)return err.textContent='Use at least 4 characters.';
    try{await api('POST','/api/users',{username:u,password:p,role});await sync();
      $('#nu-u').value='';$('#nu-p').value='';err.textContent='';toast(`Added ${u} as ${ROLE[role].label}`)}catch(x){err.textContent=x.message||'Could not add the user.'}
  }
  else if(k==='pw'){
    const id=f.dataset.id,p=$('#pw-'+id).value,u=userById(id);
    if(p.length<4)return toast('Use at least 4 characters.');
    try{await api('PATCH','/api/users',{id,password:p});
      S.pwOpen=null;await sync();update();toast(`Password changed for ${u.username}`)}catch(x){toast(x.message||'Could not change the password')}
  }
  else if(k==='up-resp')submitUpload('resp');
  else if(k==='up-free')submitUpload('free');
});

(function(){try{let h=location.hash.slice(1);if(h.startsWith('home:')){S.ovSec=S.ovPending=h.slice(5);h='home'}if(h.startsWith('ins-')){S.route='ins';S.param=h.slice(4)}else if(/^(quote|invoice)-/.test(h)){S.route=h.split('-')[0];S.param=h.slice(h.indexOf('-')+1)}else if(['quotes','invoices','warehouse','stock','mkt','meet'].includes(h))S.route=h;else if(['catalog','hub','dash','home','uploads','notes','team','send','content','users','shop','eval','odoo','meta'].includes(h))S.route=h}catch(e){}})();
boot();

/* Side charts (pies and bar panels) can be dragged out of the way. Position is remembered while the page is open; double-click the title to put it back. */
(function(){
  const pos={};let drag=null;
  const keyOf=v=>{const s=v.closest('section,.panel,.an-sec,[data-sec]'),h=s&&s.querySelector('h2,h3');const t=v.querySelector('.viz-t');return [S.route,S.route==='odoo'?S.od.tab:S.route==='meta'?S.meta.tab:S.an.tab,h?h.textContent.trim():'',t?t.textContent.trim():''].join('|')};
  const apply=v=>{if(v.dataset.mv)return;v.dataset.mv='1';const t=v.querySelector('.viz-t');if(t)t.title='Drag to move · double-click to put back';const p=pos[keyOf(v)];if(p)v.style.transform=`translate(${p[0]}px,${p[1]}px)`};
  const scan=()=>document.querySelectorAll('aside.viz:not([data-mv])').forEach(apply);
  let q=0;new MutationObserver(()=>{if(!q)q=requestAnimationFrame(()=>{q=0;scan()})}).observe(document.body,{childList:true,subtree:true});scan();
  document.addEventListener('pointerdown',e=>{const t=e.target.closest&&e.target.closest('aside.viz .viz-t');if(!t||e.button>0)return;const v=t.closest('.viz'),k=keyOf(v),p=pos[k]||[0,0];drag={v,k,x:e.clientX-p[0],y:e.clientY-p[1]};v.classList.add('dragging');try{t.setPointerCapture(e.pointerId)}catch(x){}e.preventDefault()});
  document.addEventListener('pointermove',e=>{if(!drag)return;const p=[e.clientX-drag.x,e.clientY-drag.y];pos[drag.k]=p;drag.v.style.transform=`translate(${p[0]}px,${p[1]}px)`});
  const end=()=>{if(drag){drag.v.classList.remove('dragging');drag=null}};
  document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
  document.addEventListener('dblclick',e=>{const t=e.target.closest&&e.target.closest('aside.viz .viz-t');if(!t)return;const v=t.closest('.viz');delete pos[keyOf(v)];v.style.transform=''});
})();

document.addEventListener('change',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.ov&&S.route==='home'&&isAdmin()){S.ov[t.dataset.ov]=t.value;ovRender()}});

function ovRefreshTable(keepFocus){
  const box=document.querySelector('.ovdet');if(!box||!S.ov.open)return;
  const c=ovCtx(),tmp=document.createElement('div');tmp.innerHTML=ovDetail(S.ov.open,c.team,c.ins,c.subs);
  const nt=tmp.querySelector('.ovtbl'),ot=box.querySelector('.ovtbl');if(ot&&nt)ot.innerHTML=nt.innerHTML;
  const cn=tmp.querySelector('.ovcount'),oc=box.querySelector('.ovcount');if(oc&&cn)oc.textContent=cn.textContent;
  const ct=tmp.querySelector('.ovtool'),ot2=box.querySelector('.ovtool');
  const had=!!ot2.querySelector('[data-act=ov-clear-sub]'),has=!!ct.querySelector('[data-act=ov-clear-sub]');
  if(had!==has){if(has)ot2.insertAdjacentHTML('beforeend','<button class="btn sm ghost" data-act="ov-clear-sub">Clear all</button>');else ot2.querySelector('[data-act=ov-clear-sub]').remove()}
}
document.addEventListener('input',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.ovq&&S.route==='home'){S.ov.q=t.value;ovRefreshTable()}});
document.addEventListener('change',e=>{const t=e.target;if(!t||!t.dataset||S.route!=='home')return;if(t.dataset.ovf){S.ov.f=t.value;ovRefreshTable()}else if(t.dataset.ovw){S.ov.who=t.value;ovRefreshTable()}else if(t.dataset.ovd){S.ov.d=t.value;ovRefreshTable()}});

setInterval(()=>{if(S.route==='act'&&S.me&&!document.hidden&&S.act.data&&!S.act.open)loadAct(true)},60000);

document.addEventListener('input',e=>{const t=e.target;if(t&&t.id==='sh-q'){const H=shS();H.q=t.value;H.n=50;shRender()}});
['dragover','dragleave','drop'].forEach(ev=>document.addEventListener(ev,e=>{const d=e.target.closest&&e.target.closest('.sh-drop');if(!d)return;e.preventDefault();if(ev==='dragover')d.classList.add('over');else d.classList.remove('over');if(ev==='drop'){const f=e.dataTransfer&&e.dataTransfer.files&&e.dataTransfer.files[0];if(f)(async()=>{try{const rows=/\.xlsx$/i.test(f.name)?parseXlsx(await f.arrayBuffer()):parseDelim(await f.text());sheetSend(rows,f.name)}catch(x){toast(x.message||'Could not read that file')}})()}}));
document.addEventListener('input',e=>{const t=e.target;if(t&&(t.id==='in-t'||t.id==='in-b'||t.id==='in-due')&&S.route==='send')briefQ()});

/* ==========================================================================
   Catalogue: every product with its picture, code, barcode, how to use it and design files
   ========================================================================== */
S.cat={data:null,busy:false,err:'',q:'',line:'All',edit:null,shown:''};
async function loadCat(fresh){
  const c=S.cat;if(c.busy)return;c.busy=true;c.err='';
  try{c.data=await api('GET','/api/odoo?catalog=1'+(fresh?'&fresh=1':''),null,60000)}catch(e){c.err=e.message}
  c.busy=false;c.shown='';if(S.route==='catalog')renderCat();
}
const catItem=k=>S.cat.data&&S.cat.data.items.find(i=>i.key===k);
const catImg=i=>(i.photo&&i.photo.url)||i.img||'';
const catPrice=(d,i)=>i.price>0?(d.currency?d.currency+' ':'')+Number(i.price).toLocaleString(undefined,{maximumFractionDigits:2}):'';
/* EAN-13 (and 12-digit UPC) drawn as real bars, so it can be scanned from the screen or a print. */
function ean13(code){
  let d=String(code||'').replace(/\D/g,'');if(d.length===12)d='0'+d;if(d.length!==13)return '';
  const n=d.split('').map(Number),chk=(10-n.slice(0,12).reduce((a,x,i)=>a+x*(i%2?3:1),0)%10)%10;if(chk!==n[12])return '';
  const L=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'],R=L.map(x=>x.replace(/./g,c=>c==='0'?'1':'0')),G=R.map(x=>x.split('').reverse().join(''));
  const P=['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'][n[0]];
  let bits='101';for(let i=1;i<=6;i++)bits+=(P[i-1]==='L'?L:G)[n[i]];bits+='01010';for(let i=7;i<=12;i++)bits+=R[n[i]];bits+='101';
  const m=2,q=14,w=bits.length*m+q*2;let g='';
  for(let i=0;i<bits.length;i++)if(bits[i]==='1'){const guard=i<3||(i>=45&&i<50)||i>=92;g+=`<rect x="${q+i*m}" y="6" width="${m}" height="${guard?70:62}"/>`}
  return `<svg class="bcode" viewBox="0 0 ${w} 92" role="img" aria-label="Barcode ${d}"><rect width="${w}" height="92" fill="#fff"/><g fill="#000">${g}</g><text x="${w/2}" y="88" text-anchor="middle" font-family="monospace" font-size="13" letter-spacing="3" fill="#000">${d}</text></svg>`;
}
function catCard(i,d){
  const img=catImg(i),miss=d.canEdit&&!i.usage;
  return `<button class="cat-card${i.hidden?' off':''}" data-act="cat-open" data-k="${esc(i.key)}"><span class="cat-pic">${img?`<img loading="lazy" src="${esc(picUrl(img,480))}" alt="">`:''}<span class="cat-ph" aria-hidden="true">No picture</span></span>
    <span class="cat-body"><b>${esc(i.name)}</b><span class="mono muted">${esc(i.code||'No code')}${i.barcode?' · '+esc(i.barcode):''}</span>
    <span class="cat-tags"><span class="pill">${esc(i.line)}</span>${i.hidden?'<span class="pill late">Hidden</span>':''}${miss?'<span class="pill soon">No usage brief</span>':''}${i.files.length?`<span class="pill due">${i.files.length} design file${i.files.length===1?'':'s'}</span>`:''}</span></span></button>`;
}
function catGrid(){
  const c=S.cat,d=c.data,q=c.q.trim().toLowerCase();
  let list=d.items;
  if(c.line==='__todo')list=list.filter(i=>!i.usage&&!i.hidden);else if(c.line!=='All')list=list.filter(i=>i.line===c.line);
  if(q)list=list.filter(i=>(i.name+' '+i.code+' '+i.barcode+' '+i.line).toLowerCase().includes(q));
  if(!list.length)return empty('Nothing found',q?'No product matches "'+c.q+'". Try the code, the barcode or part of the name.':'There are no products in this line yet.');
  if(c.line!=='All'||q)return `<div class="cat-grid">${list.map(i=>catCard(i,d)).join('')}</div>`;
  return d.lines.map(l=>{const g=list.filter(i=>i.line===l);return g.length?`<section class="cat-sec"><h2>${esc(l)} <span class="count">${g.length}</span></h2><div class="cat-grid">${g.map(i=>catCard(i,d)).join('')}</div></section>`:''}).join('');
}
function catFilesHtml(files,edit){
  if(!files.length)return edit?'':'<p class="muted">No design files added yet.</p>';
  return `<div class="cat-files">${files.map((f,k)=>{const isImg=/^image\//.test(f.type);return `<div class="cat-file"><a href="${esc(f.url)}" target="_blank" rel="noopener" ${isImg?`data-act="zoom" data-src="${esc(f.url)}" data-cap="${esc(f.name)}"`:''}>${isImg?`<img loading="lazy" src="${esc(f.url)}" alt="">`:`<span class="cat-ext">${esc((f.name.split('.').pop()||'file').slice(0,4).toUpperCase())}</span>`}</a><span class="nm" title="${esc(f.name)}">${esc(f.name)}</span><span class="row" style="gap:6px"><a class="btn sm" href="${esc(f.url)}" download="${esc(f.name)}" target="_blank" rel="noopener">Download</a>${edit?`<button type="button" class="btn sm ghost" data-act="cat-rmfile" data-i="${k}">Remove</button>`:''}</span></div>`}).join('')}</div>`;
}
function catDetail(i,d){
  const img=catImg(i),bc=ean13(i.barcode),price=catPrice(d,i),desc=i.description||i.odooDesc;
  return `<button class="btn ghost back" data-act="go" data-route="catalog">← Back to the catalogue</button>
  <div class="cat-detail"><div class="cat-big">${img?`<img src="${esc(picUrl(img,1000))}" alt="${esc(i.name)}" data-act="zoom" data-src="${esc(picUrl(img,1600))}" data-cap="${esc(i.name)}">`:''}<span class="cat-ph" aria-hidden="true">No picture yet</span></div>
    <div class="cat-info"><div class="row" style="gap:8px"><span class="pill">${esc(i.line)}</span>${i.hidden?'<span class="pill late">Hidden from the team</span>':''}${i.custom?'<span class="pill due">Added by hand</span>':''}</div>
      <h1>${esc(i.name)}</h1>
      <dl class="cat-facts"><div><dt>Code</dt><dd class="mono">${esc(i.code||'–')}</dd></div>${price?`<div><dt>Price</dt><dd>${esc(price)}</dd></div>`:''}${i.group?`<div><dt>Odoo category</dt><dd>${esc(i.group)}</dd></div>`:''}</dl>
      <div class="cat-bc"><span class="eyebrow">Barcode</span>${i.barcode?(bc||`<b class="mono">${esc(i.barcode)}</b><small class="muted">Shown as a number only: it is not a standard 13-digit barcode.</small>`):'<span class="muted">No barcode in Odoo yet.</span>'}${i.barcode?`<button class="btn sm" data-act="cat-copy" data-v="${esc(i.barcode)}">Copy number</button>`:''}</div>
      ${d.canEdit?`<div class="row" style="gap:8px"><button class="btn primary" data-act="cat-edit" data-k="${esc(i.key)}">Edit this product</button></div>`:''}</div></div>
  <section class="panel"><h2>How to use</h2>${i.usage?`<p class="body-text">${esc(i.usage)}</p>`:'<p class="muted">No usage brief yet.</p>'}</section>
  <section class="panel"><h2>Description</h2>${desc?`<p class="body-text">${esc(desc)}</p>`:'<p class="muted">No description yet.</p>'}</section>
  <section class="panel"><h2>Design files</h2>${catFilesHtml(i.files,false)}</section>`;
}
function catForm(i,d){
  const e=S.cat.edit,isNew=!i,custom=isNew||i.custom,v=k=>esc(i?i[k]||'':'');
  return `<button class="btn ghost back" data-act="cat-cancel">← Cancel</button>
  <form class="panel" data-form="cat"><h2>${isNew?'Add a product by hand':'Edit: '+esc(i.name)}</h2>
    ${custom?`<div class="sendrow"><div class="field"><label for="ct-name">Name</label><input class="input" id="ct-name" maxlength="200" value="${v('name')}" required></div><div class="field"><label for="ct-code">Code</label><input class="input" id="ct-code" maxlength="80" value="${v('code')}"></div><div class="field"><label for="ct-bar">Barcode number</label><input class="input" id="ct-bar" maxlength="40" inputmode="numeric" value="${v('barcode')}"></div></div>`
      :'<p class="muted" style="font-size:.85rem">Name, code, barcode and price come from Odoo. Change them there and they update here.</p>'}
    <div class="field"><label for="ct-line">Line</label><select class="select" id="ct-line">${custom?'':`<option value="">Automatic (from the name: ${esc(guessLineLabel(i))})</option>`}${d.lines.map(l=>`<option value="${esc(l)}" ${i&&!i.auto&&i.line===l?'selected':''}>${esc(l)}</option>`).join('')}</select></div>
    <div class="field"><label for="ct-use">How to use (short brief)</label><textarea class="textarea" id="ct-use" maxlength="3000" placeholder="Who it is for, how much to apply, on wet or dry hair, how often, what to pair it with…">${v('usage')}</textarea></div>
    <div class="field"><label for="ct-desc">Description</label><textarea class="textarea" id="ct-desc" maxlength="6000" style="min-height:140px" placeholder="What it is, key ingredients, benefits, size…">${i?esc(i.description||''):''}</textarea>${i&&i.odooDesc&&!i.description?`<span class="muted" style="font-size:.8rem">Left empty, the catalogue shows the sales description from Odoo.</span>`:''}</div>
    <div class="field"><label for="ct-photo">Product picture</label>${e.photo?`<div class="row" style="gap:10px"><img class="cat-mini" src="${esc(e.photo.url)}" alt=""><button type="button" class="btn sm ghost" data-act="cat-rmphoto">Remove this picture</button></div>`:''}<input class="input" type="file" id="ct-photo" accept="image/png,image/jpeg,image/webp"><span class="muted" style="font-size:.8rem">${custom?'Optional.':'Optional. Without one, the picture from Shopify or Odoo is used.'}</span></div>
    <div class="field"><label for="ct-files">Design files (label, box, artwork, ads)</label>${catFilesHtml(e.files,true)}<input class="input" type="file" id="ct-files" multiple accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.pdf,.mp4,.webm"><span class="muted" style="font-size:.8rem">Images, PDF or video, up to 20 MB each.</span></div>
    <label class="check"><input type="checkbox" id="ct-hide" ${i&&i.hidden?'checked':''}> Hide this product from the team's catalogue</label>
    <div class="row" style="justify-content:space-between">${i&&i.custom?`<button type="button" class="btn ghost" data-act="cat-del" data-k="${esc(i.key)}">Delete product</button>`:'<span></span>'}<button class="btn primary" type="submit">Save</button></div>
    <div class="err" id="ct-err"></div></form>`;
}
const guessLineLabel=i=>i.auto?i.line:'best guess';
function renderCat(fromSync){
  const L=$('#live');if(!L)return;const c=S.cat,d=c.data,key=(S.param||'list')+'|'+(c.edit?'edit':'view')+'|'+(d?'d':'n')+'|'+c.err;
  if(fromSync&&c.shown===key)return;c.shown=key;
  if(!d){L.innerHTML=c.err?`<div class="empty"><b>Could not load the catalogue</b><span>${esc(c.err)}</span><button class="btn" data-act="cat-refresh">Try again</button></div>`:empty('Loading the catalogue…','Reading the products from Odoo. This can take a few seconds.');if(!c.busy&&!c.err)loadCat();return}
  if(c.edit){L.innerHTML=catForm(c.edit.key?catItem(c.edit.key):null,d);return}
  if(S.param){const i=catItem(S.param);L.innerHTML=i?catDetail(i,d):empty('Product not found','It may have been archived in Odoo.')+'<button class="btn" data-act="go" data-route="catalog">Back to the catalogue</button>';return}
  const n=l=>d.items.filter(i=>i.line===l).length,todo=d.items.filter(i=>!i.usage&&!i.hidden).length,chip=(k,l,cnt)=>`<button class="subtab${c.line===k?' on':''}" data-act="cat-line" data-l="${esc(k)}">${esc(l)} <span class="count">${cnt}</span></button>`;
  L.innerHTML=`${d.warn?`<div class="panel" style="border-color:var(--warn)"><p class="body-text">${esc(d.warn)}</p></div>`:''}
    <div class="cat-bar"><input class="input" id="cat-q" type="search" placeholder="Search by name, code or barcode" value="${esc(c.q)}" aria-label="Search the catalogue">${d.canEdit?`<button class="btn" data-act="cat-new">Add a product</button><button class="btn ghost" data-act="cat-refresh">${c.busy?'Refreshing…':'Refresh from Odoo'}</button>`:''}</div>
    <div class="subtabs cat-lines">${chip('All','All products',d.items.length)}${d.lines.filter(l=>n(l)).map(l=>chip(l,l,n(l))).join('')}${d.canEdit&&todo?chip('__todo','Needs a usage brief',todo):''}</div>
    <div id="cat-list">${catGrid()}</div>`;
}
document.addEventListener('input',e=>{if(e.target&&e.target.id==='cat-q'&&S.route==='catalog'){S.cat.q=e.target.value;const g=$('#cat-list');if(g)g.innerHTML=catGrid()}});
document.addEventListener('error',e=>{const t=e.target;if(t&&t.tagName==='IMG'&&t.closest&&t.closest('.cat-pic,.cat-big'))t.remove()},true);
document.addEventListener('click',async e=>{
  const b=e.target.closest&&e.target.closest('[data-act^="cat-"]');if(!b)return;const a=b.dataset.act,c=S.cat;
  if(a==='cat-open')go('catalog',b.dataset.k);
  else if(a==='cat-line'){c.line=b.dataset.l;c.shown='';renderCat()}
  else if(a==='cat-refresh'){c.data=c.data||null;c.shown='';renderCat();loadCat(true)}
  else if(a==='cat-new'){c.edit={key:'',files:[],photo:null};renderCat()}
  else if(a==='cat-edit'){const i=catItem(b.dataset.k);if(i){c.edit={key:i.key,files:i.files.slice(),photo:i.photo||null};renderCat();window.scrollTo(0,0)}}
  else if(a==='cat-cancel'){c.edit=null;renderCat()}
  else if(a==='cat-rmfile'){c.edit.files.splice(+b.dataset.i,1);catKeep()}
  else if(a==='cat-rmphoto'){c.edit.photo=null;catKeep()}
  else if(a==='cat-copy'){try{await navigator.clipboard.writeText(b.dataset.v);toast('Barcode number copied.')}catch(x){toast('Could not copy. Select the number and copy it by hand.')}}
  else if(a==='cat-del'){if(!arm(b))return;try{await api('POST','/api/odoo?catalog=1',{action:'delete',key:b.dataset.k});c.edit=null;S.param=null;await loadCat();toast('Product deleted.')}catch(x){toast(x.message)}}
});
/* Re-draw the edit form without losing what has been typed. */
function catKeep(){const keep={};['ct-name','ct-code','ct-bar','ct-line','ct-use','ct-desc'].forEach(id=>{const el=$('#'+id);if(el)keep[id]=el.value});const hid=$('#ct-hide')&&$('#ct-hide').checked;S.cat.shown='';renderCat();Object.entries(keep).forEach(([id,v])=>{const el=$('#'+id);if(el)el.value=v});if($('#ct-hide'))$('#ct-hide').checked=!!hid}
document.addEventListener('submit',async e=>{
  const f=e.target;if(!f||!f.matches||!f.matches('[data-form="cat"]'))return;e.preventDefault();
  const c=S.cat,ed=c.edit,err=$('#ct-err'),btn=f.querySelector('button[type="submit"]'),val=id=>($('#'+id)?$('#'+id).value:'');
  const pick=el=>el&&el.files?[...el.files]:[],newFiles=pick($('#ct-files')),newPhoto=pick($('#ct-photo'))[0];
  const typeOf=x=>TYPES[(x.name.split('.').pop()||'').toLowerCase()],bad=[...newFiles,...(newPhoto?[newPhoto]:[])].filter(x=>!typeOf(x)||x.size>20*1048576);
  if(bad.length){err.textContent='Not supported or larger than 20 MB: '+bad.map(x=>x.name).join(', ');return}
  btn.disabled=true;err.textContent='';
  try{
    const put=async x=>{const r=await upload(x.name,x,{access:'public',handleUploadUrl:'/api/upload',contentType:typeOf(x)});return {url:r.url,name:x.name,type:typeOf(x),size:x.size}};
    let photo=ed.photo;if(newPhoto){btn.textContent='Uploading the picture…';photo=await put(newPhoto)}
    const files=ed.files.slice();for(let k=0;k<newFiles.length;k++){btn.textContent=`Uploading file ${k+1} of ${newFiles.length}…`;files.push(await put(newFiles[k]))}
    btn.textContent='Saving…';
    const r=await api('POST','/api/odoo?catalog=1',{key:ed.key,name:val('ct-name'),code:val('ct-code'),barcode:val('ct-bar'),line:val('ct-line'),usage:val('ct-use'),description:val('ct-desc'),hidden:!!($('#ct-hide')&&$('#ct-hide').checked),files,photo});
    c.edit=null;S.param=r.key||ed.key;await loadCat();toast('Saved to the catalogue.');
  }catch(x){err.textContent=x.message;btn.disabled=false;btn.textContent='Save'}
});

document.addEventListener('input',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.tgq){S.tg.q=t.value;S.tg.n=15;tgRefresh()}if(t&&t.dataset&&t.dataset.grdq){S.grDrop.q=t.value;S.grDrop.n=8;grDropRefresh()}});

document.addEventListener('change',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.grtm){S.grTm[t.dataset.grtm]=t.value;grTmRefresh(true)}});
document.addEventListener('input',e=>{const t=e.target;if(t&&t.id==='pr-q'){S.pr.q=t.value;prFilter()}});

// =====================================================================================
// Quotations -> approvals (Finance, CEO, Super Admin, any order) -> invoice -> warehouse
// Server: api/_quotes.js through /api/data?q=...
// =====================================================================================
S.qt={list:null,me:null,f:'all',q:'',busy:false,err:'',cur:null,draft:null,dirty:false,inv:null,invs:null,invMe:null,wh:null,whMe:null,whOpen:new Set(),pick:{},ps:[],psMsg:'',cs:[],csOpen:false,currency:'',arm:''};
S.qtc=S.qtc||{};
const QT_SLOTS=[['finance','Finance'],['ceo','CEO'],['super_admin','Super Admin']];
const QT_ST={draft:['Draft','#9CA3AF'],pending:['Pending approval','#E0A24F'],approved:['Approved','#4ADE80'],rejected:['Rejected','#F87171'],invoiced:['Converted to invoice','#B07CE0'],expired:['Expired','#F87171']};
const WH_ST={ready:['Ready for Warehouse','#E0A24F'],preparing:['Preparing','#5B8DEF'],transferred:['Transferred to Distributor','#4ADE80']};
const qtRoutes=['quotes','quote','invoices','invoice','warehouse'];
const qtCreate=()=>isAdmin()||myReports().includes('quote');
const qtSlot=()=>S.me&&['finance','ceo','super_admin'].includes(S.me.role)?S.me.role:null;
const qtAll=()=>!!S.me&&['super_admin','ceo','finance'].includes(S.me.role);
const isWh=()=>!!S.me&&S.me.role==='warehouse';
const qtSeeQuotes=()=>qtCreate()||qtAll();
const qtSeeInv=()=>qtAll()||isWh()||qtCreate();
const qtSeeWh=()=>isWh()||qtAll();
function qtAllowed(r){return r==='quotes'||r==='quote'?qtSeeQuotes():r==='invoices'||r==='invoice'?qtSeeInv():r==='warehouse'?qtSeeWh():true}
function qtNav(){const o=[];if(typeof stSee==='function'&&stSee())o.push(['stock',isAdmin()&&!stLive()?'Stock · preview':'Stock']);if(qtSeeQuotes())o.push(['quotes','Quotations',S.qtc.approve||0]);if(qtSeeInv())o.push(['invoices','Invoices']);if(qtSeeWh())o.push(['warehouse','Warehouse',S.qtc.wh||0]);return o}
const qMoney=(n,c)=>{c=c||S.qt.currency||'EGP';try{return new Intl.NumberFormat(undefined,{style:'currency',currency:c,minimumFractionDigits:2,maximumFractionDigits:2}).format(n||0)}catch(e){return (Number(n)||0).toFixed(2)+' '+c}};
const qNum=n=>(Number(n)||0).toLocaleString(undefined,{maximumFractionDigits:2});
const qDate=t=>t?new Date(t).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'}):'–';
const qTime=t=>t?new Date(t).toLocaleString(undefined,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
const qPill=(st,map=QT_ST)=>{const m=map[st]||[st,'#999'];return `<span class="qt-pill" style="--qc:${m[1]}">${m[0]}</span>`};
const qAv=(id,name)=>{const u=userById(id);return `<span class="qt-who"><span class="qt-av">${avatarSVG(u&&u.avatar)}</span>${esc(name||(u&&u.username)||'')}</span>`};
const qDots=ap=>`<span class="qt-dots">${QT_SLOTS.map(([k,l])=>{const s=(ap&&ap[k]&&ap[k].state)||'pending';return `<i class="${s}" title="${l}: ${s}">${k==='super_admin'?'SA':l[0]}</i>`}).join('')}</span>`;
const qIco={plus:'<path d="M12 5v14M5 12h14"/>',scan:'<path d="M4 7V5a1 1 0 0 1 1-1h2M17 4h2a1 1 0 0 1 1 1v2M20 17v2a1 1 0 0 1-1 1h-2M7 20H5a1 1 0 0 1-1-1v-2M8 8v8M11 8v8M14 8v8M17 8v8"/>',user:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',ok:'<path d="m5 12 4 4 10-10"/>',no:'<path d="M6 6l12 12M18 6 6 18"/>',wait:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',print:'<path d="M7 9V4h10v5M7 17H5a1 1 0 0 1-1-1v-5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5a1 1 0 0 1-1 1h-2"/><rect x="7" y="14" width="10" height="6" rx="1"/>',box:'<path d="M3 8l9-5 9 5v8l-9 5-9-5z"/><path d="M3 8l9 5 9-5M12 13v8"/>',truck:'<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',inv:'<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',back:'<path d="m15 18-6-6 6-6"/>'};
const qi=(k,s=16)=>`<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${qIco[k]||''}</svg>`;

// same money rules as the server (api/_quotes.js priceQuote); the server recalculates on save
function qDisc(base,d){if(!d||d.type==='none')return 0;const v=Math.max(0,Number(d.value)||0);if(d.type==='percent')return Math.round(base*Math.min(100,v))/100;if(d.type==='amount')return Math.round(Math.min(base,v)*100)/100;return 0}
function qPrice(lines,od){const r2=n=>Math.round(n*100)/100;const t0=qTax(arguments[2]),f=t0.mode==='excluded'?1/(1+t0.rate/100):1;const ls=lines.map(l=>{const p=Number(l.price)||0,base=r2(p*f*(Number(l.qty)||0)),disc=qDisc(base,l.discount);return {...l,unit:r2(p*f),listUnit:l.listPrice==null?null:r2(l.listPrice*f),base,disc,net:r2(base-disc)}});const subtotal=r2(ls.reduce((a,l)=>a+l.net,0)),lineDisc=r2(ls.reduce((a,l)=>a+l.disc,0)),orderDisc=qDisc(subtotal,od);const amount=r2(subtotal-orderDisc),tx=qTax(arguments[2]),untaxed=tx.mode==='excluded'?amount:r2(amount/(1+tx.rate/100)),tax=tx.mode==='excluded'?0:r2(amount-untaxed);return {lines:ls,gross:r2(ls.reduce((a,l)=>a+l.base,0)),lineDisc,subtotal,orderDisc,discountTotal:r2(lineDisc+orderDisc),afterDiscount:amount,taxMode:tx.mode,taxRate:tx.rate,untaxed,tax,total:amount}}
function qTax(t){const mode=t&&t.mode==='excluded'?'excluded':'included';const r=t&&t.rate!==undefined&&t.rate!==''&&isFinite(+t.rate)?Math.min(100,Math.max(0,+t.rate)):14;return {mode,rate:r}}
const QT_DAYS=3;
const qBlank=()=>({id:null,no:'',status:'draft',customer:null,lines:[],discount:{type:'none',value:0},tax:{mode:'included',rate:14},notes:'',currency:''});
const qFrom=q=>({id:q.id,no:q.no,status:q.status,createdAt:q.createdAt,customer:q.customer&&q.customer.name?q.customer:null,lines:q.lines.map(l=>({pid:l.pid,name:l.name,code:l.code,barcode:l.barcode,listPrice:l.listPrice,price:l.price,qty:l.qty,discount:l.discount||{type:'none',value:0}})),discount:q.discount||{type:'none',value:0},tax:qTax(q.tax),notes:q.notes||'',currency:q.currency});

function qtEnter(){
  const r=S.route,L=$('#live');if(!L)return;
  if(r==='quotes'){qtRender();qtLoadList()}
  else if(r==='quote')qtOpen(S.param||'new');
  else if(r==='invoices'){qtRender();qtLoadInvs()}
  else if(r==='invoice')qtLoadInv(S.param);
  else if(r==='warehouse'){qtRender();qtLoadWh()}
}
function qtRender(){
  const L=$('#live');if(!L||!qtRoutes.includes(S.route))return;
  const r=S.route;
  if(r==='quotes')L.innerHTML=qtListHTML();
  else if(r==='quote'){L.innerHTML=S.qt.draft?qtBuilderHTML():S.qt.cur?qtViewHTML():S.qt.err?empty('Could not open this quotation',esc(S.qt.err)):'<div class="qt-load">Loading quotation…</div>';if(S.qt.draft)qtSum()}
  else if(r==='invoices')L.innerHTML=qtInvListHTML();
  else if(r==='invoice')L.innerHTML=S.qt.inv?qtInvHTML():S.qt.err?empty('Could not open this invoice',esc(S.qt.err)):'<div class="qt-load">Loading invoice…</div>';
  else if(r==='warehouse')L.innerHTML=qtWhHTML();
}
async function qtLoadList(){try{const j=await api('GET','/api/data?q=list');S.qt.list=j.quotes;S.qt.me=j.me;S.qt.err=''}catch(e){S.qt.err=e.message}if(S.route==='quotes')qtRender()}
async function qtOpen(id){
  S.qt.err='';S.qt.arm='';S.qt.ps=[];S.qt.psMsg='';S.qt.csOpen=false;
  if(id==='new'){if(!qtCreate()){S.qt.err='You cannot create quotations.';S.qt.draft=null;S.qt.cur=null;qtRender();return}S.qt.cur=null;S.qt.draft=qBlank();S.qt.dirty=false;qtRender();setTimeout(()=>$('#qt-cs')?.focus(),0);qtWarm();return}
  S.qt.cur=null;S.qt.draft=null;qtRender();
  try{const j=await api('GET','/api/data?q=get&id='+encodeURIComponent(id));S.qt.cur=j.quote;if(j.quote.currency)S.qt.currency=j.quote.currency;
    if(j.quote.can.edit&&j.quote.status==='draft'){S.qt.draft=qFrom(j.quote);S.qt.dirty=false;qtWarm()}}
  catch(e){S.qt.err=e.message}
  if(S.route==='quote')qtRender();
}
async function qtWarm(){try{const j=await api('GET','/api/data?q=products&s=');if(j.currency)S.qt.currency=j.currency;if(!j.total)S.qt.psMsg='Odoo products could not be loaded. You can still add items by hand.'}catch(e){S.qt.psMsg='Odoo products could not be loaded ('+e.message+'). You can still add items by hand.'}}

// ---------- list
function qtListHTML(){
  const Q=S.qt,list=Q.list,slot=qtSlot(),can=qtCreate();
  const hasEx=(list||[]).some(q=>q.example);
  const exBtns=isAdmin()?`<button class="btn ghost" data-act="qt-ex" title="Creates one example of every step: draft, waiting, approved, rejected, expired and invoices in the warehouse">${hasEx?'Reset examples':'Add examples'}</button>${hasEx?`<button class="btn ghost qt-exdel${S.qt.arm==='ex'?' armed':''}" data-act="qt-ex-clear">${S.qt.arm==='ex'?'Click again to remove':'Remove examples'}</button>`:''}`:'';
  const head=`<div class="head"><div><h1>Quotations</h1><p>Quotes for distributors and customers. Finance, the CEO and the Super Admin each approve, in any order. All three are needed before a quote can become an invoice.</p></div><div class="row">${exBtns}${can?`<button class="btn primary" data-act="go" data-route="quote" data-param="new">${qi('plus')}New quotation</button>`:''}</div></div>`;
  if(!list)return head+(Q.err?empty('Could not load quotations',esc(Q.err)):'<div class="qt-load">Loading quotations…</div>');
  const mine=q=>slot&&q.status==='pending'&&!q.expired&&q.approvals&&q.approvals[slot]&&q.approvals[slot].state==='pending';
  const F=[['all','All',()=>true],...(slot?[['mine','Needs your approval',mine]]:[]),['draft','Drafts',q=>q.status==='draft'],['pending','Pending approval',q=>q.status==='pending'&&!q.expired],['approved','Approved',q=>q.status==='approved'&&!q.expired],['expired','Expired',q=>q.expired],['rejected','Rejected',q=>q.status==='rejected'],['invoiced','Invoiced',q=>q.status==='invoiced']];
  const f=F.find(x=>x[0]===Q.f)||F[0];
  const s=Q.q.trim().toLowerCase();
  const rows=list.filter(f[2]).filter(q=>!s||(q.no+' '+(q.customer.name||'')+' '+(q.customer.city||'')+' '+q.createdByName).toLowerCase().includes(s));
  const tiles=`<div class="qt-tiles">${F.map(([k,l,fn])=>{const n=list.filter(fn).length;return `<button class="qt-tile${Q.f===k?' on':''}${k==='mine'&&n?' hot':''}" data-act="qt-f" data-f="${k}"><b>${n}</b><span>${l}</span></button>`}).join('')}</div>`;
  const bar=`<div class="qt-bar"><input class="input" id="qt-q" placeholder="Search number, customer, city or person…" value="${esc(Q.q)}" autocomplete="off"></div>`;
  const table=rows.length?`<div class="tablewrap"><table class="dt qt-table"><thead><tr><th>Number</th><th>Date</th><th>Customer</th><th>Created by</th><th class="num">Items</th><th class="num">Total</th><th>Approvals</th><th>Status</th></tr></thead><tbody>${rows.map(q=>`<tr class="qt-row" data-act="go" data-route="quote" data-param="${q.id}" tabindex="0"><td class="mono"><b>${esc(q.no)}</b>${q.example?'<span class="qt-extag">Example</span>':''}</td><td>${qDate(q.createdAt)}</td><td class="qt-cu"><b>${esc(q.customer.name||'')}</b>${q.customer.city?`<small class="muted"> · ${esc(q.customer.city)}</small>`:''}</td><td>${qAv(q.createdBy,q.createdByName)}</td><td class="num">${q.items}<small class="muted"> · ${qNum(q.units)} pcs</small></td><td class="num"><b>${qMoney(q.total,q.currency)}</b>${q.priceChanged?'<small class="qt-flag" title="A price differs from Odoo">price changed</small>':''}</td><td>${qDots(q.approvals)}</td><td>${qPill(q.expired?'expired':q.status)}${q.validUntil&&!q.expired&&['pending','approved'].includes(q.status)?`<small class="qt-exp${q.validUntil-Date.now()<864e5?' soon':''}">valid until ${qDate(q.validUntil)}</small>`:''}</td></tr>`).join('')}</tbody></table></div>`:empty(list.length?'Nothing matches':'No quotations yet',list.length?'Change the filter or search.':can?'Press New quotation to make the first one.':'Quotations appear here when the team creates them.');
  return head+tiles+bar+table;
}

// ---------- builder
function qtCustHTML(d){
  return d.customer?`<div class="qt-cust"><span class="qt-cico">${qi('user',18)}</span><div><b>${esc(d.customer.name)}</b><small>${[d.customer.city,d.customer.phone].filter(Boolean).map(esc).join(' · ')||(d.customer.id?'From Odoo':'Typed by hand, not in Odoo')}</small></div><button class="btn sm ghost" data-act="qt-cust-clear">Change</button></div>`
    :`<div class="qt-search"><input class="input" id="qt-cs" placeholder="Search customer or distributor by name, city or phone…" autocomplete="off"><div class="qt-drop" id="qt-cs-list" hidden></div></div>`;
}
function qtBuilderHTML(){
  const d=S.qt.draft,isNew=!d.id,cust=qtCustHTML(d);
  return `<button class="btn ghost back" data-act="go" data-route="quotes">${qi('back')} Quotations</button>
  <div class="qt-bhead"><div><span class="eyebrow">${isNew?'New quotation':'Quotation · draft'}</span><h1>${isNew?'New quotation':esc(d.no)}</h1><p class="muted">${isNew?'The number is given when you first save.':'Created '+qDate(d.createdAt)} ${qPill('draft')}</p></div>
    <div class="row"><button class="btn" data-act="qt-save">Save draft</button><button class="btn primary" data-act="qt-submit">Submit for approval</button></div></div>
  <div class="qt-grid"><div class="qt-main">
    <section class="qt-card"><h3>Customer or distributor</h3><div id="qt-cust">${cust}</div></section>
    <section class="qt-card"><div class="qt-ch"><h3>Items</h3><button class="btn sm ghost" data-act="qt-custom">${qi('plus',14)}Add an item by hand</button></div>
      <div class="qt-search qt-scan"><span class="qt-sico">${qi('scan',20)}</span><input class="input" id="qt-ps" placeholder="Scan a barcode, or type a product name or code, then press Enter" autocomplete="off"><div class="qt-drop" id="qt-ps-list" hidden></div></div>
      ${S.qt.psMsg?`<p class="qt-warn">${esc(S.qt.psMsg)}</p>`:''}
      <div id="qt-lines">${qtLinesHTML()}</div></section>
    <section class="qt-card"><h3>Notes</h3><textarea class="textarea" id="qt-notes" placeholder="Delivery details, payment terms, anything the approvers should know…">${esc(d.notes||'')}</textarea></section>
  </div><aside class="qt-side">
    <section class="qt-card qt-totals"><h3>Totals</h3>
      <div class="qt-tax"><span>Odoo prices include VAT. On this quotation:</span><div class="qt-seg" role="group" aria-label="Tax">${[['included','Include VAT'],['excluded','Exclude VAT']].map(([m,l])=>`<button type="button" class="${d.tax.mode===m?'on':''}" aria-pressed="${d.tax.mode===m}" data-act="qt-tax" data-m="${m}">${l}</button>`).join('')}</div><label class="qt-rate">VAT rate <input class="input" type="number" min="0" max="100" step="0.5" data-qtax="rate" value="${d.tax.rate}">%</label></div>
      <div id="qt-sum"></div>
      <div class="qt-od"><label>Discount on the whole quotation</label><div class="qt-dsel">${qDiscCtl('qo','',d.discount)}</div><small class="muted">Discount rules are not final yet: for now enter a percent or an amount.</small></div></section>
    <section class="qt-card qt-flow"><h3>What happens next</h3><ol><li><b>Submit</b> sends it to Finance, the CEO and the Super Admin at the same time. It is <b>valid for ${QT_DAYS} days</b> from then.</li><li>They approve <b>in any order</b>. One rejection sends it back to you with the reason.</li><li>When <b>all three</b> approve, “Convert to invoice” unlocks.</li><li>The invoice goes to the <b>Warehouse</b> queue to be prepared and sent.</li></ol></section>
    ${d.id?`<button class="btn danger${S.qt.arm==='del'?' armed':''}" data-act="qt-del">${S.qt.arm==='del'?'Click again to delete this draft':'Delete draft'}</button>`:''}
  </aside></div>`;
}
function qDiscCtl(kind,i,dd){
  const t=(dd&&dd.type)||'none';
  return `<select class="select" data-${kind}="type" ${i!==''?`data-i="${i}"`:''} aria-label="Discount type"><option value="none" ${t==='none'?'selected':''}>No discount</option><option value="percent" ${t==='percent'?'selected':''}>Percent %</option><option value="amount" ${t==='amount'?'selected':''}>Amount</option></select>${t==='none'?'':`<input class="input" type="number" min="0" step="0.01" ${t==='percent'?'max="100"':''} data-${kind}="value" ${i!==''?`data-i="${i}"`:''} value="${dd.value||''}" placeholder="${t==='percent'?'%':'0.00'}" aria-label="Discount value">`}`;
}
function qtLinesHTML(){
  const d=S.qt.draft,P=qPrice(d.lines,d.discount,d.tax);
  if(!d.lines.length)return `<div class="qt-empty">${qi('scan',28)}<b>No items yet</b><span>Scan a barcode or search above. Scanning the same product again adds one more.</span></div>`;
  return `<div class="tablewrap"><table class="dt qt-lines"><thead><tr><th>#</th><th>Product</th><th class="num">Unit price</th><th class="num">Quantity</th><th>Discount</th><th class="num">Line total</th><th></th></tr></thead><tbody>${P.lines.map((l,i)=>{
    const changed=l.listPrice!=null&&Math.abs(l.listPrice-l.price)>0.004;
    return `<tr data-row="${i}"><td class="muted">${i+1}</td>
    <td class="qt-pcell">${l.pid?`<b>${esc(l.name)}</b>`:`<input class="input qt-name" data-ql="name" data-i="${i}" value="${esc(l.name)}" placeholder="Item name">`}<small class="mono">${[l.code,l.barcode].filter(Boolean).map(esc).join(' · ')||(l.pid?'':'Not in Odoo')}</small>${l.avail!=null?`<small class="qt-av-line${l.qty>l.avail?' short':''}">${l.qty>l.avail?`Only ${stN(Math.max(0,l.avail))} available`:`${stN(l.avail)} available`}</small>`:''}</td>
    <td class="num"><input class="input qt-in" type="number" min="0" step="0.01" data-ql="price" data-i="${i}" value="${l.unit}">${changed?`<small class="qt-flag">Odoo price ${qMoney(l.listUnit)} <button class="qt-mini" data-act="qt-reset" data-i="${i}">reset</button></small>`:''}</td>
    <td class="num"><div class="qt-qty"><button class="qt-step" data-act="qt-qty" data-i="${i}" data-d="-1" aria-label="One less">−</button><input class="input qt-in" type="number" min="0" step="1" data-ql="qty" data-i="${i}" value="${l.qty}"><button class="qt-step" data-act="qt-qty" data-i="${i}" data-d="1" aria-label="One more">+</button></div></td>
    <td><div class="qt-dsel">${qDiscCtl('ql',i,l.discount)}</div></td>
    <td class="num" id="qt-lt-${i}">${qLineTot(l)}</td>
    <td><button class="qt-x" data-act="qt-rm" data-i="${i}" aria-label="Remove ${esc(l.name)}">${qi('x',15)}</button></td></tr>`}).join('')}</tbody></table></div>`;
}
const qLineTot=l=>`<b>${qMoney(l.net)}</b>${l.disc?`<small class="muted"><s>${qMoney(l.base)}</s></small>`:''}`;
function qTotHTML(P,c){
  const tx=P.taxMode==='included';
  return `<dl class="qt-dl"><dt>Before discounts</dt><dd>${qMoney(P.gross,c)}</dd>${P.lineDisc?`<dt>Item discounts</dt><dd>− ${qMoney(P.lineDisc,c)}</dd>`:''}${P.orderDisc?`<dt>Quotation discount</dt><dd>− ${qMoney(P.orderDisc,c)}</dd>`:''}${tx?`<dt>Amount before VAT</dt><dd>${qMoney(P.untaxed,c)}</dd><dt>VAT ${qNum(P.taxRate)}% (included)</dt><dd>${qMoney(P.tax,c)}</dd>`:`<dt>VAT</dt><dd>not charged</dd>`}</dl><div class="qt-total"><span>Total<small>${tx?'prices include VAT':`prices without VAT (÷ ${qNum(1+P.taxRate/100)})`}</small></span><b>${qMoney(P.total,c)}</b></div>`;
}
function qtSum(){
  const d=S.qt.draft,el=$('#qt-sum');if(!d||!el)return;const P=qPrice(d.lines,d.discount,d.tax);
  el.innerHTML=`<p class="qt-items">${d.lines.length} items · ${qNum(d.lines.reduce((a,l)=>a+(Number(l.qty)||0),0))} pcs</p>`+qTotHTML(P);
  P.lines.forEach((l,i)=>{const c=$('#qt-lt-'+i);if(c)c.innerHTML=qLineTot(l)});
}
function qtLinesRedraw(){const el=$('#qt-lines');if(el)el.innerHTML=qtLinesHTML();qtSum()}
function qtAddProduct(p){
  const d=S.qt.draft;if(!d)return;
  const i=d.lines.findIndex(l=>l.pid&&l.pid===p.pid);
  if(i>=0)d.lines[i].qty=(Number(d.lines[i].qty)||0)+1;
  else d.lines.push({pid:p.pid,name:p.name,code:p.code||'',barcode:p.barcode||'',listPrice:p.price,price:p.price,qty:1,avail:p.avail,discount:{type:'none',value:0}});
  S.qt.dirty=true;qtLinesRedraw();
  const row=document.querySelector(`[data-row="${i>=0?i:d.lines.length-1}"]`);if(row){row.classList.add('qt-flash');setTimeout(()=>row.classList.remove('qt-flash'),900)}
  const inp=$('#qt-ps');if(inp){inp.value='';inp.focus()}const dl=$('#qt-ps-list');if(dl)dl.hidden=true;
  toast(i>=0?`${p.name}: quantity ${d.lines[i].qty}`:`Added ${p.name}`);
}
let qtPT=null,qtCT=null;
async function qtProdSearch(s,enter){
  const dl=$('#qt-ps-list');if(!dl)return;
  try{
    const j=await api('GET','/api/data?q=products&s='+encodeURIComponent(s));
    if(j.currency)S.qt.currency=j.currency;S.qt.ps=j.products||[];
    if(enter&&j.exact){qtAddProduct(j.exact);return}
    if(enter&&S.qt.ps.length===1){qtAddProduct(S.qt.ps[0]);return}
    if($('#qt-ps')&&$('#qt-ps').value.trim()!==s&&!enter)return;
    dl.innerHTML=S.qt.ps.length?S.qt.ps.map((p,k)=>`<button type="button" class="qt-opt${k===0?' first':''}" data-act="qt-pick-p" data-k="${k}"><span><b>${esc(p.name)}</b><small class="mono">${[p.code,p.barcode].filter(Boolean).map(esc).join(' · ')}</small></span>${p.avail!=null?`<em class="qt-av-tag${p.avail<=0?' out':''}">${p.avail<=0?'None available':stN(p.avail)+' available'}</em>`:''}<em>${qMoney(p.price,j.currency)}</em></button>`).join(''):`<div class="qt-none">No product matches “${esc(s)}”. <button type="button" class="qt-mini" data-act="qt-custom" data-name="${esc(s)}">Add it by hand</button></div>`;
    dl.hidden=false;
  }catch(e){dl.innerHTML=`<div class="qt-none">${esc(e.message)}</div>`;dl.hidden=false}
}
async function qtCustSearch(s){
  const dl=$('#qt-cs-list');if(!dl)return;
  try{const j=await api('GET','/api/data?q=customers&s='+encodeURIComponent(s));S.qt.cs=j.customers||[];
    if($('#qt-cs')&&$('#qt-cs').value.trim()!==s)return;
    dl.innerHTML=S.qt.cs.map((c,k)=>`<button type="button" class="qt-opt" data-act="qt-pick-c" data-k="${k}"><span><b>${esc(c.name)}</b><small>${[c.city,c.phone].filter(Boolean).map(esc).join(' · ')}</small></span>${c.company?'<em>Company</em>':''}</button>`).join('')+(s?`<button type="button" class="qt-opt new" data-act="qt-pick-c" data-k="-1"><span><b>Use “${esc(s)}”</b><small>A customer typed by hand (not in Odoo)</small></span></button>`:'')+(!S.qt.cs.length&&!s?'<div class="qt-none">Type to search Odoo contacts.</div>':'');
    dl.hidden=false;}
  catch(e){dl.innerHTML=`<div class="qt-none">${esc(e.message)}</div>${s?`<button type="button" class="qt-opt new" data-act="qt-pick-c" data-k="-1"><span><b>Use “${esc(s)}”</b><small>Typed by hand</small></span></button>`:''}`;dl.hidden=false}
}
function qtPayload(){const d=S.qt.draft;return {id:d.id||undefined,customer:d.customer||{},lines:d.lines,discount:d.discount,tax:d.tax,notes:($('#qt-notes')?.value??d.notes)||'',currency:S.qt.currency}}
async function qtSave(silent){
  const d=S.qt.draft;if(!d)return null;d.notes=$('#qt-notes')?.value??d.notes;
  const j=await api('POST','/api/data?q=1',{action:'save',...qtPayload()});
  S.qt.draft=qFrom(j.quote);S.qt.cur=j.quote;S.qt.dirty=false;S.param=j.quote.id;
  try{history.replaceState(null,'','#quote-'+j.quote.id)}catch(e){}
  if(!silent){qtRender();toast(`Saved ${j.quote.no}`)}
  return j.quote;
}

// ---------- view (pending, approved, rejected, invoiced)
function qtViewHTML(){
  const q=S.qt.cur,slot=qtSlot(),ap=q.approvals||{},nOk=QT_SLOTS.filter(([k])=>ap[k]&&ap[k].state==='approved').length;
  const rej=QT_SLOTS.find(([k])=>ap[k]&&ap[k].state==='rejected');
  const actions=[
    q.can.convert?`<button class="btn primary qt-big" data-act="qt-convert">${qi('inv',18)}Convert to invoice</button>`:'',
    q.invoiceId?`<button class="btn primary" data-act="go" data-route="invoice" data-param="${q.invoiceId}">${qi('inv')}Open invoice ${esc(q.invoiceNo||'')}</button>`:'',
    q.status==='rejected'&&q.can.edit?`<button class="btn primary" data-act="qt-fix">Fix and resubmit</button>`:'',
    q.can.withdraw?`<button class="btn" data-act="qt-withdraw">Take back to edit</button>`:'',
    `<button class="btn ghost" data-act="qt-print">${qi('print')}Print</button>`].join('');
  const banner=q.expired?`<div class="qt-banner bad">${qi('wait',18)}<div><b>This quotation expired on ${qTime(q.validUntil)}.</b> It cannot be ${q.status==='approved'?'converted':'approved'} until the Super Admin or the CEO extends it, or it is taken back and submitted again.</div></div>`:q.status==='approved'?`<div class="qt-banner ok">${qi('ok',18)}<div><b>All three approved.</b> ${q.can.convert?'You can now convert it to an invoice.':'The creator, Finance, the CEO or the Super Admin can now convert it to an invoice.'}</div></div>`
    :q.status==='rejected'&&rej?`<div class="qt-banner bad">${qi('no',18)}<div><b>Rejected by ${esc(ap[rej[0]].byName)} (${rej[1]})</b> on ${qTime(ap[rej[0]].at)}.<br>Reason: “${esc(ap[rej[0]].note)}”${q.can.edit?'<br>Fix it and submit again: all three approvals start over.':''}</div></div>`
    :q.status==='pending'?`<div class="qt-banner wait">${qi('wait',18)}<div><b>Waiting for approval: ${nOk} of 3 done.</b> Finance, the CEO and the Super Admin can approve in any order.</div></div>`
    :q.status==='invoiced'?`<div class="qt-banner inv">${qi('inv',18)}<div><b>Converted to invoice ${esc(q.invoiceNo||'')}.</b> It is now in the warehouse queue.</div></div>`:'';
  const card=([k,l])=>{const a=ap[k]||{state:'pending'},me=slot===k&&q.can.approve;
    return `<div class="qt-ap ${a.state}${me?' me':''}"><div class="qt-aph"><span class="qt-apico">${qi(a.state==='approved'?'ok':a.state==='rejected'?'no':'wait',18)}</span><div><b>${l}</b><small>${a.state==='approved'?'Approved':a.state==='rejected'?'Rejected':q.status==='pending'?'Waiting':q.status==='draft'?'Not sent yet':'–'}</small></div></div>
      ${a.by?`<div class="qt-apby">${qAv(a.by,a.byName)}<small>${qTime(a.at)}</small></div>`:''}${a.note?`<p class="qt-apnote">“${esc(a.note)}”</p>`:''}
      ${me?`<div class="qt-apdo"><button class="btn primary" data-act="qt-approve">${qi('ok')}Approve</button><textarea class="textarea" id="qt-note" placeholder="Note (needed to reject, optional to approve)"></textarea><button class="btn danger" data-act="qt-reject">Reject with this reason</button></div>`:''}</div>`};
  const P=q.totals;
  const left=q.validUntil?q.validUntil-Date.now():0,days=Math.ceil(left/864e5);
  const valid=q.validUntil&&['pending','approved'].includes(q.status)?`<section class="qt-card qt-valid${q.expired?' exp':left<864e5?' soon':''}"><div class="qt-vh">${qi('wait',18)}<div><b>${q.expired?'Expired on '+qTime(q.validUntil):'Valid until '+qTime(q.validUntil)}</b><small>${q.expired?'It can no longer be approved or converted.'+(q.can.withdraw?' Take it back to edit and submit again for 3 new days.':'')+(q.can.extend?' You can extend it as an exception.':''):(days<=1?'Less than a day left':days+' days left')+' · quotations are valid '+QT_DAYS+' days from submitting'}</small></div></div>
    ${q.can.extend?`<div class="qt-ext qt-noprint"><label>New expiry date <input class="input" type="date" id="qt-ext-d" min="${new Date(Date.now()+864e5).toISOString().slice(0,10)}" value="${new Date(Math.max(Date.now(),q.validUntil)+QT_DAYS*864e5).toISOString().slice(0,10)}"></label><input class="input" id="qt-ext-n" placeholder="Reason for the exception (optional)"><button class="btn" data-act="qt-extend">Extend validity</button></div>`:''}</section>`:q.status==='draft'?'':'';
  return `<button class="btn ghost back qt-noprint" data-act="go" data-route="quotes">${qi('back')} Quotations</button>
  <div class="qt-bhead"><div><span class="eyebrow">Quotation</span><h1>${esc(q.no)} ${qPill(q.expired?'expired':q.status)}${q.example?'<span class="qt-extag big">Example</span>':''}</h1><p class="muted">${esc(q.customer.name||'')}${q.customer.city?' · '+esc(q.customer.city):''} · created ${qDate(q.createdAt)} by ${esc(q.createdByName)}${q.submittedAt?' · submitted '+qTime(q.submittedAt):''}</p></div><div class="row qt-noprint">${actions}</div></div>
  ${banner}${valid}
  <section class="qt-card"><div class="qt-ch"><h3>Approvals</h3><span class="qt-prog"><i style="width:${nOk/3*100}%"></i></span><small class="muted">${nOk} of 3 · any order</small></div><div class="qt-aps">${QT_SLOTS.map(card).join('')}</div></section>
  <div class="qt-grid"><div class="qt-main">
  <section class="qt-card"><div class="qt-ch"><h3>Items</h3><span class="qt-taxtag">${q.tax.mode==='included'?'Prices include VAT '+qNum(q.tax.rate)+'%':'Without VAT: prices ÷ '+qNum(1+q.tax.rate/100)}</span></div><div class="tablewrap"><table class="dt"><thead><tr><th>#</th><th>Product</th><th>Barcode</th><th class="num">Unit price</th><th class="num">Qty</th><th>Discount</th><th class="num">Total</th></tr></thead><tbody>${P.lines.map((l,i)=>{const ch=l.listPrice!=null&&Math.abs(l.listPrice-l.price)>0.004;return `<tr><td class="muted">${i+1}</td><td><b>${esc(l.name)}</b>${l.code?`<small class="mono muted"> ${esc(l.code)}</small>`:''}${l.pid?'':' <small class="qt-flag">not in Odoo</small>'}</td><td class="mono">${esc(l.barcode||'–')}</td><td class="num">${qMoney(l.unit,q.currency)}${ch?`<small class="qt-flag">Odoo price ${qMoney(l.listUnit,q.currency)}</small>`:''}</td><td class="num">${qNum(l.qty)}</td><td>${l.discount&&l.discount.type!=='none'?(l.discount.type==='percent'?l.discount.value+'%':qMoney(l.discount.value,q.currency)):'–'}</td><td class="num"><b>${qMoney(l.net,q.currency)}</b></td></tr>`}).join('')}</tbody></table></div></section>
  ${q.notes?`<section class="qt-card"><h3>Notes</h3><p class="qt-notes">${esc(q.notes)}</p></section>`:''}
  </div><aside class="qt-side"><section class="qt-card qt-totals"><h3>Totals</h3>${qTotHTML(P,q.currency)}</section>
  <section class="qt-card"><h3>History</h3><ol class="qt-hist">${[...q.history].reverse().map(h=>`<li><b>${esc(h.byName||'')}</b> ${esc(h.action)}${h.note?` <q>${esc(h.note)}</q>`:''}<small>${qTime(h.at)}</small></li>`).join('')}</ol></section></aside></div>`;
}
async function qtAct(action,extra={}){
  const q=S.qt.cur;if(!q)return;
  try{const j=await api('POST','/api/data?q=1',{action,id:q.id,...extra});
    if(action==='convert'){toast(`Invoice ${j.invoiceNo} created and sent to the warehouse`);go('invoice',j.invoiceId);sync();return}
    S.qt.cur=j.quote;if(j.quote.can.edit&&j.quote.status==='draft'){S.qt.draft=qFrom(j.quote);qtWarm()}qtRender();sync();
    toast({extend:'Expiry date changed',approve:'Approved',reject:'Rejected: the creator will see your reason',withdraw:'Taken back: you can edit it now',submit:'Submitted for approval'}[action]||'Saved');
  }catch(e){toast(e.message)}
}

// ---------- invoices
function qtInvListHTML(){
  const I=S.qt.invs,head=`<div class="head"><div><h1>Invoices</h1><p>Made from fully approved quotations. Each one goes to the warehouse to be prepared and sent to the distributor.</p></div></div>`;
  if(!I)return head+(S.qt.err?empty('Could not load invoices',esc(S.qt.err)):'<div class="qt-load">Loading invoices…</div>');
  if(!I.length)return head+empty('No invoices yet','When an approved quotation is converted, its invoice appears here.');
  const money=S.qt.invMe&&S.qt.invMe.money;
  const cnt=k=>I.filter(i=>i.whStatus===k).length;
  return head+`<div class="qt-tiles">${Object.entries(WH_ST).map(([k,[l,c]])=>`<div class="qt-tile" style="--qc:${c}"><b>${cnt(k)}</b><span>${l}</span></div>`).join('')}${money?`<div class="qt-tile"><b>${qMoney(I.reduce((a,i)=>a+(i.totals?i.totals.total:0),0),I[0].currency)}</b><span>Total invoiced</span></div>`:''}</div>
  <div class="tablewrap"><table class="dt qt-table"><thead><tr><th>Invoice</th><th>From quote</th><th>Date</th><th>Customer</th><th class="num">Items</th>${money?'<th class="num">Total</th>':''}<th>Warehouse</th></tr></thead><tbody>${I.map(i=>`<tr class="qt-row" data-act="go" data-route="invoice" data-param="${i.id}" tabindex="0"><td class="mono"><b>${esc(i.no)}</b>${i.example?'<span class="qt-extag">Example</span>':''}</td><td class="mono muted">${esc(i.quoteNo)}</td><td>${qDate(i.createdAt)}</td><td class="qt-cu"><b>${esc(i.customer.name||'')}</b>${i.customer.city?`<small class="muted"> · ${esc(i.customer.city)}</small>`:''}</td><td class="num">${i.items}<small class="muted"> · ${qNum(i.units)} pcs</small></td>${money?`<td class="num"><b>${qMoney(i.totals.total,i.currency)}</b></td>`:''}<td>${qPill(i.whStatus,WH_ST)}</td></tr>`).join('')}</tbody></table></div>`;
}
async function qtLoadInvs(){try{const j=await api('GET','/api/data?q=invoices');S.qt.invs=j.invoices;S.qt.invMe=j.me;S.qt.err=''}catch(e){S.qt.err=e.message}if(S.route==='invoices')qtRender()}
async function qtLoadInv(id){S.qt.inv=null;S.qt.err='';qtRender();try{const j=await api('GET','/api/data?q=invoice&id='+encodeURIComponent(id||''));S.qt.inv=j.invoice}catch(e){S.qt.err=e.message}if(S.route==='invoice')qtRender()}
function qtInvHTML(){
  const i=S.qt.inv,P=i.totals,ap=i.approvals||{},steps=Object.keys(WH_ST),at=steps.indexOf(i.whStatus);
  const stepBar=`<div class="qt-steps">${steps.map((k,n)=>`<div class="qt-step-i${n<=at?' done':''}${n===at?' now':''}"><i>${qi(n===0?'inv':n===1?'box':'truck',16)}</i><span>${WH_ST[k][0]}</span>${(i.whHistory.filter(h=>h.status===k).pop()||{}).at?`<small>${qTime(i.whHistory.filter(h=>h.status===k).pop().at)}</small>`:''}</div>`).join('')}</div>`;
  const move=i.can.move?qtWhButtons(i):'';
  return `<button class="btn ghost back qt-noprint" data-act="go" data-route="invoices">${qi('back')} Invoices</button>
  <div class="row qt-noprint" style="justify-content:space-between;margin-bottom:12px">${stepBar}<div class="row">${move}<button class="btn" data-act="qt-print">${qi('print')}Print</button></div></div>
  <article class="qt-doc">
    <header class="qt-doch"><div class="au-logo"><i class="au-bf"></i><span><b>BLESS</b><small>Invoice</small></span></div><div class="qt-docno">${i.example?'<span class="qt-extag big">Example</span>':''}<h1>${esc(i.no)}</h1><p>Date ${qDate(i.createdAt)}<br>From quotation <span class="mono">${esc(i.quoteNo)}</span></p></div></header>
    <div class="qt-docp"><div><span class="eyebrow">Bill to</span><b>${esc(i.customer.name||'')}</b><p>${[i.customer.city,i.customer.phone].filter(Boolean).map(esc).join('<br>')}</p></div><div><span class="eyebrow">Prepared by</span><b>${esc(i.quoteByName||'')}</b><p>Converted by ${esc(i.createdByName||'')}</p></div><div><span class="eyebrow">Warehouse</span>${qPill(i.whStatus,WH_ST)}</div></div>
    <table class="qt-doct"><thead><tr><th>#</th><th>Product</th><th>Barcode</th><th class="num">Qty</th>${P?'<th class="num">Unit price</th><th class="num">Discount</th><th class="num">Total</th>':''}</tr></thead><tbody>${i.lines.map((l,n)=>`<tr><td>${n+1}</td><td><b>${esc(l.name)}</b>${l.code?`<small> ${esc(l.code)}</small>`:''}</td><td class="mono">${esc(l.barcode||'–')}</td><td class="num">${qNum(l.qty)}</td>${P?`<td class="num">${qMoney(l.unit,i.currency)}</td><td class="num">${l.disc?'− '+qMoney(l.disc,i.currency):'–'}</td><td class="num"><b>${qMoney(l.net,i.currency)}</b></td>`:''}</tr>`).join('')}</tbody></table>
    <div class="qt-docf"><div class="qt-docap"><span class="eyebrow">Approved by</span>${QT_SLOTS.map(([k,l])=>ap[k]&&ap[k].state==='approved'?`<p><b>${l}</b> ${esc(ap[k].byName)} <small>${qTime(ap[k].at)}</small></p>`:'').join('')}${i.notes?`<span class="eyebrow" style="margin-top:10px">Notes</span><p>${esc(i.notes)}</p>`:''}</div>
    ${P?`<dl class="qt-dl qt-docsum"><dt>Items</dt><dd>${i.items} · ${qNum(i.units)} pcs</dd><dt>Before discounts</dt><dd>${qMoney(P.gross,i.currency)}</dd>${P.discountTotal?`<dt>Discounts</dt><dd>− ${qMoney(P.discountTotal,i.currency)}</dd>`:''}${P.taxMode==='included'?`<dt>Amount before VAT</dt><dd>${qMoney(P.untaxed,i.currency)}</dd><dt>VAT ${qNum(P.taxRate)}% (included)</dt><dd>${qMoney(P.tax,i.currency)}</dd>`:`<dt>VAT</dt><dd>not charged</dd>`}<dt class="tot">Total</dt><dd class="tot">${qMoney(P.total,i.currency)}</dd></dl>`:`<p class="muted">${i.items} items · ${qNum(i.units)} pcs</p>`}</div>
  </article>`;
}
function qtWhButtons(i){
  if(i.whStatus==='ready')return `<button class="btn primary" data-act="qt-wh" data-id="${i.id}" data-s="preparing">${qi('box')}Start preparing</button>`;
  if(i.whStatus==='preparing')return `<button class="btn ghost" data-act="qt-wh" data-id="${i.id}" data-s="ready">Back to ready</button><button class="btn primary" data-act="qt-wh" data-id="${i.id}" data-s="transferred">${qi('truck')}Mark transferred</button>`;
  return `<button class="btn ghost" data-act="qt-wh" data-id="${i.id}" data-s="preparing">Undo: back to preparing</button>`;
}

// ---------- warehouse board
async function qtLoadWh(){try{const j=await api('GET','/api/data?q=wh');S.qt.wh=j.invoices;S.qt.whMe=j.me;S.qt.err=''}catch(e){S.qt.err=e.message}if(S.route==='warehouse')qtRender()}
function qtWhHTML(){
  const W=S.qt.wh,head=`<div class="head"><div><h1>Warehouse</h1><p>Invoices to prepare and send to distributors. Tick items off the picking list as you pack, then move the order along.</p></div><button class="btn" data-act="qt-wh-reload">Refresh</button></div>`;
  if(!W)return head+(S.qt.err?empty('Could not load the warehouse queue',esc(S.qt.err)):'<div class="qt-load">Loading the queue…</div>');
  const col=k=>{const list=W.filter(i=>i.whStatus===k);return `<section class="qt-col" style="--qc:${WH_ST[k][1]}"><header><b>${WH_ST[k][0]}</b><span>${list.length}</span></header>${list.length?list.map(qtWhCard).join(''):`<div class="qt-colempty">${k==='transferred'?'Orders sent in the last 30 days show here.':'Nothing here.'}</div>`}</section>`};
  return head+`<div class="qt-board">${Object.keys(WH_ST).map(col).join('')}</div>`;
}
function qtWhCard(i){
  const open=S.qt.whOpen.has(i.id),picked=S.qt.pick[i.id]||new Set(),n=picked.size;
  const lastAt=(i.whHistory[i.whHistory.length-1]||{}).at;
  return `<article class="qt-wcard"><div class="qt-wtop"><b class="mono">${esc(i.no)}${i.example?'<span class="qt-extag">Example</span>':''}</b><small>${qDate(i.createdAt)}</small></div>
    <h4>${esc(i.customer.name||'')}</h4><p class="muted">${[i.customer.city,i.customer.phone].filter(Boolean).map(esc).join(' · ')}</p>
    <div class="qt-wmeta"><span>${i.items} products</span><span>${qNum(i.units)} pcs</span>${i.whStatus==='preparing'?`<span class="qt-pk">${n}/${i.items} picked</span>`:''}</div>
    <button class="qt-wlist" data-act="qt-wh-open" data-id="${i.id}" aria-expanded="${open}">${open?'Hide':'Show'} picking list</button>
    ${open?`<ul class="qt-pick">${i.lines.map((l,k)=>`<li class="${picked.has(k)?'on':''}"><label><input type="checkbox" data-qpick="${i.id}" data-k="${k}" ${picked.has(k)?'checked':''}><span><b>${esc(l.name)}</b><small class="mono">${esc(l.barcode||l.code||'')}</small></span><em>× ${qNum(l.qty)}</em></label></li>`).join('')}</ul>`:''}
    <div class="qt-wact">${i.can.move?qtWhButtons(i):''}<button class="btn sm ghost" data-act="go" data-route="invoice" data-param="${i.id}">Open invoice</button></div>
    ${lastAt?`<small class="muted">Last change ${qTime(lastAt)}</small>`:''}</article>`;
}
async function qtWhMove(id,status){
  try{const j=await api('POST','/api/data?q=1',{action:'wh',id,status});
    if(S.qt.inv&&S.qt.inv.id===id)S.qt.inv=j.invoice;
    if(S.qt.wh){const k=S.qt.wh.findIndex(x=>x.id===id);if(k>=0)S.qt.wh[k]=j.invoice}
    qtRender();sync();toast(`${j.invoice.no}: ${WH_ST[status][0]}`);
  }catch(e){toast(e.message)}
}

// ---------- events
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');
  // close drop-downs when clicking elsewhere
  if(!e.target.closest('.qt-search')){document.querySelectorAll('.qt-drop').forEach(d=>d.hidden=true)}
  if(!b||!b.dataset.act.startsWith('qt-'))return;
  const a=b.dataset.act,d=S.qt.draft;
  if(a!=='qt-del'&&a!=='qt-ex-clear')S.qt.arm='';
  if(a==='qt-f'){S.qt.f=b.dataset.f;qtRender()}
  else if(a==='qt-ex'){b.disabled=true;b.textContent='Creating examples…';try{const j=await api('POST','/api/data?q=1',{action:'examples'});toast(`Created ${j.made.length} examples: quotations and invoices`);S.qt.f='all';await qtLoadList()}catch(x){toast(x.message);b.disabled=false}}
  else if(a==='qt-ex-clear'){if(S.qt.arm!=='ex'){S.qt.arm='ex';qtRender();return}S.qt.arm='';try{await api('POST','/api/data?q=1',{action:'examples-clear'});toast('Examples removed');await qtLoadList()}catch(x){toast(x.message)}}
  else if(a==='qt-pick-p'){const p=S.qt.ps[+b.dataset.k];if(p)qtAddProduct(p)}
  else if(a==='qt-pick-c'){const k=+b.dataset.k,s=($('#qt-cs')?.value||'').trim();d.customer=k<0?{id:null,name:s,city:'',phone:''}:S.qt.cs[k];S.qt.dirty=true;$('#qt-cust').innerHTML=qtCustHTML(d);setTimeout(()=>$('#qt-ps')?.focus(),0)}
  else if(a==='qt-cust-clear'){d.customer=null;S.qt.dirty=true;qtRender();setTimeout(()=>$('#qt-cs')?.focus(),0)}
  else if(a==='qt-custom'){d.lines.push({pid:null,name:b.dataset.name||'',code:'',barcode:'',listPrice:null,price:0,qty:1,discount:{type:'none',value:0}});S.qt.dirty=true;qtLinesRedraw();const ins=document.querySelectorAll('.qt-name');ins[ins.length-1]?.focus()}
  else if(a==='qt-qty'){const l=d.lines[+b.dataset.i];l.qty=Math.max(0,(Number(l.qty)||0)+Number(b.dataset.d));if(l.qty===0&&Number(b.dataset.d)<0){d.lines.splice(+b.dataset.i,1)}S.qt.dirty=true;qtLinesRedraw()}
  else if(a==='qt-rm'){d.lines.splice(+b.dataset.i,1);S.qt.dirty=true;qtLinesRedraw()}
  else if(a==='qt-reset'){const l=d.lines[+b.dataset.i];l.price=l.listPrice;S.qt.dirty=true;qtLinesRedraw()}
  else if(a==='qt-save'){try{await qtSave()}catch(x){toast(x.message)}}
  else if(a==='qt-submit'){
    if(!d.customer){toast('Choose a customer or distributor first.');$('#qt-cs')?.focus();return}
    if(!d.lines.length){toast('Add at least one item first.');$('#qt-ps')?.focus();return}
    b.disabled=true;try{const q=await qtSave(true);S.qt.cur=q;await qtAct('submit');S.qt.draft=null;qtRender()}catch(x){toast(x.message);b.disabled=false}
  }
  else if(a==='qt-del'){if(S.qt.arm!=='del'){S.qt.arm='del';qtRender();return}S.qt.arm='';try{await api('POST','/api/data?q=1',{action:'delete',id:d.id});toast('Draft deleted');S.qt.list=null;go('quotes')}catch(x){toast(x.message)}}
  else if(a==='qt-approve'){b.disabled=true;await qtAct('approve',{note:$('#qt-note')?.value||''})}
  else if(a==='qt-reject'){const note=($('#qt-note')?.value||'').trim();if(!note){toast('Write the reason first, so it can be fixed.');$('#qt-note')?.focus();return}b.disabled=true;await qtAct('reject',{note})}
  else if(a==='qt-withdraw')await qtAct('withdraw');
  else if(a==='qt-fix'){S.qt.draft=qFrom(S.qt.cur);S.qt.draft.status='draft';S.qt.dirty=true;qtWarm();qtRender()}
  else if(a==='qt-convert'){b.disabled=true;await qtAct('convert')}
  else if(a==='qt-print')window.print();
  else if(a==='qt-tax'){d.tax={...d.tax,mode:b.dataset.m};S.qt.dirty=true;document.querySelectorAll('[data-act="qt-tax"]').forEach(x=>{const on=x.dataset.m===d.tax.mode;x.classList.toggle('on',on);x.setAttribute('aria-pressed',on)});qtLinesRedraw()}
  else if(a==='qt-extend'){const v=$('#qt-ext-d')?.value;if(!v){toast('Choose the new expiry date.');return}const until=new Date(v+'T23:59:59').getTime();b.disabled=true;await qtAct('extend',{until,note:$('#qt-ext-n')?.value||''})}
  else if(a==='qt-wh')qtWhMove(b.dataset.id,b.dataset.s);
  else if(a==='qt-wh-open'){const id=b.dataset.id;S.qt.whOpen.has(id)?S.qt.whOpen.delete(id):S.qt.whOpen.add(id);qtRender()}
  else if(a==='qt-wh-reload'){S.qt.wh=null;qtRender();qtLoadWh()}
});
document.addEventListener('input',e=>{
  const t=e.target;if(!t||!qtRoutes.includes(S.route))return;
  if(t.id==='qt-q'){S.qt.q=t.value;const L=$('#live');const pos=t.selectionStart;L.innerHTML=qtListHTML();const n=$('#qt-q');n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}return}
  const d=S.qt.draft;if(!d)return;
  if(t.id==='qt-ps'){clearTimeout(qtPT);const s=t.value.trim();if(!s){$('#qt-ps-list').hidden=true;return}qtPT=setTimeout(()=>qtProdSearch(s,false),220);return}
  if(t.id==='qt-cs'){clearTimeout(qtCT);const s=t.value.trim();qtCT=setTimeout(()=>qtCustSearch(s),220);return}
  if(t.id==='qt-notes'){d.notes=t.value;S.qt.dirty=true;return}
  if(t.dataset.ql){const l=d.lines[+t.dataset.i];if(!l)return;const f=t.dataset.ql;
    if(f==='name')l.name=t.value;else if(f==='price'){const tx=qTax(d.tax);l.price=Math.max(0,Number(t.value)||0)*(tx.mode==='excluded'?1+tx.rate/100:1)}else if(f==='qty')l.qty=Math.max(0,Number(t.value)||0);else if(f==='value')l.discount={...l.discount,value:Math.max(0,Number(t.value)||0)};
    S.qt.dirty=true;qtSum();return}
  if(t.dataset.qtax==='rate'){d.tax={...d.tax,rate:t.value===''?14:Math.min(100,Math.max(0,Number(t.value)||0))};S.qt.dirty=true;qtSum();return}
  if(t.dataset.qo==='value'){d.discount={...d.discount,value:Math.max(0,Number(t.value)||0)};S.qt.dirty=true;qtSum()}
});
document.addEventListener('change',e=>{
  const t=e.target;if(!t||!qtRoutes.includes(S.route))return;
  if(t.dataset.qpick){const id=t.dataset.qpick,k=+t.dataset.k;const set=S.qt.pick[id]||(S.qt.pick[id]=new Set());t.checked?set.add(k):set.delete(k);qtRender();return}
  const d=S.qt.draft;if(!d)return;
  if(t.dataset.ql==='type'){const l=d.lines[+t.dataset.i];l.discount={type:t.value,value:0};S.qt.dirty=true;qtLinesRedraw()}
  else if(t.dataset.ql==='price'){qtLinesRedraw()}
  else if(t.dataset.qtax==='rate'){qtLinesRedraw()}
  else if(t.dataset.qo==='type'){d.discount={type:t.value,value:0};S.qt.dirty=true;const box=t.closest('.qt-dsel');box.innerHTML=qDiscCtl('qo','',d.discount);qtSum()}
});
document.addEventListener('keydown',e=>{
  const t=e.target;if(!t)return;
  if(t.id==='qt-ps'&&e.key==='Enter'){e.preventDefault();clearTimeout(qtPT);const s=t.value.trim();if(s)qtProdSearch(s,true)}
  if(t.id==='qt-cs'&&e.key==='Enter'){e.preventDefault()}
  if(t.classList&&t.classList.contains('qt-row')&&e.key==='Enter')t.click();
});
document.addEventListener('focusin',e=>{if(e.target&&e.target.id==='qt-cs'&&S.qt.draft&&!S.qt.draft.customer)qtCustSearch(e.target.value.trim())});
window.addEventListener('beforeunload',e=>{if(S.route==='quote'&&S.qt.draft&&S.qt.dirty){e.preventDefault();e.returnValue=''}});

// =====================================================================================
// Inventory & stock (preview until the Super Admin makes it live). Server: api/_stock.js via /api/data?st=...
// =====================================================================================
const stToday=()=>new Date().toISOString().slice(0,10);
S.st={add:{rec:'unit',adj:'unit',trf:'unit',ret:'unit'},tab:'overview',home:null,err:'',docs:{},doc:null,moves:null,mf:{type:'',loc:'',q:'',from:'',to:''},cmp:null,q:'',loc:'',show:'active',invs:null,arm:'',ps:{},
  f:{rec:{loc:'main',sourceType:'supplier',source:'',ref:'',date:stToday(),notes:'',lines:[]},adj:{loc:'main',reason:'',direction:'remove',bucket:'sellable',notes:'',lines:[]},trf:{loc:'main',toLoc:'',notes:'',lines:[]},ret:{source:'customer',invoiceId:'',customer:'',loc:'main',notes:'',lines:[]},cnt:{loc:'main',scope:'all'}}};
const stLive=()=>!!(S.qtc&&S.qtc.stockLive);
const stSee=()=>isAdmin()||(stLive()&&!!S.me&&['ceo','finance','warehouse'].includes(S.me.role));
const ST_TYPES={OPENING:['Opening','#9CA3AF'],IN:['In','#4ADE80'],OUT:['Out','#F87171'],RETURN:['Return','#B07CE0'],ADJUSTMENT:['Adjustment','#E0A24F'],COUNT:['Count','#5B8DEF'],TRANSFER:['Transfer','#2DD4BF']};
const ST_KIND={receipt:'Receipt',count:'Stock count',return:'Return',adjust:'Adjustment',transfer:'Transfer'};
const ST_STATUS={draft:['Counting','#9CA3AF'],pending:['Waiting for approval','#E0A24F'],posted:['Applied','#4ADE80'],rejected:['Rejected','#F87171'],cancelled:['Cancelled','#6B7280'],posting:['Applying…','#5B8DEF'],ready:['Ready','#5B8DEF']};
const stN=n=>(Number(n)||0).toLocaleString(undefined,{maximumFractionDigits:3});
const stSigned=n=>`<b class="st-chg ${n>0?'up':n<0?'down':''}">${n>0?'+':''}${stN(n)}</b>`;
const stLocName=id=>{const l=(S.st.home&&S.st.home.locations||[]).find(x=>x.id===id);return l?l.name:id||'–'};
const stLocOpts=(sel,all,activeOnly=true)=>`${all?`<option value="">All locations</option>`:''}${(S.st.home?S.st.home.locations:[]).filter(l=>!activeOnly||l.active).map(l=>`<option value="${l.id}" ${sel===l.id?'selected':''}>${esc(l.name)}</option>`).join('')}`;
async function stLoadHome(){try{S.st.home=await api('GET','/api/data?st=home');S.st.err=''}catch(e){S.st.err=e.message}if(S.route==='stock')stRender()}
async function stLoadDocs(kind){try{const j=await api('GET','/api/data?st=docs&kind='+kind);S.st.docs[kind]=j.docs}catch(e){S.st.docs[kind]=[];toast(e.message)}if(S.route==='stock')stRender()}
async function stOpenDoc(id){S.st.doc={loading:true};stRender();try{const j=await api('GET','/api/data?st=doc&id='+encodeURIComponent(id));S.st.doc=j.doc}catch(e){S.st.doc=null;toast(e.message)}stRender()}
function stEnter(){stRender();stLoadHome();stTabLoad()}
function stTabLoad(){const t=S.st.tab;if(t==='receive')stLoadDocs('receipt');if(t==='count')stLoadDocs('count');if(t==='returns'){stLoadDocs('return');if(!S.st.invs)api('GET','/api/data?st=invoices').then(j=>{S.st.invs=j.invoices;stRender()}).catch(()=>{S.st.invs=[]})}if(t==='adjust'){stLoadDocs('adjust');stLoadDocs('transfer')}if(t==='ledger')stLoadMoves()}
function stRender(){
  const L=$('#live');if(!L||S.route!=='stock')return;
  const H=S.st.home,me=H&&H.me||{};
  const tabs=[['overview','Overview'],['receive','Receive stock'],['count','Stock count'],['returns','Returns'],['adjust','Adjust & transfer'],['ledger','Ledger'],...(me.admin?[['settings','Settings']]:[])];
  const live=H?H.settings.live:stLive();
  const head=`<div class="head"><div><h1>Stock ${live?'':'<span class="st-prev">Preview</span>'}</h1><p>Every change to stock is written to the ledger: stock in, dispatch, counts, returns, adjustments and transfers.</p></div></div>
  ${H&&!live?`<div class="qt-banner wait st-banner">${qi('wait',18)}<div><b>Preview: not live.</b> Only you can see this. Odoo stays the source of stock: nothing here changes Odoo, quotations or invoices until you press <b>Make live</b> in Settings. Use it freely to test, then wipe the test data before going live.</div></div>`:''}
  <nav class="st-tabs" role="tablist">${tabs.map(([k,l])=>`<button role="tab" aria-selected="${S.st.tab===k}" class="${S.st.tab===k?'on':''}" data-act="st-tab" data-t="${k}">${l}${k==='overview'&&H&&H.pending.length&&me.approve?`<span class="count">${H.pending.length}</span>`:''}</button>`).join('')}</nav>`;
  if(!H){L.innerHTML=head+(S.st.err?empty('Could not load stock',esc(S.st.err)):'<div class="qt-load">Loading stock…</div>');return}
  if(S.st.doc){L.innerHTML=head+stDocHTML();return}
  const body={overview:stOverviewHTML,receive:stReceiveHTML,count:stCountHTML,returns:stReturnsHTML,adjust:stAdjustHTML,ledger:stLedgerHTML,settings:stSettingsHTML}[S.st.tab]||stOverviewHTML;
  L.innerHTML=head+body();
}

// ---------- overview
function stRows(){
  const H=S.st.home,loc=S.st.loc,q=S.st.q.trim().toLowerCase();
  return H.rows.map(r=>{const on=loc?(r.loc[loc]||0):r.onHand,dm=loc?(r.damaged[loc]||0):r.dmg,av=loc?on:r.available;const st=on<=0&&(r.min!=null||r.reserved||r.onHand!==0||Object.keys(r.loc).length)?'out':r.min!=null&&av<=r.min?'low':'ok';return {...r,on,dm,av,st}})
    .filter(r=>S.st.show==='all'||r.onHand!==0||r.dmg!==0||r.reserved||r.min!=null||Object.keys(r.loc).length)
    .filter(r=>S.st.show!=='low'||r.st!=='ok').filter(r=>S.st.show!=='damaged'||r.dm>0)
    .filter(r=>!q||(r.name+' '+r.code+' '+r.barcode).toLowerCase().includes(q))
    .sort((a,b)=>({out:0,low:1,ok:2}[a.st]-{out:0,low:1,ok:2}[b.st])||a.name.localeCompare(b.name));
}
function stOverviewHTML(){
  const H=S.st.home,me=H.me,tracked=H.rows.filter(r=>r.onHand!==0||r.dmg!==0||Object.keys(r.loc).length);
  const T=(n,l,c,f)=>`<button class="qt-tile" style="--qc:${c}" data-act="st-show" data-s="${f||''}"><b>${n}</b><span>${l}</span></button>`;
  const low=tracked.filter(r=>r.min!=null&&r.available<=r.min&&r.available>0),out=tracked.filter(r=>r.available<=0);
  const tiles=`<div class="qt-tiles">${T(tracked.length,'Products with stock','#B07CE0','active')}${T(stN(tracked.reduce((a,r)=>a+r.onHand,0)),'Units on hand','#4ADE80','active')}${T(stN(tracked.reduce((a,r)=>a+r.reserved,0)),'Reserved for invoices','#5B8DEF','active')}${T(stN(tracked.reduce((a,r)=>a+r.available,0)),'Available to sell','#2DD4BF','active')}${T(stN(tracked.reduce((a,r)=>a+r.dmg,0)),'Damaged / quarantine','#F87171','damaged')}${T(low.length,'Running low','#E0A24F','low')}${T(out.length,'Out of stock','#F87171','low')}</div>`;
  const pend=H.pending.length?`<section class="qt-card st-pend"><div class="qt-ch"><h3>Waiting for approval</h3><small class="muted">${me.approve?'You can approve these':'The Super Admin or Finance approve these'}</small></div><div class="st-plist">${H.pending.map(d=>`<button class="st-pi" data-act="st-doc" data-id="${d.id}"><b class="mono">${esc(d.no)}</b><span>${ST_KIND[d.kind]} · ${esc(stLocName(d.loc))} · ${d.lines.length} products</span><small>${esc(d.createdByName)} · ${qDate(d.createdAt)}</small></button>`).join('')}</div></section>`:'';
  const alerts=low.length||out.length?`<section class="qt-card st-alerts"><h3>Low stock alerts</h3><div class="st-alist">${[...out,...low].slice(0,12).map(r=>`<div class="st-al ${r.available<=0?'out':'low'}"><b>${esc(r.name)}</b><span>${r.available<=0?'Out of stock':'Only '+stN(r.available)+' available'}${r.min!=null?' · minimum '+stN(r.min):''}</span></div>`).join('')}</div></section>`:'';
  const rows=stRows(),cmp=S.st.cmp;
  const cmpMap=cmp?new Map(cmp.map(c=>[c.key,c])):null;
  const empty0=!tracked.length?`<div class="qt-empty">${qi('box',28)}<b>No stock recorded yet</b><span>${me.admin?'Import opening balances from Odoo in Settings, or receive stock.':'Stock appears here after the first receipt.'}</span></div>`:'';
  const bar=`<div class="st-bar"><input class="input" id="st-q" placeholder="Search product, code or barcode…" value="${esc(S.st.q)}" autocomplete="off"><select class="select" id="st-loc">${stLocOpts(S.st.loc,true,false)}</select><select class="select" id="st-show"><option value="active" ${S.st.show==='active'?'selected':''}>Products with stock</option><option value="low" ${S.st.show==='low'?'selected':''}>Low or out</option><option value="damaged" ${S.st.show==='damaged'?'selected':''}>Damaged</option><option value="all" ${S.st.show==='all'?'selected':''}>All Odoo products</option></select><button class="btn sm" data-act="st-cmp">${cmp?'Hide Odoo':'Compare with Odoo'}</button></div>`;
  const canMin=me.admin||me.role==='warehouse';
  const table=rows.length?`<div class="tablewrap"><table class="dt st-table"><thead><tr><th>Product</th><th class="num">On hand${S.st.loc?'':' (all)'}</th>${S.st.loc?'':'<th class="num">Reserved</th><th class="num">Available</th>'}<th class="num">Damaged</th><th class="num">Low at</th><th>Status</th>${cmp?'<th class="num">Odoo</th><th class="num">Difference</th>':''}<th></th></tr></thead><tbody>${rows.slice(0,400).map(r=>{const c=cmpMap&&cmpMap.get(r.key);const diff=c&&c.hub!=null?r.onHand-c.odoo:null;
    return `<tr><td><b>${esc(r.name||'Product '+r.pid)}</b><small class="mono muted">${[r.code,r.barcode].filter(Boolean).map(esc).join(' · ')}</small>${!S.st.loc&&H.locations.length>1&&Object.keys(r.loc).length?`<small class="st-locs">${Object.entries(r.loc).filter(([,v])=>v).map(([k,v])=>`${esc(stLocName(k))}: ${stN(v)}`).join(' · ')}</small>`:''}</td><td class="num"><b>${stN(r.on)}</b></td>${S.st.loc?'':`<td class="num">${r.reserved?stN(r.reserved):'–'}</td><td class="num"><b>${stN(r.av)}</b></td>`}<td class="num">${r.dm?`<span class="st-dmg">${stN(r.dm)}</span>`:'–'}</td>
    <td class="num">${canMin?`<input class="input st-min" type="number" min="0" data-stmin="${r.pid}" value="${r.min??''}" placeholder="–" aria-label="Low-stock minimum for ${esc(r.name)}">`:(r.min??'–')}</td><td>${r.st==='out'?'<span class="qt-pill" style="--qc:#F87171">Out</span>':r.st==='low'?'<span class="qt-pill" style="--qc:#E0A24F">Low</span>':'<span class="qt-pill" style="--qc:#4ADE80">OK</span>'}</td>${cmp?`<td class="num">${c?stN(c.odoo):'–'}</td><td class="num">${diff==null?'–':diff===0?'<span class="muted">same</span>':stSigned(diff)}</td>`:''}<td><button class="btn sm ghost" data-act="st-led" data-key="${r.key}">History</button></td></tr>`}).join('')}</tbody></table></div>${rows.length>400?`<p class="muted">Showing 400 of ${rows.length}. Search to narrow.</p>`:''}`:(tracked.length?empty('Nothing matches','Change the search or filter.'):'');
  return tiles+pend+alerts+bar+(empty0||table);
}

// ---------- shared product picker + lines
function stPicker(f,label){const sw=f==='cnt'?'':`<div class="st-addsw"><span>Each scan adds</span><div class="qt-seg st-mini" role="group" aria-label="Each scan adds">${[['unit','1 unit'],['box','1 box']].map(([m,l])=>`<button type="button" class="${S.st.add[f]===m?'on':''}" aria-pressed="${S.st.add[f]===m}" data-act="st-addmode" data-f="${f}" data-m="${m}">${l}</button>`).join('')}</div></div>`;return sw+`<div class="qt-search qt-scan"><span class="qt-sico">${qi('scan',20)}</span><input class="input" id="st-ps-${f}" data-stps="${f}" placeholder="${label||'Scan a barcode, or type a product name or code, then press Enter'}" autocomplete="off"><div class="qt-drop" id="st-pl-${f}" hidden></div></div>`}
async function stSearch(f,s,enter){
  const dl=$('#st-pl-'+f);if(!dl)return;
  const loc=f==='cnt'?(S.st.doc&&S.st.doc.loc):(S.st.f[f]&&S.st.f[f].loc)||'';
  try{const j=await api('GET',`/api/data?st=products&loc=${encodeURIComponent(loc)}&s=${encodeURIComponent(s)}`);S.st.ps[f]=j.products||[];
    if(enter&&(j.exact||S.st.ps[f].length===1)){stAdd(f,j.exact||S.st.ps[f][0]);return}
    dl.innerHTML=S.st.ps[f].length?S.st.ps[f].map((p,k)=>`<button type="button" class="qt-opt${k===0?' first':''}" data-act="st-pick" data-f="${f}" data-k="${k}"><span><b>${esc(p.name)}</b><small class="mono">${[p.code,p.barcode].filter(Boolean).map(esc).join(' · ')}${p.boxQty?` · box of ${stN(p.boxQty)}`:''}</small></span>${p.boxScan?'<em class="st-boxtag">box barcode</em>':''}${p.here!=null?`<em>${stN(p.here)} here</em>`:''}</button>`).join(''):`<div class="qt-none">No product matches “${esc(s)}”.</div>`;dl.hidden=false;
  }catch(e){dl.innerHTML=`<div class="qt-none">${esc(e.message)}</div>`;dl.hidden=false}
}
function stAdd(f,p){
  if(f==='cnt'){const d=S.st.doc;let i=d.lines.findIndex(l=>l.pid===p.pid);if(i<0){d.lines.push({key:'o'+p.pid,pid:p.pid,name:p.name,code:p.code,barcode:p.barcode,counted:1,reason:'',systemNow:p.here??0});i=d.lines.length-1}else d.lines[i].counted=(Number(d.lines[i].counted)||0)+1;S.st.dirty=true;stRender();const row=document.querySelector(`[data-strow="${i}"]`);if(row){row.classList.add('qt-flash');row.scrollIntoView({block:'nearest'})}setTimeout(()=>$('#st-ps-cnt')?.focus(),0);toast(`${p.name}: counted ${d.lines[i].counted}`);return}
  const F=S.st.f[f];
  // a box barcode always adds a box; otherwise the "Each scan adds" switch decides
  let mode=p.boxScan?'box':S.st.add[f]||'unit';
  let i=F.lines.findIndex(l=>l.pid===p.pid&&l.mode===mode&&f!=='ret');
  if(i>=0){const l=F.lines[i];if(mode==='box')l.boxes=(Number(l.boxes)||0)+1;else l.qty=(Number(l.qty)||0)+1;stQty(l)}
  else{F.lines.push(stQty({pid:p.pid,name:p.name,code:p.code,barcode:p.barcode,mode,qty:mode==='box'?0:1,boxes:mode==='box'?1:0,boxQty:p.boxQty||'',here:p.here,lot:'',expiry:'',reason:'',cond:f==='ret'?(F.source==='internal'?'damaged':'restock'):''}));i=F.lines.length-1}
  const L=F.lines[i];
  stRender();setTimeout(()=>{if(L.mode==='box'&&!(L.boxQty>0)){const n=document.querySelector(`[data-stl="boxQty"][data-f="${f}"][data-i="${i}"]`);if(n){n.focus();return}}const n=$('#st-ps-'+f);if(n)n.focus()},0);
  toast(L.mode==='box'?(L.boxQty>0?`${p.name}: ${stN(L.boxes)} ${L.boxes==1?'box':'boxes'} = ${stN(L.qty)} units`:`${p.name}: ${stN(L.boxes)} box. Enter how many units are in one box.`):`${p.name}: ${stN(L.qty)} ${L.qty==1?'unit':'units'}`);
}
const stSumTxt=F=>{const bx=F.lines.filter(l=>l.mode==='box').reduce((a,l)=>a+(Number(l.boxes)||0),0);return `${F.lines.length} ${F.lines.length===1?'product':'products'} · ${stN(F.lines.reduce((a,l)=>a+(Number(l.qty)||0),0))} units${bx?` (incl. ${stN(bx)} ${bx===1?'box':'boxes'})`:''}`};
function stQty(l){if(l.mode==='box')l.qty=Math.round((Number(l.boxes)||0)*(Number(l.boxQty)||0)*1000)/1000;return l}
function stQtyCell(f,l,i){
  const seg=`<div class="qt-seg st-mini st-um" role="group" aria-label="Count in">${[['unit','Unit'],['box','Box']].map(([m,t])=>`<button type="button" class="${(l.mode||'unit')===m?'on':''}" aria-pressed="${(l.mode||'unit')===m}" data-act="st-um" data-f="${f}" data-i="${i}" data-m="${m}">${t}</button>`).join('')}</div>`;
  if(l.mode!=='box')return `<div class="st-q">${seg}<input class="input qt-in" type="number" min="0" step="1" data-stl="qty" data-f="${f}" data-i="${i}" value="${l.qty}" aria-label="Units"><small>units</small></div>`;
  return `<div class="st-q">${seg}<input class="input qt-in st-bx" type="number" min="0" step="1" data-stl="boxes" data-f="${f}" data-i="${i}" value="${l.boxes}" aria-label="Boxes"><small>boxes ×</small><input class="input qt-in st-bx" type="number" min="0" step="1" data-stl="boxQty" data-f="${f}" data-i="${i}" value="${l.boxQty}" placeholder="?" title="Units in one box" aria-label="Units per box"><small id="st-tot-${f}-${i}" class="st-eq">${l.boxQty>0?`= <b>${stN(l.qty)}</b> units`:'<b class="st-need">units per box?</b>'}</small></div>`;
}
function stLinesHTML(f,cols){
  const F=S.st.f[f];
  if(!F.lines.length)return `<div class="qt-empty">${qi('scan',26)}<b>No products yet</b><span>Scan or search above. Scanning the same product again adds one.</span></div>`;
  const C=cols;
  return `<div class="tablewrap"><table class="dt st-lines"><thead><tr><th>Product</th>${C.includes('here')?'<th class="num">In stock here</th>':''}<th class="num">Quantity</th>${C.includes('cond')?'<th>Condition</th>':''}${C.includes('reason')?'<th>Reason</th>':''}${C.includes('lot')?'<th>Lot / batch</th><th>Expiry</th>':''}<th></th></tr></thead><tbody>${F.lines.map((l,i)=>`<tr><td><b>${esc(l.name)}</b><small class="mono muted">${[l.code,l.barcode].filter(Boolean).map(esc).join(' · ')}</small></td>${C.includes('here')?`<td class="num">${l.here==null?'–':stN(l.here)}</td>`:''}
    <td class="num">${stQtyCell(f,l,i)}</td>
    ${C.includes('cond')?`<td><select class="select st-sel" data-stl="cond" data-f="${f}" data-i="${i}">${Object.entries(S.st.home.conds).filter(([k])=>!(F.source==='internal'&&k==='restock')).map(([k,v])=>`<option value="${k}" ${l.cond===k?'selected':''}>${v}</option>`).join('')}</select></td>`:''}
    ${C.includes('reason')?`<td><input class="input" data-stl="reason" data-f="${f}" data-i="${i}" value="${esc(l.reason||'')}" placeholder="Why?"></td>`:''}
    ${C.includes('lot')?`<td><input class="input st-lot" data-stl="lot" data-f="${f}" data-i="${i}" value="${esc(l.lot||'')}" placeholder="Optional"></td><td><input class="input st-exp" type="date" data-stl="expiry" data-f="${f}" data-i="${i}" value="${esc(l.expiry||'')}"></td>`:''}
    <td><button class="qt-x" data-act="st-rm" data-f="${f}" data-i="${i}" aria-label="Remove">${qi('x',15)}</button></td></tr>`).join('')}</tbody></table></div><p class="st-sum" id="st-sum-${f}">${stSumTxt(F)}</p>`;
}
function stDocList(kinds,title){
  const list=kinds.flatMap(k=>S.st.docs[k]||[]).sort((a,b)=>b.createdAt-a.createdAt);
  const loading=kinds.some(k=>!S.st.docs[k]);
  return `<section class="qt-card"><h3>${title}</h3>${loading&&!list.length?'<div class="qt-load">Loading…</div>':list.length?`<div class="tablewrap"><table class="dt qt-table"><thead><tr><th>Number</th><th>Type</th><th>Date</th><th>Location</th><th class="num">Products</th><th class="num">Units</th><th>By</th><th>Status</th></tr></thead><tbody>${list.slice(0,60).map(d=>`<tr class="qt-row" data-act="st-doc" data-id="${d.id}"><td class="mono"><b>${esc(d.no)}</b></td><td>${ST_KIND[d.kind]}${d.kind==='adjust'?` <small class="muted">${esc(S.st.home.reasons[d.meta.reason]||'')}</small>`:''}${d.kind==='return'&&d.meta.invoiceNo?` <small class="muted">${esc(d.meta.invoiceNo)}</small>`:''}</td><td>${qDate(d.createdAt)}</td><td>${esc(stLocName(d.loc))}${d.toLoc?' → '+esc(stLocName(d.toLoc)):''}</td><td class="num">${d.lines.length}</td><td class="num">${stN(d.units||d.lines.reduce((a,l)=>a+(Number(l.counted??l.qty)||0),0))}</td><td>${esc(d.createdByName)}</td><td>${qPill(d.status,ST_STATUS)}</td></tr>`).join('')}</tbody></table></div>`:'<p class="muted">Nothing yet.</p>'}</section>`;
}

// ---------- receive
function stReceiveHTML(){
  const F=S.st.f.rec,me=S.st.home.me;
  if(!me.receive)return `<p class="muted">Only the warehouse team and the Super Admin receive stock.</p>`+stDocList(['receipt'],'Receipts');
  return `<section class="qt-card"><div class="qt-ch"><h3>Receive stock</h3><small class="muted">Goes straight into sellable stock and the ledger</small></div>
    <div class="st-form"><label>Into location<select class="select" data-stf="rec.loc">${stLocOpts(F.loc)}</select></label>
    <label>Source<select class="select" data-stf="rec.sourceType"><option value="supplier" ${F.sourceType==='supplier'?'selected':''}>Supplier delivery</option><option value="production" ${F.sourceType==='production'?'selected':''}>Production run</option><option value="other" ${F.sourceType==='other'?'selected':''}>Other</option></select></label>
    <label>${F.sourceType==='production'?'Production line / run':'Supplier or source'}<input class="input" data-stf="rec.source" value="${esc(F.source)}" placeholder="${F.sourceType==='production'?'e.g. Line 2':'e.g. Al Ahram Packaging'}"></label>
    <label>Reference<input class="input" data-stf="rec.ref" value="${esc(F.ref)}" placeholder="PO, batch or delivery note number"></label>
    <label>Date<input class="input" type="date" data-stf="rec.date" value="${esc(F.date)}"></label>
    <label class="wide">Notes<input class="input" data-stf="rec.notes" value="${esc(F.notes)}" placeholder="Optional"></label></div>
    ${stPicker('rec')}<div id="st-lines-rec">${stLinesHTML('rec',['lot'])}</div>
    <div class="st-act"><button class="btn primary" data-act="st-post" data-f="rec">${qi('box')}Receive into stock</button></div></section>`+stDocList(['receipt'],'Recent receipts');
}

// ---------- adjust & transfer
function stAdjustHTML(){
  const A=S.st.f.adj,T=S.st.f.trf,me=S.st.home.me,H=S.st.home;
  const adj=me.adjust?`<section class="qt-card"><div class="qt-ch"><h3>Stock adjustment</h3><small class="muted">Needs approval by the Super Admin or Finance</small></div>
    <div class="st-form"><label>Location<select class="select" data-stf="adj.loc">${stLocOpts(A.loc)}</select></label>
    <label>Reason<select class="select" data-stf="adj.reason"><option value="">Choose…</option>${Object.entries(H.reasons).map(([k,v])=>`<option value="${k}" ${A.reason===k?'selected':''}>${v}</option>`).join('')}</select></label>
    <label>Direction<select class="select" data-stf="adj.direction"><option value="remove" ${A.direction==='remove'?'selected':''}>Take out of stock (−)</option><option value="add" ${A.direction==='add'?'selected':''}>Add to stock (+)</option></select></label>
    <label>Stock<select class="select" data-stf="adj.bucket"><option value="sellable" ${A.bucket==='sellable'?'selected':''}>Sellable</option><option value="damaged" ${A.bucket==='damaged'?'selected':''}>Damaged / quarantine</option></select></label>
    <label class="wide">Explanation (required)<input class="input" data-stf="adj.notes" value="${esc(A.notes)}" placeholder="e.g. Influencer boxes for the November campaign"></label></div>
    ${stPicker('adj')}<div id="st-lines-adj">${stLinesHTML('adj',['here','reason'])}</div>
    <div class="st-act"><button class="btn primary" data-act="st-post" data-f="adj">Send for approval</button></div></section>`:'';
  const multi=H.locations.filter(l=>l.active).length>1;
  const trf=me.transfer?`<section class="qt-card"><div class="qt-ch"><h3>Transfer between locations</h3><small class="muted">Moves sellable stock at once</small></div>
    ${multi?`<div class="st-form"><label>From<select class="select" data-stf="trf.loc">${stLocOpts(T.loc)}</select></label><label>To<select class="select" data-stf="trf.toLoc"><option value="">Choose…</option>${stLocOpts(T.toLoc).replace(`value="${T.loc}"`,`value="${T.loc}" disabled`)}</select></label><label class="wide">Notes<input class="input" data-stf="trf.notes" value="${esc(T.notes)}" placeholder="Optional"></label></div>
    ${stPicker('trf')}<div id="st-lines-trf">${stLinesHTML('trf',['here'])}</div><div class="st-act"><button class="btn primary" data-act="st-post" data-f="trf">${qi('truck')}Move stock</button></div>`:`<p class="muted">There is only one location. ${me.admin?'Add more in Settings.':'The Super Admin can add more.'}</p>`}</section>`:'';
  return `<div class="st-two">${adj}${trf}</div>`+stDocList(['adjust','transfer'],'Recent adjustments and transfers');
}

// ---------- returns
function stReturnsHTML(){
  const F=S.st.f.ret,me=S.st.home.me;
  const inv=F.invoiceId&&S.st.invs?S.st.invs.find(i=>i.id===F.invoiceId):null;
  const form=me.ret?`<section class="qt-card"><div class="qt-ch"><h3>Record a return</h3><small class="muted">Needs approval by the Super Admin or Finance</small></div>
    <div class="qt-seg st-seg3" role="group">${[['invoice','From an invoice'],['customer','Customer, no invoice'],['internal','Internal damaged / expired']].map(([k,l])=>`<button type="button" class="${F.source===k?'on':''}" data-act="st-retsrc" data-s="${k}">${l}</button>`).join('')}</div>
    <div class="st-form"><label>Location<select class="select" data-stf="ret.loc">${stLocOpts(F.loc)}</select></label>
    ${F.source==='invoice'?`<label class="wide">Invoice<select class="select" data-stf="ret.invoiceId"><option value="">${S.st.invs?'Choose an invoice…':'Loading invoices…'}</option>${(S.st.invs||[]).map(i=>`<option value="${i.id}" ${F.invoiceId===i.id?'selected':''}>${esc(i.no)} · ${esc(i.customer.name||'')} · ${qDate(i.createdAt)}</option>`).join('')}</select></label>`:''}
    ${F.source==='customer'?`<label class="wide">Returned by<input class="input" data-stf="ret.customer" value="${esc(F.customer)}" placeholder="Distributor or customer name"></label>`:''}
    <label class="wide">Reason / notes<input class="input" data-stf="ret.notes" value="${esc(F.notes)}" placeholder="${F.source==='internal'?'e.g. Water leak in store room':'e.g. Distributor over-ordered'}"></label></div>
    ${inv?`<div class="st-inv"><span>${esc(inv.no)} has ${inv.lines.length} products.</span><button class="btn sm" data-act="st-retinv">Add its items</button></div>`:''}
    <div class="st-cond">${F.source==='internal'?'<b>Internal:</b> the quantity moves from sellable stock to the damaged bucket.':'<b>Restockable</b> goes back to sellable stock. <b>Damaged, Expired, Quarantine</b> go to the damaged bucket and are never sold.'}</div>
    ${stPicker('ret')}<div id="st-lines-ret">${stLinesHTML('ret',['cond','reason','lot'])}</div>
    <div class="st-act"><button class="btn primary" data-act="st-post" data-f="ret">Send for approval</button></div></section>`:'';
  return form+stDocList(['return'],'Returns');
}

// ---------- counts
function stCountHTML(){
  const F=S.st.f.cnt,me=S.st.home.me;
  const start=me.count?`<section class="qt-card"><div class="qt-ch"><h3>Start a stock count</h3><small class="muted">Count what is on the shelves; differences are applied after approval</small></div>
    <div class="st-form"><label>Location<select class="select" data-stf="cnt.loc">${stLocOpts(F.loc)}</select></label><label>What to count<select class="select" data-stf="cnt.scope"><option value="all" ${F.scope==='all'?'selected':''}>Every product in stock at this location</option><option value="scan" ${F.scope==='scan'?'selected':''}>Start empty and scan products</option></select></label></div>
    <div class="st-act"><button class="btn primary" data-act="st-cstart">Start counting</button></div></section>`:'';
  return start+stDocList(['count'],'Stock counts');
}
function stDocHTML(){
  const d=S.st.doc;
  if(d.loading)return '<div class="qt-load">Loading…</div>';
  const back=`<button class="btn ghost back" data-act="st-back">${qi('back')} Back</button>`;
  const meta=d.meta||{},H=S.st.home;
  if(d.kind==='count'&&d.status==='draft'&&d.can.edit)return back+stCountEditHTML();
  const metaRows=[
    d.kind==='receipt'&&[['Source',{supplier:'Supplier',production:'Production',other:'Other'}[meta.sourceType]+': '+(meta.source||'')],['Reference',meta.ref||'–'],['Date',meta.date]],
    d.kind==='adjust'&&[['Reason',H.reasons[meta.reason]],['Direction',meta.direction==='add'?'Add to stock':'Take out of stock'],['Stock',meta.bucket==='damaged'?'Damaged / quarantine':'Sellable'],['Explanation',meta.notes]],
    d.kind==='return'&&[['Type',{invoice:'From an invoice',customer:'Customer, no invoice',internal:'Internal damaged / expired'}[meta.source]],['Invoice',meta.invoiceNo||'–'],['Returned by',meta.customer||'–'],['Notes',meta.notes||'–']],
    d.kind==='transfer'&&[['From',stLocName(d.loc)],['To',stLocName(d.toLoc)],['Notes',meta.notes||'–']],
    d.kind==='count'&&[['Counted lines',d.lines.filter(l=>!l.skipped&&l.counted!=null).length+' of '+d.lines.length],['Total difference',stN(d.lines.reduce((a,l)=>a+(Number(l.variance)||0),0))+' units']],
  ].find(Boolean)||[];
  const isCount=d.kind==='count';
  const lines=`<div class="tablewrap"><table class="dt"><thead><tr><th>Product</th>${isCount?'<th class="num">System</th><th class="num">Counted</th><th class="num">Difference</th><th>Reason</th>':`<th class="num">Quantity</th>${d.kind==='return'?'<th>Condition</th>':''}<th>Reason</th><th>Lot</th><th>Expiry</th>`}</tr></thead><tbody>${d.lines.filter(l=>!l.skipped).map(l=>`<tr><td><b>${esc(l.name)}</b><small class="mono muted">${[l.code,l.barcode].filter(Boolean).map(esc).join(' · ')}</small></td>${isCount?`<td class="num">${l.system==null?'–':stN(l.system)}</td><td class="num"><b>${l.counted==null?'–':stN(l.counted)}</b></td><td class="num">${l.variance==null?'–':l.variance?stSigned(l.variance):'<span class="muted">0</span>'}</td><td>${esc(l.reason||'')}</td>`:`<td class="num">${d.kind==='adjust'?stSigned(meta.direction==='add'?l.qty:-l.qty):stN(l.qty)}</td>${d.kind==='return'?`<td>${esc(H.conds[l.cond]||'')}</td>`:''}<td>${esc(l.reason||'')}</td><td class="mono">${esc(l.lot||'–')}</td><td>${esc(l.expiry||'–')}</td>`}</tr>`).join('')}</tbody></table></div>`;
  const dec=d.decision&&d.decision.state?`<div class="qt-banner ${d.decision.state==='approved'?'ok':'bad'}">${qi(d.decision.state==='approved'?'ok':'no',18)}<div><b>${d.decision.state==='approved'?'Approved':'Rejected'} by ${esc(d.decision.byName)}</b> · ${qTime(d.decision.at)}${d.decision.note?`<br>“${esc(d.decision.note)}”`:''}</div></div>`:'';
  const act=d.can.approve?`<section class="qt-card st-decide"><h3>Your decision</h3><textarea class="textarea" id="st-note" placeholder="Note (needed to reject)"></textarea><div class="row"><button class="btn primary" data-act="st-approve">${qi('ok')}Approve and apply to stock</button><button class="btn danger" data-act="st-reject">Reject</button></div></section>`:'';
  return back+`<div class="qt-bhead"><div><span class="eyebrow">${ST_KIND[d.kind]}</span><h1>${esc(d.no)} ${qPill(d.status,ST_STATUS)}</h1><p class="muted">${esc(stLocName(d.loc))} · ${esc(d.createdByName)} · ${qTime(d.createdAt)}${d.postedAt?' · applied '+qTime(d.postedAt):''}</p></div>${d.can.cancel?`<button class="btn ghost" data-act="st-cancel">Cancel</button>`:''}</div>
    ${dec}${act}<section class="qt-card"><dl class="st-meta">${metaRows.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v||'–')}</dd>`).join('')}</dl></section><section class="qt-card"><h3>Products</h3>${lines}</section>
    <section class="qt-card"><h3>History</h3><ol class="qt-hist">${[...d.history].reverse().map(h=>`<li><b>${esc(h.byName)}</b> ${esc(h.action)}${h.note?` <q>${esc(h.note)}</q>`:''}<small>${qTime(h.at)}</small></li>`).join('')}</ol></section>`;
}
function stCountEditHTML(){
  const d=S.st.doc,counted=d.lines.filter(l=>l.counted!==null&&l.counted!==''&&l.counted!==undefined);
  const dv=counted.reduce((a,l)=>a+((Number(l.counted)||0)-(Number(l.systemNow)||0)),0);
  return `<div class="qt-bhead"><div><span class="eyebrow">Stock count · ${esc(stLocName(d.loc))}</span><h1>${esc(d.no)} ${qPill('draft',ST_STATUS)}</h1><p class="muted">${counted.length} of ${d.lines.length} counted · difference so far ${stN(dv)} units</p></div><div class="row"><button class="btn ghost" data-act="st-cancel">Cancel count</button><button class="btn" data-act="st-csave">Save</button><button class="btn primary" data-act="st-csubmit">Send for approval</button></div></div>
  ${d.decision&&d.decision.state==='rejected'?`<div class="qt-banner bad">${qi('no',18)}<div><b>Sent back by ${esc(d.decision.byName)}:</b> “${esc(d.decision.note)}”</div></div>`:''}
  <section class="qt-card">${stPicker('cnt','Scan each item to count it (+1 per scan), or search')}<p class="muted st-tip">Type the counted number for each product. Products you leave empty are not changed. Any difference needs a reason.</p>
  <div class="tablewrap"><table class="dt st-cnt"><thead><tr><th>Product</th><th class="num">System</th><th class="num">Counted</th><th class="num">Difference</th><th>Reason for difference</th></tr></thead><tbody>${d.lines.map((l,i)=>{const has=l.counted!==null&&l.counted!==''&&l.counted!==undefined,v=has?(Number(l.counted)||0)-(Number(l.systemNow)||0):null;
    return `<tr data-strow="${i}"><td><b>${esc(l.name)}</b><small class="mono muted">${[l.code,l.barcode].filter(Boolean).map(esc).join(' · ')}</small></td><td class="num">${stN(l.systemNow)}</td><td class="num"><input class="input qt-in" type="number" min="0" step="1" data-stc="counted" data-i="${i}" value="${has?l.counted:''}" placeholder="–"></td><td class="num" id="st-v-${i}">${v==null?'–':v?stSigned(v):'<span class="muted">0</span>'}</td><td><input class="input" data-stc="reason" data-i="${i}" value="${esc(l.reason||'')}" placeholder="${v?'Required':'Only if different'}"></td></tr>`}).join('')}</tbody></table></div></section>`;
}

// ---------- ledger
async function stLoadMoves(){
  const m=S.st.mf,qs=new URLSearchParams({st:'moves',type:m.type,loc:m.loc,key:m.key||'',from:m.from?new Date(m.from+'T00:00:00').getTime():'',to:m.to?new Date(m.to+'T23:59:59').getTime():''});
  S.st.moves=null;stRender();
  try{const j=await api('GET','/api/data?'+qs);S.st.moves=j.moves}catch(e){S.st.moves=[];toast(e.message)}stRender();
}
function stMovesFiltered(){const q=S.st.mf.q.trim().toLowerCase();return (S.st.moves||[]).filter(m=>!q||(m.name+' '+m.code+' '+m.barcode+' '+m.refNo+' '+m.byName).toLowerCase().includes(q))}
function stLedgerHTML(){
  const m=S.st.mf,list=stMovesFiltered();
  const bar=`<div class="st-bar"><input class="input" id="st-mq" placeholder="Filter by product, barcode, reference or person…" value="${esc(m.q)}"><select class="select" data-stm="type"><option value="">All types</option>${Object.entries(ST_TYPES).map(([k,[l]])=>`<option value="${k}" ${m.type===k?'selected':''}>${l}</option>`).join('')}</select><select class="select" data-stm="loc">${stLocOpts(m.loc,true,false)}</select><label class="st-dt">From<input class="input" type="date" data-stm="from" value="${m.from}"></label><label class="st-dt">To<input class="input" type="date" data-stm="to" value="${m.to}"></label>${m.key?`<button class="btn sm" data-act="st-ledall">All products</button>`:''}<button class="btn sm" data-act="st-csv">Download CSV</button></div>`;
  if(!S.st.moves)return bar+'<div class="qt-load">Loading the ledger…</div>';
  return bar+`<p class="muted st-tip">The ledger can only grow: rows are never changed or deleted. ${list.length} rows${S.st.moves.length>=2000?' (latest 2,000)':''}.</p>`+(list.length?`<div class="tablewrap"><table class="dt st-led"><thead><tr><th>Date & time</th><th>Product</th><th>Location</th><th>Type</th><th class="num">Change</th><th class="num">Before</th><th class="num">After</th><th>Reference</th><th>By</th><th>Details</th></tr></thead><tbody>${list.slice(0,800).map(x=>`<tr><td class="nowrap">${qTime(x.at)}</td><td><b>${esc(x.name)}</b><small class="mono muted">${esc(x.barcode||x.code||'')}</small></td><td>${esc(x.locName)}${x.bucket==='damaged'?' <span class="st-dmg">damaged</span>':''}</td><td>${qPill(x.type,ST_TYPES)}</td><td class="num">${stSigned(x.qty)}</td><td class="num">${stN(x.before)}</td><td class="num"><b>${stN(x.after)}</b></td><td class="mono">${x.refType==='invoice'||x.refType==='odoo'?esc(x.refNo):`<button class="qt-mini" data-act="st-doc" data-id="${esc(x.refId)}">${esc(x.refNo)}</button>`}</td><td>${esc(x.byName)}</td><td class="st-why">${esc(x.reason)}${x.lot?` · lot ${esc(x.lot)}`:''}${x.expiry?` · exp ${esc(x.expiry)}`:''}</td></tr>`).join('')}</tbody></table></div>`:empty('No movements','Nothing matches these filters yet.'));
}
function stCsv(){
  const rows=[['Date','Product','Code','Barcode','Location','Stock','Type','Change','Before','After','Reference','By','Details','Lot','Expiry'],...stMovesFiltered().map(x=>[new Date(x.at).toISOString(),x.name,x.code,x.barcode,x.locName,x.bucket,x.type,x.qty,x.before,x.after,x.refNo,x.byName,x.reason,x.lot,x.expiry])];
  const csv=rows.map(r=>r.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv'}));a.download=`stock-ledger-${stToday()}.csv`;a.click();
}

// ---------- settings (Super Admin)
function stSettingsHTML(){
  const H=S.st.home,set=H.settings;
  return `<section class="qt-card st-live ${set.live?'on':''}"><div class="qt-ch"><h3>${set.live?'Live':'Preview (not live)'}</h3>${qPill(set.live?'posted':'draft',{posted:['Live','#4ADE80'],draft:['Preview','#E0A24F']})}</div>
    ${set.live?`<p>Live since ${qTime(set.liveSince)}. The warehouse, Finance and the CEO can use it; invoices reserve stock and the warehouse deducts it on transfer; quotations show availability.</p>`:`<p>While in preview only you can open this module, and nothing affects quotations, invoices or Odoo. When you are ready: wipe the test data below, import opening balances from Odoo, then make it live.</p>
    <div class="st-form"><label class="wide">Type MAKE LIVE to confirm<input class="input" id="st-live-c" placeholder="MAKE LIVE" autocomplete="off"></label></div><div class="st-act"><button class="btn primary" data-act="st-golive">Make live</button></div>`}</section>
  <div class="st-two"><section class="qt-card"><h3>Locations</h3><div class="st-locs-ed">${H.locations.map(l=>`<div class="st-lrow"><input class="input" data-stloc="${l.id}" value="${esc(l.name)}"><label class="st-chk"><input type="checkbox" data-stlocact="${l.id}" ${l.active?'checked':''}> In use</label><button class="btn sm" data-act="st-locsave" data-id="${l.id}">Save</button></div>`).join('')}</div>
    <div class="st-lrow"><input class="input" id="st-newloc" placeholder="New location, e.g. Alexandria store"><button class="btn sm primary" data-act="st-locadd">Add</button></div>
    <label class="st-lab">Invoices are dispatched from<select class="select" id="st-disp">${stLocOpts(set.dispatchLoc)}</select></label></section>
  <section class="qt-card"><h3>Opening balances from Odoo</h3><p class="muted">Copies each product's on-hand quantity from Odoo into the ledger as an "Opening" row. Products that already have stock history here are skipped, so it is safe to run again.</p>
    <div class="st-form"><label>Into location<select class="select" id="st-implo">${stLocOpts('main')}</select></label></div><div class="st-act"><button class="btn" data-act="st-import">Import from Odoo</button></div>
    ${set.live?'':`<hr class="st-hr"><h3>Wipe test data</h3><p class="muted">Deletes every movement, balance and document recorded during the preview. Only possible before going live.</p><div class="st-form"><label class="wide">Type RESET to confirm<input class="input" id="st-reset-c" placeholder="RESET" autocomplete="off"></label></div><div class="st-act"><button class="btn danger" data-act="st-reset">Wipe test data</button></div>`}</section></div>`;
}

// ---------- posting helpers
async function stPostForm(f,b){
  const F=S.st.f[f],lines=F.lines.map(l=>({pid:l.pid,name:l.name,code:l.code,barcode:l.barcode,qty:l.qty,mode:l.mode||'unit',boxes:l.boxes,boxQty:l.boxQty,lot:l.lot,expiry:l.expiry,reason:l.reason,cond:l.cond}));
  const body=f==='rec'?{action:'receipt',loc:F.loc,lines,meta:{sourceType:F.sourceType,source:F.source,ref:F.ref,date:F.date,notes:F.notes}}:f==='adj'?{action:'adjust',loc:F.loc,reason:F.reason,direction:F.direction,bucket:F.bucket,notes:F.notes,lines}:f==='trf'?{action:'transfer',loc:F.loc,toLoc:F.toLoc,notes:F.notes,lines}:{action:'return',source:F.source,invoiceId:F.invoiceId,customer:F.customer,loc:F.loc,notes:F.notes,lines};
  b.disabled=true;
  try{const j=await api('POST','/api/data?st=1',body);
    toast(`${j.doc.no}: ${j.doc.status==='posted'?'applied to stock':'sent for approval'}`);
    F.lines=[];if(f==='rec'){F.source='';F.ref='';F.notes=''}if(f==='adj')F.notes='';if(f==='ret'){F.notes='';F.customer='';F.invoiceId=''}
    S.st.docs={};await stLoadHome();stTabLoad();
  }catch(x){toast(x.message);b.disabled=false}
}
async function stDocAct(action,extra={}){
  const d=S.st.doc;try{const j=await api('POST','/api/data?st=1',{action,id:d.id,...extra});S.st.doc=j.doc;if(j.doc.kind==='count'&&j.doc.status==='draft'){await stOpenDoc(j.doc.id)}else stRender();S.st.docs={};stLoadHome();toast({approve:'Approved and applied to stock',reject:'Rejected',cancel:'Cancelled','count-save':'Saved','count-submit':'Sent for approval'}[action]||'Done')}catch(x){toast(x.message)}
}
const stCountLines=()=>S.st.doc.lines.map(l=>({pid:l.pid,name:l.name,code:l.code,barcode:l.barcode,counted:l.counted===''||l.counted===undefined?null:l.counted,reason:l.reason||''}));

// ---------- events
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!e.target.closest('.qt-search'))document.querySelectorAll('[id^="st-pl-"]').forEach(d=>d.hidden=true);
  if(!b||!b.dataset.act.startsWith('st-'))return;
  const a=b.dataset.act;
  if(a==='st-tab'){S.st.tab=b.dataset.t;S.st.doc=null;stRender();stTabLoad()}
  else if(a==='st-show'){S.st.show=b.dataset.s||'active';S.st.tab='overview';stRender()}
  else if(a==='st-cmp'){if(S.st.cmp){S.st.cmp=null;stRender();return}b.disabled=true;b.textContent='Reading Odoo…';try{const j=await api('GET','/api/data?st=compare');S.st.cmp=j.rows;stRender()}catch(x){toast(x.message);b.disabled=false}}
  else if(a==='st-led'){S.st.mf={...S.st.mf,key:b.dataset.key,q:''};S.st.tab='ledger';stRender();stLoadMoves()}
  else if(a==='st-ledall'){S.st.mf.key='';stLoadMoves()}
  else if(a==='st-csv')stCsv();
  else if(a==='st-pick'){const p=(S.st.ps[b.dataset.f]||[])[+b.dataset.k];if(p)stAdd(b.dataset.f,p)}
  else if(a==='st-rm'){S.st.f[b.dataset.f].lines.splice(+b.dataset.i,1);stRender()}
  else if(a==='st-addmode'){S.st.add[b.dataset.f]=b.dataset.m;stRender();setTimeout(()=>$('#st-ps-'+b.dataset.f)?.focus(),0)}
  else if(a==='st-um'){const l=S.st.f[b.dataset.f].lines[+b.dataset.i];if(l&&l.mode!==b.dataset.m){
    // switching keeps the same number of units where possible
    if(b.dataset.m==='box'){l.mode='box';if(l.boxQty>0){l.boxes=Math.max(1,Math.round((Number(l.qty)||0)/l.boxQty))}else l.boxes=1}else{l.mode='unit'}stQty(l);stRender()}}
  else if(a==='st-post')stPostForm(b.dataset.f,b);
  else if(a==='st-retsrc'){const F=S.st.f.ret;F.source=b.dataset.s;F.lines.forEach(l=>{if(F.source==='internal'&&l.cond==='restock')l.cond='damaged'});stRender()}
  else if(a==='st-retinv'){const F=S.st.f.ret,inv=S.st.invs.find(i=>i.id===F.invoiceId);if(inv)inv.lines.filter(l=>l.pid).forEach(l=>F.lines.push({pid:l.pid,name:l.name,code:l.code||'',barcode:l.barcode||'',qty:l.qty,cond:'restock',reason:'',lot:'',expiry:''}));stRender()}
  else if(a==='st-doc')stOpenDoc(b.dataset.id);
  else if(a==='st-back'){S.st.doc=null;stRender();stTabLoad()}
  else if(a==='st-approve'){b.disabled=true;await stDocAct('approve',{note:$('#st-note')?.value||''})}
  else if(a==='st-reject'){const note=($('#st-note')?.value||'').trim();if(!note){toast('Write the reason first.');$('#st-note')?.focus();return}await stDocAct('reject',{note})}
  else if(a==='st-cancel')await stDocAct('cancel');
  else if(a==='st-cstart'){const F=S.st.f.cnt;b.disabled=true;try{const j=await api('POST','/api/data?st=1',{action:'count-start',loc:F.loc,scope:F.scope});await stOpenDoc(j.doc.id);S.st.docs={}}catch(x){toast(x.message);b.disabled=false}}
  else if(a==='st-csave')await stDocAct('count-save',{lines:stCountLines()});
  else if(a==='st-csubmit'){b.disabled=true;await stDocAct('count-submit',{lines:stCountLines()});b.disabled=false}
  else if(a==='st-golive'){const c=$('#st-live-c')?.value||'';try{await api('POST','/api/data?st=1',{action:'settings',live:true,confirm:c});toast('The stock module is live');await sync();await stLoadHome()}catch(x){toast(x.message)}}
  else if(a==='st-reset'){const c=$('#st-reset-c')?.value||'';try{await api('POST','/api/data?st=1',{action:'reset-preview',confirm:c});toast('Test data wiped');S.st.docs={};S.st.moves=null;await stLoadHome()}catch(x){toast(x.message)}}
  else if(a==='st-import'){b.disabled=true;b.textContent='Importing…';try{const j=await api('POST','/api/data?st=1',{action:'import-odoo',loc:$('#st-implo').value});toast(`Imported ${j.imported} products from Odoo${j.skipped?` (${j.skipped} skipped)`:''}`);await stLoadHome()}catch(x){toast(x.message);b.disabled=false;b.textContent='Import from Odoo'}}
  else if(a==='st-locsave'){const id=b.dataset.id;try{await api('POST','/api/data?st=1',{action:'location',id,name:document.querySelector(`[data-stloc="${id}"]`).value,active:document.querySelector(`[data-stlocact="${id}"]`).checked});toast('Location saved');await stLoadHome()}catch(x){toast(x.message)}}
  else if(a==='st-locadd'){try{await api('POST','/api/data?st=1',{action:'location',name:$('#st-newloc').value});toast('Location added');await stLoadHome()}catch(x){toast(x.message)}}
});
let stPT=null,stMinT={};
document.addEventListener('input',e=>{
  const t=e.target;if(!t||S.route!=='stock')return;
  if(t.dataset.stps){const f=t.dataset.stps,s=t.value.trim();clearTimeout(stPT);if(!s){$('#st-pl-'+f).hidden=true;return}stPT=setTimeout(()=>stSearch(f,s,false),220);return}
  if(t.id==='st-q'){S.st.q=t.value;const pos=t.selectionStart;stRender();const n=$('#st-q');n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}return}
  if(t.id==='st-mq'){S.st.mf.q=t.value;const pos=t.selectionStart;stRender();const n=$('#st-mq');n.focus();try{n.setSelectionRange(pos,pos)}catch(x){}return}
  if(t.dataset.stf&&t.tagName!=='SELECT'){const [f,k]=t.dataset.stf.split('.');S.st.f[f][k]=t.value;return}
  if(t.dataset.stl&&t.tagName!=='SELECT'){const f=t.dataset.f,F=S.st.f[f],l=F.lines[+t.dataset.i];if(!l)return;const k=t.dataset.stl;l[k]=['qty','boxes','boxQty'].includes(k)?(t.value===''?'':Math.max(0,Number(t.value)||0)):t.value;if(k==='boxes'||k==='boxQty'){stQty(l);const c=$(`#st-tot-${f}-${t.dataset.i}`);if(c)c.innerHTML=l.boxQty>0?`= <b>${stN(l.qty)}</b> units`:'<b class="st-need">units per box?</b>'}const sm=$('#st-sum-'+f);if(sm)sm.textContent=stSumTxt(F);return}
  if(t.dataset.stc&&S.st.doc){const l=S.st.doc.lines[+t.dataset.i];if(!l)return;if(t.dataset.stc==='counted'){l.counted=t.value===''?null:Math.max(0,Number(t.value)||0);const v=l.counted==null?null:l.counted-(Number(l.systemNow)||0);const c=$('#st-v-'+t.dataset.i);if(c)c.innerHTML=v==null?'–':v?stSigned(v):'<span class="muted">0</span>'}else l.reason=t.value;return}
  if(t.dataset.stmin){const pid=+t.dataset.stmin,r=S.st.home.rows.find(x=>x.pid===pid);clearTimeout(stMinT[pid]);stMinT[pid]=setTimeout(async()=>{try{await api('POST','/api/data?st=1',{action:'min',pid,name:r.name,code:r.code,barcode:r.barcode,min:t.value});r.min=t.value===''?null:Number(t.value);toast(`Low-stock level for ${r.name} saved`)}catch(x){toast(x.message)}},700)}
});
document.addEventListener('change',e=>{
  const t=e.target;if(!t||S.route!=='stock')return;
  if(t.id==='st-loc'){S.st.loc=t.value;stRender()}
  else if(t.id==='st-show'){S.st.show=t.value;stRender()}
  else if(t.dataset.stf&&t.tagName==='SELECT'){const [f,k]=t.dataset.stf.split('.');S.st.f[f][k]=t.value;stRender()}
  else if(t.dataset.stl&&t.tagName==='SELECT'){const l=S.st.f[t.dataset.f].lines[+t.dataset.i];if(l)l[t.dataset.stl]=t.value}
  else if(t.dataset.stm){S.st.mf[t.dataset.stm]=t.value;stLoadMoves()}
  else if(t.id==='st-disp'){api('POST','/api/data?st=1',{action:'settings',dispatchLoc:t.value}).then(()=>{toast('Dispatch location saved');stLoadHome()}).catch(x=>toast(x.message))}
});
document.addEventListener('keydown',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.stps&&e.key==='Enter'){e.preventDefault();clearTimeout(stPT);const s=t.value.trim();if(s)stSearch(t.dataset.stps,s,true)}});

/* ---- Progressive web app: service worker + install button ---- */
let pwaEv=null;
const pwaIos=()=>/iphone|ipad|ipod/i.test(navigator.userAgent)&&!navigator.standalone&&!matchMedia('(display-mode: standalone)').matches;
function syncBtn(){if(!isAdmin())return '';const s=S.sync,busy=S.syncing;return `<button class="sidetog syncbtn${busy?' busy':''}" data-act="sync-all" ${busy?'disabled':''} title="${esc(syncLabel())}"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 0 1-14.300 4.900M4 12a8 8 0 0 1 14.300-4.900"/><path d="M18.500 3v4.200h-4.200M5.500 21v-4.200h4.200"/></svg><span class="nl">${busy?'Syncing…':'Sync now'}<small>${esc(s?'Last: '+syncWhen(s.at):'Daily at 6 PM')}</small></span></button>`}
function pwaBtn(){
  if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)return '';
  if(!pwaEv&&!pwaIos())return '';
  return `<button class="sidetog" data-act="pwa-install" title="Install the Hub as an app" aria-label="Install the Hub as an app"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19h14"/></svg><span class="nl">Install app</span></button>`;
}
function pwaRefresh(){const old=document.querySelector('[data-act="pwa-install"]');if(old)old.remove();const t=document.querySelector('.sidetog[data-act="theme-toggle"]');if(t)t.insertAdjacentHTML('beforebegin',pwaBtn())}
async function pwaInstall(){
  if(pwaEv){pwaEv.prompt();try{await pwaEv.userChoice}catch(e){}pwaEv=null;pwaRefresh();return}
  if(pwaIos())toast('On iPhone/iPad: tap the Share button, then "Add to Home Screen".');
}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();pwaEv=e;pwaRefresh()});
window.addEventListener('appinstalled',()=>{pwaEv=null;toast('Bless Hub installed');pwaRefresh()});
if('serviceWorker' in navigator&&location.protocol==='https:'){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}

/* ---- App shell for phones: top app bar, floating tab bar, "More" sheet ---- */
const TAB_SHORT={'Weekly meeting':'Meeting','Weekly plan':'Plan','Weekly plans':'Plans','Team Monitor':'Monitor','My shift':'Shift','Team overview':'Team','Send instruction':'Send','All content':'Content','Notifications':'Alerts','Quotations':'Quotes','My uploads':'Uploads','Instructions':'Tasks','Team by role':'Team','User privileges':'Access','Bless Game':'Game','Stock · preview':'Stock','Dashboards':'Reports','Marketing plan':'Marketing'};
const AB_ICO={more:'<path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z"/>',x:'<path d="M6 6l12 12M18 6 6 18"/>',moon:'<path d="M21 12.800A9 9 0 1 1 11.200 3a7 7 0 0 0 9.800 9.800z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.900 4.900l1.400 1.400M17.700 17.700l1.400 1.400M2 12h2M20 12h2M4.900 19.100l1.400-1.400M17.700 6.300l1.400-1.400"/>',out:'<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/>',pen:'<path d="M4 20h4L19 9l-4-4L4 16z"/>'};
const abIco=k=>`<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${AB_ICO[k]}</svg>`;
function navOn(k){return dashSys()?k==='dash':S.route===k||(S.route==='ins'&&k===(isAdmin()?'send':'home'))||(S.route==='quote'&&k==='quotes')||(S.route==='invoice'&&k==='invoices')}
function hello(){const h=+new Date().toLocaleString('en-GB',{hour:'numeric',hour12:false,timeZone:'Africa/Cairo'});return h<5?'Good night':h<12?'Good morning':h<17?'Good afternoon':'Good evening'}
function appChrome(){
  const A=$('#abar'),T=$('#tabbar');if(!A||!T||!S.me)return;
  const items=navItems(),cur=items.find(([k])=>navOn(k));
  const first=(S.me.username||'').split(/[\s._-]/)[0];
  const title=S.route==='hub'?`<span class="ab-hi">Bless</span><b>Team Hub</b>`:!cur?`<span class="ab-hi">${hello()}${first?',':''}</span><b>${esc(first||'Bless Hub')}</b>`:`<span class="ab-hi">Bless Hub</span><b>${esc(cur[1])}</b>`;
  const unread=(items.find(([k])=>k==='notes')||[])[2]||0;
  A.innerHTML=`<i class="ab-fly" aria-hidden="true"></i><div class="ab-t">${title}</div>${unread?`<button class="ab-bell" data-act="go" data-route="notes" aria-label="${unread} new notifications"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.300 21a1.940 1.940 0 0 0 3.400 0"/></svg><span>${unread}</span></button>`:''}<button class="ab-av" data-act="sheet-open" aria-label="My account and all pages">${avatarSVG(S.me.avatar)}</button>`;
  const tabs=items.slice(0,4),moreOn=!tabs.some(([k])=>navOn(k));
  const moreCount=items.slice(4).reduce((n,x)=>n+(+x[2]||0),0);
  T.innerHTML=tabs.map(([k,l,c])=>`<button data-act="go" data-route="${k}" ${navOn(k)?'aria-current="page"':''}><span class="tb-i">${navIco(k==='home'&&!isAdmin()?'ins':k)}${c?`<em>${c}</em>`:''}</span><span class="tb-l">${esc(TAB_SHORT[l]||l)}</span></button>`).join('')+
    `<button data-act="sheet-open" ${moreOn?'aria-current="page"':''}><span class="tb-i">${abIco('more')}${moreCount?`<em>${moreCount}</em>`:''}</span><span class="tb-l">More</span></button>`;
  const Sh=$('#sheet');if(Sh&&!Sh.hidden)Sh.innerHTML=sheetHTML();
}
function sheetHTML(){
  const items=navItems(),lt=theme()==='light';
  return `<div class="sh-bg" data-act="sheet-close"></div><div class="sh-card" role="dialog" aria-modal="true" aria-label="All pages"><i class="sh-grab"></i>
  <div class="sh-me"><button class="sh-av" data-act="avatar-edit" aria-label="Edit my avatar">${avatarSVG(S.me.avatar)}<span>${abIco('pen')}</span></button><div><span class="ab-hi">${hello()}</span><b>${esc(S.me.username)}</b>${roleChip(S.me.role)}</div><button class="sh-x" data-act="sheet-close" aria-label="Close">${abIco('x')}</button></div>
  <p class="sh-cap">All pages</p>
  <div class="sh-grid">${items.map(([k,l,c])=>`<button data-act="go" data-route="${k}" ${navOn(k)?'aria-current="page"':''}><span class="sh-i">${navIco(k==='home'&&!isAdmin()?'ins':k)}${c?`<em>${c}</em>`:''}</span><span>${esc(l)}</span></button>`).join('')}</div>
  <div class="sh-acts">${isAdmin()?`<button data-act="sync-all" ${S.syncing?'disabled':''}><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 0 1-14.300 4.900M4 12a8 8 0 0 1 14.300-4.900"/><path d="M18.500 3v4.200h-4.200M5.500 21v-4.200h4.200"/></svg><span>${S.syncing?'Syncing…':'Sync now'} <small class="muted">${esc(S.sync?'last '+syncWhen(S.sync.at):'daily at 6 PM')}</small></span></button>`:''}<button data-act="theme-toggle">${abIco(lt?'moon':'sun')}<span>${lt?'Night mode':'Day mode'}</span></button>${pwaEv||pwaIos()?`<button data-act="pwa-install"><svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19h14"/></svg><span>Install app</span></button>`:''}<button data-act="logout" class="sh-out">${abIco('out')}<span>Sign out</span></button></div></div>`;
}
function sheetOpen(){const Sh=$('#sheet');if(!Sh)return;Sh.innerHTML=sheetHTML();Sh.hidden=false;document.body.classList.add('sheet-on');requestAnimationFrame(()=>Sh.classList.add('on'))}
function sheetClose(){const Sh=$('#sheet');if(!Sh||Sh.hidden)return;Sh.classList.remove('on');document.body.classList.remove('sheet-on');setTimeout(()=>{if(!Sh.classList.contains('on'))Sh.hidden=true},260)}
function pageIn(){const v=$('#view');if(!v)return;v.classList.remove('pg-in');void v.offsetWidth;v.classList.add('pg-in')}
document.addEventListener('keydown',e=>{if(e.key==='Escape')sheetClose()});

/* ---------- Live sales tracker (Odoo > Sales > Live tracker) ---------- */
S.lv={open:new Set(),sort:'pace',feed:'all',tick:0,m:'',x:''};
const lvMeas=()=>S.lv.x==='sales'?['Sales','confirmed orders before VAT']:['Delivered & invoiced','delivered and invoiced, before VAT'];
const LV_ST={hit:['Target hit','#1F9D74'],ahead:['Ahead','#1F9D74'],track:['On track','#3E7BD6'],behind:['Behind','#D9962B'],risk:['At risk','#D64545'],none:['No target','#8A8F98']};
const lvM=v=>v===null||v===undefined?'–':money(v);
const lvS=v=>{if(v===null||v===undefined)return '–';const c=(S.od.data&&S.od.data.currency)||'';return (v<0?'−':'')+shortNum(Math.abs(v))+(c?' '+c:'')};
const lvPct=v=>v===null||v===undefined?'–':Math.round(v)+'%';
const lvAgo=ms=>{if(!ms)return 'no activity yet';const m=Math.round((Date.now()-ms)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.floor(m/60)+' h ago':Math.floor(m/1440)+' d ago'};
const lvIni=n=>String(n||'?').replace(/\(.*?\)/g,'').trim().split(/\s+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase()||'?';
const lvHue=n=>{let h=0;for(const c of String(n))h=(h*31+c.charCodeAt(0))%360;return h};
const lvDay=d=>new Date(d+'T12:00:00Z').toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
function lvRing(p,size=92){
  const pct=p.pct===null?0:Math.max(0,Math.min(130,p.pct)),r=size/2-8,c=2*Math.PI*r,col=LV_ST[p.status][1],exp=Math.max(0,Math.min(100,p.expPct));
  const a=exp/100*2*Math.PI-Math.PI/2,mx=size/2+Math.cos(a)*r,my=size/2+Math.sin(a)*r;
  return `<svg class="lv-ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" aria-hidden="true"><circle cx="${size/2}" cy="${size/2}" r="${r}" class="lv-rt"/><circle cx="${size/2}" cy="${size/2}" r="${r}" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(Math.min(pct,100)/100*c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size/2} ${size/2})"/>${p.target?`<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="4.5" class="lv-mk"/>`:''}<text x="50%" y="${p.target?'47%':'54%'}" text-anchor="middle" class="lv-rv">${p.target?lvPct(p.pct):lvS(p.month.invoiced)}</text>${p.target?`<text x="50%" y="66%" text-anchor="middle" class="lv-rl">of target</text>`:''}</svg>`;
}
/* cumulative invoiced this month against the straight line to target */
function lvCurve(p,cal,W=560,H=150){
  const cv=p.curve,n=cv.length,pad=26,top=Math.max(p.target||0,p.projected||0,...cv.map(x=>Math.max(x.invoiced||0,x.sales||0)))*1.08||1;
  const X=i=>pad+(W-pad-6)*(i/(n-1||1)),Y=v=>H-18-(H-30)*(v/top);
  let wd=0;const tot=cal.wdTotal||1,line=cv.map((x,i)=>{if(x.work)wd++;return `${X(i).toFixed(1)},${Y((p.target||0)*wd/tot).toFixed(1)}`}).join(' ');
  const done=cv.filter(x=>x.invoiced!==null),path=done.map((x,i)=>`${i?'L':'M'}${X(i).toFixed(1)},${Y(x.invoiced).toFixed(1)}`).join(''),spath=done.map((x,i)=>`${i?'L':'M'}${X(i).toFixed(1)},${Y(x.sales).toFixed(1)}`).join('');
  const last=done.length-1,proj=p.projected!==null&&last>=0?`<line x1="${X(last).toFixed(1)}" y1="${Y(done[last].invoiced).toFixed(1)}" x2="${X(n-1).toFixed(1)}" y2="${Y(p.projected).toFixed(1)}" class="lv-proj"/>`:'';
  const col=LV_ST[p.status][1],off=cv.map((x,i)=>x.work?'':`<rect x="${(X(i)-(W-pad)/n/2).toFixed(1)}" y="8" width="${((W-pad)/n).toFixed(1)}" height="${H-26}" class="lv-off"/>`).join('');
  const lbl=[0,Math.floor(n/2),n-1].map(i=>`<text x="${X(i).toFixed(1)}" y="${H-3}" text-anchor="${i?i===n-1?'end':'middle':'start'}" class="lv-ax">${+cv[i].day.slice(8)}</text>`).join('');
  return `<svg class="lv-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="Invoiced so far this month against the target line">${off}${p.target?`<polyline points="${line}" class="lv-tl"/><text x="${W-6}" y="${(Y(p.target)-5).toFixed(1)}" text-anchor="end" class="lv-ax">target ${esc(lvS(p.target))}</text>`:''}<path d="${spath}" class="lv-sl"/>${proj}${last>=0?`<path d="${path}" fill="none" stroke="${col}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${X(last).toFixed(1)}" cy="${Y(done[last].invoiced).toFixed(1)}" r="4.5" fill="${col}"/>`:''}${lbl}</svg>`;
}
function lvSentence(p,cal){
  const f=n=>esc(lvS(n));
  const ML=lvMeas()[0].toLowerCase();
  if(!p.target)return `No monthly target set. ${lvMeas()[0]} <b>${f(p.achieved)}</b> so far${p.vsPrev!==null?`, ${p.vsPrev>=0?'up':'down'} ${Math.abs(Math.round(p.vsPrev))}% on the same point last month`:''}. ${S.od.data&&S.od.data.sections&&S.od.data.sections[0]&&S.od.data.sections[0].bless?'Targets are set in Odoo (Field Sales › Targets).':'Set a target on the Salespeople tab to see the pace.'}`;
  if(p.status==='hit')return `<b>Target reached</b>: ${f(p.achieved)} ${ML} against ${f(p.target)}. Everything from here is extra.`;
  const gap=(p.pct||0)-p.expPct,pj=p.projected!==null?` At this pace the month ends near <b>${f(p.projected)}</b> (${lvPct(p.projectedPct)} of target).`:'';
  return `${p.status==='ahead'||p.status==='track'?'On pace':'Behind pace'}: <b>${lvPct(p.pct)}</b> of target ${ML} with ${Math.round(p.expPct)}% of the working month gone (${gap>=0?'+':''}${Math.round(gap)} points).${pj}${p.perDay?` Needs <b>${f(p.perDay)} a working day</b> for the ${cal.wdLeft} day${cal.wdLeft===1?'':'s'} left.`:''}`;
}
function lvCard(p,cal){
  const st=LV_ST[p.status],open=S.lv.open.has(p.name),idle=p.idleDays!==null&&p.idleDays>=3;
  const vs=p.vsPrev===null?'':`<span class="lv-vs ${p.vsPrev>=0?'up':'down'}">${p.vsPrev>=0?'▲':'▼'} ${Math.abs(Math.round(p.vsPrev))}%<small> vs last month</small></span>`;
  const kv=(l,v,s)=>`<div class="lv-kv"><span>${l}</span><b>${v}</b>${s?`<small>${s}</small>`:''}</div>`,V=p.visits;
  const vkv=V?kv('Visits',V.target?`${V.done} / ${V.target}`:String(V.made),[V.pct!==null?lvPct(V.pct)+' of visit target':'',V.strike!==null?lvPct(V.strike)+' ordered':''].filter(Boolean).join(' · ')||'this month'):'';
  const det=open?`<div class="lv-det"><p class="lv-say">${lvSentence(p,cal)}</p>
    <div class="lv-chart"><div class="lv-leg"><span><i style="background:${st[1]}"></i>Invoiced so far</span><span><i class="sl"></i>Ordered so far</span>${p.target?'<span><i class="tl"></i>Pace to target</span>':''}${p.projected!==null?'<span><i class="pj"></i>Where this pace ends</span>':''}</div>${lvCurve(p,cal)}</div>
    ${V&&(V.today.length||V.reasons.length)?`<div class="lv-cols"><div><h4>Visits today${V.todayPlanned?` · ${V.todayPlanned} still planned`:''}</h4><ul class="lv-list">${V.today.map(v=>`<li><time>${esc(v.time)}</time><span>${esc(v.customer)}<small>${v.state==='planned'?'planned':v.state==='in_progress'?'there now':v.outcome==='order'?'ordered'+(v.amount?' · '+esc(lvS(v.amount)):''):'no order'}${v.mins?' · '+v.mins+' min':''}${v.flagged?' · <b class="neg">location flagged</b>':''}</small></span></li>`).join('')||'<li class="muted">None yet</li>'}</ul></div><div><h4>Visits this month</h4><ul class="lv-list"><li><span>Made (as BLESS counts them)</span><b>${V.done}${V.target?' of '+V.target:''}</b></li><li><span>Ended in an order</span><b>${lvPct(V.strike)}</b></li><li><span>Average time on site</span><b>${V.avgMin!==null?V.avgMin+' min':'–'}</b></li>${V.flagged?`<li><span>Location flagged</span><b class="neg">${V.flagged}</b></li>`:''}</ul></div><div><h4>Why no order</h4>${V.reasons.length?`<ul class="lv-list">${V.reasons.map(([r,n])=>`<li><span>${esc(r)}</span><b>${n}</b></li>`).join('')}</ul>`:'<p class="muted">No reasons recorded.</p>'}</div></div>`:''}
    <div class="lv-cols"><div><h4>Orders today</h4>${p.todayList.length?`<ul class="lv-list">${p.todayList.slice(0,8).map(o=>`<li><time>${esc(o.time)}</time><span>${esc(o.customer)}<small>${esc(o.name)}</small></span><b>${esc(lvS(o.amount))}</b></li>`).join('')}</ul>`:'<p class="muted">No confirmed orders yet today.</p>'}</div>
    <div><h4>Top distributors this month</h4>${p.top.length?`<ul class="lv-list">${p.top.map(t=>`<li><span>${esc(t.name)}<small>${t.orders} order${t.orders===1?'':'s'}</small></span><b>${esc(lvS(t.sales))}</b></li>`).join('')}</ul>`:'<p class="muted">No orders this month yet.</p>'}</div>
    <div><h4>This month</h4><ul class="lv-list">
      <li><span>Ordered (before tax)</span><b>${esc(lvS(p.month.sales))}</b></li><li><span>Invoiced, net of credit notes</span><b>${esc(lvS(p.month.invoiced))}</b></li>
      ${p.month.credit?`<li><span>Credit notes</span><b class="neg">−${esc(lvS(p.month.credit))}</b></li>`:''}
      <li><span>Ordered, not invoiced yet</span><b>${esc(lvS(p.open.toInvoice))}</b></li><li><span>Average order</span><b>${esc(lvS(p.month.avgOrder))}</b></li>
      <li><span>Days with orders</span><b>${p.month.activeDays} of ${cal.wdDone}</b></li>
      ${p.month.newDistributors.length?`<li><span>New distributors</span><b>${p.month.newDistributors.length}</b></li><li class="lv-new">${p.month.newDistributors.slice(0,6).map(esc).join(' · ')}</li>`:''}
      ${p.month.biggest?`<li><span>Biggest order</span><b>${esc(lvS(p.month.biggest.amount))}</b></li><li class="lv-new">${esc(p.month.biggest.customer)} · ${esc(lvDay(p.month.biggest.day))}</li>`:''}
      <li><span>Same point last month</span><b>${esc(lvS(p.prevSame.invoiced))}</b></li><li><span>Whole of last month</span><b>${esc(lvS(p.prevMonth.invoiced))}</b></li></ul></div></div></div>`:'';
  return `<article class="lv-card${open?' open':''}" style="--st:${st[1]}">
  <button class="lv-top" data-act="lv-open" data-rep="${esc(p.name)}" aria-expanded="${open}">
    <span class="lv-av" style="--h:${lvHue(p.name)}">${esc(lvIni(p.name))}</span>
    <span class="lv-nm"><b>${esc(p.name)}</b><span class="lv-pill" style="--c:${st[1]}">${st[0]}</span>${idle?`<span class="lv-pill" style="--c:#D64545">No orders ${p.idleDays} days</span>`:''}${V&&V.now?`<span class="lv-pill" style="--c:#3E7BD6">On a visit · ${esc(V.now.customer)} since ${esc(V.now.time)}</span>`:''}<small>Last activity ${esc(lvAgo(p.last&&p.last.ms))}${p.last?` · ${esc(p.last.what)} for ${esc(p.last.customer)}`:''}</small></span>
    ${lvRing(p)}
  </button>
  <div class="lv-bar" title="Invoiced against target; the line marks where they should be by now"><i style="width:${Math.min(100,p.pct||0)}%"></i>${p.target?`<em style="left:${Math.min(100,p.expPct)}%"></em>`:''}</div>
  <div class="lv-kvs">${kv(lvMeas()[0],esc(lvS(p.achieved)),p.target?'of '+esc(lvS(p.target))+(S.lv.x==='sales'?(p.actualPct!==null?' · delivered '+lvPct(p.actualPct):''):(p.salesPct!==null?' · sales '+lvPct(p.salesPct):'')):'no target')}${vkv}${kv('Month-end pace',esc(lvS(p.projected)),p.projectedPct!==null?lvPct(p.projectedPct)+' of target':'')}${kv('Needed a day',p.perDay===null?'–':esc(lvS(p.perDay)),p.target?cal.wdLeft+' days left':'')}${kv('Today',esc(lvS(p.today.sales)),`${p.today.orders} order${p.today.orders===1?'':'s'}${p.today.quotes?' · '+p.today.quotes+' quote'+(p.today.quotes===1?'':'s'):''}`)}${V?'':kv('Open quotes',esc(lvS(p.open.quoteValue)),p.open.quotes+' waiting')}</div>
  <div class="lv-foot">${vs}<span class="muted">${p.month.orders} orders · ${p.month.distributors} distributor${p.month.distributors===1?'':'s'} this month</span><button class="lv-more" data-act="lv-open" data-rep="${esc(p.name)}">${open?'Hide details':'Details'} ${open?'▴':'▾'}</button></div>
  ${det}</article>`;
}
function livePage(sec){
  const cal=sec.cal,t=sec.team,L=S.lv;
  const order={hit:0,ahead:1,track:2,behind:3,risk:4,none:5};
  const ps=sec.people.filter(p=>p.name!=='No salesperson').slice().sort(L.sort==='today'?(a,b)=>b.today.sales-a.today.sales:L.sort==='name'?(a,b)=>a.name.localeCompare(b.name):L.sort==='invoiced'?(a,b)=>b.month.invoiced-a.month.invoiced:(a,b)=>(b.pct===null?-1:b.pct)-(a.pct===null?-1:a.pct)||b.month.invoiced-a.month.invoiced);
  const past=!!cal.past,mName=new Date(cal.mStart+'T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
  const sysNote=(sec.system||[]).map(x=>`${x.orders?`${x.orders} order${x.orders===1?'':'s'} (${esc(lvS(x.sales))})`:''}${x.orders&&x.quotes?' and ':''}${x.quotes?`${x.quotes} open quotation${x.quotes===1?'':'s'} (${esc(lvS(x.quoteValue))})`:''} are under <b>${esc(x.name)}</b>`).join('; ');
  const cnt=k=>ps.filter(p=>p.status===k).length,gone=Math.round(cal.expected*100);
  const upd=new Date((S.od.data&&S.od.data._syncedAt)||sec.asOf).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'});
  const tile=(l,v,s,cls='')=>`<div class="lv-tile ${cls}"><span>${l}</span><b>${v}</b>${s?`<small>${s}</small>`:''}</div>`;
  const teamRing=lvRing({pct:t.pct,expPct:cal.expected*100,status:t.target?(t.pct>=100?'hit':t.invoiced/(t.target*(cal.expected||1))>=0.95?'track':t.invoiced/(t.target*(cal.expected||1))>=0.8?'behind':'risk'):'none',target:t.target,month:{invoiced:t.invoiced}},120);
  const board=ps.filter(p=>p.target).map(p=>`<li style="--st:${LV_ST[p.status][1]}"><span class="lv-bn">${esc(p.name)}</span><span class="lv-bb"><i style="width:${Math.min(100,(p.pct||0)/1.2)}%"></i><em style="left:${Math.min(100,p.expPct/1.2)}%"></em><em class="t" style="left:${100/1.2}%"></em></span><b>${lvPct(p.pct)}</b></li>`).join('');
  const fd=sec.feed.filter(f=>L.feed==='all'||f.kind===L.feed);
  const feed=fd.length?`<ol class="lv-feed">${fd.slice(0,25).map(f=>`<li class="${f.kind}"><time>${f.day===cal.today?esc(f.time):esc(lvDay(f.day).replace(/^\w+ /,''))}</time><span><b>${esc(f.rep)}</b> ${f.kind==='order'?'confirmed an order':'made a quotation'} for ${esc(f.customer)}<small>${esc(f.name)}</small></span><em>${esc(lvS(f.amount))}</em></li>`).join('')}</ol>`:'<p class="muted">Nothing yet this month.</p>';
  return `<section class="lv-hero">
    <div class="lv-live"><div class="lv-bar2"><div class="seg"><button class="segb${past?'':' on'}" data-act="lv-month" data-m="">This month</button><button class="segb${past?' on':''}" data-act="lv-month" data-m="prev">Last month</button></div><div class="seg"><button class="segb${S.lv.x==='sales'?'':' on'}" data-act="lv-meas" data-x="">Delivered &amp; invoiced</button><button class="segb${S.lv.x==='sales'?' on':''}" data-act="lv-meas" data-x="sales">Sales</button></div></div>${past?`<span>Final result for <b>${esc(mName)}</b> · synced ${esc(upd)}</span>`:`<i></i>${esc(mName)} · synced ${esc(upd)}`}<button class="btn sm" data-act="od-refresh" ${S.od.loading?'disabled':''}>${S.od.loading?'Syncing…':'↻ Sync now'}</button></div>
    <div class="lv-hgrid"><div class="lv-hring">${teamRing}<div><span class="eyebrow">Team this month</span><h2>${esc(lvS(t.invoiced))}</h2><p class="muted">${esc(lvMeas()[1])} · ${t.target?`of ${esc(lvS(t.target))} target · `:''}${gone}% of the working month gone (day ${cal.wdDone} of ${cal.wdTotal})${t.vsPrev!==null?` · <span class="lv-vs ${t.vsPrev>=0?'up':'down'}">${t.vsPrev>=0?'▲':'▼'} ${Math.abs(Math.round(t.vsPrev))}% vs same point last month</span>`:''}</p>
      <div class="lv-month"><i style="width:${gone}%"></i></div></div></div>${!past&&cal.wdDone<=2?`<p class="lv-early">The month has just started, so most numbers are still small. Press <b>Last month</b> to see how everyone finished.</p>`:''}
    <div class="lv-tiles">${tile('Today',esc(lvS(t.todaySales)),`${t.todayOrders} orders · ${t.activeToday} of ${ps.length} people active`,'hot')}${tile('This week',esc(lvS(t.weekSales)),'ordered since Saturday')}${tile('Month-end pace',esc(lvS(t.projected)),t.target&&t.projected!==null?lvPct(t.projected/t.target*100)+' of team target':'if this pace holds')}${tile('Open quotations',esc(lvS(t.openQuoteValue)),t.openQuotes+' waiting to be confirmed')}${t.visitTarget||t.visitsDone?tile('Visits',`${t.visitsDone}${t.visitTarget?' / '+t.visitTarget:''}`,`${t.visitsToday} today · ${t.plannedToday} still planned · ${t.onVisitNow} on a visit now`):tile('To invoice',esc(lvS(t.toInvoice)),'ordered this month, not invoiced')}</div></div>
    <div class="lv-chips">${['ahead','track','behind','risk','hit'].filter(k=>cnt(k)).map(k=>`<span class="lv-pill" style="--c:${LV_ST[k][1]}">${cnt(k)} ${LV_ST[k][0].toLowerCase()}</span>`).join('')}${cnt('none')?`<span class="lv-pill" style="--c:#8A8F98">${cnt('none')} without a target</span>`:''}</div>
  </section>
  <div class="lv-grid"><div class="lv-main">
    <div class="lv-bar2"><h3>Each salesperson</h3><div class="seg">${[['pace','Target %'],['invoiced','Invoiced'],['today','Today'],['name','A–Z']].map(([k,l])=>`<button class="segb${L.sort===k?' on':''}" data-act="lv-sort" data-s="${k}">${l}</button>`).join('')}</div></div>
    ${ps.length?ps.map(p=>lvCard(p,cal)).join(''):empty('No sales activity yet','Nobody has orders, invoices, quotations or a target this month.')}
    ${sysNote?`<p class="muted lv-note">Not counted for anyone: ${sysNote}. These usually come from imports or have no salesperson filled in on Odoo. Put the right salesperson on them in Odoo and they move to that person.</p>`:''}
  </div><aside class="lv-side">
    ${board?`<section class="lv-panel"><h3>Race to target</h3><p class="muted">Bar = ${esc(lvMeas()[0].toLowerCase())}. Thin line = where they should be today. End mark = 100%.</p><ol class="lv-board">${board}</ol></section>`:''}
    <section class="lv-panel"><div class="lv-bar2"><h3>Live activity</h3><div class="seg">${[['all','All'],['order','Orders'],['quote','Quotes']].map(([k,l])=>`<button class="segb${L.feed===k?' on':''}" data-act="lv-feed" data-f="${k}">${l}</button>`).join('')}</div></div>${feed}</section>
    <section class="lv-panel lv-how"><h3>How to read this</h3><ul>
      <li><b>Target %</b>: ${sec.bless?'<b>Delivered &amp; invoiced</b> («المحقق فعلياً») or <b>Sales</b> (confirmed orders) before VAT against the rep\'s monthly target in Odoo, exactly as BLESS\'s «الحوافز» counts them.':'invoiced before VAT (posted invoices minus credit notes) against the monthly target, like the Salespeople tab.'}</li>${sec.bless?'<li><b>Visits</b> are counted as BLESS does: each pharmacy up to what its class asks a month (A 4, B 2, C 1).</li>':''}
      <li><b>On track</b> means within 5% of where they should be by now. The month counts working days only (Friday off); today counts as it goes.</li>
      <li><b>Month-end pace</b> = invoiced so far ÷ working days gone × working days in the month.</li>
      <li><b>Needed a day</b> = what is left of the target ÷ working days left.</li>
      <li><b>Today</b> and <b>This week</b> are confirmed orders before tax, in Cairo time.</li><li>The numbers are synced from Odoo every day at 6 PM. Press <b>Sync now</b> for the latest.</li></ul>
      <p class="muted">${esc(sec.source||'')} ${sec.odooTargets?'Targets come from Odoo (Field Sales › Targets).':'Targets are set on Odoo › Sales › Salespeople.'}</p></section>
  </aside></div>`;
}
/* The tracker shows the synced copy (daily at 18:00 or Sync now); it no longer re-reads Odoo every minute. */

/* ---------- Location sharing from the salesperson's phone (only while the Hub app is open, working hours only) ---------- */
S.trk={on:false,watch:null,buf:[],lastSent:0,lastPt:null,err:'',later:false,hours:{from:8,to:20,off:[5]}};
const trkMine=()=>S.me&&myReports().includes('track'); // BLESS's own sales app sends the field force's positions to Odoo; the Hub asks only people added by hand
const trkOk=()=>{try{return localStorage.getItem('bless-trk-ok')==='1'}catch(e){return false}};
function trkHours(){const h=S.trk.hours,p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Cairo',weekday:'short',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));const wd=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].indexOf(p.weekday);return !h.off.includes(wd)&&+p.hour>=h.from&&+p.hour<h.to}
function trkBoot(){
  if(!trkMine()||!('geolocation' in navigator))return;
  if(!trkOk()){if(!S.trk.later)trkAsk();return}
  trkRun();
}
function trkAsk(){
  if(document.getElementById('trk-ask'))return;
  const d=document.createElement('div');d.id='trk-ask';d.className='trk-ask';
  d.innerHTML=`<div class="trk-card" role="dialog" aria-modal="true" aria-labelledby="trk-h"><span class="trk-ico">${NAV_ICON.map?`<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round">${NAV_ICON.map}</svg>`:''}</span><h2 id="trk-h">Share your location during work</h2>
  <p>Bless shows the sales team on a map so visits can be planned and followed up. Only the Super Admin and the CEO can see it.</p>
  <ul><li>Only <b>${S.trk.hours.from}:00 to ${S.trk.hours.to}:00</b>, not on Friday</li><li>Only while the Hub app is open on your phone</li><li>Positions are deleted after 90 days</li></ul>
  <p class="muted">Your phone will ask for permission next. Choose "Allow".</p>
  <div class="trk-btns"><button class="btn primary" data-act="trk-start">Start sharing</button><button class="btn ghost" data-act="trk-later">Not now</button></div></div>`;
  document.body.appendChild(d);
}
function trkConsent(){
  const d=document.getElementById('trk-ask');if(d)d.remove();
  navigator.geolocation.getCurrentPosition(pos=>{try{localStorage.setItem('bless-trk-ok','1')}catch(e){}trkPush(pos);trkSend(true);trkRun()},err=>{S.trk.err=err.code===1?'denied':'unavailable';trkPill();toast(err.code===1?'Location is blocked. Allow it for this site in your phone settings.':'Could not get your location.')},{enableHighAccuracy:true,timeout:20000});
}
function trkPush(pos){
  const c=pos.coords,pt={at:pos.timestamp||Date.now(),lat:c.latitude,lng:c.longitude,acc:Math.round(c.accuracy||0),speed:c.speed};
  const l=S.trk.lastPt,far=!l||Math.hypot((pt.lat-l.lat)*111000,(pt.lng-l.lng)*111000*Math.cos(pt.lat*Math.PI/180))>30;
  if(far||!l||pt.at-l.at>120000){S.trk.buf.push(pt);S.trk.lastPt=pt}
  if(Date.now()-S.trk.lastSent>60000)trkSend();
}
async function trkSend(consent){
  if(!S.trk.buf.length&&!consent)return;const pts=S.trk.buf.splice(0);S.trk.lastSent=Date.now();
  try{const r=await fetch('/api/data?lt=ping',{method:'POST',credentials:'same-origin',keepalive:true,headers:{'Content-Type':'application/json'},body:JSON.stringify({pts,consent:!!consent})});const j=await r.json();if(j.hours)S.trk.hours=j.hours;if(j.tracked===false)trkStop()}catch(e){S.trk.buf.unshift(...pts.slice(-50))}
}
function trkRun(){
  if(S.trk.watch!==null)return;
  if(!trkHours()){S.trk.on=false;trkPill();return}
  S.trk.watch=navigator.geolocation.watchPosition(p=>{S.trk.err='';S.trk.on=true;trkPush(p);trkPill()},e=>{S.trk.err=e.code===1?'denied':'unavailable';S.trk.on=false;trkPill()},{enableHighAccuracy:true,maximumAge:15000,timeout:60000});
  S.trk.on=true;trkPill();
}
function trkStop(){if(S.trk.watch!==null)navigator.geolocation.clearWatch(S.trk.watch);S.trk.watch=null;S.trk.on=false;trkPill()}
function trkPill(){
  document.querySelectorAll('.trk-pill').forEach(x=>x.remove());if(!trkMine()||S.screen!=='app')return;
  const st=S.trk.err==='denied'?['off','Location blocked: allow it in settings']:S.trk.on?['on','Sharing location']:!trkOk()?['ask','Turn on location sharing']:!trkHours()?['idle','Location sharing starts at '+S.trk.hours.from+':00']:['ask','Location paused: tap to resume'];
  const b=document.createElement('button');b.className='trk-pill '+st[0];b.textContent=st[1];b.dataset.act=st[0]==='on'||st[0]==='idle'?'':'trk-start';
  const host=document.querySelector('.abar')&&getComputedStyle(document.querySelector('.abar')).display!=='none'?document.querySelector('.abar'):document.querySelector('.side .me');if(host)host.appendChild(b);
}
setInterval(()=>{if(!trkMine()||!trkOk())return;if(trkHours())trkRun();else if(S.trk.watch!==null){trkSend();trkStop()}trkSend()},60000);
document.addEventListener('visibilitychange',()=>{if(!trkMine())return;if(document.visibilityState==='hidden')trkSend();else if(trkOk())trkRun()});

/* ---------- Live map (Super Admin and CEO) ---------- */
S.mp={data:null,err:'',sel:'',day:null,date:'',q:'',map:null,layer:null,timer:null,lf:null};
function mpLeaflet(){
  if(window.L&&window.L.map)return Promise.resolve(window.L);
  if(S.mp.lf)return S.mp.lf;
  S.mp.lf=new Promise((ok,no)=>{const c=document.createElement('link');c.rel='stylesheet';c.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';document.head.appendChild(c);const j=document.createElement('script');j.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';j.onload=()=>ok(window.L);j.onerror=()=>{S.mp.lf=null;no(new Error('Could not load the map'))};document.head.appendChild(j)});
  return S.mp.lf;
}
async function mpEnter(){
  S.mp.map=null;mpRender();await mpLoad();
  clearInterval(S.mp.timer);S.mp.timer=setInterval(()=>{if(S.route!=='map'){clearInterval(S.mp.timer);return}if(document.visibilityState!=='visible')return;mpLoad(true);if(S.mp.sel&&S.mp.date===S.mp.today)mpLoadDay(true)},20000);
}
async function mpLoad(quiet){try{S.mp.data=await api('GET','/api/data?lt=live');S.mp.today=S.mp.data.today;S.mp.err=''}catch(e){S.mp.err=e.message}if(S.route!=='map')return;if(quiet&&S.mp.map)mpPatch();else{mpRender();mpDraw()}}
async function mpLoadDay(quiet){const id=S.mp.sel;if(!id)return;if(!quiet)S.mp.day=null;try{const d=await api('GET','/api/data?lt=day&user='+encodeURIComponent(id)+'&date='+(S.mp.date||S.mp.today||''));if(S.mp.sel===id){S.mp.day=d;if(quiet&&S.mp.map){mpPatch();mpDrawDay(false)}else{mpRender();mpDraw()}}}catch(e){toast(e.message)}}
const MP_ST={visit:['On a visit','#D9962B'],moving:['Moving','#1F9D74'],still:['At a stop','#3E7BD6'],seen:['Seen today','#9B7BE0'],away:['Not today','#8A8F98'],never:['Not shared yet','#C4C4CC']};
const MP_CAR={moving:['Moving','#1F9D74'],idle:['Engine on','#D9962B'],parked:['Parked','#3E7BD6'],offline:['No signal','#8A8F98'],no_data:['No position yet','#C4C4CC']};
function mpCarRow(c){const st=MP_CAR[c.status]||MP_CAR.no_data;return `<li class="mp-row"><button data-act="mp-car" data-id="${esc(c.id)}"><span class="mp-av" style="--c:${st[1]}"><span class="mp-car" style="--c:${st[1]}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v8H3zM14 10h4l3 3v2h-7"/><circle cx="7" cy="17" r="1.600"/><circle cx="17" cy="17" r="1.600"/></svg></span></span><span class="mp-nm"><b>${esc(c.name)}${c.plate?` <em class="mp-role">${esc(c.plate)}</em>`:''}</b><small>${esc(c.driver||(c.spare?'Spare car':''))}</small><small style="color:${st[1]}">${esc(st[0])}${c.status==='moving'&&c.speed?' · '+Math.round(c.speed)+' km/h':''}${c.gpsAt?' · '+esc(mpAgo(c.gpsAt)):''}${c.km?' · '+c.km+' km today':''}${c.expired?' · iTrack subscription ended':''}</small></span></button></li>`}
const mpAgo=ms=>{if(!ms)return '';const m=Math.round((Date.now()-ms)/60000);return m<1?'just now':m<60?m+' min ago':m<1440?Math.floor(m/60)+' h '+(m%60)+' min ago':Math.floor(m/1440)+' d ago'};
const mpT=ms=>new Date(ms).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'});
const mpIni=n=>String(n||'?').split(/[\s._-]+/).slice(0,2).map(w=>w[0]||'').join('').toUpperCase();
function mpRow(p){
  const st=MP_ST[p.status]||MP_ST.never,line=p.status==='never'?(p.odoo?(p.lastLogin?'No position today · last signed in '+mpAgo(p.lastLogin):'No position today'):'Has not opened the app with location on'):p.status==='visit'?`On a visit at ${p.visits.now} · ${mpAgo(p.last.at)}`:p.status==='moving'?`Moving · ${mpAgo(p.last.at)}`:p.status==='still'?`At a stop${p.here?' for '+p.here+' min':''} · ${mpAgo(p.last.at)}`:`Last seen ${mpAgo(p.last&&p.last.at)}`;
  const link=p.odoo?'':isAdmin()?`<select class="select mp-link" data-id="${esc(p.id)}" title="The name this person has on Odoo orders"><option value="">Odoo name…</option>${(S.mp.data.odooNames||[]).map(n=>`<option ${n===p.odooName?'selected':''}>${esc(n)}</option>`).join('')}${p.odooName&&!(S.mp.data.odooNames||[]).includes(p.odooName)?`<option selected>${esc(p.odooName)}</option>`:''}</select>`:p.odooName?`<small class="muted">Odoo: ${esc(p.odooName)}</small>`:'';
  return `<li class="mp-row${S.mp.sel===p.id?' on':''}"><button data-act="mp-person" data-id="${esc(p.id)}"><span class="mp-av" style="--c:${st[1]}">${p.odoo?`<b class="mp-ini" style="--h:${lvHue(p.name)}">${esc(mpIni(p.name))}</b>`:avatarSVG(p.avatar)}<i></i></span><span class="mp-nm"><b>${esc(p.name)}${p.role?` <em class="mp-role">${esc(p.role)}</em>`:''}</b><small style="color:${st[1]}">${esc(line)}</small>${p.visits&&(p.visits.done||p.visits.planned)?`<small class="muted">${p.visits.done} visit${p.visits.done===1?'':'s'} today · ${p.visits.ordered} ordered${p.visits.planned?' · '+p.visits.planned+' still planned':''}</small>`:''}${p.km||p.stops?`<small class="muted">${p.km} km · ${p.stops} stop${p.stops===1?'':'s'} today${p.startedAt?' · started '+mpT(p.startedAt):''}</small>`:''}</span></button>${link}</li>`;
}
function mpDayPanel(){
  const d=S.mp.day,p=(S.mp.data.people||[]).find(x=>x.id===S.mp.sel);
  const head=`<div class="mp-dh"><button class="btn sm ghost" data-act="mp-back">← Everyone</button><b>${esc(p?p.name:'')}</b><input class="input mp-date" type="date" value="${esc(S.mp.date||S.mp.today||'')}" max="${esc(S.mp.today||'')}"></div>`;
  if(!d)return head+'<p class="muted">Loading the day…</p>';
  if(!d.path.length&&!(d.stops||[]).length&&!(d.orders||[]).length)return head+`<p class="muted">No positions on this day.${!d.odooName&&isAdmin()?' Link this person to their Odoo name to see their orders here.':''}</p>`;
  const sum=`<div class="mp-sum"><div><b>${d.km} km</b><small>travelled</small></div>${d.visitsMode?`<div><b>${d.stops.filter(s=>s.state!=='planned').length}</b><small>visits</small></div><div><b>${d.stops.filter(s=>s.orders.length).length}</b><small>ended in an order</small></div>`:`<div><b>${d.stops.length}</b><small>stops of 5 min+</small></div><div><b>${d.stops.filter(s=>s.customer).length}</b><small>at a customer</small></div>`}<div><b>${d.orders.length}</b><small>orders on Odoo</small></div></div><p class="muted mp-span">${d.first?mpT(d.first)+' to '+mpT(d.last.at):'No route sent from the phone'}${d.customersWithPlace?'':' · Odoo customers have no map position yet, so stops cannot be named'}${(d.notPlaced||[]).length?' · '+d.notPlaced.length+' visit(s) without a position':''}</p>`;
  const stops=d.stops.length?`<ol class="mp-stops">${d.stops.map((s,i)=>`<li><button data-act="mp-stop" data-i="${i}"><i>${i+1}</i><span><b>${s.customer?esc(s.customer.name):'Unknown place'}</b><small>${s.state==='planned'?'Planned '+mpT(s.from):s.state==='in_progress'?'There now since '+mpT(s.from):mpT(s.from)+' – '+mpT(s.to)+' · '+s.mins+' min'}${s.cls?' · class '+esc(s.cls):''}${s.customer&&s.customer.city?' · '+esc(s.customer.city):''}${s.reason?' · no order: '+esc(s.reason):''}</small>${s.flagged?`<em class="neg">Location flagged${s.far?' · '+s.far+' m from the shop':''}</em>`:''}${s.orders.length?`<em>Order ${s.orders.map(o=>esc(o.name)+' · '+esc(lvS(o.amount))).join(', ')}</em>`:''}</span></button></li>`).join('')}</ol>`:'<p class="muted">No stops of 5 minutes or more.</p>';
  const lone=d.orders.filter(o=>!d.stops.some(s=>s.orders.some(x=>x.name===o.name)));
  return head+sum+stops+(lone.length?`<h4 class="mp-h4">${d.visitsMode?'Orders that day':'Orders on Odoo not matched to a stop'}</h4><ul class="lv-list">${lone.map(o=>`<li><time>${mpT(o.at)}</time><span>${esc(o.customer)}<small>${esc(o.name)}</small></span><b>${esc(lvS(o.amount))}</b></li>`).join('')}</ul>`:'');
}
function mpRender(){
  const L=$('#live');if(!L||S.route!=='map')return;const d=S.mp.data;
  if(!d){L.innerHTML=`<div class="head"><div><h1>Live map</h1><p>Where the sales team is today.</p></div></div>`+(S.mp.err?`<div class="empty"><b>Could not load the map</b><span>${esc(S.mp.err)}</span></div>`:empty('Loading…','Reading the latest positions.'));return}
  const ps=d.people||[],c=k=>ps.filter(p=>p.status===k).length,q=S.mp.q.toLowerCase();
  const list=ps.filter(p=>!q||p.name.toLowerCase().includes(q)||(p.odooName||'').toLowerCase().includes(q)).sort((a,b)=>(({visit:0,moving:1,still:2,seen:3,away:4,never:5}[a.status]??6)-({visit:0,moving:1,still:2,seen:3,away:4,never:5}[b.status]??6))||((b.last&&b.last.at)||0)-((a.last&&a.last.at)||0));
  const keep=document.getElementById('mp-map');
  L.innerHTML=`<section class="mp-hero"><div><h1>Live map</h1><p>The sales team from their Hub app · updates every 20 seconds · ${d.hours.from}:00–${d.hours.to}:00, not Friday</p></div>
  <div class="mp-chips"><span class="mp-chip big">${ps.length} sales team</span><span class="mp-chip"><i style="background:${MP_ST.moving[1]}"></i>${c('moving')} moving</span><span class="mp-chip"><i style="background:${MP_ST.still[1]}"></i>${c('still')} at a stop</span><span class="mp-chip"><i style="background:${MP_ST.seen[1]}"></i>${c('moving')+c('still')+c('seen')} seen today</span><span class="mp-chip"><i style="background:${MP_ST.never[1]}"></i>${c('never')} not shared yet</span><span class="mp-chip">${Math.round(ps.reduce((a,p)=>a+(p.km||0),0))} km today</span>${(d.cars||[]).length?`<span class="mp-chip big">${d.cars.length} cars</span>${['moving','idle','parked','offline'].map(k=>`<span class="mp-chip"><i style="background:${MP_CAR[k][1]}"></i>${d.cars.filter(c=>c.status===k).length} ${MP_CAR[k][0].toLowerCase()}</span>`).join('')}`:''}</div></section>${d.odooNote?`<p class="panel" style="border-color:var(--warn)">${esc(d.odooNote)}</p>`:''}
  <div class="mp-grid"><aside class="mp-side">${S.mp.sel?mpDayPanel():`<input class="input" id="mp-q" placeholder="Look for a person…" value="${esc(S.mp.q)}" autocomplete="off">${(d.cars||[]).length?`<h4 class="mp-h4">Cars (iTrack)</h4><ul class="mp-list">${d.cars.map(mpCarRow).join('')}</ul><h4 class="mp-h4">People</h4>`:''}<ul class="mp-list">${list.map(mpRow).join('')||'<li class="muted" style="padding:12px">Nobody yet.</li>'}</ul>`}
  ${!S.mp.sel&&isAdmin()&&(d.missing||[]).length?`<div class="mp-miss"><h4 class="mp-h4">On Odoo but no Hub account yet (${d.missing.length})</h4><p class="muted">These salespeople have orders on Odoo but cannot be tracked until they have a Hub account with the Salesperson role and open the Hub app on their phone.</p><ul>${d.missing.map(n=>`<li><span class="mp-av" style="--c:#C4C4CC"><b>${esc(mpIni(n))}</b><i></i></span><span>${esc(n)}</span></li>`).join('')}</ul><button class="btn sm primary" data-act="go" data-route="users">Create their accounts in Users →</button></div>`:''}
  ${!S.mp.sel&&isAdmin()&&(d.others||[]).length?`<details class="mp-miss"><summary class="mp-h4">Track someone with another role</summary><p class="muted">For example a shared sales desk login or a driver.</p><select class="select" id="mp-add"><option value="">Choose a person…</option>${d.others.map(o=>`<option value="${esc(o.id)}">${esc(o.name)} (${esc(o.role.replace(/_/g,' '))})</option>`).join('')}</select></details>`:''}
  <p class="muted mp-note">Positions come from BLESS's sales and driver apps: a phone sends them only while the app is open. Tap a person to see their day: route, visits and orders.</p></aside>
  <div class="mp-mapwrap"><div id="mp-map-slot"></div></div></div>
  <p class="muted" style="font-size:.78rem">${(d.cars||[]).length?'Cars from iTrack and people from BLESS\'s sales and driver apps, read from Odoo.':'People from BLESS\'s sales and driver apps, read from Odoo.'}</p>`;
  const slot=document.getElementById('mp-map-slot');
  if(keep){slot.replaceWith(keep)}else{const m=document.createElement('div');m.id='mp-map';m.className='mp-map';slot.replaceWith(m);S.mp.map=null}
  const qi=document.getElementById('mp-q');if(qi)qi.oninput=e=>{S.mp.q=e.target.value;const pos=e.target.selectionStart;mpRender();const n=document.getElementById('mp-q');n.focus();n.setSelectionRange(pos,pos)};
  document.querySelectorAll('.mp-link').forEach(s=>s.onchange=async()=>{try{await api('POST','/api/data?lt=link',{userId:s.dataset.id,odooName:s.value});const p=ps.find(x=>x.id===s.dataset.id);if(p)p.odooName=s.value;toast('Linked')}catch(e){toast(e.message)}});
  const ad=document.getElementById('mp-add');if(ad)ad.onchange=async()=>{if(!ad.value)return;try{await api('POST','/api/data?lt=track-user',{userId:ad.value,on:true});toast('Added to the map');mpLoad()}catch(e){toast(e.message)}};
  const di=document.querySelector('.mp-date');if(di)di.onchange=()=>{S.mp.date=di.value;mpLoadDay()};
}
function mpPatch(){const side=document.querySelector('.mp-side');if(!side)return;const y=side.scrollTop;mpRender();const s2=document.querySelector('.mp-side');if(s2)s2.scrollTop=y;mpDraw(true)}
async function mpDraw(keepView){
  const el=document.getElementById('mp-map');if(!el)return;let L;
  try{L=await mpLeaflet()}catch(e){el.innerHTML='<div class="empty" style="height:100%"><b>The map could not load</b><span>Check the internet connection. The list still works.</span></div>';return}
  if(!S.mp.map||S.mp.map.getContainer()!==el){S.mp.map=L.map(el,{zoomControl:true}).setView([30.05,31.24],7);L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(S.mp.map);S.mp.layer=L.layerGroup().addTo(S.mp.map);keepView=false}
  setTimeout(()=>S.mp.map.invalidateSize(),50);
  if(S.mp.sel){mpDrawDay(!keepView);return}
  S.mp.layer.clearLayers();const pts=[];
  for(const p of (S.mp.data.people||[])){if(!p.last)continue;const st=MP_ST[p.status],ll=[p.last.lat,p.last.lng];pts.push(ll);
    const ic=L.divIcon({className:'',html:`<button class="mp-pin" data-act="mp-person" data-id="${esc(p.id)}" style="--c:${st[1]}" title="${esc(p.name)}">${esc(mpIni(p.name))}</button>`,iconSize:[38,38],iconAnchor:[19,19]});
    L.marker(ll,{icon:ic}).bindTooltip(`<b>${esc(p.name)}</b><br>${esc(st[0])} · ${esc(mpAgo(p.last.at))}`).addTo(S.mp.layer)}
  for(const c of (S.mp.data.cars||[])){if(!c.lat&&!c.lng)continue;const st=MP_CAR[c.status]||MP_CAR.no_data,ll=[c.lat,c.lng];pts.push(ll);
    L.marker(ll,{icon:L.divIcon({className:'',html:`<span class="mp-car" style="--c:${st[1]}"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7h11v8H3zM14 10h4l3 3v2h-7"/><circle cx="7" cy="17" r="1.600"/><circle cx="17" cy="17" r="1.600"/></svg></span><b class="mp-cl">${esc(c.name)}</b>`,iconSize:[34,34],iconAnchor:[17,17]})}).bindTooltip(`<b>${esc(c.name)}</b>${c.driver?' · '+esc(c.driver):''}<br>${esc(st[0])}${c.speed?' · '+Math.round(c.speed)+' km/h':''}<br>${c.km?c.km+' km today · ':''}GPS ${esc(mpAgo(c.gpsAt))}`).addTo(S.mp.layer)}
  if(!keepView&&pts.length)S.mp.map.fitBounds(pts,{padding:[50,50],maxZoom:13});
}
function mpDrawDay(fit){
  const L=window.L,d=S.mp.day;if(!L||!S.mp.map)return;S.mp.layer.clearLayers();if(!d)return;
  const line=d.path.map(x=>[x[0],x[1]]),all=[...line,...d.stops.map(s=>[s.lat,s.lng])];
  for(const o of d.orders||[])if(o.lat||o.lng){all.push([o.lat,o.lng]);L.circleMarker([o.lat,o.lng],{radius:6,color:'#fff',weight:2,fillColor:'#1F9D74',fillOpacity:1}).bindTooltip(`Order ${esc(o.name)} · ${esc(o.customer)} · ${esc(lvS(o.amount))}`).addTo(S.mp.layer)}
  if(!line.length){d.stops.forEach((s,i)=>L.marker([s.lat,s.lng],{icon:L.divIcon({className:'',html:`<span class="mp-stop${s.orders.length?' sold':''}">${i+1}</span>`,iconSize:[26,26],iconAnchor:[13,13]})}).bindTooltip(esc(s.customer?s.customer.name:'')).addTo(S.mp.layer));if(fit&&all.length)S.mp.map.fitBounds(all,{padding:[40,40],maxZoom:16});return}L.polyline(line,{color:'#B9577D',weight:4,opacity:.85}).addTo(S.mp.layer);
  L.circleMarker(line[0],{radius:7,color:'#fff',weight:2,fillColor:'#1F9D74',fillOpacity:1}).bindTooltip('Start '+mpT(d.first)).addTo(S.mp.layer);
  d.stops.forEach((s,i)=>L.marker([s.lat,s.lng],{icon:L.divIcon({className:'',html:`<span class="mp-stop${s.orders.length?' sold':''}${s.flagged?' flag':''}${s.state==='planned'?' plan':''}">${i+1}</span>`,iconSize:[26,26],iconAnchor:[13,13]})}).bindTooltip(`<b>${s.customer?esc(s.customer.name):'Stop '+(i+1)}</b><br>${mpT(s.from)} – ${mpT(s.to)} · ${s.mins} min${s.orders.length?'<br>Order: '+s.orders.map(o=>esc(o.name)).join(', '):''}`).addTo(S.mp.layer));
  const e=line[line.length-1];L.circleMarker(e,{radius:8,color:'#fff',weight:3,fillColor:'#B9577D',fillOpacity:1}).bindTooltip('Last '+mpT(d.last.at)).addTo(S.mp.layer);
  if(fit)S.mp.map.fitBounds(all,{padding:[40,40],maxZoom:16});
}

/* ---------- Targets & plan (Odoo › BLESS field) ---------- */
S.pl={g:10,open:new Set(),acts:new Set()};
const plSec=()=>((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='plan');
const plR=v=>v>=100000?Math.round(v/5000)*5000:Math.round(v/1000)*1000;
const plSug=(sec,p,m)=>plR(p.base*(sec.season[m]||1)*(1+S.pl.g/100));
const plMon=m=>new Date(m+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'short',year:'2-digit',timeZone:'UTC'});
const PL_KIND={level:['Reach the level','#B9577D'],band:['Move up a band','#7A2F64'],usual:['Usual order missing','#3E7BD6'],winback:['Win back','#D9962B'],new:['First order','#1F9D74']};
function plRow(sec,p){
  const ad=isAdmin(),m0=sec.curM,sugM=plSug(sec,p,m0),sugY=sec.months.reduce((a,m)=>a+plSug(sec,p,m),0),mine=p.plan||{},myM=mine[m0],myY=sec.months.every(m=>mine[m]!=null)?sec.months.reduce((a,m)=>a+(+mine[m]||0),0):null,od=p.odoo[m0],open=S.pl.open.has(p.name),ce=CSS.escape?CSS.escape(p.name):p.name;
  const inp=(m,v,ph)=>ad?`<input class="input pl-in" type="number" min="0" step="1000" data-pl="${esc(p.name)}" data-m="${m}" value="${v!=null?v:''}" placeholder="${ph}">`:`<b>${v!=null?esc(lvS(v)):'–'}</b>`;
  const spark=`<span class="pl-spark" title="Last 12 months">${p.history.map(h=>{const mx=Math.max(1,...p.history.map(x=>x.v));return `<i style="height:${Math.max(2,h.v/mx*26)}px" title="${esc(plMon(h.m))}: ${esc(lvS(h.v))}"></i>`}).join('')}</span>`;
  return `<div class="pl-row${open?' open':''}">
   <div class="pl-who"><span class="lv-av" style="--h:${lvHue(p.name)}">${esc(lvIni(p.name))}</span><div><b>${esc(p.name)}</b><small class="muted">${esc(lvS(p.base))} a month lately · ${esc(lvS(p.last12))} in 12 months · ${p.customers} customers</small></div>${spark}</div>
   <div class="pl-cell"><span>This month (${esc(plMon(m0))})</span><div class="pl-pair"><em title="Suggested">Suggested <b>${esc(lvS(sugM))}</b></em>${od?`<em title="BLESS's target in Odoo">Odoo <b>${esc(lvS(od))}</b></em>`:''}</div>${inp(m0,myM,sugM)}</div>
   <div class="pl-cell"><span>Year (${esc(plMon(sec.months[0]))}–${esc(plMon(sec.months[11]))})</span><div class="pl-pair"><em>Suggested <b>${esc(lvS(sugY))}</b></em></div>${ad?`<input class="input pl-in" type="number" min="0" step="10000" data-ply="${esc(p.name)}" value="${myY!=null?myY:''}" placeholder="${sugY}" title="Type a year: it is spread over the months like the suggestion">`:`<b>${myY!=null?esc(lvS(myY)):'–'}</b>`}</div>
   <div class="pl-btns">${ad?`<button class="btn sm ghost" data-act="pl-suggest" data-rep="${esc(p.name)}" title="Fill every month with the suggestion">Use suggestions</button><button class="btn sm primary" data-act="pl-save" data-rep="${esc(p.name)}">Save</button>`:''}<button class="btn sm ghost" data-act="pl-open" data-rep="${esc(p.name)}">${open?'Hide months ▴':'Each month ▾'}</button></div>
   ${open?`<div class="pl-months">${sec.months.map(m=>`<label><span>${esc(plMon(m))}${(sec.season[m]||1)!==1?` <small class="muted">×${(sec.season[m]).toFixed(2)}</small>`:''}</span>${inp(m,mine[m],plSug(sec,p,m))}${p.odoo[m]?`<small class="muted">Odoo ${esc(lvS(p.odoo[m]))}</small>`:''}</label>`).join('')}</div>`:''}
  </div>`;
}
function plCard(sec,p){
  const t=p.plan[sec.curM]??p.odoo[sec.curM]??plSug(sec,p,sec.curM),src=p.plan[sec.curM]!=null?'your target':p.odoo[sec.curM]!=null?'Odoo target':'suggested';
  const gap=Math.max(0,t-p.soFar),pct=t?Math.min(100,p.soFar/t*100):0,more=S.pl.acts.has(p.name),list=p.actions.slice(0,more?25:6);
  const cover=gap?Math.min(999,Math.round((p.actions.reduce((a,x)=>a+x.value,0))/gap*100)):null,paceOk=p.pace>=t;
  let cum=0;
  return `<article class="pl-card"><div class="pl-ch"><span class="lv-av" style="--h:${lvHue(p.name)}">${esc(lvIni(p.name))}</span><div><b>${esc(p.name)}</b><small class="muted">Target ${esc(lvS(t))} (${src}) · ${esc(lvS(p.soFar))} sold so far · ${sec.wdLeft} working days left</small></div><button class="btn sm ghost" data-act="pl-send" data-rep="${esc(p.name)}">Send as instruction</button></div>
  <div class="pl-bar"><i style="width:${pct}%"></i></div>
  <div class="lv-kvs"><div class="lv-kv"><span>Still to sell</span><b>${esc(lvS(gap))}</b><small>${sec.wdLeft?esc(lvS(gap/sec.wdLeft))+' a working day':''}</small></div><div class="lv-kv"><span>At the usual pace</span><b>${esc(lvS(p.pace))}</b><small style="color:${paceOk?'#1F9D74':'#D64545'}">${paceOk?'reaches the target':Math.round(p.pace/t*100)+'% of target'}</small></div><div class="lv-kv"><span>With this plan</span><b>${esc(lvS(p.stretch))}</b><small>${Math.round(p.stretch/t*100)}% of target</small></div><div class="lv-kv"><span>Actions found</span><b>${p.actions.length}</b><small>${cover===null?'target reached':cover>=100?'enough to close the gap':'worth '+cover+'% of what is left'}</small></div></div>
  ${list.length?`<ol class="pl-acts">${list.map(a=>{cum+=a.value;const k=PL_KIND[a.kind];return `<li style="--c:${k[1]}"><span class="pl-k">${k[0]}</span><div class="pl-a"><b>${esc(a.customer)}${a.cls?` <em class="mp-role">class ${esc(a.cls)}</em>`:''}${a.overdue?` <em class="lv-pill" style="--c:#D64545">visit overdue</em>`:''}</b><span>${esc(a.why)}</span><small>Ask for ${esc(a.ask)}</small></div><div class="pl-v"><b>+${esc(lvS(a.value))}</b>${gap?`<small>${cum>=gap?'gap covered ✓':Math.round(cum/gap*100)+'% of the gap'}</small>`:''}</div></li>`}).join('')}</ol>${p.actions.length>6?`<button class="lv-more" data-act="pl-acts" data-rep="${esc(p.name)}">${more?'Show fewer ▴':'Show all '+p.actions.length+' ▾'}</button>`:''}`:'<p class="muted">No clear actions found from the data. Check their customer list and visits.</p>'}
  </article>`;
}
function planPage(sec){
  const ps=sec.people,ad=isAdmin(),g=S.pl.g;
  const tot=ps.reduce((a,p)=>a+(p.plan[sec.curM]??p.odoo[sec.curM]??plSug(sec,p,sec.curM)),0),so=ps.reduce((a,p)=>a+p.soFar,0);
  return `<section class="lv-hero"><div class="lv-hgrid"><div><span class="eyebrow">Targets &amp; plan</span><h2>${esc(lvS(tot))} for ${esc(plMon(sec.curM))}</h2><p class="muted">${esc(lvS(so))} sold so far (confirmed orders before VAT, by salesperson) · day ${sec.wdDone} of ${sec.wdAll} working days</p><div class="lv-month"><i style="width:${Math.round(sec.wdDone/sec.wdAll*100)}%"></i></div></div>
   <div class="pl-how"><b>How the suggestion is made</b><p>Each person's average of the last 3 complete months${sec.seasonKnown?' × the month\'s season (the same month last year against the year\'s average)':''} × growth. ${sec.seasonKnown?'':'There is less than a year of history in this Odoo, so no season adjustment yet.'}</p><div class="seg">${[0,5,10,15,20,30].map(x=>`<button class="segb${g===x?' on':''}" data-act="pl-growth" data-g="${x}">+${x}%</button>`).join('')}</div></div></div></section>
  <section class="lv-panel"><div class="lv-bar2"><h3>1. Targets for the next 12 months</h3><span class="muted" style="font-size:.8rem">${ad?'Type a month or a year, then Save. Empty boxes use the suggestion.':'Only the Super Admin edits targets.'} BLESS's targets in Odoo are shown next to them and are not changed.</span></div>
   <div class="pl-rows">${ps.map(p=>plRow(sec,p)).join('')||'<p class="muted">No salespeople with orders yet.</p>'}</div></section>
  <section style="margin-top:18px"><div class="lv-bar2"><h3>2. How each person gets there this month</h3><span class="muted" style="font-size:.8rem">Ranked by what each action is worth before VAT. Bands and levels are BLESS's discount slabs in Odoo.</span></div>
   <div class="pl-cards">${ps.filter(p=>p.actions.length||p.soFar||p.target).map(p=>plCard(sec,p)).join('')}</div>
   <div class="lv-panel lv-how" style="margin-top:14px"><h3>What the actions mean</h3><ul>
   <li><b>Reach the level</b>: the customer chose a monthly level in Odoo but has not reached it; reaching it earns their bonus.</li>
   <li><b>Move up a band</b>: the customer buys close to the next discount band (with VAT, before discount). One bigger order, or that level for the month, gives them a better discount and you more sales.</li>
   <li><b>Usual order missing</b>: a regular buyer (3 of the last 6 months) who has not ordered this month.</li>
   <li><b>Win back</b>: bought before, nothing for 2 to 8 months. Counted at half their usual month.</li>
   <li><b>First order</b>: a shop in their zone that never ordered. Counted at a third of a typical first order.</li></ul>
   <p class="muted">Values are estimates to rank the work, not promises. Online orders (Shopify, noon) are left out.</p></div></section>`;
}
function plSuggest(rep){const sec=plSec(),p=sec&&sec.people.find(x=>x.name===rep);if(!p)return;sec.months.forEach(m=>{const i=document.querySelector(`[data-pl="${CSS.escape(rep)}"][data-m="${m}"]`);if(i)i.value=plSug(sec,p,m);p.plan[m]=plSug(sec,p,m)});const y=document.querySelector(`[data-ply="${CSS.escape(rep)}"]`);if(y)y.value=sec.months.reduce((a,m)=>a+plSug(sec,p,m),0);toast('Filled with the suggestion. Press Save to keep it.')}
async function plSave(rep,btn){
  const sec=plSec(),p=sec&&sec.people.find(x=>x.name===rep);if(!p)return;const months={};
  sec.months.forEach(m=>{const i=document.querySelector(`[data-pl="${CSS.escape(rep)}"][data-m="${m}"]`);if(i)months[m]=i.value===''?null:+i.value;else if(p.plan[m]!=null)months[m]=p.plan[m]});
  btn.disabled=true;try{await api('POST','/api/odoo',{action:'plan-save',rep,months});Object.entries(months).forEach(([m,v])=>{if(v==null)delete p.plan[m];else p.plan[m]=v});toast('Targets saved for '+rep);renderOdoo()}catch(e){toast(e.message||'Could not save')}btn.disabled=false;
}
function plSend(rep){
  const sec=plSec(),p=sec&&sec.people.find(x=>x.name===rep);if(!p)return;const t=p.plan[sec.curM]??p.odoo[sec.curM]??plSug(sec,p,sec.curM);
  const lines=p.actions.slice(0,10).map((a,i)=>`${i+1}. ${a.customer}${a.cls?' (class '+a.cls+')':''} — ${PL_KIND[a.kind][0]}: ${a.why} Ask for ${a.ask}. Worth about ${lvS(a.value)}.`).join('\n');
  S.sendDraft={title:`Your plan for ${plMon(sec.curM)}: ${lvS(t)}`.slice(0,120),body:`Hi ${rep.split(' ')[0]},\n\nYour target this month is ${lvS(t)} (before VAT). You have sold ${lvS(p.soFar)} so far, so ${lvS(Math.max(0,t-p.soFar))} is left with ${sec.wdLeft} working days to go.\n\nWhere to find it:\n${lines}\n\nPlease reply with what you will do this week.`,priority:'high',days:3};go('send');
}
document.addEventListener('change',e=>{const y=e.target.closest&&e.target.closest('[data-ply]');if(!y)return;const sec=plSec(),rep=y.dataset.ply,p=sec&&sec.people.find(x=>x.name===rep);if(!p||y.value==='')return;const tot=+y.value,sug=sec.months.map(m=>plSug(sec,p,m)),sum=sug.reduce((a,v)=>a+v,0)||12;sec.months.forEach((m,i)=>{const v=plR(tot*(sum===12?1/12:sug[i]/sum));p.plan[m]=v;const inp=document.querySelector(`[data-pl="${CSS.escape(rep)}"][data-m="${m}"]`);if(inp)inp.value=v});if(!S.pl.open.has(rep)){S.pl.open.add(rep);renderOdoo()}toast('Spread over the months. Press Save to keep it.')});

/* ---------- Distributors of each salesperson (Sales › Salespeople) ---------- */
S.rd={open:new Set(),f:{}};
const RD_ST={active:['Active','#1F9D74'],quiet:['Gone quiet','#D9962B'],lost:['Lost','#D64545'],never:['Never ordered','#8A8F98']};
function anRepDist(sec){
  const rows=sec.rows||[];if(!rows.length)return `<p class="muted">${esc(sec.empty||'Nothing to show.')}</p>`;
  const max=Math.max(1,...rows.map(r=>r.sales||0));
  return `<div class="rd">${rows.map(r=>{
    const open=S.rd.open.has(r.name),b=r.breakdown||{},f=S.rd.f[r.name]||'all',cols=(b.columns||[]).filter(c=>c.key!=='name'&&c.key!=='status');
    const list=(b.rows||[]).filter(x=>f==='all'||x.st===f),stack=['active','quiet','lost','never'].map(k=>r[k]?`<i style="flex:${r[k]};background:${RD_ST[k][1]}" title="${esc(RD_ST[k][0])}: ${r[k]}"></i>`:'').join('');
    return `<div class="rd-rep${open?' open':''}"><button class="rd-top" data-act="rd-open" data-rep="${esc(r.name)}" aria-expanded="${open}">
      <span class="lv-av" style="--h:${lvHue(r.name)}">${esc(lvIni(r.name))}</span>
      <span class="rd-nm"><b>${esc(r.name)}</b><small>${r.total} distributors · ${r.buyers} ordered in these dates${r.overdue?` · <span style="color:#D64545">${r.overdue} visits overdue</span>`:''}</small><span class="rd-stack">${stack}</span></span>
      <span class="rd-sales"><b>${esc(fv(r.sales,'money'))}</b><i style="width:${Math.max(3,r.sales/max*100)}%"></i></span><span class="rd-car">${open?'▴':'▾'}</span></button>
      ${open?`<div class="rd-body"><div class="rd-filt">${[['all','All',r.total],['active','Active',r.active],['quiet','Gone quiet',r.quiet],['lost','Lost',r.lost],['never','Never ordered',r.never]].map(([k,l,n])=>`<button class="rd-chip${f===k?' on':''}" data-act="rd-f" data-rep="${esc(r.name)}" data-f="${k}" style="--c:${k==='all'?'var(--accent)':RD_ST[k][1]}">${l} <b>${n}</b></button>`).join('')}</div>
      <div class="rd-tw"><table class="rd-t"><thead><tr><th>Distributor</th><th>Status</th>${cols.map(c=>`<th class="${['money','int'].includes(c.fmt)?'num':''}">${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${list.map(x=>{const s=RD_ST[x.st]||RD_ST.never;return `<tr><td><b>${esc(x.name)}</b></td><td><span class="lv-pill" style="--c:${s[1]}">${s[0]}</span></td>${cols.map(c=>{const v=x[c.key];const t=v===null||v===undefined||v===''?'–':c.fmt==='money'?(v?fv(v,'money'):'–'):c.fmt==='int'?(v||'–'):String(v);return `<td class="${['money','int'].includes(c.fmt)?'num':''}${c.key==='visit'&&x.overdue?' rd-late':''}${c.key==='zone'&&v==='Outside their zones'?' rd-out':''}">${esc(String(t))}</td>`}).join('')}</tr>`}).join('')||`<tr><td colspan="${cols.length+2}" class="muted">None.</td></tr>`}</tbody></table></div>${b.more?`<p class="muted" style="font-size:.78rem">${b.more} more not shown.</p>`:''}</div>`:''}</div>`}).join('')}</div>`;
}

/* ---------- Synced data: daily at 18:00 Cairo, or "Sync now" ---------- */
function syncWhen(ms){if(!ms)return '';const d=new Date(ms),t=d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Africa/Cairo'}),day=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(d),today=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date()),y=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date(Date.now()-864e5));return day===today?'today '+t:day===y?'yesterday '+t:d.toLocaleDateString('en-GB',{day:'numeric',month:'short',timeZone:'Africa/Cairo'})+' '+t}
function syncLabel(){const s=S.sync;return s?`Last sync ${syncWhen(s.at)} (${s.kind==='daily'?'daily':'by hand'}): ${s.pages} pages${s.failed?', '+s.failed+' failed':''}. Syncs every day at 6 PM.`:'Syncs every day at 6 PM. Press to sync now.'}
function syncedNote(d){const at=d&&(d._syncedAt||d._cachedAt);return at?`<span class="synced" title="The numbers are a copy synced from the source. They update every day at 6 PM, or when you press Sync.">Synced ${esc(syncWhen(at))}</span>`:''}
async function syncAll(){
  if(S.syncing)return;S.syncing=true;syncRefresh();toast('Syncing Odoo, Meta Ads and Shopify… this takes up to a minute.');
  try{const r=await api('POST','/api/shopify-sync',{all:true});S.sync={at:Date.now(),kind:'manual',pages:r.pages,failed:r.failed};
    S.od.cache={};if(S.meta)S.meta.cache={};if(S.an&&S.an.cache)S.an.cache={};
    toast(`Synced ${r.pages} page${r.pages===1?'':'s'}${r.failed?', '+r.failed+' failed':''}${r.shopify?' · Shopify '+r.shopify:''}.`);
    if(S.route==='odoo')loadOdoo(undefined,true);else if(S.route==='meta')loadMeta(undefined,true);else if(S.route==='shop'&&typeof loadAn==='function')loadAn(true);
  }catch(e){toast(e.message||'Sync failed')}
  S.syncing=false;syncRefresh();
}
function syncRefresh(){document.querySelectorAll('.syncbtn').forEach(b=>b.outerHTML=syncBtn());const ab=document.querySelector('.abar .syncbtn');if(!ab&&isAdmin()){}}

/* ---------- Sales plan & KPIs (Odoo › Sales) ---------- */
S.pol={m:'',edit:false,draft:null,rep:'',view:'dist',q:''};
S.pay={m:''};
const poSec=()=>((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='policy');
const poMon=m=>new Date(m+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
const poP=v=>Math.round(v||0)+'%';
const poEgp=v=>Math.round(v||0).toLocaleString('en-US')+' EGP';
/* on track: the month's forecast reaches the target; close: 80%+ of it */
function poTone(sec,pct,fc){if(sec.state==='future')return['Not started','#8A7F99'];if(sec.state==='now'&&sec.wdDone<3)return['Too early to judge','#8A7F99'];const v=sec.state==='past'?pct:fc;return v>=100?['On track','#1F9D74']:v>=80?['Close','#D9962B']:['Behind','#D64545']}
function poBar(pct,sec){const day=sec.state==='now'&&sec.wdAll?Math.round(sec.wdDone/sec.wdAll*100):sec.state==='past'?100:0;return `<div class="po-bar"><i style="width:${Math.min(100,pct)}%"></i>${day?`<em style="left:${day}%" title="Where the month is today"></em>`:''}</div>`}
function poChip(label,v,goal,sub){const ok=goal?v>=goal:false,p=goal?Math.min(100,v/goal*100):0;return `<div class="po-chip${ok?' ok':''}"><span>${label}</span><b>${v.toLocaleString('en-US')}${goal?` <small>/ ${goal.toLocaleString('en-US')}</small>`:''}</b><div class="po-mini"><i style="width:${p}%"></i></div>${sub?`<small>${sub}</small>`:''}</div>`}
function poPay(pol,e){return `<b>${e.salary}%</b> salary · KPI 1 <b>${e.kpi1?poEgp(e.kpi1):'–'}</b>${e.commission?` + <b>${poEgp(e.commission)}</b> (${pol.kpi.commission}%)`:''} · KPI 2 <b>${e.kpi2?poEgp(e.kpi2):'–'}</b>`}
function poPerson(sec,p){
  const pol=sec.policy,[tl,tc]=poTone(sec,p.pct,p.fcPct),v=p.visits;
  return `<article class="po-card"><div class="po-ch"><span class="lv-av" style="--h:${lvHue(p.name)}">${esc(lvIni(p.name))}</span><div><b>${esc(p.name)}</b><small class="muted">${esc(p.channelName)}${p.odoo&&p.odoo!==p.name?' · Odoo: '+esc(p.odoo):''}${!p.odoo?' · <span style="color:#D64545">not matched to an Odoo salesperson</span>':''}</small></div><span class="lv-pill" style="--c:${tc}">${tl}</span></div>
   <div class="po-big"><div><span>Sold</span><b>${esc(lvS(p.sales))}</b><small>of ${esc(lvS(p.target))}</small></div><div><span>Achieved</span><b style="color:${tc}">${poP(p.pct)}</b><small>${sec.state==='now'?'expected '+poP(p.fcPct)+' by month end':''}</small></div><div><span>Still to sell</span><b>${esc(lvS(p.left))}</b><small>${sec.wdLeft&&p.left?esc(lvS(p.perDay))+' a working day':''}</small></div></div>
   ${poBar(p.pct,sec)}
   <div class="po-chips">${v?poChip('Proven visits',v.proven,v.goal,`${v.all} done · ${v.perDay} a working day needed`):`<div class="po-chip"><span>Visits</span><b>–</b><small>Not counted for ${esc(p.channelName)}</small></div>`}${poChip('New customers',p.newCust,p.newGoal,`${pol.kpi.newPct}% of ${p.base.toLocaleString('en-US')} in their data`)}${poChip('Different customers',p.unique,pol.kpi.unique,'KPI 2: '+poEgp(pol.kpi.kpi2))}</div>
   ${v&&v.all>v.proven?`<p class="po-note">Visits missing proof: ${[v.noLink?v.noLink+' without the shop\'s page link':'',v.noPhone?v.noPhone+' without a phone number':'',v.noLoc?v.noLoc+' without a good location':''].filter(Boolean).join(' · ')}</p>`:''}
   <div class="po-pay"><div><span>Pay if the month ended today</span><p>${poPay(pol,p.payNow)}</p></div>${sec.state==='now'?`<div><span>Pay at this pace</span><p>${poPay(pol,p.payAtPace)}</p></div>`:''}</div>
   ${p.next&&p.target?`<p class="po-next">Sell <b>${esc(lvS(p.next.need))}</b> more to reach <b>${p.next.from}%</b>${p.next.from>=80?` and earn ${pol.kpi.commission}% of the month's sales`:p.next.from>=70?' and earn KPI 1':' and full salary'}.</p>`:p.target?`<p class="po-next" style="color:#1F9D74">Top level reached: ${pol.kpi.commission}% of the month's sales is earned.</p>`:''}
   ${p.other.length?`<p class="po-note">Also sold in other channels: ${p.other.map(o=>esc(o.channel)+' '+esc(lvS(o.sales))).join(', ')}</p>`:''}
   <div class="po-btns"><button class="btn sm ghost" data-act="po-send" data-n="${esc(p.name)}">Send KPIs as instruction</button></div></article>`;
}
function poTable(cols,rows,empty){return rows.length?`<div class="tablewrap"><table class="dt"><thead><tr>${cols.map(c=>`<th${c.n?' class="num"':''}>${c.l}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td${c.n?' class="num"':''}>${c.f(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`:`<p class="muted">${empty}</p>`}
const poIn=(path,v,w,step)=>`<input class="input po-in" type="number" min="0" step="${step||1000}" data-pp="${path}" value="${v??''}" style="width:${w||120}px">`;
const poTx=(path,v,w)=>`<input class="input po-in" type="text" data-pp="${path}" value="${esc(v??'')}" style="width:${w||140}px">`;
function poRules(sec){
  const ed=S.pol.edit,pol=ed?S.pol.draft:sec.policy,K=pol.kpi;
  const slabT=(k,unit)=>poTable([{l:unit,f:(s,i)=>ed?poIn(k+'.'+pol[k].indexOf(s)+'.from',s.from,110):'From '+s.from.toLocaleString('en-US')},{l:'Base discount',n:1,f:s=>ed?poIn(k+'.'+pol[k].indexOf(s)+'.base',s.base,60,1)+'%':s.base+'%'},{l:'Extra discount',n:1,f:s=>ed?poIn(k+'.'+pol[k].indexOf(s)+'.extra',s.extra,60,1)+'%':s.extra?s.extra+'%':'None'},{l:'Bonus',n:1,f:s=>ed?poIn(k+'.'+pol[k].indexOf(s)+'.bonus',s.bonus,60,1)+'%':s.bonus?s.bonus+'%':'None'}],pol[k],'');
  return `<div class="po-rules">
   <div class="lv-panel"><h3>KPIs for each salesperson</h3><ul class="po-list">
    <li>${ed?poIn('kpi.visits',K.visits,80,10):'<b>'+K.visits+'</b>'} visits a month (on-ground), each proven with the shop's page link, phone number and the visit's location</li>
    <li>${ed?poIn('kpi.newPct',K.newPct,60,1):'<b>'+K.newPct+'%</b>'}${ed?'%':''} new customers from their own data (their zones and customers of the last 12 months)</li>
    <li>KPI 2: ${ed?poIn('kpi.unique',K.unique,60,1):'<b>'+K.unique+'</b>'} orders from different customers → ${ed?poIn('kpi.kpi2',K.kpi2,80,500):'<b>'+poEgp(K.kpi2)+'</b>'}</li>
    <li>KPI 1: ${ed?poIn('kpi.kpi1',K.kpi1,80,500):'<b>'+poEgp(K.kpi1)+'</b>'}, and ${ed?poIn('kpi.commission',K.commission,50,0.5):'<b>'+K.commission+'%</b>'}${ed?'%':''} of the month's sales at the top level</li>
    <li>Quarter bonus: ${ed?poIn('kpi.quarterAt',K.quarterAt,50,1):'<b>'+K.quarterAt+'%</b>'}${ed?'%':''} three months in a row → +${ed?poIn('kpi.quarter',K.quarter,50,0.5):'<b>'+K.quarter+'%</b>'}${ed?'%':''} of the quarter's sales</li></ul></div>
   <div class="lv-panel"><h3>Pay by target achieved</h3>${poTable([{l:'Achieved',f:s=>ed?'From '+poIn('pay.'+pol.pay.indexOf(s)+'.from',s.from,60,1)+'%':'From '+s.from+'%'},{l:'Salary & allowance',n:1,f:s=>ed?poIn('pay.'+pol.pay.indexOf(s)+'.salary',s.salary,60,5)+'%':s.salary+'%'},{l:'KPI 1',f:s=>ed?`<label><input type="checkbox" data-pp="pay.${pol.pay.indexOf(s)}.kpi1" ${s.kpi1?'checked':''}> ${poEgp(K.kpi1)}</label>`:s.kpi1?poEgp(K.kpi1):'None'},{l:'+ % of sales',f:s=>ed?`<label><input type="checkbox" data-pp="pay.${pol.pay.indexOf(s)}.commission" ${s.commission?'checked':''}> ${K.commission}%</label>`:s.commission?K.commission+'% of sales':'–'},{l:'KPI 2',n:1,f:()=>poEgp(K.kpi2)}],pol.pay,'')}</div>
   <div class="lv-panel"><h3>Distributor slabs (monthly purchases, EGP)</h3>${slabT('trader','Purchases')}<p class="muted" style="font-size:.76rem">Each slab up adds 1% bonus.</p></div>
   <div class="lv-panel"><h3>Pharmacy slabs (order value, EGP)</h3>${slabT('pharmacy','Order value')}<p class="muted" style="font-size:.76rem">Every pharmacy order gets the bonus. Aim for the top slab to unlock the biggest discount.</p></div>
   <div class="lv-panel"><h3>Offers (fixed price, no discounts)</h3><div class="po-offers">${pol.offers.map((o,i)=>`<span><b>${ed?poTx('offers.'+i+'.name',o.name,150):esc(o.name)}</b>${ed?poIn('offers.'+i+'.price',o.price,70,5):poEgp(o.price)}</span>`).join('')}</div></div></div>`;
}
function poEditPeople(sec){
  const d=S.pol.draft,names=sec.odooNames||[];
  return `<div class="lv-panel po-edit"><h3>Targets</h3>
   <div class="po-erow"><label>Team target for ${esc(poMon(sec.month))} ${poIn('total',d.total,140,100000)}</label><span class="muted">Channels add up to ${esc(lvS(d.channels.reduce((a,c)=>a+(+c.target||0),0)))}</span></div>
   <h4>Channels</h4>${poTable([{l:'Channel',f:c=>poTx('channels.'+d.channels.indexOf(c)+'.name',c.name,150)},{l:'Target',f:c=>poIn('channels.'+d.channels.indexOf(c)+'.target',c.target,130,100000)},{l:'Odoo channels it counts (words)',f:c=>poTx('channels.'+d.channels.indexOf(c)+'.match',c.match,220)},{l:'People',f:c=>{const ps=d.people.filter(p=>p.channel===c.key),t=ps.reduce((a,p)=>a+(+p.target||0),0);return ps.length?`${ps.length} · ${esc(lvS(t))}${t&&Math.abs(t-c.target)>1?` <small style="color:#D9962B">(${esc(lvS(t-c.target))} vs channel)</small>`:''}`:'–'}}],d.channels,'')}
   <h4>Salespeople</h4>${poTable([{l:'Name',f:p=>poTx('people.'+d.people.indexOf(p)+'.name',p.name,150)},{l:'Channel',f:p=>`<select class="input po-in" data-pp="people.${d.people.indexOf(p)}.channel">${d.channels.map(c=>`<option value="${esc(c.key)}"${c.key===p.channel?' selected':''}>${esc(c.name)}</option>`).join('')}</select>`},{l:'Target',f:p=>poIn('people.'+d.people.indexOf(p)+'.target',p.target,130,50000)},{l:'Odoo salesperson',f:p=>{const m=(sec.people.find(x=>x.name===p.name)||{}).odoo||'';return `<select class="input po-in" data-pp="people.${d.people.indexOf(p)}.odoo"><option value="">${m?'Auto: '+esc(m):'Auto (not found)'}</option>${names.map(n=>`<option${n===p.odoo?' selected':''}>${esc(n)}</option>`).join('')}</select>`}},{l:'',f:p=>`<button class="btn sm ghost" data-act="po-del" data-i="${d.people.indexOf(p)}" title="Remove">✕</button>`}],d.people,'Nobody yet.')}
   <button class="btn sm" data-act="po-add">+ Add a salesperson</button></div>`;
}
function policyPage(sec){
  const pol=sec.policy,ed=S.pol.edit&&isAdmin(),[tl,tc]=poTone(sec,sec.pct,sec.target?sec.forecast/sec.target*100:0),rep=S.pol.rep;
  const months=`<div class="seg">${sec.months.map(m=>`<button class="segb${m===sec.month?' on':''}" data-act="po-month" data-m="${m}">${esc(new Date(m+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'}))}</button>`).join('')}</div>`;
  const saved=sec.own?`Saved${sec.updatedBy?' by '+esc(sec.updatedBy):''}${sec.updatedAt?' on '+new Date(sec.updatedAt).toLocaleDateString('en-GB'):''}`:sec.savedFrom?`Copied from the ${esc(poMon(sec.savedFrom))} plan`:'From the December sales briefing';
  const people=sec.people,reps=[...new Set([...people.map(p=>p.name),...sec.districts.map(d=>d.owner).filter(Boolean)])];
  const fRep=r=>!rep||r.rep===rep||r.owner===rep;
  const dist=sec.distributors.filter(fRep).filter(d=>!S.pol.q||d.name.toLowerCase().includes(S.pol.q.toLowerCase()));
  const ph=sec.pharmacies.filter(fRep).filter(d=>!S.pol.q||d.name.toLowerCase().includes(S.pol.q.toLowerCase()));
  const ka=sec.keyAccounts.filter(fRep).filter(d=>!S.pol.q||d.name.toLowerCase().includes(S.pol.q.toLowerCase()));
  const dTone=d=>poTone(sec,d.pct,d.target?d.forecast/d.target*100:0);
  return `<div class="po-top">${months}<span class="muted" style="font-size:.78rem">${saved}</span><span style="flex:1"></span>${isAdmin()?(ed?`<button class="btn sm ghost" data-act="po-cancel">Cancel</button><button class="btn sm primary" data-act="po-save">Save plan for ${esc(poMon(sec.month))}</button>`:`<button class="btn sm" data-act="po-edit">✎ Edit plan</button>`):''}</div>
  ${ed?poEditPeople(sec):''}
  <section class="lv-hero po-hero"><div><span class="eyebrow">Sales plan · ${esc(poMon(sec.month))}</span><h2>${esc(lvS(sec.total))} <small>of ${esc(lvS(sec.target))}</small></h2>${poBar(sec.pct,sec)}<p class="muted">${sec.state==='now'?`Day ${sec.wdDone} of ${sec.wdAll} working days · `:''}Confirmed orders before VAT, from Odoo</p></div>
   <div class="po-hk"><div><span>Achieved</span><b style="color:${tc}">${poP(sec.pct)}</b><small><span class="lv-pill" style="--c:${tc}">${tl}</span></small></div>${sec.state==='now'?`<div><span>At this pace</span><b>${esc(lvS(sec.forecast))}</b><small>${poP(sec.forecast/sec.target*100)} of target</small></div><div><span>Needed each working day</span><b>${esc(lvS(sec.wdLeft?Math.max(0,sec.target-sec.total)/sec.wdLeft:0))}</b><small>${sec.wdLeft} days left</small></div>`:''}</div></section>

  <section class="po-sec"><h3>1. Channels</h3><div class="po-chans">${sec.channels.map(c=>{const[t,k]=poTone(sec,c.pct,c.target?c.forecast/c.target*100:0);return `<div class="po-chan"><span>${esc(c.name)}</span><b>${esc(lvS(c.sales))}</b><small>of ${esc(lvS(c.target))} · ${pol.total?Math.round(c.target/pol.total*100):0}% of the plan</small>${poBar(c.pct,sec)}<em style="color:${k}">${poP(c.pct)} · ${t}</em></div>`}).join('')}</div>${sec.unmatched?`<p class="po-note">${esc(lvS(sec.unmatched))} of sales is in no channel of the plan (for example export).</p>`:''}</section>

  <section class="po-sec"><h3>2. Salespeople and their KPIs</h3><div class="po-cards">${people.map(p=>poPerson(sec,p)).join('')||'<p class="muted">No salespeople in the plan.</p>'}</div>
   ${sec.outside.length?`<p class="po-note">Also selling, but not in the plan: ${sec.outside.slice(0,12).map(o=>esc(o.name)+' '+esc(lvS(o.sales))).join(' · ')}</p>`:''}</section>

  <section class="po-sec"><div class="po-sh"><h3>3. Districts</h3><span class="muted">BLESS zones. The target is each salesperson's target split by where they sold in the last 3 months${isAdmin()?'; type your own in Edit plan':''}.</span></div>
   <div class="lv-panel">${poTable([{l:'District',f:d=>`<b>${esc(d.name)}</b>`},{l:'Salesperson',f:d=>esc(d.owner||'–')},{l:'Target',n:1,f:d=>ed?`<input class="input po-in" type="number" min="0" step="5000" data-pz="${esc(d.name)}" value="${S.pol.draft.districts[d.name]??''}" placeholder="${d.suggested}" style="width:110px">`:esc(lvS(d.target))+(d.edited?'':' <small class="muted">suggested</small>')},{l:'Sold',n:1,f:d=>esc(lvS(d.sales))},{l:'Achieved',n:1,f:d=>{const[t,k]=dTone(d);return d.target?`<b style="color:${k}">${poP(d.pct)}</b>`:'–'}},{l:'At this pace',n:1,f:d=>sec.state==='now'?esc(lvS(d.forecast)):'–'},{l:'Customers ordered',n:1,f:d=>`${d.buyers} <small class="muted">of ${d.customers}</small>`},{l:'Usual month',n:1,f:d=>esc(lvS(d.avg3))}],sec.districts.filter(d=>!rep||d.owner===rep),'No districts with sales or customers.')}</div></section>

  <section class="po-sec"><div class="po-sh"><h3>4. Customers and their slabs</h3><div class="po-filt"><select class="input" data-act-change="po-rep"><option value="">Everyone</option>${reps.map(r=>`<option${r===rep?' selected':''}>${esc(r)}</option>`).join('')}</select><input class="input" type="search" placeholder="Find a customer" value="${esc(S.pol.q)}" data-poq="1"></div></div>
   <div class="po-slabs">${sec.slabCount.map(s=>`<div><b>${s.n}</b><span>${s.i===0?'Under '+(pol.trader[1]?pol.trader[1].from.toLocaleString('en-US'):''):'From '+s.from.toLocaleString('en-US')}</span><small>${s.bonus?s.bonus+'% bonus':'no bonus'}</small></div>`).join('')}<div class="hot"><b>${sec.closeUp}</b><span>close to the next slab</span><small>one order away</small></div><div><b>${sec.phOrders?Math.round(sec.phTop/sec.phOrders*100):0}%</b><span>pharmacy orders</span><small>at the top slab</small></div></div>
   <div class="seg" style="margin:10px 0">${[['dist','Distributors ('+sec.distributors.length+')'],['ph','Pharmacies ('+sec.pharmacies.length+')'],['ka','Key accounts ('+sec.keyAccounts.length+')']].map(([k,l])=>`<button class="segb${S.pol.view===k?' on':''}" data-act="po-view" data-v="${k}">${l}</button>`).join('')}</div>
   <div class="lv-panel" id="po-cust">${S.pol.view==='ph'?poTable([{l:'Pharmacy',f:d=>`<b>${esc(d.name)}</b>${d.cls?` <em class="mp-role">class ${esc(d.cls)}</em>`:''}`},{l:'Salesperson',f:d=>esc(d.rep)},{l:'Orders',n:1,f:d=>d.orders},{l:'Average order',n:1,f:d=>poEgp(d.avgOrder)},{l:'Orders at the top slab',n:1,f:d=>`${d.top} <small class="muted">of ${d.orders}</small>`},{l:'Best discount reached',n:1,f:d=>d.extra?'+'+d.extra+'%':'base only'}],ph.slice(0,300),'No pharmacy orders this month.'):S.pol.view==='ka'?poTable([{l:'Customer',f:d=>`<b>${esc(d.name)}</b>`},{l:'Type',f:d=>esc(d.type)},{l:'Salesperson',f:d=>esc(d.rep)},{l:'Orders',n:1,f:d=>d.orders},{l:'Sales',n:1,f:d=>esc(lvS(d.sales))}],ka,'No key-account orders this month.'):poTable([{l:'Distributor',f:d=>`<b>${esc(d.name)}</b><small class="muted">${esc([d.zone,d.city].filter(Boolean).join(' · '))}</small>`},{l:'Salesperson',f:d=>esc(d.rep)},{l:'Bought this month',n:1,f:d=>poEgp(d.purchases)},{l:'Slab',n:1,f:d=>d.bonus?`<span class="lv-pill" style="--c:#7A2F64">${d.bonus}% bonus</span>`:'<span class="muted">no bonus</span>'},{l:'To the next slab',n:1,f:d=>d.next?`<b>${poEgp(d.next.need)}</b> <small class="muted">→ ${d.next.bonus}%</small>`:'<span style="color:#1F9D74">top slab</span>'},{l:'Usual month',n:1,f:d=>poEgp(d.avg3)}],dist.slice(0,300),'No distributors this month.')}
   <p class="muted" style="font-size:.74rem;margin-top:8px">Distributor purchases are counted as Odoo's discount bands count them: with VAT, before the discount. Distributors who bought in the last 3 months but not yet this month are listed too.</p></div></section>

  <section class="po-sec"><h3>5. The policy</h3>${poRules(sec)}${ed?`<p><button class="btn primary" data-act="po-save">Save plan for ${esc(poMon(sec.month))}</button></p>`:''}</section>`;
}
function poSet(path,val){const d=S.pol.draft;const ks=path.split('.');let o=d;for(let i=0;i<ks.length-1;i++){o=o[/^\d+$/.test(ks[i])?+ks[i]:ks[i]]}const k=ks[ks.length-1];o[/^\d+$/.test(k)?+k:k]=val}
document.addEventListener('input',e=>{const t=e.target;if(!t||!t.dataset||S.route!=='odoo')return;
  if(t.dataset.poq){S.pol.q=t.value;const sec=poSec();if(sec){const y=window.scrollY;renderOdoo();window.scrollTo(0,y);const i=document.querySelector('[data-poq]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}}return}
  if(!S.pol.edit||!S.pol.draft)return;
  if(t.dataset.pz){const z=t.dataset.pz;if(t.value==='')delete S.pol.draft.districts[z];else S.pol.draft.districts[z]=+t.value;return}
  if(t.dataset.pp&&t.type!=='checkbox'&&t.tagName!=='SELECT')poSet(t.dataset.pp,t.type==='number'?(t.value===''?0:+t.value):t.value)});
document.addEventListener('change',e=>{const t=e.target;if(!t||!t.dataset||S.route!=='odoo')return;
  if(t.dataset.actChange==='po-rep'){S.pol.rep=t.value;const y=window.scrollY;renderOdoo();window.scrollTo(0,y);return}
  if(!S.pol.edit||!S.pol.draft||!t.dataset.pp)return;
  if(t.type==='checkbox'){poSet(t.dataset.pp,t.checked);return}
  if(t.tagName==='SELECT'){poSet(t.dataset.pp,t.value);if(/\.channel$/.test(t.dataset.pp)){const y=window.scrollY;renderOdoo();window.scrollTo(0,y)}}
  if(t.type==='number'&&/^channels\.|^people\./.test(t.dataset.pp)){const y=window.scrollY;renderOdoo();window.scrollTo(0,y)}});
async function poSave(btn){const sec=poSec();if(!sec||!S.pol.draft)return;btn.disabled=true;try{await api('POST','/api/odoo',{action:'policy-save',month:sec.month,policy:S.pol.draft});S.pol.edit=false;S.pol.draft=null;toast('Plan saved for '+poMon(sec.month));S.od.cache={};loadOdoo(null,true)}catch(e){toast(e.message||'Could not save');btn.disabled=false}}
function poSend(name){const sec=poSec(),p=sec&&sec.people.find(x=>x.name===name);if(!p)return;const pol=sec.policy,K=pol.kpi;
  const lad=pol.pay.map((l,i)=>{const nx=pol.pay[i+1];return `• ${i===0?'Below '+(nx?nx.from:100)+'%':nx?l.from+'% – '+(nx.from-1)+'%':l.from+'% and more'} (${Math.round(l.from/100*p.target).toLocaleString('en-US')} EGP): ${l.salary}% salary${l.kpi1?', KPI 1 '+K.kpi1.toLocaleString('en-US')+' EGP':''}${l.commission?' + '+K.commission+'% of sales':''}`}).join('\n');
  S.sendDraft={title:`Your KPIs for ${poMon(sec.month)}: ${lvS(p.target)}`.slice(0,120),body:`Hi ${name.split(' ')[0]},\n\nYour plan for ${poMon(sec.month)} (${p.channelName}):\n\n1. Sales target: ${p.target.toLocaleString('en-US')} EGP (confirmed orders before VAT). Sold so far: ${p.sales.toLocaleString('en-US')} EGP (${Math.round(p.pct)}%).${sec.wdLeft&&p.left?` About ${p.perDay.toLocaleString('en-US')} EGP a working day is needed.`:''}\n${p.visits?`2. Visits: ${K.visits} this month, each proven with the shop's page link, phone number and location. Proven so far: ${p.visits.proven}.\n`:''}${p.visits?'3':'2'}. New customers: ${p.newGoal} (${K.newPct}% of your data). So far: ${p.newCust}.\n${p.visits?'4':'3'}. KPI 2: orders from ${K.unique} different customers = ${K.kpi2.toLocaleString('en-US')} EGP. So far: ${p.unique}.\n\nWhat you earn:\n${lad}\n\nHit ${K.quarterAt}% three months in a row for +${K.quarter}% of the quarter's sales.\n\nMove every distributor and pharmacy to its next slab. Please reply with your plan for this week.`,priority:'high',days:3};go('send')}

/* ---------- Price list (Odoo › Sales) ---------- */
S.pr2={m:'',view:'dist',q:'',line:'',show:'all'};
const prSec=()=>((S.od.data&&S.od.data.sections)||[]).find(x=>x.kind==='prices');
const prM=v=>(Math.round(v*100)/100).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
const prK=v=>v>=1000?(v/1000).toLocaleString('en-US',{maximumFractionDigits:1})+'K':String(v);
const prRate=s=>1-(1-s.base/100)*(1-s.extra/100);
function prSlabs(pol,view){const L=view==='ph'?pol.pharmacy:pol.trader;return L.map((s,i)=>({...s,to:L[i+1]?L[i+1].from:null,rate:prRate(s)}))}
const prHead=(s,view)=>`${s.to==null?prK(s.from)+'+':s.from?prK(s.from)+' – '+prK(s.to-1):'Under '+prK(s.to)}<small>${Math.round(s.rate*1000)/10}% off${s.bonus?' · '+s.bonus+'% bonus':''}</small>`;
function prRows(sec){const q=S.pr2.q.toLowerCase();return sec.items.filter(i=>(!S.pr2.line||i.line===S.pr2.line)&&(S.pr2.show==='all'||(S.pr2.show==='bonus'?i.bonus:!i.bonus&&!i.offer))&&(!q||(i.name+' '+i.code+' '+i.barcode).toLowerCase().includes(q)))}
function pricesPage(sec){
  const pol=sec.policy,view=S.pr2.view,sl=prSlabs(pol,view),ad=isAdmin(),rows=prRows(sec),lines=[...new Set(sec.items.map(i=>i.line))];
  const months=`<div class="seg">${sec.months.map(m=>`<button class="segb${m===sec.month?' on':''}" data-act="pr2-month" data-m="${m}">${esc(new Date(m+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'}))}</button>`).join('')}</div>`;
  const nB=sec.items.filter(i=>i.bonus).length;
  const groups=lines.map(l=>[l,rows.filter(r=>r.line===l)]).filter(g=>g[1].length);
  const cell=i=>{if(i.bonus)return `<td class="pr-flat" colspan="${sl.length}"><span class="lv-pill" style="--c:#B9577D">Bonus item</span> counts at <b>${prM(i.price)}</b> when given as bonus · not in the slabs</td>`;if(i.offer)return `<td class="pr-flat" colspan="${sl.length}"><span class="lv-pill" style="--c:#D9962B">Offer</span> fixed price <b>${prM(i.price)}</b> · no slab discount</td>`;return sl.map(s=>{const p=i.price*(1-s.rate),b=p/1.14*s.bonus/100;return `<td class="num"><b>${prM(p)}</b>${b?`<small>+${prM(b)} bonus</small>`:''}</td>`}).join('')};
  return `<div class="po-top">${months}<span class="muted" style="font-size:.78rem">Slabs from the ${esc(poMon(sec.month))} sales plan${sec.own?'':sec.savedFrom?' (copied from '+esc(poMon(sec.savedFrom))+')':' (December briefing)'} · prices from Odoo, with VAT</span></div>
  <section class="lv-hero pr-hero"><div><span class="eyebrow">Price list</span><h2>${sec.items.length} products · price after each slab</h2><p class="muted">Every price is the Odoo list price with VAT. The slab price is after the slab's discounts (base, then extra). The bonus is the slab's % of the order before VAT, taken as free products from the bonus items.</p></div>
   <div class="po-hk"><div><span>Distributor slabs</span><b>${pol.trader.length}</b><small>up to ${Math.max(...pol.trader.map(s=>s.bonus))}% bonus</small></div><div><span>Pharmacy slabs</span><b>${pol.pharmacy.length}</b><small>up to ${Math.round(Math.max(...pol.pharmacy.map(prRate))*1000)/10}% off</small></div><div><span>Bonus items</span><b>${nB}</b><small>not in the slabs</small></div></div></section>
  ${sec.warn?`<p class="po-note" style="color:#D64545">${esc(sec.warn)}</p>`:''}
  <div class="pr-bar"><div class="seg">${[['dist','Distributors'],['ph','Pharmacies']].map(([k,l])=>`<button class="segb${view===k?' on':''}" data-act="pr2-view" data-v="${k}">${l}</button>`).join('')}</div>
   <div class="seg">${[['all','All'],['slab','Slab items'],['bonus','Bonus items']].map(([k,l])=>`<button class="segb${S.pr2.show===k?' on':''}" data-act="pr2-show" data-v="${k}">${l}</button>`).join('')}</div>
   <select class="input" data-pr2line="1"><option value="">All lines</option>${lines.map(l=>`<option${l===S.pr2.line?' selected':''}>${esc(l)}</option>`).join('')}</select>
   <input class="input" type="search" placeholder="Find a product, code or barcode" value="${esc(S.pr2.q)}" data-pr2q="1"><span style="flex:1"></span><button class="btn sm" data-act="pr2-csv">⬇ Download (Excel)</button></div>
  <div class="lv-panel"><div class="tablewrap"><table class="dt pr-table"><thead><tr><th>Product</th><th>Barcode</th><th class="num">Price</th>${sl.map(s=>`<th class="num pr-sh">${prHead(s,view)}</th>`).join('')}${ad?'<th title="Bonus item">Bonus</th>':''}</tr></thead>
   <tbody>${groups.map(([l,list])=>`<tr class="pr-grp"><td colspan="${3+sl.length+(ad?1:0)}">${esc(l)} <small>${list.length}</small></td></tr>`+list.map(i=>`<tr${i.bonus?' class="pr-bonus"':''}><td><b>${esc(i.name.replace(/^BLESS\s+/i,''))}</b><small class="muted">${esc(i.code||'no code')}</small></td><td class="pr-bc">${esc(i.barcode||'–')}</td><td class="num"><b>${prM(i.price)}</b>${!i.price?'<small style="color:#D64545">no price in Odoo</small>':''}</td>${cell(i)}${ad?`<td><button class="btn sm ghost" data-act="pr2-bonus" data-k="${esc(i.key)}" title="${i.bonus?'Bonus item: press to put it back in the slabs':'Press to make it a bonus item'}">${i.bonus?'★':'☆'}</button></td>`:''}</tr>`).join('')).join('')||`<tr><td colspan="${3+sl.length}" class="muted">No products match.</td></tr>`}</tbody></table></div>
  <p class="muted" style="font-size:.74rem;margin-top:8px">Bonus items (★): shower gels, hair gels, shea and argan leave-in cream 180 ml, shea and argan leave-in cream sachets 35 ml and shampoo sachets 10 ml. They are priced here at the value they count for as bonus, and they take no slab discount.${ad?' Press ☆ or ★ to change which products are bonus items.':''}</p></div>`;
}
document.addEventListener('input',e=>{const t=e.target;if(!t||!t.dataset||S.route!=='odoo'||!t.dataset.pr2q)return;S.pr2.q=t.value;const y=window.scrollY;renderOdoo();window.scrollTo(0,y);const i=document.querySelector('[data-pr2q]');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}});
document.addEventListener('change',e=>{const t=e.target;if(!t||!t.dataset||S.route!=='odoo'||!t.dataset.pr2line)return;S.pr2.line=t.value;const y=window.scrollY;renderOdoo();window.scrollTo(0,y)});
async function prBonus(key,btn){const sec=prSec();if(!sec)return;const it=sec.items.find(i=>i.key===key);if(!it)return;const on=!it.bonus,pol=JSON.parse(JSON.stringify(sec.policy));pol.bonusItems=pol.bonusItems||{};if(on===it.bonusAuto)delete pol.bonusItems[key];else pol.bonusItems[key]=on;btn.disabled=true;try{await api('POST','/api/odoo',{action:'policy-save',month:sec.month,policy:pol});sec.policy=pol;it.bonus=on;sec.own=true;const y=window.scrollY;renderOdoo();window.scrollTo(0,y);toast(on?'Now a bonus item':'Back in the slabs')}catch(e){toast(e.message||'Could not save');btn.disabled=false}}
function prCsv(){const sec=prSec();if(!sec)return;const view=S.pr2.view,sl=prSlabs(sec.policy,view),q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
  const head=['Line','Product','Code','Barcode','Price (with VAT)','Bonus item',...sl.flatMap(s=>{const h=(s.to==null?prK(s.from)+'+':s.from?prK(s.from)+'-'+prK(s.to-1):'Under '+prK(s.to))+' ('+Math.round(s.rate*1000)/10+'% off)';return [h+' price',...(s.bonus?[h+' bonus per piece ('+s.bonus+'%)']:[])]})];
  const lines=prRows(sec).map(i=>[i.line,i.name,i.code,'\t'+i.barcode,prM(i.price).replace(/,/g,''),i.bonus?'Yes':i.offer?'Offer':'',...sl.flatMap(s=>{if(i.bonus||i.offer)return s.bonus?['','']:[''];const p=i.price*(1-s.rate);return [prM(p).replace(/,/g,''),...(s.bonus?[prM(p/1.14*s.bonus/100).replace(/,/g,'')]:[])]})]);
  const csv='﻿'+[head,...lines].map(r=>r.map(q).join(',')).join('\r\n'),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));a.download=`BLESS price list ${view==='ph'?'pharmacies':'distributors'} ${sec.month}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}

/* ---------- Katamanas, the assistant ---------- */
S.kat={open:false,msgs:[],busy:false,info:null,key:''};
const katKey=()=>'kat-'+(S.me&&S.me.id);
function katLoad(){if(S.kat.key===katKey())return;S.kat.key=katKey();try{S.kat.msgs=JSON.parse(localStorage.getItem(S.kat.key)||'[]').slice(-40)}catch(e){S.kat.msgs=[]}}
function katSave(){try{localStorage.setItem(S.kat.key,JSON.stringify(S.kat.msgs.slice(-40)))}catch(e){}}
function katInline(s){return s.replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\*\*([^*]+)\*\*/g,'<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*/g,'$1<i>$2</i>')}
function katMd(src){
  const L=esc(String(src||'')).split('\n'),out=[];let i=0;
  while(i<L.length){const l=L[i];
    if(/^\s*\|.*\|\s*$/.test(l)&&i+1<L.length&&/^\s*\|[\s:|-]+\|\s*$/.test(L[i+1])){const cells=r=>r.trim().replace(/^\||\|$/g,'').split('|').map(c=>katInline(c.trim()));const h=cells(l);i+=2;const rows=[];while(i<L.length&&/^\s*\|.*\|\s*$/.test(L[i])){rows.push(cells(L[i]));i++}
      out.push(`<div class="kat-tw"><table><thead><tr>${h.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);continue}
    if(/^\s*[-*•]\s+/.test(l)){const it=[];while(i<L.length&&/^\s*[-*•]\s+/.test(L[i])){it.push(katInline(L[i].replace(/^\s*[-*•]\s+/,'')));i++}out.push(`<ul>${it.map(x=>`<li>${x}</li>`).join('')}</ul>`);continue}
    if(/^\s*\d+[.)]\s+/.test(l)){const it=[];while(i<L.length&&/^\s*\d+[.)]\s+/.test(L[i])){it.push(katInline(L[i].replace(/^\s*\d+[.)]\s+/,'')));i++}out.push(`<ol>${it.map(x=>`<li>${x}</li>`).join('')}</ol>`);continue}
    const h=l.match(/^#{1,4}\s+(.*)/);if(h){out.push(`<h4>${katInline(h[1])}</h4>`);i++;continue}
    if(!l.trim()){i++;continue}
    const para=[];while(i<L.length&&L[i].trim()&&!/^\s*([-*•]|\d+[.)]|\||#)/.test(L[i])){para.push(katInline(L[i]));i++}if(para.length)out.push(`<p>${para.join('<br>')}</p>`);else{out.push(`<p>${katInline(l)}</p>`);i++}
  }
  return out.join('');
}
const KAT_SUGGEST=['How are sales this month so far?','Who is behind on their target?','Which distributors are close to the next slab?','What is the pharmacy price of Shea leave-in cream 180 ml?','كام مبيعات النهارده ومين اللي باع؟'];
const katRtl=s=>/[؀-ۿ]/.test(String(s||'').slice(0,80));
function katHTML(){
  const k=S.kat,m=k.msgs;
  return `<button class="kat-fab${k.open?' on':''}" data-act="kat-toggle" aria-label="Ask Katamanas" title="Ask Katamanas"><span class="kat-mark"></span><span class="kat-fl">Ask Katamanas</span></button>
  ${k.open?`<section class="kat-panel" role="dialog" aria-label="Katamanas">
   <header><span class="kat-av"><span class="kat-mark"></span></span><div><b>Katamanas</b><small>${k.busy?'Looking it up…':'Your BLESS assistant · reads the Hub for you'}</small></div><span style="flex:1"></span>${m.length?'<button class="kat-ic" data-act="kat-clear" title="New chat">↺</button>':''}<button class="kat-ic" data-act="kat-toggle" title="Close">✕</button></header>
   <div class="kat-body" id="kat-body">${m.length?m.map(x=>`<div class="kat-msg ${x.role}"${katRtl(x.content)?' dir="rtl"':''}>${x.role==='assistant'?katMd(x.content):esc(x.content).replace(/\n/g,'<br>')}${x.looked&&x.looked.length?`<small class="kat-src">Looked at: ${x.looked.map(esc).join(' · ')}</small>`:''}</div>`).join(''):`<div class="kat-hi"><span class="kat-av big"><span class="kat-mark"></span></span><h3>Hi ${esc(S.me.username.split(/[ ._]/)[0])}, I'm Katamanas.</h3><p>Ask me anything about sales, salespeople, distributors, prices, stock, cash, Shopify or Meta Ads. I read the Hub's pages for you, in English or Arabic.</p><div class="kat-sg">${KAT_SUGGEST.map(q=>`<button data-act="kat-ask" data-q="${esc(q)}"${katRtl(q)?' dir="rtl"':''}>${esc(q)}</button>`).join('')}</div></div>`}
    ${k.busy?'<div class="kat-msg assistant kat-typing"><i></i><i></i><i></i></div>':''}</div>
   <form class="kat-in" data-katform="1"><textarea id="kat-q" rows="1" placeholder="Ask Katamanas…" ${k.busy?'disabled':''}></textarea><button class="kat-send" type="submit" ${k.busy?'disabled':''} aria-label="Send">➤</button></form>
  </section>`:''}`;
}
function katRender(keep){let el=document.getElementById('kat');if(!el){el=document.createElement('div');el.id='kat';document.body.appendChild(el)}
  if(S.screen!=='app'||!S.me){el.innerHTML='';return}
  katLoad();const q=document.getElementById('kat-q'),draft=q?q.value:'';el.innerHTML=katHTML();
  const b=document.getElementById('kat-body');if(b)b.scrollTop=b.scrollHeight;const nq=document.getElementById('kat-q');if(nq){nq.value=keep?draft:'';if(S.kat.open&&!S.kat.busy)nq.focus()}}
async function katAsk(text){const k=S.kat;text=String(text||'').trim();if(!text||k.busy)return;
  k.msgs.push({role:'user',content:text});k.busy=true;katSave();katRender();
  try{const r=await api('POST','/api/odoo?bot=1',{messages:k.msgs.map(m=>({role:m.role,content:m.content}))},120000);k.msgs.push({role:'assistant',content:r.reply||'…',looked:r.looked||[]})}
  catch(e){k.msgs.push({role:'assistant',content:'Sorry, something went wrong: '+(e.message||'try again.')})}
  k.busy=false;katSave();katRender()}
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-act^="kat-"]');if(!b)return;const a=b.dataset.act;
  if(a==='kat-toggle'){S.kat.open=!S.kat.open;katRender()}
  else if(a==='kat-clear'){S.kat.msgs=[];katSave();katRender()}
  else if(a==='kat-ask')katAsk(b.dataset.q)});
document.addEventListener('submit',e=>{if(!e.target.dataset||!e.target.dataset.katform)return;e.preventDefault();const q=document.getElementById('kat-q');if(q)katAsk(q.value)});
document.addEventListener('keydown',e=>{if(e.target&&e.target.id==='kat-q'){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();katAsk(e.target.value)}else if(e.key==='Escape'){S.kat.open=false;katRender()}}});
document.addEventListener('input',e=>{if(e.target&&e.target.id==='kat-q'){const t=e.target;t.style.height='auto';t.style.height=Math.min(140,t.scrollHeight)+'px';t.dir=katRtl(t.value)?'rtl':'auto'}});
