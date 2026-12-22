/* Verificación de tokens de Firebase Auth (RS256) sin dependencias. */
const crypto=require('crypto'),https=require('https');
const CERT_URL='https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cache={certs:null,exp:0};
function fetchCerts(){return new Promise((res,rej)=>{
  https.get(CERT_URL,r=>{let b='';r.on('data',d=>b+=d);r.on('end',()=>{
    try{const m=/max-age=(\d+)/.exec(r.headers['cache-control']||'');res({certs:JSON.parse(b),ttl:m?+m[1]:3600})}catch(e){rej(e)}})}).on('error',rej).setTimeout(8000,function(){this.destroy(new Error('timeout'))})})}
const b64=s=>Buffer.from(s.replace(/-/g,'+').replace(/_/g,'/'),'base64');
function makeVerifier(projectId,opts={}){
  const getCerts=opts.fetchCerts||fetchCerts,now=opts.now||(()=>Math.floor(Date.now()/1000));
  async function certs(force){
    if(!force&&cache.certs&&Date.now()<cache.exp&&cache.pid===projectId)return cache.certs;
    const {certs:c,ttl}=await getCerts();cache={certs:c,exp:Date.now()+Math.min(ttl,86400)*1000,pid:projectId};return c}
  return async function verify(tok){
    if(typeof tok!=='string'||tok.length>4096)throw new Error('formato');
    const p=tok.split('.');if(p.length!==3)throw new Error('formato');
    let h,c;try{h=JSON.parse(b64(p[0]).toString());c=JSON.parse(b64(p[1]).toString())}catch{throw new Error('formato')}
    if(h.alg!=='RS256'||typeof h.kid!=='string')throw new Error('alg');
    let cs=await certs(false);if(!cs[h.kid])cs=await certs(true);
    const pem=cs[h.kid];if(!pem)throw new Error('kid');
    const key=new crypto.X509Certificate(pem).publicKey;
    if(!crypto.verify('RSA-SHA256',Buffer.from(p[0]+'.'+p[1]),key,b64(p[2])))throw new Error('firma');
    const t=now();
    if(c.aud!==projectId)throw new Error('aud');
    if(c.iss!=='https://securetoken.google.com/'+projectId)throw new Error('iss');
    if(typeof c.sub!=='string'||!c.sub||c.sub.length>128)throw new Error('sub');
    if(typeof c.exp!=='number'||c.exp<=t)throw new Error('caducado');
    if(typeof c.iat!=='number'||c.iat>t+300)throw new Error('iat');
    if(typeof c.auth_time==='number'&&c.auth_time>t+300)throw new Error('auth_time');
    return c}}
module.exports={makeVerifier};
