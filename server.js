// Servidor del mundo compartido de Ashfal. Sin dependencias: Node >= 18.
// Variables: PORT (8787) · HOUR_MS (60000 = 1 día del mundo cada 24 min) · DATA_DIR (./data) · WORLD_SEED · MAX_PLAYERS (30) · ALLOWED_ORIGINS (coma)
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {Engine}=require('./engine.js'),{upgrade}=require('./ws-lite.js');
const cfg={port:+process.env.PORT||8787,hourMs:+process.env.HOUR_MS||60000,dataDir:process.env.DATA_DIR||path.join(__dirname,'data'),
  seed:process.env.WORLD_SEED||null,maxPlayers:+process.env.MAX_PLAYERS||30,publicDir:process.env.PUBLIC_DIR||__dirname,
  origins:(process.env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean),catchUpMaxHours:72,requireAuth:process.env.REQUIRE_AUTH==='1',fbProject:process.env.FIREBASE_PROJECT_ID||'ashfal-el-legado-del-yermo'};
const {makeVerifier}=require('./fbauth.js');let verifyFb=makeVerifier(cfg.fbProject);
fs.mkdirSync(cfg.dataDir,{recursive:true});
const WORLD_F=path.join(cfg.dataDir,'world.json'),USERS_F=path.join(cfg.dataDir,'users.json');
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const log=(...a)=>console.log(new Date().toISOString().slice(11,19),...a);

/* ---------- estado ---------- */
const engine=new Engine();
let users={},meta={lastTickAt:Date.now()},dirty=false;
try{users=JSON.parse(fs.readFileSync(USERS_F,'utf8'))}catch{}
try{const d=JSON.parse(fs.readFileSync(WORLD_F,'utf8'));engine.load(d.state);meta.lastTickAt=d.lastTickAt||Date.now();log('mundo cargado:',JSON.stringify(engine.clock()))}
catch{engine.initWorld(cfg.seed);log('mundo nuevo:',JSON.stringify(engine.clock()));dirty=true}
function saveNow(){
  try{
    const tmp=WORLD_F+'.tmp';fs.writeFileSync(tmp,JSON.stringify({savedAt:Date.now(),lastTickAt:meta.lastTickAt,state:engine.dump()}));
    if(fs.existsSync(WORLD_F))fs.copyFileSync(WORLD_F,WORLD_F+'.bak');fs.renameSync(tmp,WORLD_F);
    fs.writeFileSync(USERS_F+'.tmp',JSON.stringify(users));fs.renameSync(USERS_F+'.tmp',USERS_F);dirty=false;
  }catch(e){log('ERROR guardando:',e.message)}
}
setInterval(()=>{if(dirty)saveNow()},15000).unref();

/* ---------- reloj del mundo ---------- */
function advanceClock(hours){let rolled=false;for(let i=0;i<hours;i++){if(engine.tick())rolled=true}meta.lastTickAt=Date.now();dirty=true;return rolled}
{const missed=Math.min(cfg.catchUpMaxHours,Math.floor((Date.now()-meta.lastTickAt)/cfg.hourMs));if(missed>0){advanceClock(missed);log('puesto al día:',missed,'horas →',JSON.stringify(engine.clock()))}}
const conns=new Map(); // uid -> {c, uid}
let lastShared=engine.shared();
function sendAll(obj,except){const s=JSON.stringify(obj);for(const [u,x] of conns)if(x.c!==except&&x.c.alive)x.c.send(s)}
function pushSharedIfChanged(except){const s=engine.shared();if(s!==lastShared){lastShared=s;sendAll({t:'shared',shared:JSON.parse(s)},except)}}
setInterval(()=>{const rolled=advanceClock(1),ck=engine.clock();sendAll({t:'clock',...ck,rolled});if(rolled&&engine.lastErr())log('ERROR en día del mundo:',engine.lastErr());pushSharedIfChanged()},cfg.hourMs).unref?.();

/* ---------- HTTP ---------- */
const MIME={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.svg':'image/svg+xml'};
const server=http.createServer((req,res)=>{
  const url=(req.url||'/').split('?')[0];
  if(url==='/health'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,...engine.clock(),online:conns.size,players:Object.keys(users).length}))}
  let f=url==='/'?'/index.html':url;f=path.normalize(f).replace(/^(\.\.[\/\\])+/,'');const full=path.join(cfg.publicDir,f);
  if(cfg.publicDir===__dirname&&f.replace(/\\/g,'/')!=='/index.html'){res.writeHead(404);return res.end('no encontrado')}
  if(!full.startsWith(cfg.publicDir)||!fs.existsSync(full)||fs.statSync(full).isDirectory()){res.writeHead(404);return res.end('no encontrado')}
  res.writeHead(200,{'content-type':MIME[path.extname(full)]||'application/octet-stream','cache-control':'no-cache'});fs.createReadStream(full).pipe(res);
});
server.on('upgrade',(req,socket)=>{
  if(req.url!=='/ws'){socket.destroy();return}
  if(cfg.origins.length&&!cfg.origins.includes(req.headers.origin||'')){socket.destroy();return}
  const c=upgrade(req,socket);if(c)session(c);
});

