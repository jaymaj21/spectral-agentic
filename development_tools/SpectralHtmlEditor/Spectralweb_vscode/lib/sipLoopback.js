'use strict';
const net=require('node:net');
const {MAX_FRAME_BYTES}=require('./sipProtocol');
// New independent transport, not the prototype evaluation listener.
// Only explicit local code can start it. No remote command starts a listener.
async function startSipLoopback(session,{port=0,maxClients=8,timeoutMs=15000}={}){
    if(!session||typeof session.handle!=='function'||typeof session.revoke!=='function'||
       !Number.isInteger(port)||port<0||port>65535||!Number.isInteger(maxClients)||maxClients<1||maxClients>16||
       !Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)throw Error('Invalid SIP listener options.');
    const clients=new Set();let closed=false;
    const LIMIT=MAX_FRAME_BYTES, MAX_QUEUED=8;
    const server=net.createServer(socket=>{
        if(closed||session.isRevoked()||clients.size>=maxClients||socket.remoteAddress!=='127.0.0.1'){
            socket.destroy();return;
        }
        clients.add(socket);socket.setTimeout(timeoutMs);
        let chunks=[],bytes=0,queue=[],queuedBytes=0,pumping=false;
        const close=()=>socket.destroy();
        socket.on('timeout',close);socket.on('error',()=>{});socket.on('close',()=>clients.delete(socket));
        async function pump(){
            if(pumping||socket.destroyed)return;pumping=true;socket.pause();
            try{
                while(queue.length&&!socket.destroyed){
                    const frame=queue.shift();queuedBytes-=frame.length;
                    const response=await session.handle(frame);
                    if(socket.destroyed)break;
                    // Wait for the single bounded write to flush; the
                    // socket idle timeout closes a stalled reader.
                    const out=Buffer.from(JSON.stringify(response)+'\0','utf8');
                    if(out.length>LIMIT+1){close();break;}
                    await new Promise((resolve,reject)=>{
                        const onClose=()=>reject(Error('Socket closed.'));
                        socket.once('close',onClose);
                        socket.write(out,error=>{
                            socket.off('close',onClose);
                            if(error)reject(error);else resolve();
                        });
                    });
                }
            }catch(_){close();}
            finally{pumping=false;if(!socket.destroyed)socket.resume();}
        }
        socket.on('data',chunk=>{
            if(socket.destroyed)return;
            let start=0;
            while(start<chunk.length){
                const end=chunk.indexOf(0,start),stop=end<0?chunk.length:end;
                const part=chunk.subarray(start,stop);bytes+=part.length;
                if(bytes>LIMIT){close();return;}
                if(part.length)chunks.push(part);
                // Limit allocation/fragment count; one-byte streams would
                // otherwise retain hundreds of thousands of Buffer objects.
                if(chunks.length>=64)chunks=[Buffer.concat(chunks,bytes)];
                if(end<0)break;
                if(queue.length>=MAX_QUEUED||queuedBytes+bytes>2*LIMIT){close();return;}
                queue.push(Buffer.concat(chunks,bytes));queuedBytes+=bytes;
                chunks=[];bytes=0;start=end+1;
            }
            void pump();
        });
    });
    await new Promise((resolve,reject)=>{
        server.once('error',reject);
        server.listen({host:'127.0.0.1',port,exclusive:true},()=>{server.off('error',reject);resolve();});
    });
    server.on('error',()=>{session.revoke();for(const client of clients)client.destroy();});
    const address=server.address();
    async function stop(){
        if(closed)return;closed=true;session.revoke();
        for(const client of clients)client.destroy();
        await new Promise(resolve=>server.close(()=>resolve()));
    }
    return Object.freeze({host:'127.0.0.1',port:address.port,stop});
}
module.exports={startSipLoopback};
