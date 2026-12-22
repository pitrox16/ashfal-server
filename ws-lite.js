// WebSocket mínimo (RFC 6455) sin dependencias: suficiente para JSON de texto entre navegador y servidor.
const crypto=require('crypto'),{EventEmitter}=require('events');
const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11',MAX_PAYLOAD=256*1024;
class Conn extends EventEmitter{
  constructor(socket){super();this.s=socket;this.buf=Buffer.alloc(0);this.frag=null;this.alive=true;this.lastPong=Date.now();
    socket.on('data',d=>{try{this.buf=Buffer.concat([this.buf,d]);this.parse()}catch(e){this.close(1002)}});
    socket.on('close',()=>{this.alive=false;this.emit('close')});socket.on('error',()=>{this.alive=false;try{socket.destroy()}catch{}});
  }
  parse(){
    for(;;){
      const b=this.buf;if(b.length<2)return;
      const fin=!!(b[0]&0x80),op=b[0]&0x0f,masked=!!(b[1]&0x80);let len=b[1]&0x7f,off=2;
      if(!masked){this.close(1002);return}
      if(len===126){if(b.length<4)return;len=b.readUInt16BE(2);off=4}
      else if(len===127){if(b.length<10)return;if(b.readUInt32BE(2)!==0){this.close(1009);return}len=b.readUInt32BE(6);off=10}
      if(len>MAX_PAYLOAD){this.close(1009);return}
      if(b.length<off+4+len)return;
      const mask=b.subarray(off,off+4),data=Buffer.from(b.subarray(off+4,off+4+len));
      for(let i=0;i<data.length;i++)data[i]^=mask[i&3];
      this.buf=b.subarray(off+4+len);
      if(op===8){this.close(1000);return}
      if(op===9){this.frame(10,data);continue}
      if(op===10){this.lastPong=Date.now();continue}
      if(op===1||op===2||op===0){
        if(op!==0)this.frag={op,parts:[]};
        if(!this.frag){this.close(1002);return}
        this.frag.parts.push(data);const tot=this.frag.parts.reduce((a,x)=>a+x.length,0);if(tot>MAX_PAYLOAD){this.close(1009);return}
        if(fin){const all=Buffer.concat(this.frag.parts),o=this.frag.op;this.frag=null;if(o===1)this.emit('message',all.toString('utf8'))}
      }
    }
  }
  frame(op,payload){
    if(!this.alive)return;const n=payload.length;let h;
    if(n<126){h=Buffer.from([0x80|op,n])}else if(n<65536){h=Buffer.alloc(4);h[0]=0x80|op;h[1]=126;h.writeUInt16BE(n,2)}else{h=Buffer.alloc(10);h[0]=0x80|op;h[1]=127;h.writeUInt32BE(0,2);h.writeUInt32BE(n,6)}
    try{this.s.write(Buffer.concat([h,payload]))}catch{this.alive=false}
  }
  send(str){this.frame(1,Buffer.from(str,'utf8'))}
  ping(){this.frame(9,Buffer.alloc(0))}
  close(code=1000){if(!this.alive)return;try{const p=Buffer.alloc(2);p.writeUInt16BE(code,0);this.frame(8,p)}catch{}this.alive=false;try{this.s.end()}catch{}}
}
function upgrade(req,socket){
  const key=req.headers['sec-websocket-key'];
  if(!key||String(req.headers.upgrade).toLowerCase()!=='websocket'){socket.destroy();return null}
  const acc=crypto.createHash('sha1').update(key+GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+acc+'\r\n\r\n');
  socket.setNoDelay(true);return new Conn(socket);
}
module.exports={upgrade,Conn};
