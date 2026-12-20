(function(){
"use strict";
const APP_VERSION='2.3';
const $app=document.getElementById('app'),$tabs=document.getElementById('tabs'),$timer=document.getElementById('timer'),$ov=document.getElementById('overlay'),$toast=document.getElementById('toast');
const DAYN={1:'Lundi',2:'Mardi',3:'Mercredi',4:'Jeudi',5:'Vendredi'};
const DAYS={1:'L',2:'M',3:'M',4:'J',5:'V'};
const PAIN=['Genou','Épaule','Coude','Bas du dos'];
const KEY='agoge.data.v1';
const DEFAULT_SETTINGS={name:'',goalStart:55,goalEnd:70,kgStep:1,cardio:false};
const CARDIO_TYPES=['Escalier','Tapis incliné','Vélo','Rameur','Marche dehors','Fractionné'];
const cardioTarget=dk=>String(dk)==='3'?10:20;

/* ---------- utils ---------- */
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=o=>JSON.parse(JSON.stringify(o));
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const parseYmd=s=>{const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const today=()=>ymd(new Date());
const mondayOf=d=>{const x=new Date(d.getFullYear(),d.getMonth(),d.getDate());const w=(x.getDay()+6)%7;x.setDate(x.getDate()-w);return x};
const weekKey=s=>ymd(mondayOf(parseYmd(s)));
const fmtLong=s=>new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long'}).format(parseYmd(s));
const fmtShort=s=>new Intl.DateTimeFormat('fr-FR',{day:'2-digit',month:'2-digit'}).format(parseYmd(s));
const fmtNum=n=>{if(n==null||n==='')return '–';const v=Math.round(Number(n)*100)/100;return String(v).replace('.',',')};
const mmss=s=>{s=Math.max(0,Math.ceil(s));return Math.floor(s/60)+':'+pad(s%60)};
const restTxt=s=>s>=60?(Math.floor(s/60)+'min'+(s%60?pad(s%60):'')):(s+'s');
const repsTxt=ex=>{if(ex.repMin==null)return 'échec';const u=ex.unit==='s'?' s':'';const r=ex.repMin===ex.repMax?String(ex.repMin):ex.repMin+'-'+ex.repMax;return r+u+(ex.perSide?'/côté':'')};
const kindTxt={single:'',superset:'Superset',triset:'Tri-set'};
function toast(m){$toast.textContent=m;$toast.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(()=>{$toast.hidden=true},3200)}
function videoUrl(ex){if(ex.video)return ex.video;const q=ex.name.replace(/\(.*?\)/g,'').trim()+' exécution technique';return 'https://www.youtube.com/results?search_query='+encodeURIComponent(q)}
function parseNum(s){if(s==null)return null;s=String(s).trim().replace(',','.');if(s==='')return null;const n=Number(s);return isFinite(n)?n:null}

/* ---------- stockage local (sur le téléphone) ---------- */
function loadData(){
  let d=null;try{d=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){d=null}
  if(!d||!d.program)d={program:clone(window.DEFAULT_PROGRAM),sessions:[],weights:[],settings:{},active:null,timer:null};
  d.settings=Object.assign({},DEFAULT_SETTINGS,d.settings||{});
  /* Programme mis à jour tout seul : si la version publiée est plus récente que celle du téléphone, on la prend (le début du bloc est gardé). */
  const NP=window.DEFAULT_PROGRAM;
  if(NP&&(Number(d.program.version)||0)<(Number(NP.version)||0)){const was=Number(d.program.version)||0;const keep=d.program.blockStart;d.program=clone(NP);if(keep&&d.program.name===NP.name)d.program.blockStart=keep;d.programUpdated=was>0;
    try{localStorage.setItem(KEY,JSON.stringify(d))}catch(e){}}
  return d;
}
const D=loadData();
const S={program:D.program,sessions:D.sessions||[],weights:D.weights||[],settings:D.settings,active:D.active||null,timer:D.timer||null,chrono:null,
  tab:'today',pickDay:null,histDays:28,progEx:null,editing:null,openHist:{},confirm:null,showCues:{},openDays:{},aboutOpen:false,scrollNext:false};
if(D.programUpdated)setTimeout(()=>toast('Programme mis à jour.'),400);
try{const t=localStorage.getItem('agoge.tab');if(t&&t!=='settings')S.tab=t==='progress'?'ranks':t;const p=localStorage.getItem('agoge.progEx');if(p)S.progEx=p}catch(e){}
function persist(){
  try{localStorage.setItem(KEY,JSON.stringify({program:S.program,sessions:S.sessions,weights:S.weights,settings:S.settings,active:S.active,timer:S.timer}));return true}
  catch(e){toast('Enregistrement impossible : stockage du téléphone plein.');return false}
}
let saveT=null;
function saveActive(now){clearTimeout(saveT);if(now)persist();else saveT=setTimeout(persist,600)}
function saveProgram(P){S.program=P;persist();render();toast('Programme enregistré.')}

/* ---------- données dérivées ---------- */
const doneSessions=()=>S.sessions.filter(s=>s.status==='done'&&(!S.program||!S.program.blockStart||s.date>=S.program.blockStart));
function sortAsc(arr){return arr.slice().sort((a,b)=>a.date===b.date?(a.startedAt||0)-(b.startedAt||0):a.date<b.date?-1:1)}
function doneSets(entry){return (entry&&entry.sets||[]).filter(x=>x.done)}
function lastFor(exId,excludeId){
  const list=sortAsc(doneSessions()).reverse();
  for(const s of list){if(s.id===excludeId)continue;const e=s.entries&&s.entries[exId];if(e&&doneSets(e).length)return {session:s,entry:e}}
  return null;
}
function perf(entry){const ds=doneSets(entry);if(!ds.length)return null;let top=0,repsAtTop=0,total=0;for(const x of ds){const kg=Number(x.kg)||0,r=Number(x.reps)||0;total+=r;if(kg>top||(kg===top&&r>repsAtTop)){top=kg;repsAtTop=r}}return {top,repsAtTop,total,n:ds.length}}
function better(a,b){return b.top>a.top||(b.top===a.top&&b.total>a.total)}
function findEx(exId){if(!S.program)return null;for(const k in S.program.days){for(const b of S.program.days[k].blocks){for(const e of b.exercises){if(e.id===exId)return {ex:e,block:b,day:k}}}}return null}
function seriesFor(exId){return sortAsc(doneSessions()).map(s=>({s,p:perf(s.entries&&s.entries[exId])})).filter(x=>x.p)}
function upHint(ex,block,excludeId){if(ex.unit==='min')return false;const l=lastFor(ex.id,excludeId);if(!l||ex.repMax==null)return false;const ds=doneSets(l.entry);return ds.length>=block.sets&&ds.every(x=>(Number(x.reps)||0)>=ex.repMax)}
function plateaus(){const out=[];if(!S.program)return out;for(const id of (S.program.mainLifts||[])){const ser=seriesFor(id);if(ser.length<3)continue;const [a,b,c]=ser.slice(-3).map(x=>x.p);if(!better(a,b)&&!better(b,c)){const f=findEx(id);out.push(f?f.ex.name:id)}}return out}
function weekCount(wk){const set=new Set();for(const s of doneSessions()){if(weekKey(s.date)===wk)set.add(s.date+'#'+s.dayKey)}return set.size}
function streakWeeks(){let n=0;let m=mondayOf(new Date());if(weekCount(ymd(m))>=5)n++;for(let i=0;i<104;i++){m.setDate(m.getDate()-7);if(weekCount(ymd(m))>=5)n++;else break}return n}
function blockWeek(){if(!S.program||!S.program.blockStart)return null;const st=parseYmd(S.program.blockStart),t=parseYmd(today());const d=Math.floor((t-st)/864e5);if(d<0)return {before:true,days:-d};return {w:Math.floor(d/7)+1}}
function estMinutes(day){let s=600;for(const b of day.blocks){const n=b.exercises.length;s+=b.sets*(n*50+b.rest)}return Math.round(s/60/5)*5}
/* La prochaine série à faire, dans l'ordre de la séance */
function allSets(){const out=[];if(!S.active)return out;
  for(const b of S.active.plan.blocks){for(let r=0;r<b.sets;r++){for(let i=0;i<b.exercises.length;i++){const e=b.exercises[i];
    out.push({exId:e.id,r,ex:e,block:b,letter:b.exercises.length>1?String.fromCharCode(65+i):''})}}}
  return out;
}
function nextSet(){
  const L=allSets();if(!L.length)return null;
  const isOpen=x=>{const st=S.active.entries[x.exId].sets[x.r];return st&&!st.done};
  let start=0;const ld=S.lastDone;
  if(ld){const i=L.findIndex(x=>x.exId===ld.exId&&x.r===ld.r);if(i>=0)start=i+1}
  for(let k=0;k<L.length;k++){const x=L[(start+k)%L.length];if(isOpen(x))return x}
  return null;
}
function nextTxt(){const n=nextSet();if(!n)return 'Dernière série faite : termine la séance';return (n.letter?'Tour '+(n.r+1)+' · '+n.letter+' ':'Série '+(n.r+1)+' · ')+n.ex.name}

/* ---------- rangs et gloire ---------- */
const RANKS=[
 {k:'rec',n:'Recrue',m:'Fer',a:'#A9A39A',b:'#3E3A35'},
 {k:'eph',n:'Éphèbe',m:'Bronze',a:'#E3A866',b:'#7A4A1E'},
 {k:'hop',n:'Hoplite',m:'Acier',a:'#D9DEE3',b:'#4E5862'},
 {k:'spa',n:'Spartiate',m:'Cramoisi',a:'#E0574A',b:'#6B1A14'},
 {k:'cha',n:'Champion',m:'Or',a:'#F0CB7A',b:'#8A6220'},
 {k:'gla',n:'Gladiateur',m:'Obsidienne et braise',a:'#E2603A',b:'#1A1412'},
 {k:'leo',n:'Léonidas',m:'Le dernier rang. Un seul, sans division.',a:'#F5D58A',b:'#7A2E5C',solo:true}];
const DIV=['III','II','I'];
const GLORY={session:100,record:25,recordMax:4,week:150};
/* Chaque rang a 3 divisions ; une division coûte 500 de gloire de plus à chaque rang (Recrue 500, Éphèbe 1000…). Léonidas ≈ 10 mois à 5 séances par semaine. */
const STEPS=(()=>{const out=[];let t=0;RANKS.forEach((r,i)=>{if(r.solo){out.push({r:i,d:null,at:t});return}const c=500*(i+1);DIV.forEach((_,j)=>{out.push({r:i,d:j,at:t});t+=c})});return out})();
function glory(){
  const all=sortAsc(S.sessions.filter(s=>s.status==='done'));const best={};const weeks={};let n=0,recs=0,full=0;
  for(const s of all){n++;let r=0;
    for(const id in (s.entries||{})){if(id==='cardio')continue;const p=perf(s.entries[id]);if(!p)continue;if(best[id]&&better(best[id],p))r++;if(!best[id]||better(best[id],p))best[id]=p}
    recs+=Math.min(r,GLORY.recordMax);const wk=weekKey(s.date);(weeks[wk]=weeks[wk]||new Set()).add(s.date+'#'+s.dayKey)}
  for(const k in weeks)if(weeks[k].size>=5)full++;
  return {total:n*GLORY.session+recs*GLORY.record+full*GLORY.week,n,recs,full};
}
function rankOf(g){let i=0;while(i+1<STEPS.length&&STEPS[i+1].at<=g)i++;const st=STEPS[i],nx=STEPS[i+1]||null;const r=RANKS[st.r];
  const lbl=st=>RANKS[st.r].n+(st.d==null?'':' '+DIV[st.d]);
  return {i,st,r,label:lbl(st),next:nx?lbl(nx):null,need:nx?nx.at-g:0,pct:nx?Math.round((g-st.at)/(nx.at-st.at)*100):100,into:g-st.at,span:nx?nx.at-st.at:0}}
let shieldN=0;
function shield(r,size){const id='sg'+(shieldN++);const glow=r.k==='leo';
  return '<svg class="shield" width="'+size+'" height="'+Math.round(size*1.125)+'" viewBox="0 0 64 72" aria-hidden="true"><defs><radialGradient id="'+id+'" cx="35%" cy="30%" r="80%"><stop offset="0" stop-color="'+r.a+'"/><stop offset="1" stop-color="'+r.b+'"/></radialGradient></defs>'+
   (glow?'<path d="M32 1 63 11v23c0 19-13 31-31 37C14 65 1 53 1 34V11z" fill="none" stroke="'+r.a+'" stroke-width="2.5" opacity=".45"/>':'')+
   '<path d="M32 4 60 13v21c0 17-12 28-28 34C16 62 4 51 4 34V13z" fill="url(#'+id+')" stroke="rgba(0,0,0,.55)" stroke-width="1.5"/>'+
   '<path d="M32 10 54 17v17c0 13-9 22-22 27C19 56 10 47 10 34V17z" fill="none" stroke="rgba(255,255,255,.28)"/>'+
   '<path d="M21 48 32 20 43 48" fill="none" stroke="rgba(15,10,6,.8)" stroke-width="5"/></svg>'}
/* Jauge Force : progression moyenne des mouvements principaux depuis leur première séance du bloc */
function forceStats(){const ids=S.program.mainLifts||[];const pcts=[];let firstDate=null;
  ids.forEach(id=>{const f=findEx(id);if(!f)return;const ser=seriesFor(id);if(!ser.length)return;if(!firstDate||ser[0].s.date<firstDate)firstDate=ser[0].s.date;
    if(ser.length>=2){const v=ser.map(x=>score(x.p,f.ex));pcts.push((v[v.length-1]-v[0])/v[0]*100)}});
  return {pct:pcts.length?pcts.reduce((a,b)=>a+b,0)/pcts.length:null,firstDate,n:pcts.length}}
const CRIES=['Debout','En garde','Au combat','Tiens la ligne','Forge-toi','Pas de retraite','Avance'];
function cry(){const d=new Date();const dow=d.getDay();if(dow===0||dow===6)return 'Récupère';const doy=Math.floor((d-new Date(d.getFullYear(),0,0))/864e5);return CRIES[doy%CRIES.length]}
function rankCard(big){const g=glory();const k=rankOf(g.total);
  return '<button class="rankc chf'+(big?' big':'')+'" data-tab="ranks"><div class="row" style="flex-wrap:nowrap;gap:14px">'+shield(k.r,big?84:64)+'<div style="flex:1;min-width:0;text-align:left"><div class="label">Ton rang</div><div class="rname">'+esc(k.label)+'</div><div class="muted" style="font-size:13px">'+(k.next?'Prochain : '+esc(k.next):'Rang ultime atteint')+'</div></div></div>'+
   '<div class="gbar"><i style="width:'+k.pct+'%"></i></div><div class="gmeta"><span>'+(k.next?k.into.toLocaleString('fr-FR')+' / '+k.span.toLocaleString('fr-FR')+' gloire':g.total.toLocaleString('fr-FR')+' gloire')+'</span><span>'+(k.next?k.pct+' %':'')+'</span></div></button>'}
function gauges(){const f=forceStats();const sw=streakWeeks();const nWeek=weekCount(ymd(mondayOf(new Date())));
  return '<div class="stats"><button class="stat chf" data-act="force"><span>Force</span><b style="color:'+(f.pct==null?'var(--fg)':f.pct>0?'var(--good)':f.pct<0?'var(--bad)':'var(--fg)')+'">'+(f.pct==null?'–':(f.pct>0?'+':'')+fmtNum(Math.round(f.pct))+' %')+'</b><span>'+(f.pct==null?'après 2 séances sur un mouvement principal':'depuis le début du bloc')+'</span></button>'+
   '<div class="stat chf"><span>Discipline</span><b>'+sw+' sem.</b><span>complètes d\'affilée</span><div class="dots" aria-label="'+nWeek+' séances sur 5 cette semaine">'+[0,1,2,3,4].map(i=>'<i'+(i<nWeek?' class="f"':'')+'></i>').join('')+'</div></div></div>'}

/* ---------- rendu ---------- */
const GEAR='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg>';
function render(){renderTabs();
  shieldN=0;
  let h='<header class="top">';
  const bw=blockWeek();h+='<span class="hl">'+(bw&&S.program?'<span class="blockpill">'+(bw.before?'J-'+bw.days:'Sem. '+Math.min(bw.w,99)+'/'+(S.program.blockWeeks||8))+'</span>':'')+'</span>';
  h+='<span class="brand">AGÔGÈ</span><span class="hr"><button class="gear" data-tab="settings" aria-label="Réglages et sauvegarde"'+(S.tab==='settings'?' aria-current="page"':'')+'>'+GEAR+'</button></span></header>';
  if(S.tab==='today')h+=S.active?viewSession():viewToday();
  else if(S.tab==='program')h+=viewProgram();
  else if(S.tab==='ranks')h+=viewRanks();
  else if(S.tab==='settings')h+=viewSettings();
  else h+=viewHistory();
  $app.innerHTML=h;
  if(S.scrollNext){S.scrollNext=false;const el=document.querySelector('.setrow.next');if(el)el.scrollIntoView({behavior:'smooth',block:'center'})}
}
const ICONS={
  today:'<svg viewBox="0 0 24 24"><path d="M3 10h3v4H3zM18 10h3v4h-3zM6 8h3v8H6zM15 8h3v8h-3zM9 12h6"/></svg>',
  program:'<svg viewBox="0 0 24 24"><path d="M6 4h12v16H6zM9 8h6M9 12h6M9 16h4"/></svg>',
  ranks:'<svg viewBox="0 0 24 24"><path d="M12 3 20 6v6c0 5-3.5 8-8 9.5C7.5 20 4 17 4 12V6z"/><path d="M9 15l3-7 3 7"/></svg>',
  history:'<svg viewBox="0 0 24 24"><path d="M12 7v5l3 2M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/></svg>'};
function renderTabs(){const t=[['today',S.active?'Séance':'Aujourd\'hui'],['program','Programme'],['ranks','Rangs'],['history','Historique']];
  $tabs.innerHTML='<div class="in">'+t.map(([k,l])=>'<button data-tab="'+k+'"'+(S.tab===k?' aria-current="page"':'')+'>'+ICONS[k]+l+'</button>').join('')+'</div>'}

function viewToday(){
  const dow=new Date().getDay();const isWE=dow===0||dow===6;
  const pick=S.pickDay||(isWE?null:String(dow));
  const wk=ymd(mondayOf(new Date()));
  const doneDays=new Set(doneSessions().filter(s=>weekKey(s.date)===wk).map(s=>s.dayKey));
  const todayKey=isWE?null:String(dow);
  let h='<div class="stack">';
  if(!S.settings.name)h+='<form class="panel chf" data-form="hello"><h2>Bienvenue, guerrier.</h2><p class="muted" style="margin:0">Ton prénom, pour que l\'app te parle à toi. Tout reste sur ce téléphone.</p><div class="row" style="flex-wrap:nowrap"><input class="field" id="hello-name" name="name" placeholder="Ton prénom" autocomplete="given-name" style="flex:1;min-width:0" required><button class="btn primary chf" type="submit">Valider</button></div><div class="goalpick" role="radiogroup" aria-label="Ton objectif"><label><input type="radio" name="goal" value="gain" checked> <span>Prendre du muscle</span></label><label><input type="radio" name="goal" value="loss"> <span>Perdre du gras<br><small>+ cardio après chaque séance</small></span></label></div>'+(!S.sessions.length?'<button class="btn small ghost" type="button" data-tab="settings">J\'ai une sauvegarde à importer</button>':'')+'</form>';
  h+='<div><div class="label">'+esc(fmtLong(today()))+'</div><h1 class="hello">'+esc(cry())+(S.settings.name?',<br>'+esc(S.settings.name):'')+'.</h1></div>';
  h+=rankCard(false)+gauges();
  if(S.settings.cardio){let cm=0;doneSessions().filter(s=>weekKey(s.date)===wk).forEach(s=>{const c=s.entries&&s.entries.cardio;const d=doneSets(c)[0];if(d)cm+=Number(d.reps)||0});
    const goal=[1,2,3,4,5].reduce((a,d)=>a+cardioTarget(d),0);
    h+='<div class="stat chf"><span>Cardio cette semaine</span><b>'+cm+' <span class="num" style="font-size:22px;color:var(--muted)">/ '+goal+' min</span></b><div class="gbar" style="margin-top:8px"><i style="width:'+Math.min(100,Math.round(cm/goal*100))+'%"></i></div></div>'}
  const hasW=S.weights.some(w=>weekKey(w.date)===wk);
  if(!hasW)h+='<div class="notice"><div class="row" style="justify-content:space-between"><span>Pesée de la semaine pas encore faite.</span><button class="btn small" data-act="weigh">Me peser</button></div></div>';
  const pl=plateaus();if(pl.length)h+='<div class="notice bad"><b>Plateau détecté</b> sur '+pl.map(esc).join(', ')+' : 2 séances sans progrès. Signal de bascule vers le Bloc 2, on en parle au bilan.</div>';
  h+='<div class="days" role="group" aria-label="Choisir la séance">'+[1,2,3,4,5].map(d=>{const dn=doneDays.has(String(d));return '<button class="day'+(dn?' doneday':'')+(String(d)===todayKey?' today':'')+'" data-pick="'+d+'" aria-pressed="'+(pick===String(d))+'">'+DAYS[d]+'<small>'+(dn?'fait':String(d)===todayKey?'auj.':esc(S.program.days[d]?S.program.days[d].title.split(/[ ,/]/)[0]:''))+'</small></button>'}).join('')+'</div>';
  if(!pick){h+='<div class="panel chf"><h2>Repos</h2><p class="muted" style="margin:0">Le week-end, c\'est récupération complète. Si tu as raté une séance dans la semaine, choisis-la au-dessus.</p></div></div>';return h}
  const day=S.program.days[pick];
  if(!day)return h+'<div class="panel chf"><p class="muted" style="margin:0">Pas de séance prévue ce jour-là.</p></div></div>';
  h+='<div class="panel chf"><div><div class="label">'+(pick===todayKey?'Aujourd\'hui':DAYN[pick])+' · ≈ '+estMinutes(day)+' min</div><h2 class="big2">'+esc(day.title)+'</h2>'+(day.focus?'<div class="muted" style="font-size:14px;margin-top:2px">'+esc(day.focus)+'</div>':'')+'</div>';
  h+='<ul class="exlist">';
  day.blocks.forEach(b=>{b.exercises.forEach((e,i)=>{h+='<li><span class="n">'+(b.kind!=='single'?'<span class="tag">'+kindTxt[b.kind]+' '+String.fromCharCode(65+i)+'</span> ':'')+esc(e.name)+'</span><span class="s">'+b.sets+' × '+esc(repsTxt(e))+'</span></li>'})});
  h+='</ul>';
  if(doneDays.has(pick))h+='<div class="notice good">Séance déjà faite cette semaine.</div>';
  h+='<button class="btn primary block chf cta" data-act="start" data-day="'+pick+'">Entrer dans l\'arène</button></div>';
  return h+'</div>';
}
function viewRanks(){
  const g=glory();const k=rankOf(g.total);
  let h='<div class="stack">'+rankCard(true);
  h+='<div class="panel chf"><h2>Gloire gagnée</h2><ul class="prs"><li><span>'+g.n+' séance'+(g.n>1?'s':'')+' terminée'+(g.n>1?'s':'')+' × '+GLORY.session+'</span><span class="num">'+(g.n*GLORY.session).toLocaleString('fr-FR')+'</span></li><li><span>'+g.recs+' record'+(g.recs>1?'s':'')+' battu'+(g.recs>1?'s':'')+' × '+GLORY.record+'</span><span class="num">'+(g.recs*GLORY.record).toLocaleString('fr-FR')+'</span></li><li><span>'+g.full+' semaine'+(g.full>1?'s':'')+' complète'+(g.full>1?'s':'')+' (5/5) × '+GLORY.week+'</span><span class="num">'+(g.full*GLORY.week).toLocaleString('fr-FR')+'</span></li><li><b>Total</b><b class="num" style="color:var(--gold)">'+g.total.toLocaleString('fr-FR')+'</b></li></ul><p class="muted" style="margin:0;font-size:13px">Un record = mieux que toutes tes séances précédentes sur un exercice (charge, ou reps à charge égale), 4 maximum par séance. Une semaine ratée te coûte ta série de Discipline, jamais ton rang.</p></div>';
  h+='<h2 style="margin-top:6px">Échelle des rangs</h2><div class="ladder">';
  for(let i=RANKS.length-1;i>=0;i--){const r=RANKS[i];const me=k.st.r===i;const passed=k.st.r>i;
    const divs=r.solo?'<div class="dv"><span class="'+(me?'me':'')+'">Unique</span></div>':'<div class="dv">'+DIV.map((d,j)=>'<span class="'+(passed||(me&&j<k.st.d)?'ok':me&&j===k.st.d?'me':'')+'">'+d+'</span>').join('')+'</div>';
    const at=STEPS.find(s=>s.r===i).at;
    h+='<div class="rk chf'+(me?' me':'')+(r.k==='leo'?' leo':'')+(!me&&!passed&&r.k!=='leo'?' lock':'')+'">'+shield(r,54)+'<div style="min-width:0"><h3>'+esc(r.n)+'</h3><p>'+esc(r.m)+(me?' · tu es ici':!passed?' · dès '+at.toLocaleString('fr-FR')+' gloire':'')+'</p>'+divs+'</div></div>'}
  h+='</div><h2 style="margin-top:10px" id="progress">Progrès</h2>';
  return h+viewProgress().replace(/^<div class="stack">/,'');
}

function setRow(ex,entry,r,tagl,isNext){
  if(ex.unit==='min'){const st=entry.sets[r];
    return '<div class="setrow timed cardio'+(st.done?' isdone':'')+(isNext?' next':'')+'"><span class="tagl">'+tagl+'</span>'+
     '<select class="field" id="ctype" data-in="ctype" aria-label="Type de cardio">'+CARDIO_TYPES.map(t=>'<option'+(entry.type===t?' selected':'')+'>'+t+'</option>').join('')+'</select>'+
     '<div class="step"><button data-act="adj" data-ex="cardio" data-r="'+r+'" data-f="reps" data-d="-1" aria-label="Moins de minutes">−</button><div class="mid"><input id="rp-cardio-'+r+'" inputmode="numeric" data-in="reps" data-ex="cardio" data-r="'+r+'" value="'+(st.reps==null?'':esc(st.reps))+'" aria-label="Minutes de cardio"><span class="u">min</span></div><button data-act="adj" data-ex="cardio" data-r="'+r+'" data-f="reps" data-d="1" aria-label="Plus de minutes">+</button></div>'+
     '<button class="play" data-act="chrono" data-ex="cardio" data-r="'+r+'" aria-label="Lancer le chrono">▶</button><button class="chk" data-act="done" data-ex="cardio" data-r="'+r+'" aria-pressed="'+(!!st.done)+'" aria-label="Valider le cardio">✓</button></div>'}
  const st=entry.sets[r];const timed=ex.unit==='s';const unit=timed?'sec':'reps';
  const kgLbl=ex.bodyweight?(timed?'lest':'lest kg'):'kg';
  return '<div class="setrow'+(timed?' timed':'')+(st.done?' isdone':'')+(isNext?' next':'')+'"><span class="tagl">'+tagl+'</span>'+
    '<div class="step"><button data-act="adj" data-ex="'+ex.id+'" data-r="'+r+'" data-f="kg" data-d="-1" aria-label="Moins de poids">−</button><div class="mid"><input id="kg-'+ex.id+'-'+r+'" inputmode="decimal" data-in="kg" data-ex="'+ex.id+'" data-r="'+r+'" value="'+(st.kg===''||st.kg==null?'':esc(fmtNum(st.kg)))+'" placeholder="0" aria-label="Poids série '+(r+1)+'"><span class="u">'+kgLbl+'</span></div><button data-act="adj" data-ex="'+ex.id+'" data-r="'+r+'" data-f="kg" data-d="1" aria-label="Plus de poids">+</button></div>'+
    '<div class="step"><button data-act="adj" data-ex="'+ex.id+'" data-r="'+r+'" data-f="reps" data-d="-1" aria-label="Moins">−</button><div class="mid"><input id="rp-'+ex.id+'-'+r+'" inputmode="numeric" data-in="reps" data-ex="'+ex.id+'" data-r="'+r+'" value="'+(st.reps==null?'':esc(st.reps))+'" placeholder="'+(ex.repMin==null?'max':ex.repMin)+'" aria-label="'+(timed?'Secondes':'Répétitions')+' série '+(r+1)+'"><span class="u">'+unit+'</span></div><button data-act="adj" data-ex="'+ex.id+'" data-r="'+r+'" data-f="reps" data-d="1" aria-label="Plus">+</button></div>'+
    (timed?'<button class="play" data-act="chrono" data-ex="'+ex.id+'" data-r="'+r+'" aria-label="Lancer le chrono">▶</button>':'')+
    '<button class="chk" data-act="done" data-ex="'+ex.id+'" data-r="'+r+'" aria-pressed="'+(!!st.done)+'" aria-label="Valider la série">✓</button></div>';
}
function exHead(ex,block,letter){
  if(ex.unit==='min'){const l=lastFor('cardio',S.active.id);const le=l&&doneSets(l.entry)[0];
    return '<div class="ex"><h3>Cardio</h3><div class="target">'+ex.repMin+' min</div><ul class="cues"><li>Escalier : un rythme où tu peux parler par phrases courtes.</li><li>Ou tapis incliné à 10-12 %, 5 km/h.</li><li>Touche ▶ pour lancer le chrono.</li></ul><div class="exmeta"><span class="last">'+(le?'Dernière fois ('+fmtShort(l.session.date)+') : '+le.reps+' min'+(l.entry.type?' · '+esc(l.entry.type):''):'Première fois')+'</span></div></div>'}
  const l=lastFor(ex.id,S.active.id);let last='Première fois';
  if(l){const ds=doneSets(l.entry);last='Dernière fois ('+fmtShort(l.session.date)+') : '+ds.map(x=>fmtNum(x.kg)+'×'+(x.reps==null?'?':x.reps)).join(' · ')}
  const up=upHint(ex,block,S.active.id);
  const open=S.showCues[ex.id]!==false;
  return '<div class="ex"><h3>'+(letter?'<span class="letter">'+letter+'</span>':'')+esc(ex.name)+'</h3>'+
   '<div class="target">'+block.sets+' × '+esc(repsTxt(ex))+(block.kind==='single'?' · repos '+restTxt(block.rest):'')+'</div>'+
   (open&&ex.cues&&ex.cues.length?'<ul class="cues">'+ex.cues.map(c=>'<li>'+esc(c)+'</li>').join('')+'</ul>':'')+
   '<div class="exmeta"><a class="vid" href="'+esc(videoUrl(ex))+'" target="_blank" rel="noopener">▶ Voir l\'exercice</a><span class="last">'+esc(last)+'</span></div>'+
   (ex.unit==='s'?'<div class="muted" style="font-size:13px">Touche ▶ sur la série pour lancer le chrono.</div>':'')+
   (up?'<div class="hint">↑ Haut de fourchette atteint : monte la charge.</div>':'')+'</div>';
}
function viewSession(){
  const a=S.active;const day=a.plan;const nx=nextSet();
  let total=0,done=0;day.blocks.forEach(b=>b.exercises.forEach(e=>{const en=a.entries[e.id];total+=en.sets.length;done+=doneSets(en).length}));
  const pct=total?Math.round(done/total*100):0;
  let h='<div class="stack"><div class="sessbar"><div><div class="label">'+esc(fmtLong(a.date))+'</div><h2 style="margin-top:4px">'+esc(DAYN[a.dayKey]||'')+' · '+esc(day.title)+'</h2></div><span class="num" style="font-size:22px;color:var(--gold)">'+done+'/'+total+'</span></div><div class="progress" aria-hidden="true"><i style="width:'+pct+'%"></i></div>';
  h+='<div class="notice" style="font-size:14px">Même charge sur toutes les séries. Si tu tombes sous la fourchette, garde la charge et note tes reps : la prochaine fois, prends l\'haltère en dessous dès la 1re série.</div>';
  day.blocks.forEach((b,bi)=>{
    const multi=b.exercises.length>1;
    h+='<section class="blk"><div class="blk-h"><span class="label" style="color:var(--bronze)">'+(b.cardio?'Pour finir':multi?kindTxt[b.kind]+' · '+b.sets+' tours':'Exercice '+(bi+1))+'</span><span class="label">'+(b.cardio?'':'repos '+restTxt(b.rest))+'</span></div><div class="blk-b">';
    b.exercises.forEach((e,i)=>{h+=exHead(e,b,multi?String.fromCharCode(65+i):'')});
    h+='<div class="rounds">';
    const isN=(e,r)=>!!nx&&nx.exId===e.id&&nx.r===r;
    for(let r=0;r<b.sets;r++){
      if(multi){h+='<div class="round"><div class="label">Tour '+(r+1)+'</div>';b.exercises.forEach((e,i)=>{h+=setRow(e,a.entries[e.id],r,String.fromCharCode(65+i),isN(e,r))});h+='</div>'}
      else{h+=setRow(b.exercises[0],a.entries[b.exercises[0].id],r,b.cardio?'C':'S'+(r+1),isN(b.exercises[0],r))}
    }
    h+='</div></div></section>';
  });
  const notes=a.notes||{pain:[],text:''};
  h+='<div class="panel"><div class="label">Gêne pendant la séance ?</div><div class="chips">'+PAIN.map(p=>'<button class="chip" data-act="pain" data-p="'+esc(p)+'" aria-pressed="'+(notes.pain||[]).includes(p)+'">'+esc(p)+'</button>').join('')+'</div><textarea id="note-text" data-in="note" placeholder="Note rapide : quel exercice, quelle sensation…">'+esc(notes.text||'')+'</textarea></div>';
  if(S.confirm==='finish'){const left=total-done;h+='<div class="panel"><p style="margin:0">'+(left>0?left+' série'+(left>1?'s':'')+' non validée'+(left>1?'s':'')+'. Terminer quand même ?':'Terminer et enregistrer la séance ?')+'</p><div class="row"><button class="btn primary" data-act="finish-ok">Terminer</button><button class="btn ghost" data-act="confirm-no">Continuer</button></div></div>'}
  else if(S.confirm==='cancel'){h+='<div class="panel"><p style="margin:0">Abandonner cette séance ? Les séries saisies seront effacées.</p><div class="row"><button class="btn danger" data-act="cancel-ok">Abandonner</button><button class="btn ghost" data-act="confirm-no">Continuer</button></div></div>'}
  else h+='<button class="btn primary block" data-act="finish">Terminer la séance</button><button class="btn ghost block" data-act="cancel">Abandonner la séance</button>';
  return h+'</div>';
}

function viewProgram(){
  const P=S.program;let h='<div class="stack"><div><h2>'+esc(P.name)+'</h2><p class="muted" style="margin:6px 0 0">Touche un exercice pour le modifier : nom, séries, reps, repos, lien vidéo, consignes.</p></div>';
  if(S.confirm==='restart')h+='<div class="notice"><p style="margin:0 0 8px">Repartir en semaine 1 à partir de cette semaine ? Ton programme et ton historique sont conservés.</p><div class="row"><button class="btn small primary" data-act="restart-ok">Recommencer</button><button class="btn small ghost" data-act="confirm-no">Annuler</button></div></div>';
  else h+='<button class="btn small ghost" data-act="restart">Recommencer le bloc en semaine 1</button>';
  [1,2,3,4,5].forEach(d=>{const day=P.days[d];if(!day)return;
    const open=(S.editing&&S.editing.d===String(d))||S.openDays[d];
    h+='<details class="day-acc" data-dacc="'+d+'"'+(open?' open':'')+'><summary><div><div class="label">'+DAYN[d]+' · ≈ '+estMinutes(day)+' min</div><h3 style="margin-top:2px">'+esc(day.title)+'</h3></div><span class="muted">▾</span></summary><div class="acc-b">';
    day.blocks.forEach((b,bi)=>{
      h+='<div class="pblk"><div class="row" style="justify-content:space-between"><span class="label" style="color:var(--bronze)">'+(b.exercises.length>1?kindTxt[b.kind]:'Exercice')+' · '+b.sets+' séries · repos '+restTxt(b.rest)+'</span><button class="btn small ghost" data-act="del-blk" data-d="'+d+'" data-bi="'+bi+'" aria-label="Supprimer ce bloc">Retirer</button></div>';
      b.exercises.forEach((e,ei)=>{
        const ed=S.editing&&S.editing.d===String(d)&&S.editing.bi===bi&&S.editing.ei===ei;
        if(ed)h+=editForm(e,b,d,bi,ei);
        else h+='<div class="pex"><div class="n"><div>'+esc(e.name)+'</div><div class="muted num" style="font-size:14px">'+esc(repsTxt(e))+(e.video?' · <span style="color:var(--good)">vidéo liée</span>':'')+'</div></div><button class="btn small" data-act="edit" data-d="'+d+'" data-bi="'+bi+'" data-ei="'+ei+'">Modifier</button></div>';
      });
      h+='</div>';
    });
    if(S.confirm==='del:'+d)h+='<div class="notice bad"><p style="margin:0 0 8px">Retirer ce bloc du programme ? L\'historique est conservé.</p><div class="row"><button class="btn small danger" data-act="del-ok">Retirer</button><button class="btn small ghost" data-act="confirm-no">Annuler</button></div></div>';
    h+='<button class="btn small" data-act="add-ex" data-d="'+d+'">+ Ajouter un exercice</button></div></details>';
  });
  return h+'</div>';
}
function editForm(e,b,d,bi,ei){
  const id='f-'+d+'-'+bi+'-'+ei;
  return '<form class="form" data-form="ex" data-d="'+d+'" data-bi="'+bi+'" data-ei="'+ei+'">'+
  '<label class="full">Nom<input class="field" id="'+id+'-name" name="name" value="'+esc(e.name)+'" required></label>'+
  '<label>Séries'+(b.exercises.length>1?' (bloc)':'')+'<input class="field num" id="'+id+'-sets" name="sets" inputmode="numeric" value="'+b.sets+'"></label>'+
  '<label>Repos (s)<input class="field num" id="'+id+'-rest" name="rest" inputmode="numeric" value="'+b.rest+'"></label>'+
  '<label>Reps min<input class="field num" id="'+id+'-min" name="repMin" inputmode="numeric" value="'+(e.repMin==null?'':e.repMin)+'" placeholder="vide = échec"></label>'+
  '<label>Reps max<input class="field num" id="'+id+'-max" name="repMax" inputmode="numeric" value="'+(e.repMax==null?'':e.repMax)+'"></label>'+
  '<label>Unité<select class="field" id="'+id+'-unit" name="unit"><option value="reps"'+(e.unit!=='s'?' selected':'')+'>Répétitions</option><option value="s"'+(e.unit==='s'?' selected':'')+'>Secondes (chrono)</option></select></label>'+
  '<label>Poids du corps<select class="field" id="'+id+'-bw" name="bodyweight"><option value="0"'+(!e.bodyweight?' selected':'')+'>Non</option><option value="1"'+(e.bodyweight?' selected':'')+'>Oui (lest)</option></select></label>'+
  '<label>Par côté<select class="field" id="'+id+'-ps" name="perSide"><option value="0"'+(!e.perSide?' selected':'')+'>Non</option><option value="1"'+(e.perSide?' selected':'')+'>Oui</option></select></label>'+
  '<label class="full">Lien vidéo<input class="field" id="'+id+'-video" name="video" type="url" value="'+esc(e.video||'')+'" placeholder="https://… (vide = recherche YouTube)"></label>'+
  '<label class="full">Consignes (une par ligne)<textarea id="'+id+'-cues" name="cues">'+esc((e.cues||[]).join('\n'))+'</textarea></label>'+
  '<div class="full row"><button class="btn primary" type="submit">Enregistrer</button><button class="btn ghost" type="button" data-act="edit-cancel">Annuler</button></div></form>';
}

function niceStep(r){const p=Math.pow(10,Math.floor(Math.log10(r||1)));const n=r/p;return (n<=1?1:n<=2?2:n<=2.5?2.5:n<=5?5:10)*p}
function lineChart(pts,o){
  const W=340,H=180,L=36,R=12,T=12,B=26;
  if(!pts.length)return '';
  let yMin=o.yMin!=null?Math.min(o.yMin,...pts.map(p=>p.y)):Math.min(...pts.map(p=>p.y));
  let yMax=o.yMax!=null?Math.max(o.yMax,...pts.map(p=>p.y)):Math.max(...pts.map(p=>p.y));
  if(yMax-yMin<2){yMax+=1;yMin-=1}
  const step=niceStep((yMax-yMin)/4);yMin=Math.floor(yMin/step)*step;yMax=Math.ceil(yMax/step)*step;
  const xs=pts.map(p=>p.x);let x0=Math.min(...xs),x1=Math.max(...xs);if(x1===x0){x0-=864e5*3;x1+=864e5*3}
  const sx=x=>L+(x-x0)/(x1-x0)*(W-L-R), sy=y=>T+(1-(y-yMin)/(yMax-yMin))*(H-T-B);
  let g='';
  for(let v=yMin;v<=yMax+1e-9;v+=step){g+='<line class="grid" x1="'+L+'" x2="'+(W-R)+'" y1="'+sy(v)+'" y2="'+sy(v)+'"/><text x="'+(L-6)+'" y="'+(sy(v)+4)+'" text-anchor="end">'+fmtNum(v)+'</text>'}
  if(o.band){const a=Math.max(o.band[0],yMin),b=Math.min(o.band[1],yMax);if(b>a)g+='<rect class="band" x="'+L+'" width="'+(W-L-R)+'" y="'+sy(b)+'" height="'+(sy(a)-sy(b))+'"/><text class="bandt" x="'+(W-R-4)+'" y="'+(sy(b)+13)+'" text-anchor="end">objectif</text>'}
  g+='<text x="'+L+'" y="'+(H-6)+'">'+fmtShort(ymd(new Date(x0)))+'</text><text x="'+(W-R)+'" y="'+(H-6)+'" text-anchor="end">'+fmtShort(ymd(new Date(x1)))+'</text>';
  const d=pts.map((p,i)=>(i?'L':'M')+sx(p.x).toFixed(1)+' '+sy(p.y).toFixed(1)).join(' ');
  const area=d+' L'+sx(pts[pts.length-1].x).toFixed(1)+' '+(H-B)+' L'+sx(pts[0].x).toFixed(1)+' '+(H-B)+' Z';
  g+='<path class="ar" d="'+area+'"/><path class="ln" d="'+d+'"/>';
  pts.forEach((p,i)=>{const last=i===pts.length-1;g+='<circle class="'+(last?'end':'pt')+'" cx="'+sx(p.x)+'" cy="'+sy(p.y)+'" r="'+(last?4.5:3)+'"/>'});
  const lp=pts[pts.length-1];g+='<text x="'+Math.min(sx(lp.x),W-R-2)+'" y="'+Math.max(11,sy(lp.y)-9)+'" text-anchor="end" style="fill:var(--gold);font-size:12px;font-weight:600">'+fmtNum(lp.y)+(o.unit||'')+'</text>';
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+esc(o.label||'Graphique')+'">'+g+'</svg>';
}
function bodyKg(){const w=S.weights.slice().sort((a,b)=>a.date<b.date?-1:1).pop();return w?Number(w.kg):S.settings.goalStart}
function score(p,ex){if(ex&&ex.bodyweight)return ex.unit==='s'?p.total:(bodyKg()+p.top)*(1+p.repsAtTop/30);return p.top>0?p.top*(1+p.repsAtTop/30):p.total}
function sparkline(vals){if(vals.length<2)return '<svg class="spark" viewBox="0 0 140 34" aria-hidden="true"><line x1="0" x2="140" y1="17" y2="17" stroke="var(--line)" stroke-dasharray="3 4"/>'+(vals.length?'<circle cx="136" cy="17" r="3"/>':'')+'</svg>';
  let mn=Math.min(...vals),mx=Math.max(...vals);if(mx-mn<1e-9){mn-=1;mx+=1}
  const sx=i=>4+i/(vals.length-1)*132,sy=v=>30-(v-mn)/(mx-mn)*26;
  return '<svg class="spark" viewBox="0 0 140 34" aria-hidden="true"><path d="'+vals.map((v,i)=>(i?'L':'M')+sx(i).toFixed(1)+' '+sy(v).toFixed(1)).join(' ')+'"/><circle cx="'+sx(vals.length-1)+'" cy="'+sy(vals[vals.length-1])+'" r="3"/></svg>'}
function blockWeeks(){const st=mondayOf(parseYmd(S.program.blockStart||today()));const n=S.program.blockWeeks||8;const bw=blockWeek();const total=Math.max(n,bw&&bw.w?bw.w:0);const out=[];for(let i=0;i<total;i++){const d=new Date(st);d.setDate(d.getDate()+7*i);out.push(ymd(d))}return out}
function barChart(vals,labels,curIdx){const W=340,H=150,L=8,R=8,T=18,B=22;const n=vals.length;const mx=Math.max(1,...vals);const bw=(W-L-R)/n;let g='<line class="grid" x1="'+L+'" x2="'+(W-R)+'" y1="'+(H-B)+'" y2="'+(H-B)+'"/>';
  vals.forEach((v,i)=>{const h=(v/mx)*(H-T-B);const x=L+i*bw+bw*0.18,w=bw*0.64;if(v>0){g+='<rect class="bar'+(i===curIdx?' cur':'')+'" x="'+x.toFixed(1)+'" y="'+(H-B-h).toFixed(1)+'" width="'+w.toFixed(1)+'" height="'+Math.max(1,h).toFixed(1)+'" rx="3"/><text x="'+(x+w/2).toFixed(1)+'" y="'+(H-B-h-5).toFixed(1)+'" text-anchor="middle">'+fmtNum(v)+'</text>'}
    g+='<text x="'+(x+w/2).toFixed(1)+'" y="'+(H-6)+'" text-anchor="middle"'+(i===curIdx?' style="fill:var(--gold)"':'')+'>'+labels[i]+'</text>'});
  return '<svg class="chart" viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Tonnage par semaine">'+g+'</svg>'}
function viewOverview(){
  const P=S.program;const ids=P.mainLifts||[];const pl=new Set(plateaus());
  const cards=[];const pcts=[];let firstDate=null;
  ids.forEach(id=>{const f=findEx(id);if(!f)return;const ser=seriesFor(id);const vals=ser.map(x=>score(x.p,f.ex));
    let st='none',pct=null;
    if(ser.length){if(!firstDate||ser[0].s.date<firstDate)firstDate=ser[0].s.date}
    if(ser.length>=2){pct=(vals[vals.length-1]-vals[0])/vals[0]*100;pcts.push(pct);const a=ser[ser.length-2].p,b=ser[ser.length-1].p;st=pl.has(f.ex.name)?'down':better(a,b)?'up':'flat'}
    else if(ser.length===1)st='flat';
    const fmtP=p=>f.ex.bodyweight?(p.top>0?'+'+fmtNum(p.top)+' kg × '+p.repsAtTop:p.repsAtTop+' reps'):p.top>0?fmtNum(p.top)+' kg':p.total+(f.ex.unit==='s'?' s':' reps');
    const vv=ser.length?(ser.length>1?fmtP(ser[0].p)+' → '+fmtP(ser[ser.length-1].p):fmtP(ser[0].p)):'Pas encore fait';
    const short=f.ex.name.replace(/\(.*?\)/g,'').replace(/haltères|conventionnel|prise neutre|à cuisses 45°|assis/gi,'').replace(/\s+/g,' ').trim();
    cards.push('<button class="liftc '+st+'" data-act="lift" data-id="'+esc(id)+'"><span class="nm">'+esc(short)+'</span>'+sparkline(vals)+'<span class="vv">'+esc(vv)+'</span>'+(pct!=null?'<span class="pc" style="color:'+(st==='down'?'var(--bad)':pct>0?'var(--good)':'var(--muted)')+'">'+(pct>0?'+':'')+Math.round(pct)+' %'+(st==='down'?' · plateau':'')+'</span>':'<span class="pc muted">'+(ser.length?'1 séance':'')+'</span>')+'</button>')});
  let h='<div class="panel"><div class="row" style="justify-content:space-between;align-items:flex-end"><div><div class="label">Force globale · '+ids.length+' mouvements principaux</div>';
  if(pcts.length){const g=pcts.reduce((a,b)=>a+b,0)/pcts.length;h+='<div class="big" style="color:'+(g>0?'var(--good)':g<0?'var(--bad)':'var(--fg)')+';margin-top:6px">'+(g>0?'+':'')+fmtNum(Math.round(g*10)/10)+' %</div><div class="muted" style="font-size:13px;margin-top:2px">depuis le '+esc(fmtShort(firstDate))+', charge et reps de la meilleure série</div>'}
  else h+='<div class="muted" style="margin-top:6px">Ton score apparaîtra après deux séances sur un même mouvement principal.</div>';
  h+='</div></div>';
  if(pl.size)h+='<div class="notice bad" style="font-size:14px"><b>Plateau</b> sur '+[...pl].map(esc).join(', ')+' : deux séances d\'affilée sans progrès. Signal de bascule vers le Bloc 2.</div>';
  h+='<div class="ovgrid">'+cards.join('')+'</div><div class="muted" style="font-size:13px">Touche une carte pour voir le détail de l\'exercice.</div></div>';
  const weeks=blockWeeks();const cur=ymd(mondayOf(new Date()));
  h+='<div class="panel"><div class="row" style="justify-content:space-between"><h2>Régularité</h2><span class="muted num">séances sur 5, par semaine du bloc</span></div><div class="weeks">';
  weeks.forEach((w,i)=>{const n=weekCount(w);const fut=w>cur;const cls=fut?'fut':n>=5?'l5':n>=3?'l3':n>=1?'l1':'';h+='<div class="wk '+cls+(w===cur?' cur':'')+'" aria-label="Semaine '+(i+1)+' : '+n+' séances"><b>'+(fut?'–':n)+'</b><span>S'+(i+1)+'</span></div>'});
  h+='</div></div>';
  const tons=weeks.map(w=>{let v=0;doneSessions().forEach(s=>{if(weekKey(s.date)!==w)return;Object.values(s.entries||{}).forEach(en=>doneSets(en).forEach(x=>{v+=(Number(x.kg)||0)*(Number(x.reps)||0)}))});return v/1000});
  h+='<div class="panel"><div class="row" style="justify-content:space-between"><h2>Tonnage</h2><span class="muted num">tonnes soulevées par semaine</span></div>'+barChart(tons,weeks.map((w,i)=>'S'+(i+1)),weeks.indexOf(cur))+'</div>';
  return h;
}
function viewProgress(){
  const G=S.settings;
  let h='<div class="stack">'+viewOverview();
  const W=S.weights.slice().sort((a,b)=>a.date<b.date?-1:1);
  const lastW=W[W.length-1];
  h+='<div class="panel" id="weigh"><div class="row" style="justify-content:space-between"><h2>Poids de corps</h2><span class="muted num">départ '+fmtNum(G.goalStart)+' kg · objectif '+fmtNum(G.goalEnd)+' kg</span></div>';
  if(W.length){
    const ref=W.filter(w=>parseYmd(w.date)<=new Date(parseYmd(lastW.date).getTime()-27*864e5)).pop()||W[0];
    const weeks=Math.max(1,(parseYmd(lastW.date)-parseYmd(ref.date))/(7*864e5));
    const rate=W.length>1?(lastW.kg-ref.kg)/weeks:null;
    const gain=G.goalEnd>=G.goalStart;
    h+='<div class="row" style="gap:18px"><div><div class="label">Dernière pesée</div><div class="num" style="font-size:28px;font-weight:700">'+fmtNum(lastW.kg)+' kg</div></div>'+(rate!=null?'<div><div class="label">Rythme récent</div><div class="num" style="font-size:28px;font-weight:700;color:'+((gain?rate>0:rate<0)?'var(--good)':'var(--bad)')+'">'+(rate>0?'+':'')+fmtNum(Math.round(rate*10)/10)+' kg/sem</div></div>':'')+'</div>';
    if(rate!=null&&!gain){h+='<div class="muted" style="font-size:14px">'+(rate<-1.1?'Trop rapide : ajoute environ 150 kcal par jour, sinon tu perds du muscle.':rate>-0.3?'Ça descend trop lentement : enlève 150 kcal par jour ou ajoute 10 min de cardio, pas les deux.':'Bon rythme de perte. On ne change rien.')+'</div>'}
    if(rate!=null&&gain){h+='<div class="muted" style="font-size:14px">'+(rate>0.5?'Prise rapide : on garde les quantités tant que le tour de taille ne grimpe pas vite.':rate<=0?'Ça ne bouge pas : si ça dure 2 semaines, ajoute environ 200 kcal par jour.':'Bon rythme de prise de masse.')+'</div>'}
    h+=lineChart(W.map(w=>({x:parseYmd(w.date).getTime(),y:Number(w.kg)})),{yMin:Math.min(G.goalStart,G.goalEnd)-1,yMax:Math.max(G.goalStart,G.goalEnd),band:gain?[G.goalEnd-2,G.goalEnd]:[G.goalEnd,G.goalEnd+2],unit:' kg',label:'Courbe du poids de corps'});
  } else h+='<p class="muted" style="margin:0">Aucune pesée pour l\'instant. Une par semaine, le même jour, au réveil à jeun.</p>';
  h+='<form class="row" data-form="weight" style="flex-wrap:nowrap"><input class="field num" id="w-kg" name="kg" inputmode="decimal" placeholder="Poids en kg" style="flex:1;min-width:0" required><button class="btn primary" type="submit" style="font-size:15px">Enregistrer</button></form></div>';
  const opts=[];[1,2,3,4,5].forEach(d=>{const day=S.program.days[d];if(!day)return;day.blocks.forEach(b=>b.exercises.forEach(e=>opts.push({d,e})))});
  if(!S.progEx||!findEx(S.progEx))S.progEx=(S.program.mainLifts&&S.program.mainLifts[0])||(opts[0]&&opts[0].e.id);
  const f=findEx(S.progEx);
  h+='<div class="panel" id="detail"><h2>Détail par exercice</h2><select class="field" id="prog-ex" data-in="progex" aria-label="Choisir un exercice">';
  [1,2,3,4,5].forEach(d=>{if(!S.program.days[d])return;h+='<optgroup label="'+DAYN[d]+' · '+esc(S.program.days[d].title)+'">';opts.filter(o=>o.d===d).forEach(o=>{h+='<option value="'+esc(o.e.id)+'"'+(o.e.id===S.progEx?' selected':'')+'>'+esc(o.e.name)+'</option>'});h+='</optgroup>'});
  h+='</select>';
  const ser=seriesFor(S.progEx);
  if(!ser.length)h+='<p class="muted" style="margin:0">Pas encore de séance enregistrée sur cet exercice.</p>';
  else{
    const useKg=ser.some(x=>x.p.top>0);
    const pts=ser.map(x=>({x:parseYmd(x.s.date).getTime(),y:useKg?x.p.top:x.p.total}));
    let best=ser[0];ser.forEach(x=>{if(better(best.p,x.p))best=x});
    h+='<div class="label">'+(useKg?'Charge de la meilleure série (kg)':(f&&f.ex.unit==='s'?'Total secondes':'Total répétitions'))+'</div>'+lineChart(pts,{unit:useKg?' kg':'',label:'Progression'});
    h+='<div class="row" style="justify-content:space-between"><span class="label">Record</span><span class="num" style="font-size:20px;color:var(--gold);font-weight:700">'+(useKg?fmtNum(best.p.top)+' kg × '+best.p.repsAtTop:best.p.total+(f&&f.ex.unit==='s'?' s':' reps'))+' <span class="muted" style="font-size:14px;font-weight:500">('+fmtShort(best.s.date)+')</span></span></div>';
  }
  h+='</div>';
  const recs=[];opts.forEach(o=>{const s=seriesFor(o.e.id);if(!s.length)return;let b=s[0];s.forEach(x=>{if(better(b.p,x.p))b=x});recs.push({d:o.d,e:o.e,b})});
  if(recs.length){S.openRec=S.openRec||{};
    h+='<div class="panel"><div class="row" style="justify-content:space-between"><h2>Records</h2><span class="muted">'+recs.length+' exercices · touche un jour</span></div>';
    [1,2,3,4,5].forEach(d=>{const R=recs.filter(r=>r.d===d);if(!R.length)return;
      h+='<details class="recday" data-racc="'+d+'"'+(S.openRec[d]?' open':'')+'><summary><span><b>'+DAYN[d]+'</b> · '+esc(S.program.days[d].title)+'</span><span class="muted">'+R.length+' ▾</span></summary><ul class="prs">'+R.map(r=>'<li><span>'+esc(r.e.name)+'</span><span class="num" style="color:var(--gold);white-space:nowrap">'+(r.b.p.top>0?fmtNum(r.b.p.top)+' kg × '+r.b.p.repsAtTop:r.b.p.total+(r.e.unit==='s'?' s':' reps'))+'</span></li>').join('')+'</ul></details>'});
    h+='</div>'}
  return h+'</div>';
}

function viewHistory(){
  const limit=new Date();limit.setDate(limit.getDate()-S.histDays);const lim=ymd(limit);
  const all=sortAsc(doneSessions()).reverse();const list=all.filter(s=>s.date>=lim);
  let h='<div class="stack"><div><h2>Historique</h2><p class="muted" style="margin:6px 0 0">'+all.length+' séance'+(all.length>1?'s':'')+' enregistrée'+(all.length>1?'s':'')+' dans ce bloc. Affichage des '+S.histDays+' derniers jours.</p></div>';
  if(!all.length)h+='<div class="empty"><p>Aucune séance terminée pour l\'instant. Ta première apparaîtra ici.</p></div>';
  list.forEach(s=>{
    const open=!!S.openHist[s.id];let vol=0;const plan=s.plan||{blocks:[]};
    Object.values(s.entries||{}).forEach(en=>doneSets(en).forEach(x=>{vol+=(Number(x.kg)||0)*(Number(x.reps)||0)}));
    const dur=s.finishedAt&&s.startedAt?Math.round((s.finishedAt-s.startedAt)/60000):null;
    const pain=(s.notes&&s.notes.pain)||[];
    h+='<div class="hitem"><button data-act="hist" data-id="'+esc(s.id)+'" aria-expanded="'+open+'"><div><div class="label">'+esc(fmtLong(s.date))+'</div><h3 style="margin-top:2px">'+esc(s.plan?s.plan.title:'Séance')+'</h3></div><div style="text-align:right" class="num"><div style="color:var(--gold);font-size:17px">'+(dur!=null?dur+' min':'')+'</div><div class="muted" style="font-size:13px">'+Math.round(vol).toLocaleString('fr-FR')+' kg soulevés</div></div></button>';
    if(open){h+='<div class="hdet">';
      if(pain.length||(s.notes&&s.notes.text))h+='<div class="notice bad" style="font-size:14px">'+(pain.length?'<b>Gêne : '+pain.map(esc).join(', ')+'</b>':'')+(s.notes&&s.notes.text?'<div>'+esc(s.notes.text)+'</div>':'')+'</div>';
      plan.blocks.forEach(b=>b.exercises.forEach(e=>{const en=s.entries&&s.entries[e.id];const ds=doneSets(en);if(e.unit==='min'){h+='<div class="e"><span>Cardio'+(en&&en.type?' · '+esc(en.type):'')+'</span><span>'+(ds.length?ds[0].reps+' min':'non fait')+'</span></div>';return}h+='<div class="e"><span>'+esc(e.name)+'</span><span>'+(ds.length?ds.map(x=>fmtNum(x.kg)+'×'+(x.reps==null?'?':x.reps)).join(' · '):'non fait')+'</span></div>'}));
      if(S.confirm==='hdel:'+s.id)h+='<div class="row"><span>Supprimer définitivement cette séance ?</span><button class="btn small danger" data-act="hdel-ok" data-id="'+esc(s.id)+'">Supprimer</button><button class="btn small ghost" data-act="confirm-no">Annuler</button></div>';
      else h+='<div><button class="btn small danger" data-act="hdel" data-id="'+esc(s.id)+'">Supprimer la séance</button></div>';
      h+='</div>'}
    h+='</div>';
  });
  if(all.length>list.length)h+='<button class="btn block" data-act="more">Voir 4 semaines de plus</button>';
  return h+'</div>';
}

function viewSettings(){
  const G=S.settings;
  let h='<div class="stack"><h2>Réglages</h2>';
  h+='<form class="panel form" data-form="settings">'+
   '<label class="full">Ton prénom<input class="field" id="set-name" name="name" value="'+esc(G.name)+'" placeholder="Affiché sur l\'accueil" autocomplete="given-name"></label>'+
   '<label>Poids de départ (kg)<input class="field num" id="set-gs" name="goalStart" inputmode="decimal" value="'+esc(fmtNum(G.goalStart))+'"></label>'+
   '<label>Objectif (kg)<input class="field num" id="set-ge" name="goalEnd" inputmode="decimal" value="'+esc(fmtNum(G.goalEnd))+'"></label>'+
   '<label class="full">Pas des boutons + / − pour la charge<select class="field" id="set-step" name="kgStep">'+[0.5,1,1.25,2,2.5,5].map(v=>'<option value="'+v+'"'+(Number(G.kgStep)===v?' selected':'')+'>'+fmtNum(v)+' kg</option>').join('')+'</select></label>'+
   '<label class="full">Cardio après chaque séance<select class="field" id="set-cardio" name="cardio"><option value="0"'+(!G.cardio?' selected':'')+'>Non (prise de muscle)</option><option value="1"'+(G.cardio?' selected':'')+'>Oui : 20 min, 10 min le mercredi (perte de gras)</option></select></label>'+
   '<div class="full"><button class="btn primary" type="submit">Enregistrer</button></div></form>';
  const n=S.sessions.filter(s=>s.status==='done').length;
  h+='<div class="panel"><h2>Sauvegarde</h2><p class="muted" style="margin:0">Tes données sont stockées sur ce téléphone, rien n\'est envoyé sur Internet. '+n+' séance'+(n>1?'s':'')+' et '+S.weights.length+' pesée'+(S.weights.length>1?'s':'')+' enregistrées. Fais une sauvegarde de temps en temps et range-la dans Fichiers ou iCloud Drive : si tu perds ou changes de téléphone, c\'est elle qui te sauve.</p>'+
   '<button class="btn primary block" data-act="export">Exporter ma sauvegarde</button>'+
   '<label class="btn block" for="imp-file" style="cursor:pointer">Importer une sauvegarde</label><input type="file" id="imp-file" accept="application/json,.json" hidden data-in="import">';
  if(S.pendingImport){const p=S.pendingImport;h+='<div class="notice bad"><p style="margin:0 0 8px">Remplacer toutes les données de ce téléphone par cette sauvegarde ('+p.sessions.length+' séances, '+p.weights.length+' pesées) ?</p><div class="row"><button class="btn small danger" data-act="import-ok">Remplacer</button><button class="btn small ghost" data-act="import-no">Annuler</button></div></div>'}
  h+='</div>';
  h+='<div class="panel"><h2>Comment ça marche</h2><ul class="cues" style="color:var(--fg)"><li>Le repos se lance tout seul en grand quand tu valides la dernière série d\'un tour.</li><li>Sur un exercice en secondes (gainage), touche ▶ pour lancer le chrono.</li><li>Un bip sonne à la fin. Sur iPhone, pas de bip en mode silencieux : le grand écran vert « GO » est là pour ça.</li><li>L\'écran reste allumé pendant la séance.</li></ul><div class="muted" style="font-size:13px">Version '+APP_VERSION+'</div></div>';
  return h+'</div>';
}

/* ---------- son et vibration ---------- */
let audioCtx=null;
function unlockAudio(){try{if(!audioCtx){const A=window.AudioContext||window.webkitAudioContext;if(A)audioCtx=new A()}if(audioCtx&&audioCtx.state!=='running')audioCtx.resume()}catch(e){}}
function tone(freq,at,dur,vol){const o=audioCtx.createOscillator(),g=audioCtx.createGain();o.frequency.value=freq;g.gain.setValueAtTime(vol,audioCtx.currentTime+at);g.gain.exponentialRampToValueAtTime(0.001,audioCtx.currentTime+at+dur);o.connect(g);g.connect(audioCtx.destination);o.start(audioCtx.currentTime+at);o.stop(audioCtx.currentTime+at+dur+0.02)}
function beep(kind){
  try{if(audioCtx){
    if(kind==='tick')tone(660,0,0.12,0.15);
    else if(kind==='go')tone(1175,0,0.35,0.25);
    else{tone(880,0,0.2,0.25);tone(880,0.28,0.2,0.25);tone(1175,0.56,0.35,0.25)}
  }}catch(e){}
  try{navigator.vibrate&&navigator.vibrate(kind==='tick'?60:kind==='go'?250:[250,120,250,120,400])}catch(e){}
}

/* ---------- repos ---------- */
function startTimer(sec){S.timer={end:Date.now()+sec*1000,total:sec,rang:false,min:false,ticks:[],next:nextTxt()};persist();drawAll()}
const RING_C=2*Math.PI*46;
function timerLeft(){return S.timer?(S.timer.end-Date.now())/1000:0}

/* ---------- chrono de gainage ---------- */
function startChrono(exId,r){
  const ex=findExIn(exId);if(!ex)return;const st=S.active.entries[exId].sets[r];
  const isMin=ex.unit==='min';const target=isMin?Math.max(1,Number(st.reps)||ex.repMin||20)*60:Math.max(5,Number(st.reps)||ex.repMin||30);
  const b=blockOf(exId);const letter=b&&b.exercises.length>1?String.fromCharCode(65+b.exercises.findIndex(e=>e.id===exId))+' · ':'';
  S.timer=null;
  S.chrono={exId,r,target,perSide:!!ex.perSide,side:1,phase:'count',phaseStart:Date.now(),phaseEnd:Date.now()+3000,held:[],lastTick:null,name:ex.name,isMin,where:(b&&b.exercises.length>1?'Tour ':'Série ')+(r+1)+' · '+letter};
  drawAll();
}
function finishChrono(dropped){
  const c=S.chrono;if(!c||c.phase==='done')return;const now=Date.now();
  if(dropped){c.held.push(c.phase==='hold'?Math.max(0,Math.floor((now-c.phaseStart)/1000)):0)}
  const result=c.held.length?Math.min(...c.held):c.target;
  const st=S.active.entries[c.exId].sets[c.r];st.reps=c.isMin?Math.max(1,Math.round(result/60)):result;st.done=true;saveActive(true);
  c.result=result;c.dropped=!!dropped;c.phase='done';c.phaseEnd=now+1800;beep(dropped?'tick':'end');
  render();
}
function tickChrono(){
  const c=S.chrono;if(!c)return;const now=Date.now();
  if(c.phase==='count'){const s=Math.ceil((c.phaseEnd-now)/1000);if(now>=c.phaseEnd){c.phase='hold';c.phaseStart=now;c.phaseEnd=now+c.target*1000;c.lastTick=null;beep('go')}else if(s!==c.lastTick){c.lastTick=s;beep('tick')}}
  else if(c.phase==='hold'){const s=Math.ceil((c.phaseEnd-now)/1000);
    if(now>=c.phaseEnd){c.held.push(c.target);if(c.perSide&&c.side===1){c.side=2;c.phase='switch';c.phaseStart=now;c.phaseEnd=now+5000;c.lastTick=null;beep('end')}else finishChrono(false)}
    else if(s<=3&&s!==c.lastTick){c.lastTick=s;beep('tick')}}
  else if(c.phase==='switch'){if(now>=c.phaseEnd){c.phase='hold';c.phaseStart=now;c.phaseEnd=now+c.target*1000;c.lastTick=null;beep('go')}}
  else if(c.phase==='done'&&now>=c.phaseEnd){S.chrono=null;afterSetDone(c.exId,c.r)}
}

/* ---------- grand écran (repos + chrono) ---------- */
function ovModel(){
  const now=Date.now();
  if(S.chrono){const c=S.chrono;const side=c.perSide?(' · côté '+c.side+' sur 2'):'';
    if(c.phase==='count'){const s=Math.ceil((c.phaseEnd-now)/1000);return {key:'c-count',label:'Prépare-toi',what:c.name,sub:c.isMin?'cible '+Math.round(c.target/60)+' min':c.where+'cible '+c.target+' s'+(c.perSide?' par côté':''),val:String(Math.max(1,s)),unit:'',frac:1,btns:'<button class="btn wide ghost" data-act="ch-cancel">Annuler</button>'}}
    if(c.phase==='hold'&&c.isMin){const left=(c.phaseEnd-now)/1000;return {key:'c-hold',label:'Cardio',what:c.name,sub:'cible '+Math.round(c.target/60)+' min',val:mmss(left),unit:'',frac:left/c.target,btns:'<button class="btn primary wide" data-act="ch-drop">J\'arrête là</button><button class="btn wide ghost" data-act="ch-cancel">Annuler sans enregistrer</button>'}}
    if(c.phase==='hold'){const left=(c.phaseEnd-now)/1000;return {key:'c-hold',label:'Tiens',what:c.name,sub:c.where+'cible '+c.target+' s'+side,val:left>=60?mmss(left):String(Math.max(0,Math.ceil(left))),unit:'secondes',frac:left/c.target,btns:'<button class="btn primary wide" data-act="ch-drop">J\'ai lâché</button><button class="btn wide ghost" data-act="ch-cancel">Annuler sans enregistrer</button>'}}
    if(c.phase==='switch'){const left=(c.phaseEnd-now)/1000;return {key:'c-switch',label:'Change de côté',what:c.name,sub:'Côté 2 dans un instant',val:String(Math.max(1,Math.ceil(left))),unit:'',frac:left/5,btns:'<button class="btn primary wide" data-act="ch-now">Prêt, on y va</button>'}}
    if(c.isMin){const mn=Math.max(1,Math.round(c.result/60));return {key:'c-done',go:true,label:c.dropped?'Enregistré':'Terminé !',what:c.name,sub:mn+' min enregistrées',val:c.dropped?mn+' min':'✓',unit:'',frac:1,btns:''}}
    return {key:'c-done',go:true,label:c.dropped?'Enregistré':'Tenu !',what:c.name,sub:c.result+' s enregistrées',val:c.dropped?c.result+' s':'✓',unit:'',frac:1,btns:''};
  }
  if(S.timer&&!S.timer.min){const left=timerLeft();
    if(left<=0)return {key:'r-go',go:true,label:'Série suivante',what:S.timer.next,sub:'',val:'GO',unit:'',frac:1,btns:'<button class="btn primary wide" data-act="t-skip">C\'est parti</button>'};
    return {key:'r-run',label:'Repos',what:'Ensuite : '+S.timer.next,sub:'',val:mmss(left),unit:'',frac:left/S.timer.total,btns:'<button class="btn" data-act="t-sub">−15 s</button><button class="btn" data-act="t-add">+15 s</button><button class="btn primary" data-act="t-skip">Passer</button>',min:true};
  }
  return null;
}
let ovKey=null;
function drawOverlay(){
  const m=ovModel();
  if(!m){if(!$ov.hidden){$ov.hidden=true;$ov.innerHTML='';ovKey=null}return}
  if(m.key!==ovKey){ovKey=m.key;
    $ov.innerHTML='<div class="ov-top"><div class="label" id="ov-lbl"></div><div class="what" id="ov-what"></div><div class="sub" id="ov-sub"></div></div>'+
     '<div class="ring"><svg viewBox="0 0 100 100" aria-hidden="true"><circle class="trk" cx="50" cy="50" r="46"/><circle class="arc" id="ov-arc" cx="50" cy="50" r="46" stroke-dasharray="'+RING_C.toFixed(2)+'"/></svg><div class="val"><b id="ov-val"></b><span id="ov-unit"></span></div></div>'+
     '<div style="width:100%;display:flex;flex-direction:column;align-items:center"><div class="ov-btns">'+m.btns+'</div>'+(m.min?'<button class="ov-min" data-act="t-min">Réduire ▾</button>':'')+'</div>';
    $ov.hidden=false;}
  $ov.className='overlay'+(m.go?' go':'');
  const set=(id,v)=>{const el=document.getElementById(id);if(el&&el.textContent!==v)el.textContent=v};
  set('ov-lbl',m.label);set('ov-what',m.what);set('ov-sub',m.sub);set('ov-val',m.val);set('ov-unit',m.unit);
  const arc=document.getElementById('ov-arc');if(arc)arc.style.strokeDashoffset=(RING_C*(1-Math.max(0,Math.min(1,m.frac)))).toFixed(2);
}
function drawMini(){
  if(!S.timer||!S.timer.min||!S.active||S.chrono){$timer.hidden=true;return}
  const left=timerLeft();const pct=Math.max(0,Math.min(100,(1-left/S.timer.total)*100));
  $timer.hidden=false;
  $timer.innerHTML='<div class="in"><button class="t'+(left<=0?' over':'')+'" data-act="t-max" aria-label="Agrandir le chrono">'+(left<=0?'GO':mmss(left))+'</button><div class="grow"><span class="label">'+(left<=0?'Série suivante':'Repos · touche pour agrandir')+'</span><div class="progress"><i style="width:'+pct+'%"></i></div></div><button class="btn small" data-act="t-add">+15 s</button><button class="btn small ghost" data-act="t-skip">Passer</button></div>';
}
function tickTimer(){
  if(!S.timer)return;if(!S.active){S.timer=null;persist();return}
  const left=timerLeft();const s=Math.ceil(left);
  if(left>0&&s<=3&&!S.timer.ticks.includes(s)){S.timer.ticks.push(s);beep('tick')}
  if(left<=0&&!S.timer.rang){S.timer.rang=true;S.timer.min=false;beep('end')}
  if(left<-8){S.timer=null;persist()}
}
function drawAll(){drawOverlay();drawMini()}
setInterval(()=>{if(S.chrono)tickChrono();if(S.timer)tickTimer();if(S.chrono||S.timer||!$ov.hidden||!$timer.hidden)drawAll()},200);

/* ---------- écran toujours allumé ---------- */
let wake=null;
async function keepAwake(on){try{if(on&&!wake&&navigator.wakeLock){wake=await navigator.wakeLock.request('screen');wake.addEventListener('release',()=>{wake=null})}else if(!on&&wake){await wake.release();wake=null}}catch(e){wake=null}}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'){if(S.active)keepAwake(true);drawAll()}});

/* ---------- actions ---------- */
function startSession(dk){
  const day=clone(S.program.days[dk]);const entries={};
  day.blocks.forEach(b=>b.exercises.forEach(e=>{const l=lastFor(e.id,null);const prev=l?l.entry.sets:[];const sets=[];
    for(let r=0;r<b.sets;r++){const p=prev[r]||prev[prev.length-1];sets.push({kg:p&&p.kg!=null&&p.kg!==''?Number(p.kg):(e.bodyweight?0:''),reps:p&&p.reps!=null?Number(p.reps):(e.repMin!=null?e.repMin:null),done:false})}
    entries[e.id]={name:e.name,unit:e.unit||'reps',sets}}));
  if(S.settings.cardio){const m=cardioTarget(dk);const l=lastFor('cardio',null);
    day.blocks.push({kind:'single',sets:1,rest:0,cardio:true,exercises:[{id:'cardio',name:'Cardio',repMin:m,repMax:m,unit:'min',cues:[]}]});
    entries.cardio={name:'Cardio',unit:'min',type:(l&&l.entry.type)||CARDIO_TYPES[0],sets:[{kg:'',reps:m,done:false}]}}
  const id=today()+'-'+Math.random().toString(36).slice(2,8);
  S.lastDone=null;S.active={id,date:today(),dayKey:String(dk),status:'active',startedAt:Date.now(),finishedAt:null,plan:day,entries,notes:{pain:[],text:''}};
  S.confirm=null;S.tab='today';saveActive(true);keepAwake(true);render();window.scrollTo(0,0);
}
function blockOf(exId){for(const b of S.active.plan.blocks){if(b.exercises.some(e=>e.id===exId))return b}return null}
function findExIn(exId){if(!S.active)return null;for(const b of S.active.plan.blocks)for(const e of b.exercises)if(e.id===exId)return e;return null}
function setVal(exId,r,f,v){S.active.entries[exId].sets[r][f]=v;saveActive()}
function afterSetDone(exId,r){
  S.lastDone={exId,r};
  const b=blockOf(exId);
  if(b&&b.exercises.every(x=>S.active.entries[x.id].sets[r].done)&&nextSet())startTimer(b.rest);
  S.scrollNext=true;render();drawAll();
}
function exportData(){
  const data={app:'agoge',version:1,exportedAt:new Date().toISOString(),program:S.program,sessions:S.sessions,weights:S.weights,settings:S.settings};
  const name='agoge-sauvegarde-'+today()+'.json';
  const blob=new Blob([JSON.stringify(data)],{type:'application/json'});
  try{const file=new File([blob],name,{type:'application/json'});
    if(navigator.canShare&&navigator.canShare({files:[file]})){navigator.share({files:[file],title:'Sauvegarde Agôgè'}).catch(()=>{});return}}catch(e){}
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000);
}
function readImport(file){
  const fr=new FileReader();
  fr.onload=()=>{let d=null;try{d=JSON.parse(fr.result)}catch(e){}
    if(!d||!d.program||!d.program.days||!Array.isArray(d.sessions)){toast('Fichier non reconnu : ce n\'est pas une sauvegarde Agôgè.');return}
    S.pendingImport={program:d.program,sessions:d.sessions.filter(s=>s&&s.id&&s.date),weights:Array.isArray(d.weights)?d.weights.filter(w=>w&&w.date&&w.kg!=null):[],settings:d.settings||null};render()};
  fr.readAsText(file);
}

document.addEventListener('click',e=>{
  const t=e.target.closest('[data-tab],[data-act],[data-pick]');if(!t)return;
  unlockAudio();
  if(t.dataset.tab){S.tab=t.dataset.tab;S.confirm=null;try{localStorage.setItem('agoge.tab',S.tab)}catch(_){}render();window.scrollTo(0,0);return}
  if(t.dataset.pick){S.pickDay=t.dataset.pick;render();return}
  const a=t.dataset.act;
  if(a==='start'){startSession(t.dataset.day);return}
  if(a==='adj'){const ex=t.dataset.ex,r=+t.dataset.r,f=t.dataset.f,d=+t.dataset.d;const st=S.active.entries[ex].sets[r];
    if(f==='kg'){const step=Number(S.settings.kgStep)||1;const cur=Number(st.kg)||0;setVal(ex,r,'kg',Math.max(0,Math.round((cur+d*step)*100)/100))}
    else{const fe=findExIn(ex);const stepR=fe&&fe.unit==='s'?5:fe&&fe.unit==='min'?5:1;setVal(ex,r,'reps',Math.max(0,(Number(st.reps)||0)+d*stepR))}
    render();return}
  if(a==='done'){const ex=t.dataset.ex,r=+t.dataset.r;const st=S.active.entries[ex].sets[r];st.done=!st.done;
    if(st.done&&st.reps==null){const fe=findExIn(ex);if(fe&&fe.repMin!=null)st.reps=fe.repMin}
    saveActive(true);
    if(st.done)afterSetDone(ex,r);else render();
    return}
  if(a==='chrono'){startChrono(t.dataset.ex,+t.dataset.r);return}
  if(a==='ch-drop'){finishChrono(true);return}
  if(a==='ch-cancel'){S.chrono=null;drawAll();return}
  if(a==='ch-now'){const c=S.chrono;if(c&&c.phase==='switch'){c.phaseEnd=Date.now()}tickChrono();drawAll();return}
  if(a==='pain'){const n=S.active.notes||(S.active.notes={pain:[],text:''});const p=t.dataset.p;n.pain=n.pain||[];n.pain=n.pain.includes(p)?n.pain.filter(x=>x!==p):n.pain.concat(p);saveActive(true);render();return}
  if(a==='finish'){S.confirm='finish';render();return}
  if(a==='cancel'){S.confirm='cancel';render();return}
  if(a==='confirm-no'){S.confirm=null;render();return}
  if(a==='finish-ok'){const before=rankOf(glory().total).label;const s=S.active;s.status='done';s.finishedAt=Date.now();clearTimeout(saveT);const id=s.id;
    S.sessions=S.sessions.filter(x=>x.id!==id).concat([s]);S.active=null;S.timer=null;S.chrono=null;S.confirm=null;keepAwake(false);
    const after=rankOf(glory().total).label;
    if(persist())toast(after!==before?'Nouveau rang : '+after+'. Avec ton bouclier, ou dessus.':'Séance enregistrée. Bien joué'+(S.settings.name?', '+S.settings.name:'')+'.');
    drawAll();S.tab='history';S.openHist[id]=true;render();window.scrollTo(0,0);return}
  if(a==='cancel-ok'){clearTimeout(saveT);S.active=null;S.timer=null;S.chrono=null;S.confirm=null;persist();drawAll();keepAwake(false);render();return}
  if(a==='t-add'){if(S.timer){S.timer.end=Math.max(S.timer.end,Date.now())+15000;S.timer.total+=15;S.timer.rang=false;S.timer.ticks=[];persist();drawAll()}return}
  if(a==='t-sub'){if(S.timer){S.timer.end-=15000;persist();drawAll()}return}
  if(a==='t-skip'){S.timer=null;persist();drawAll();return}
  if(a==='t-min'){if(S.timer){S.timer.min=true;persist();drawAll()}return}
  if(a==='t-max'){if(S.timer){S.timer.min=false;persist();drawAll()}return}
  if(a==='hist'){S.openHist[t.dataset.id]=!S.openHist[t.dataset.id];S.confirm=null;render();return}
  if(a==='hdel'){S.confirm='hdel:'+t.dataset.id;render();return}
  if(a==='hdel-ok'){S.sessions=S.sessions.filter(s=>s.id!==t.dataset.id);S.confirm=null;persist();toast('Séance supprimée.');render();return}
  if(a==='lift'){S.progEx=t.dataset.id;try{localStorage.setItem('agoge.progEx',S.progEx)}catch(_){}render();const el=document.getElementById('detail');if(el)el.scrollIntoView({behavior:'smooth',block:'start'});return}
  if(a==='weigh'||a==='force'){S.tab='ranks';try{localStorage.setItem('agoge.tab',S.tab)}catch(_){}render();const el=document.getElementById(a==='weigh'?'weigh':'progress');if(el)el.scrollIntoView({block:'start'});if(a==='weigh'){const i=document.getElementById('w-kg');if(i)i.focus({preventScroll:true})}return}
  if(a==='more'){S.histDays+=28;render();return}
  if(a==='restart'){S.confirm='restart';render();return}
  if(a==='restart-ok'){const P=clone(S.program);P.blockStart=ymd(mondayOf(new Date()));S.confirm=null;saveProgram(P);return}
  if(a==='edit'){S.editing={d:t.dataset.d,bi:+t.dataset.bi,ei:+t.dataset.ei};S.confirm=null;render();return}
  if(a==='edit-cancel'){S.editing=null;render();return}
  if(a==='add-ex'){const d=t.dataset.d;const P=clone(S.program);const id='ex-'+Math.random().toString(36).slice(2,8);
    P.days[d].blocks.push({kind:'single',sets:3,rest:90,exercises:[{id,name:'Nouvel exercice',repMin:10,repMax:12,unit:'reps',video:'',cues:[]}]});
    S.editing={d,bi:P.days[d].blocks.length-1,ei:0};saveProgram(P);return}
  if(a==='del-blk'){S.confirm='del:'+t.dataset.d;S.pendingDel={d:t.dataset.d,bi:+t.dataset.bi};S.editing=null;render();return}
  if(a==='del-ok'){const {d,bi}=S.pendingDel;const P=clone(S.program);P.days[d].blocks.splice(bi,1);S.confirm=null;saveProgram(P);return}
  if(a==='export'){exportData();return}
  if(a==='import-no'){S.pendingImport=null;render();return}
  if(a==='import-ok'){const p=S.pendingImport;S.pendingImport=null;S.program=p.program;S.sessions=p.sessions;S.weights=p.weights;
    if(p.settings)S.settings=Object.assign({},DEFAULT_SETTINGS,p.settings);S.active=null;S.timer=null;S.chrono=null;
    if(persist())toast('Sauvegarde importée : '+p.sessions.length+' séances.');S.tab='today';render();window.scrollTo(0,0);return}
});

document.addEventListener('change',e=>{
  const t=e.target;if(!t.dataset||!t.dataset.in)return;
  if(t.dataset.in==='kg'||t.dataset.in==='reps'){const v=parseNum(t.value);setVal(t.dataset.ex,+t.dataset.r,t.dataset.in,t.dataset.in==='kg'?(v==null?'':Math.max(0,v)):(v==null?null:Math.max(0,Math.round(v))));render();return}
  if(t.dataset.in==='ctype'){if(S.active&&S.active.entries.cardio){S.active.entries.cardio.type=t.value;saveActive(true)}return}
  if(t.dataset.in==='note'){S.active.notes=S.active.notes||{pain:[],text:''};S.active.notes.text=t.value.slice(0,1000);saveActive(true);return}
  if(t.dataset.in==='progex'){S.progEx=t.value;try{localStorage.setItem('agoge.progEx',S.progEx)}catch(_){}render();return}
  if(t.dataset.in==='import'){if(t.files&&t.files[0])readImport(t.files[0]);t.value='';return}
});
document.addEventListener('submit',e=>{
  const f=e.target;if(!f.dataset||!f.dataset.form)return;e.preventDefault();
  const fd=new FormData(f);
  if(f.dataset.form==='weight'){const kg=parseNum(fd.get('kg'));if(kg==null||kg<30||kg>200){toast('Entre un poids valide en kg.');return}
    const d=today();S.weights=S.weights.filter(w=>w.date!==d).concat([{date:d,kg:Math.round(kg*10)/10}]);if(persist())toast('Pesée enregistrée : '+fmtNum(kg)+' kg.');render();return}
  if(f.dataset.form==='hello'){const n=String(fd.get('name')||'').trim().slice(0,40);if(!n)return;const loss=fd.get('goal')==='loss';
    S.settings=Object.assign({},S.settings,{name:n,cardio:loss},loss?{goalStart:90,goalEnd:80}:{});persist();render();if(loss)toast('Cardio ajouté. Règle ton poids de départ et ton objectif dans les réglages.');return}
  if(f.dataset.form==='settings'){const G=Object.assign({},S.settings);G.name=String(fd.get('name')||'').trim().slice(0,40);
    const gs=parseNum(fd.get('goalStart')),ge=parseNum(fd.get('goalEnd')),st=parseNum(fd.get('kgStep'));
    if(gs!=null&&gs>=30&&gs<=200)G.goalStart=gs;if(ge!=null&&ge>=30&&ge<=200)G.goalEnd=ge;if(st)G.kgStep=st;
    G.cardio=fd.get('cardio')==='1';S.settings=G;if(persist())toast('Réglages enregistrés.');render();return}
  if(f.dataset.form==='ex'){const d=f.dataset.d,bi=+f.dataset.bi,ei=+f.dataset.ei;const P=clone(S.program);const b=P.days[d].blocks[bi];const ex=b.exercises[ei];
    const name=String(fd.get('name')||'').trim();if(!name){toast('Donne un nom à l\'exercice.');return}
    ex.name=name.slice(0,120);
    const sets=parseNum(fd.get('sets')),rest=parseNum(fd.get('rest'));if(sets&&sets>=1&&sets<=10)b.sets=Math.round(sets);if(rest!=null&&rest>=0&&rest<=600)b.rest=Math.round(rest);
    const mn=parseNum(fd.get('repMin')),mx=parseNum(fd.get('repMax'));ex.repMin=mn==null?null:Math.round(mn);ex.repMax=mn==null?null:Math.round(mx==null?mn:Math.max(mn,mx));
    ex.unit=fd.get('unit')==='s'?'s':'reps';ex.bodyweight=fd.get('bodyweight')==='1';ex.perSide=fd.get('perSide')==='1';
    const v=String(fd.get('video')||'').trim();ex.video=/^https?:\/\//i.test(v)?v:'';
    ex.cues=String(fd.get('cues')||'').split('\n').map(x=>x.trim()).filter(Boolean).slice(0,6);
    S.editing=null;saveProgram(P);return}
});
document.addEventListener('toggle',e=>{const t=e.target;if(t&&t.dataset&&t.dataset.dacc)S.openDays[t.dataset.dacc]=t.open;if(t&&t.dataset&&t.dataset.racc){S.openRec=S.openRec||{};S.openRec[t.dataset.racc]=t.open}},true);

/* ---------- démarrage ---------- */
if(S.active)keepAwake(true);
render();drawAll();
if('serviceWorker' in navigator)window.addEventListener('load',()=>{navigator.serviceWorker.register('sw.js').catch(()=>{})});
try{navigator.storage&&navigator.storage.persist&&navigator.storage.persist()}catch(e){}
})();