/* ---------- sesiones ---------- */
function session(c){
  let uid=null,helloBusy=false,strikes=0,tokens=20,last=Date.now();
  const reply=o=>c.send(JSON.stringify(o));
  const hb=setInterval(()=>{if(Date.now()-c.lastPong>60000){c.close(1001);return}c.ping()},20000);
  c.on('close',()=>{clearInterval(hb);if(uid&&conns.get(uid)&&conns.get(uid).c===c)conns.delete(uid)});
  c.on('message',txt=>{
    const now=Date.now();tokens=Math.min(20,tokens+(now-last)/100);last=now;
    if(tokens<1){if(++strikes>5)c.close(1008);return reply({t:'error',err:'demasiado-rapido'})}tokens--;
    if(txt.length>16384){c.close(1009);return}
    let m;try{m=JSON.parse(txt)}catch{if(++strikes>5)c.close(1008);return}
    if(!m||typeof m.t!=='string')return;
    try{
      if(m.t==='hello'){
        const finish=(u,issued,fbName)=>{
          const old=conns.get(u);if(old&&old.c!==c)old.c.close(1008);
          uid=u;conns.set(uid,{c,uid});
          return reply({t:'welcome',uid,token:issued||undefined,name:users[uid].name,account:u.startsWith('fb_')||undefined,clock:engine.clock(),hourMs:cfg.hourMs,hasChar:engine.alive(uid),allowed:engine.allowed(),state:engine.alive(uid)?engine.state(uid):null,shared:JSON.parse(engine.shared())})};
        if(typeof m.idToken==='string'){
          if(!verifyFb)return reply({t:'error',err:'auth-no-configurada'});
          if(helloBusy)return;helloBusy=true;
          verifyFb(m.idToken).then(cl=>{
            const u='fb_'+String(cl.sub).replace(/[^A-Za-z0-9]/g,'').slice(0,40);
            if(!users[u]){
              if(Object.keys(users).length>=cfg.maxPlayers)return reply({t:'error',err:'servidor-lleno'});
              users[u]={name:String(m.name||cl.name||String(cl.email||'').split('@')[0]||'Superviviente').slice(0,24),createdAt:Date.now(),fb:true};dirty=true}
            finish(u,null)
          }).catch(e=>{log('token firebase rechazado:',e.message);reply({t:'error',err:'token-invalido'});if(++strikes>3)c.close(1008)}).finally(()=>{helloBusy=false});
          return}
        if(cfg.requireAuth)return reply({t:'error',err:'auth-requerida'});
        let tok=typeof m.token==='string'?m.token:null,u=null;
        if(tok){const h=sha(tok);u=Object.keys(users).find(k=>users[k].th===h)||null}
        let issued=null;
        if(!u){
          if(Object.keys(users).length>=cfg.maxPlayers)return reply({t:'error',err:'servidor-lleno'});
          u=crypto.randomBytes(6).toString('hex');issued=crypto.randomBytes(24).toString('hex');
          users[u]={name:String(m.name||'Superviviente').slice(0,24),th:sha(issued),createdAt:Date.now()};dirty=true;
        }
        return finish(u,issued);
      }
      if(!uid)return reply({t:'error',err:'sin-hello'});
      if(m.t==='create'){
        if(engine.alive(uid))return reply({t:'error',err:'ya-existe'});
        const r=engine.create(uid,m.opts||{});dirty=true;
        if(!r.ok)return reply({t:'error',err:r.err});
        users[uid].name=String((m.opts&&m.opts.name)||users[uid].name).slice(0,24);
        reply({t:'state',state:engine.state(uid)});return pushSharedIfChanged(c);
      }
      if(m.t==='call'){
        const r=engine.call(uid,m.m,m.a);dirty=true;
        reply({t:'result',id:m.id,ok:r.ok,err:r.err,out:r.out,state:r.state});
        return pushSharedIfChanged(c);
      }
      if(m.t==='ping')return reply({t:'pong',clock:engine.clock()});
    }catch(e){log('ERROR',m.t,e.message);reply({t:'error',err:'interno'})}
  });
}
server.listen(cfg.port,()=>log(`Ashfal server en :${cfg.port} · 1 día del mundo = ${(cfg.hourMs*24/60000).toFixed(1)} min · ${cfg.origins.length?'orígenes restringidos':'orígenes libres'}`));
for(const sg of['SIGINT','SIGTERM'])process.on(sg,()=>{log('guardando y saliendo…');saveNow();process.exit(0)});
module.exports={engine,cfg,saveNow,server,setVerifier:v=>{verifyFb=v}};
