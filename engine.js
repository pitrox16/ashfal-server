const vm=require('vm'),fs=require('fs'),path=require('path');
const {load}=require('./headless.js'),os=require('os'),{build}=require('./build-engine.js');
function partsDefault(){const a=path.join(__dirname,'engine-parts');if(fs.existsSync(a))return a;const src=['index.html','public/index.html'].map(x=>path.join(__dirname,x)).find(x=>fs.existsSync(x));if(!src)throw new Error('No encuentro index.html del juego');const out=path.join(os.tmpdir(),'ashfal-engine-'+process.pid);build(src,out);return out}
class Engine{
  constructor(partsDir){
    const {ctx,errs}=load(partsDir||partsDefault());
    if(errs.length)throw new Error('Fallo al cargar el motor: '+errs.join(' // '));
    this.ctx=ctx;this.run(fs.readFileSync(path.join(__dirname,'bootstrap.js'),'utf8'));
  }
  run(code){return vm.runInContext(code,this.ctx)}
  j(expr){return JSON.parse(this.run('JSON.stringify('+expr+')'))}
  initWorld(seed){this.run('Game.__initWorld('+JSON.stringify(seed||null)+')')}
  hasWorld(){return this.run('!!__W')}
  create(uid,opts){return this.j('Game.__create('+JSON.stringify(uid)+','+JSON.stringify(opts||{})+')')}
  has(uid){return this.run('Game.__recExists('+JSON.stringify(uid)+')')}
  state(uid){return this.j('Game.__export('+JSON.stringify(uid)+')')}
  shared(){return this.run('JSON.stringify(Game.__shared())')}
  call(uid,m,args){return JSON.parse(this.run('JSON.stringify(Game.__call('+JSON.stringify(uid)+','+JSON.stringify(m)+','+JSON.stringify(args||[])+'))'))}
  tick(){return this.run('Game.__tick()')}
  lastErr(){return this.run('Game.__lastErr||null')}
  dump(){return this.run('Game.__dump()')}
  load(txt){this.run('Game.__load('+JSON.stringify(txt)+')')}
  alive(uid){return this.run('Game.__alive('+JSON.stringify(uid)+')')}
  allowed(){return this.j('Game.__allowedList()')}
  clock(){return this.j('({day:__W.day,hour:__W.hour})')}
}
module.exports={Engine};
