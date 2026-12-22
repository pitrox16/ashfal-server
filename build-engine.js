// Extrae los <script> del index.html del juego a engine-parts/ para que el servidor use EXACTAMENTE la misma lógica que el cliente.
// Uso: node build-engine.js ruta/al/index.html
const fs=require('fs'),path=require('path');
function build(src,out){
const html=fs.readFileSync(src,'utf8');
const re=/<script(?![^>]*type="module")(?![^>]*\bsrc)[^>]*>([\s\S]*?)<\/script>/g;
fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
/* parches de servidor: exponen funciones internas de la zona para que el servidor valide botín y encuentros */
const PATCHES=[['const _dt=G.dayTick;','G.__facDay=facDay;const _dt=G.dayTick;'],['if(w.day%4===0){const top=','if(w.day%4===0&&!G.__noCapture){const top='],['Z.engage=engage;Z.ensure=ensure;Z.lootOf=lootOf;Z.renderPanel=renderPanel;','Z.engage=engage;Z.ensure=ensure;Z.lootOf=lootOf;Z.renderPanel=renderPanel;']];
let m,i=0;const parts=[];while((m=re.exec(html))){parts.push(m[1]);i++}
for(const [a,b] of PATCHES){const k=parts.findIndex(x=>x.includes(a));if(k<0)throw new Error('Parche no aplicable: '+a);parts[k]=parts[k].replace(a,b)}
parts.forEach((x,k)=>fs.writeFileSync(path.join(out,String(k).padStart(2,'0')+'.js'),x));
console.log(`engine-parts: ${i} scripts extraídos de ${src}`);
return i}
module.exports={build};
if(require.main===module)build(process.argv[2]||path.join(__dirname,'index.html'),path.join(__dirname,'engine-parts'));
