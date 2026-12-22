// Carga la lógica del juego en Node con un DOM de pega.
const vm=require('vm'),fs=require('fs'),path=require('path');
function stub(name){
  const f=function(){return proxy};
  const store={};
  const proxy=new Proxy(f,{
    get(t,k){
      if(k===Symbol.toPrimitive)return()=>"";
      if(k==="then")return undefined;
      if(k==="length")return 0;
      if(k==="style"||k==="dataset"||k==="classList")return store[k]||(store[k]=stub(name+"."+String(k)));
      if(k==="innerHTML"||k==="textContent"||k==="value"||k==="className"||k==="id"||k==="innerText")return store[k]??"";
      if(k==="querySelectorAll"||k==="getElementsByClassName"||k==="getElementsByTagName")return()=>[];
      if(k==="getContext")return()=>proxy;
      if(k==="getBoundingClientRect")return()=>({left:0,top:0,width:800,height:600,right:800,bottom:600});
      if(k==="width"||k==="height"||k==="clientWidth"||k==="clientHeight"||k==="offsetWidth"||k==="offsetHeight")return store[k]??800;
      if(k==="checked")return false;
      if(k==="options"||k==="children"||k==="childNodes")return[];
      return k in store?store[k]:proxy;
    },
    set(t,k,v){store[k]=v;return true},
    apply(){return proxy},construct(){return proxy},has(){return true}
  });
  return proxy;
}
function makeContext(){
  const ls=new Map();
  const localStorage={getItem:k=>ls.has(k)?ls.get(k):null,setItem:(k,v)=>ls.set(k,String(v)),removeItem:k=>ls.delete(k),key:i=>[...ls.keys()][i],get length(){return ls.size},clear:()=>ls.clear()};
  const els={};
  const doc=stub("document");
  const preset={classInput:"soldier",originInput:"bunker",difficultyInput:"normal",nameInput:"Servidor",seedInput:""};
  doc.getElementById=id=>{if(!els[id]){els[id]=stub("el#"+id);if(preset[id]!==undefined)els[id].value=preset[id]}return els[id]};
  doc.createElement=()=>stub("el");doc.createElementNS=()=>stub("el");doc.querySelector=()=>stub("q");doc.querySelectorAll=()=>[];doc.body=stub("body");doc.documentElement=stub("html");doc.head=stub("head");
  const win={};
  const g={console,setTimeout,clearTimeout,setInterval:(fn,ms)=>0,clearInterval(){},requestAnimationFrame:()=>0,cancelAnimationFrame(){},
    localStorage,document:doc,navigator:{userAgent:"node",clipboard:null,language:"es-ES",maxTouchPoints:0},location:{href:"",hash:"",search:"",protocol:"file:",reload(){}},
    performance:{now:()=>Date.now()},Math,JSON,Date,Promise,Object,Array,Map,Set,WeakMap,Symbol,Error,RegExp,Number,String,Boolean,parseInt,parseFloat,isNaN,isFinite,
    Image:function(){return stub("img")},Audio:function(){return stub("audio")},AudioContext:function(){return stub("ac")},webkitAudioContext:function(){return stub("ac")},
    matchMedia:()=>({matches:false,addListener(){},addEventListener(){}}),addEventListener(){},removeEventListener(){},dispatchEvent(){return true},
    innerWidth:1280,innerHeight:720,devicePixelRatio:1,getComputedStyle:()=>stub("cs"),alert(){},confirm:()=>true,prompt:()=>null,
    fetch:()=>Promise.reject(new Error("no net")),Peer:undefined,Event:function(t){this.type=t},CustomEvent:function(t){this.type=t},KeyboardEvent:function(t){this.type=t},MouseEvent:function(t){this.type=t},Float32Array,Uint8Array,Uint32Array,Int32Array,Float64Array,ArrayBuffer,structuredClone,
    btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary'),TextEncoder,TextDecoder,URL,queueMicrotask,
    crypto:require('crypto').webcrypto,Blob:function(){},FileReader:function(){return stub("fr")},XMLHttpRequest:function(){return stub("xhr")},MutationObserver:function(){return stub("mo")},ResizeObserver:function(){return stub("ro")}};
  g.__ASHFAL_SERVER__=true;g.window=g;g.self=g;g.globalThis=g;g.top=g;g.parent=g;
  return vm.createContext(g);
}
function load(dir,opts={}){
  const ctx=makeContext();const errs=[];
  const files=fs.readdirSync(dir).filter(f=>f.endsWith('.js')).sort();
  for(const f of files){
    try{new vm.Script(fs.readFileSync(path.join(dir,f),'utf8'),{filename:f}).runInContext(ctx)}
    catch(e){errs.push(f+": "+String(e&&e.stack||e).split("\n").slice(0,3).join(" | "))}
  }
  return {ctx,errs};
}
module.exports={load,stub};
if(require.main===module){
  const {ctx,errs}=load(process.argv[2]||'/home/claude/srv/parts');
  console.log("errores de carga:",errs.length);errs.forEach(e=>console.log(" -",e.slice(0,300)));
  console.log("Game:",vm.runInContext("typeof Game+' '+typeof DB",ctx));
}
