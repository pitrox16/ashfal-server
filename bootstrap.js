/* Se ejecuta DENTRO del contexto del juego (misma lógica que el cliente). Mundo compartido + jugadores. */
(function(){
const G=Game;
const SH=["seed","climate","crisis","regions","events","war","stashes","ambushes","factions","bosses","news","mk","dip","rg","sched","chron","cases","mem","fs","wx","secrets","merchantDay","tiers"];
const PRIM=["merchantDay"];           // primitivos compartidos que sí se copian de vuelta
const ALLOWED=new Set("acceptMain acceptQuest allocAdd beginCombat bribeGate buy cancelContract caseChoose combatItem coolFerro craft deliverContract dipMediate donate endTurn equip evChoose explore exploreQuiet factionAction flee grenade hiveBreak ignoreEvent investigate jobBoard plugGeyser radio raise recruit repairAll repairGear resolveEvent rest routeEvent sellAllGear sellGear sellItem skill startBoss svcUse talent talkMiller target tradeOffer travel use ventFission xdChoose zenitAdvance act engage lootTake".split(" "));
const COMBAT_OK=new Set("act endTurn flee combatItem grenade target hiveBreak plugGeyser ventFission coolFerro zenitAdvance radio use".split(" "));
const COMBAT_ONLY=new Set("act endTurn flee combatItem grenade target hiveBreak plugGeyser ventFission coolFerro zenitAdvance".split(" "));
const NOOP=function(){};
/* validaciones de servidor que la interfaz da por hechas (la UI solo ofrece lo que tienes) */
const VALID={
  equip:(a,p)=>(a.length===1&&typeof a[0]==="string"&&(p.inv[a[0]]||0)>0)?null:"no-lo-tienes",
  engage:(a,p)=>(a.length===3&&typeof a[0]==="string"&&Number.isInteger(a[1])&&a[1]>=1&&a[1]<=3&&Number.isInteger(a[2]))?null:"args",
  lootTake:(a,p)=>(a.length===2&&Number.isInteger(a[0])&&(a[1]==="all"||Number.isInteger(a[1])))?null:"args",
  sellGear:(a,p)=>(a.length===2&&typeof a[0]==="string"&&((Number.isInteger(a[1])&&a[1]>=1)||a[1]==="all"))?null:"args"
};
try{G.Zone.allowTravel=true}catch(e){}   /* el borde del mapa es cosa del cliente: el servidor valida adyacencia en la lógica de viaje */
const REAL_DAYTICK=G.dayTick;
globalThis.__W=null;globalThis.__P={};globalThis.__ACTOR=null;
G.__out=[];G.__cur=null;
const _log=G.log;
G.toast=function(m){G.__out.push(["toast",String(m)])};
G.log=function(m){G.__out.push(["log",String(m)]);try{return _log&&_log.apply(this,arguments)}catch(e){}};
G.modal=function(h){G.__out.push(["modal",String(h)])};
G.closeModal=function(){G.__out.push(["closeModal"])};
for(const n of["render","updateHeader","autosave","save","saveSlot","renderStatus","renderView"])G[n]=NOOP;

const clone=x=>x===undefined?undefined:JSON.parse(JSON.stringify(x));
function view(pw,pl,party,combat){const w=Object.assign({},pw);for(const k of SH)w[k]=__W[k];w.day=__W.day;w.hour=__W.hour;return{player:pl,world:w,party:party||null,combat:combat||null}}
function adopt(rec,st){
  const w=st.world,pw={};
  for(const k of Object.keys(w)){if(SH.includes(k)||k==="day"||k==="hour")continue;pw[k]=w[k]}
  for(const k of SH){if(w[k]!==__W[k])__W[k]=w[k]}
  rec.pw=pw;rec.player=st.player;rec.party=st.party||null;rec.combat=st.combat||null;rec.dead=!!st.dead;
}
function exportState(rec){const st=view(rec.pw,rec.player,rec.party,rec.combat);if(rec.dead)st.dead=true;return st}
G.__shared=function(){const o={day:__W.day,hour:__W.hour};for(const k of SH)o[k]=__W[k];return o};

/* ---- creación de mundo y de personajes ---- */
G.__initWorld=function(seed){
  G.newGame(true);const w=G.state.world;
  if(seed)Object.assign(w,G.createSeed(seed));
  const W={};for(const k of SH)W[k]=w[k];W.day=1;W.hour=8;W.totalHours=0;
  __W=W;
  const pw={};for(const k of Object.keys(w)){if(!SH.includes(k)&&k!=="day"&&k!=="hour")pw[k]=w[k]}
  __ACTOR={player:G.state.player,pw:pw,party:null,combat:null};
};
G.__create=function(uid,opts){
  const doc=document,set=(id,v)=>{doc.getElementById(id).value=v};
  const o=opts||{};
  if(!DB.classes[o.classKey])return{ok:false,err:"clase-invalida"};
  if(!DB.origins[o.origin])return{ok:false,err:"origen-invalido"};
  if(!["normal","hard","survivor"].includes(o.difficulty||"normal")&&!(Object.keys(DB.difficulties||{}).includes(o.difficulty)))o.difficulty="normal";
  set("classInput",o.classKey);set("originInput",o.origin);set("difficultyInput",o.difficulty||"normal");
  set("nameInput",String(o.name||"Superviviente").slice(0,24));set("seedInput",__W.seed);
  const tr=(Array.isArray(o.traits)?o.traits:[]).filter(t=>typeof t==="string").slice(0,3);
  const keep=doc.querySelectorAll;doc.querySelectorAll=function(sel){return/trait:checked/.test(sel)?tr.map(v=>({value:v})):[]};
  const pts=G.allocPts||10;G.alloc={FUE:0,PER:0,AGI:0,ING:0,SUE:0};let left=pts;
  for(const k of Object.keys(G.alloc)){const n=Math.max(0,Math.min(left,Math.floor(Number(o.alloc&&o.alloc[k])||0)));G.alloc[k]=n;left-=n}
  try{G.newGame(true)}finally{doc.querySelectorAll=keep}
  const st=G.state,w=st.world;
  if(o.look&&typeof o.look==="object")st.player.look=clone(o.look);
  const pw={};for(const k of Object.keys(w)){if(!SH.includes(k)&&k!=="day"&&k!=="hour")pw[k]=w[k]}
  const rec={uid,player:st.player,pw,party:st.party||null,combat:null,dead:false};
  __P[uid]=rec;return{ok:true};
};
/* encuentro iniciado desde el mapa: el enemigo concreto y el grupo los fija el cliente, pero el servidor solo acepta enemigos propios de la zona */
G.engage=function(eid,grp,k){
  const w=G.state.world,L=G.loc();if(L.safe)return G.toast("Aquí no hay peligro.");
  const orig=L.enemies;let ok=false;
  try{if(eid&&Array.isArray(orig)&&orig.includes(eid))L.enemies=[eid];G.beginCombat();const c=G.state.combat;ok=!!c;
    if(c&&c.enemies&&c.enemies.length&&!c.enemies[0].boss){while(c.enemies.length>grp)c.enemies.pop();while(c.enemies.length<grp){const o={...c.enemies[0]};delete o.parts;o.hp=o.maxHp;c.enemies.push(o)}c.log[0]="¡Combate! "+c.enemies.map(x=>x.name).join(", ")+" te cortan el paso."}
  }finally{L.enemies=orig}
  if(ok)w.engK={loc:w.loc,k};
};
/* botín de contenedores: la lista sale del servidor (semilla+zona+contenedor), cada jugador tiene el suyo */
G.lootTake=function(i,idx){
  const Z=G.Zone,w=G.state.world;if(G.loc().safe)return;
  Z.ensure();if(!Z.zone||!Z.zone.obj[i])return G.toast("No hay nada ahí.");
  Z.open=i;try{if(idx==="all")Z.takeAll();else Z.take(idx)}finally{Z.open=null}
};
G.__allowedList=()=>[...ALLOWED];
G.__alive=uid=>!!__P[uid]&&!__P[uid].dead;
G.__recExists=uid=>!!__P[uid];
G.__export=uid=>__P[uid]?exportState(__P[uid]):null;
G.__drop=uid=>{delete __P[uid]};

/* ---- llamada de un jugador (única vía para cambiar su estado) ---- */
G.__call=function(uid,m,args){
  const rec=__P[uid];if(!rec)return{ok:false,err:"sin-personaje"};
  if(rec.dead)return{ok:false,err:"muerto"};
  if(typeof m!=="string"||!ALLOWED.has(m)||typeof G[m]!=="function")return{ok:false,err:"no-permitido"};
  if(!Array.isArray(args)||args.length>6)return{ok:false,err:"args"};
  for(const a of args){const t=typeof a;
    if(t==="number"){if(!Number.isInteger(a)||a<0||a>9999)return{ok:false,err:"args"};continue}
    if(t==="boolean"||a===null)continue;
    if(t==="string"&&/^[A-Za-z0-9_@.\-]{1,60}$/.test(a)&&a!=="__proto__"&&a!=="constructor"&&a!=="prototype")continue;
    return{ok:false,err:"args"}}
  const bad=VALID[m]&&VALID[m](args,rec.player);if(bad)return{ok:false,err:bad};
  const inC=!!rec.combat;
  if(inC&&!COMBAT_OK.has(m))return{ok:false,err:"en-combate"};
  if(!inC&&COMBAT_ONLY.has(m))return{ok:false,err:"sin-combate"};
  if(m==="beginCombat"&&args.length)return{ok:false,err:"no-permitido"};
  G.__out=[];G.__cur=uid;G.state=view(rec.pw,rec.player,rec.party,rec.combat);G.dayTick=NOOP;
  let err=null;
  try{G[m].apply(G,args)}catch(e){err=String(e&&e.message||e)}
  finally{G.dayTick=REAL_DAYTICK}
  {const st=G.state,w=st.world,k=w.engK;
   if(k&&!st.combat){if(!st.dead&&m!=="flee"&&inC&&k.loc===w.loc){w.zones||={};const z=w.zones[k.loc]||(w.zones[k.loc]={opened:{}});z.dead||={};z.dead[k.k]=w.totalHours||0}delete w.engK}}
  adopt(rec,G.state);
  let out=G.__out;G.__out=[];G.__cur=null;
  if(rec.pend&&rec.pend.length){out=rec.pend.concat(out);rec.pend=[]}
  return{ok:!err,err:err||undefined,out,state:exportState(rec)};
};

/* ---- consecuencias programadas dirigidas al jugador que las originó ---- */
const _sched=G.sched;
G.sched=function(days,k,a){const r=_sched.apply(this,arguments);const q=__W&&__W.sched;if(q&&q.length&&G.__cur)q[q.length-1].uid=G.__cur;return r};
const _schedRun=G.schedRun;
G.schedRun=function(s){
  const rec=s&&s.uid&&__P[s.uid];
  if(!rec||!__W)return _schedRun.apply(this,arguments);
  const saved=G.state;G.state=view(rec.pw,rec.player,rec.party,rec.combat);
  try{_schedRun.call(this,s)}finally{adopt(rec,G.state);G.state=saved}
};

/* ---- reloj del mundo: una hora cada tick; a las 00:00 corre el día del mundo ---- */
G.__tick=function(){
  __W.hour=(__W.hour+1)%24;__W.totalHours=(__W.totalHours||0)+1;
  if(__W.hour===0){
    __W.day++;
    const a=__ACTOR;G.state=view(a.pw,a.player,null,null);G.__out=[];G.__cur=null;
    try{REAL_DAYTICK.call(G)}catch(e){G.__lastErr=String(e&&e.stack||e)}
    adopt(a,G.state);G.__out=[];
    /* parte personal del día: ventajas/penalizaciones de facción, curación de heridas, mantenimiento */
    const _pn=G.pushNews;
    for(const u of Object.keys(__P)){const r=__P[u];if(r.dead||!r.player||r.combat)continue;
      G.state=view(r.pw,r.player,r.party,r.combat);G.__out=[];G.__cur=u;G.__noCapture=true;
      G.pushNews=function(t){(G.__out).push(["toast",String(t)])};
      try{G.__facDay&&G.__facDay.call(G);G.survDay();G.ecoUpkeep()}catch(e){G.__lastErr=String(e&&e.stack||e)}
      G.pushNews=_pn;G.__noCapture=false;
      adopt(r,G.state);(r.pend||(r.pend=[])).push(...G.__out.slice(0,20));if(r.pend.length>40)r.pend.splice(0,r.pend.length-40);
      G.__out=[];G.__cur=null}
    return true;
  }
  return false;
};
G.__dump=function(){const P={};for(const u of Object.keys(__P)){const r=__P[u];P[u]={player:r.player,pw:r.pw,party:r.party,combat:r.combat,dead:r.dead}}return JSON.stringify({W:__W,P,A:{player:__ACTOR.player,pw:__ACTOR.pw}})};
G.__load=function(txt){const d=JSON.parse(txt);__W=d.W;__P={};for(const u of Object.keys(d.P))__P[u]=Object.assign({uid:u},d.P[u]);__ACTOR={player:d.A.player,pw:d.A.pw,party:null,combat:null}};
})();
