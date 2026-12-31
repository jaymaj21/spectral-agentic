#!/usr/bin/env node
'use strict';
// Dedicated SIP/1 client. No evaluator, dynamic command dispatch, host
// selection, credential argument, legacy wire fallback or automatic retry.
const fs=require('node:fs');
const net=require('node:net');
const {createHash,randomBytes}=require('node:crypto');
const {MAX_FRAME_BYTES,readJson,parseRequest,isResponse,canonical}=require('./lib/sipProtocol');
const DEFAULT_TIMEOUT_MS=30000;
class ClientError extends Error {
    constructor(exitCode,message){super(message);this.exitCode=exitCode;}
}
const local=message=>new ClientError(3,message);
const uncertain=message=>new ClientError(4,message);
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const unique=a=>new Set(a).size===a.length;
function usage(){
    return [
        'SIP/1 structured command client (loopback only).',
        'Usage: node sip_client.cjs <port> --json <request.json|-> [--timeout-ms N]',
        '       node sip_client.cjs --check-json <request.json|->',
        '       node sip_client.cjs --help',
        'One UTF-8 JSON object, no token field; "-" means stdin.',
        'Set SPECTRAL_SESSION_TOKEN through a trusted local environment for live sends.',
        'Check-only: local template parser; no port, session token, connection or live document/authorization check.',
        'Exit 0 matching success (or local check-only success); 2 matching protocol error;',
        '     3 input/connection failure before send; 4 uncertain after send.',
        'No retry, executable commands or legacy fallback.'
    ].join('\n');
}
function parseArgs(argv){
    if(argv.length===1&&['-h','--help'].includes(argv[0]))return {help:true};
    if(argv.length===2&&argv[0]==='--check-json'&&argv[1])return {checkOnly:true,input:argv[1]};
    if(![3,5].includes(argv.length)||argv[1]!=='--json'||!argv[2]||
       (argv.length===5&&argv[3]!=='--timeout-ms'))
        throw local('Expected port --json <file|-> [--timeout-ms N], or --check-json <file|->.');
    if(!/^[1-9][0-9]{0,4}(?![\s\S])/.test(argv[0])||Number(argv[0])>65535)
        throw local('Port must be a decimal integer from 1 to 65535.');
    if(argv.length===5&&(!/^[1-9][0-9]{0,4}(?![\s\S])/.test(argv[4])||Number(argv[4])<100||Number(argv[4])>60000))
        throw local('Timeout must be a decimal integer from 100 to 60000 milliseconds.');
    return {port:Number(argv[0]),input:argv[2],timeoutMs:argv.length===5?Number(argv[4]):DEFAULT_TIMEOUT_MS};
}
function validToken(token){
    return typeof token==='string'&&token.length===43&&/^[A-Za-z0-9_-]{43}$/.test(token)&&
        Buffer.from(token,'base64url').length===32&&Buffer.from(token,'base64url').toString('base64url')===token;
}
async function readBounded(stream){
    // One bounded allocation instead of quadratic Buffer.concat for
    // fragmented input. No file path or payload is included in errors.
    const buffer=Buffer.alloc(MAX_FRAME_BYTES);let n=0;
    try{
        for await(const piece of stream){
            if(!Buffer.isBuffer(piece))throw local('Request input must be UTF-8 bytes.');
            if(piece.length>MAX_FRAME_BYTES-n)throw local('Request template exceeds 1 MiB.');
            piece.copy(buffer,n);n+=piece.length;
        }
    }catch(error){
        if(error instanceof ClientError)throw error;
        throw local('Unable to read request input.');
    }
    return buffer.subarray(0,n);
}
async function readTemplate(input,stdin=process.stdin){
    if(input==='-')return readBounded(stdin);
    let fd;
    try{
        const st=await fs.promises.stat(input);
        if(!st.isFile())throw local('Request path must be a regular local file.');
        if(st.size>MAX_FRAME_BYTES)throw local('Request template exceeds 1 MiB.');
        fd=await fs.promises.open(input,fs.constants.O_RDONLY|(fs.constants.O_NONBLOCK||0));
        const opened=await fd.stat();
        if(!opened.isFile()||opened.size>MAX_FRAME_BYTES)throw local('Request path must be a bounded regular local file.');
        const stream=fd.createReadStream({autoClose:false});
        return await readBounded(stream);
    }catch(error){
        if(error instanceof ClientError)throw error;
        throw local('Unable to read request file.');
    }finally{if(fd)await fd.close().catch(()=>{});}
}
function prepareRequest(bytes,token){
    if(!validToken(token))throw local('A valid local SPECTRAL_SESSION_TOKEN is required.');
    let template;
    try{template=readJson(bytes);}catch(_){throw local('Request template is not strict bounded UTF-8 JSON.');}
    if(!template||typeof template!=='object'||Array.isArray(template)||own(template,'token'))
        throw local('Request must be one JSON object without a token field.');
    if(canonical(template).includes(token))throw local('Do not include the session token in request content.');
    try{
        const wire=Buffer.from(JSON.stringify({...template,token}),'utf8');
        return parseRequest(wire);
    }catch(_){throw local('Request does not match SIP/1 schema or wire size limit.');}
}
function validateReply(bytes,request){
    let reply;
    try{reply=readJson(bytes);if(!isResponse(reply))throw Error();}
    catch(_){throw uncertain('Invalid SIP/1 response; outcome unconfirmed.');}
    // Check decoded strings (including escaped credential spellings)
    // before ever emitting any response data.
    if(canonical(reply).includes(request.token))
        throw uncertain('Response contained the session credential; outcome unconfirmed.');
    if(reply.id!==request.id||reply.op!==request.op){
        // Invalid/unauthorized frames may intentionally have null IDs.
        // An unauthenticated or uncorrelated denial is not a matched reply.
        const hint=reply.ok===false&&reply.id===null&&reply.op===null?' ('+reply.error.code+')':'';
        throw uncertain('Uncorrelated SIP/1 response'+hint+'; outcome unconfirmed.');
    }
    if(!reply.ok)return reply;
    const result=reply.result;
    const bad=()=>{throw uncertain('Inconsistent SIP/1 success receipt; outcome unconfirmed.');};
    if(own(result,'doc')&&request.op!=='hello'&&result.doc!==request.doc)bad();
    if(request.op==='hello'){
        if(!['grants','payloadKinds','positionKinds','indexSpaces'].every(k=>unique(result[k])))bad();
    }else if(request.op==='inspect'){
        if(result.view!==request.view)bad();
    }else if(request.op==='insert'){
        const payloads=request.items.map(x=>x.payload);
        const source=payloads.filter(p=>p.kind==='source');
        const rich=payloads.flatMap(p=>p.kind==='source'?(p.enrichments||[]).map(e=>e.content):[p]);
        const ids=rich.filter(p=>own(p,'id')).map(p=>p.id);
        if(result.revision===request.baseRevision||result.applied!==payloads.length||
            result.richItemsAdded!==rich.length||!unique(result.insertedIds)||
            !ids.every(id=>result.insertedIds.includes(id)))bad();
        if(!source.length&&(result.sourceChanged!==false||result.sourceBytesAdded!==0))bad();
        if(source.length&&(!result.sourceChanged||result.sourceBytesAdded<1))bad();
        if(source.length&&source.every(p=>p.eol==='verbatim')&&
            result.sourceBytesAdded!==source.reduce((n,p)=>n+Buffer.byteLength(p.text,'utf8'),0))bad();
        if(payloads.every(p=>['note','svg','styled-text','media','link'].includes(p.kind))&&result.insertedIds.length!==payloads.length)bad();
    }else if(request.op==='source.propose'){
        const items=request.items,itemsSha=createHash('sha256').update(canonical(items),'utf8').digest('hex');
        const possible=['\n','\r\n'].map(eol=>items.reduce((n,x)=>n+Buffer.byteLength(x.payload.eol==='document'?x.payload.text.replace(/\r\n?/g,'\n').replace(/\n/g,eol):x.payload.text,'utf8'),0));
        if(result.revision!==request.baseRevision||result.itemCount!==items.length||result.itemsSha256!==itemsSha||
            !possible.includes(result.proposedSourceBytesAdded)||result.status!=='pending-local-review'||result.applied!==false||result.sourceChanged!==false||result.saveRequested!==false)bad();
    }else if(request.op==='save'){
        if(result.revision!==request.baseRevision||result.savedRevision!==result.revision||
            result.status!==((result.source==='saved'||result.rich==='saved')?'saved':'already-saved'))bad();
    }else if(request.op==='asset.chunk'){
        const decoded=Buffer.from(request.base64,'base64');
        if(decoded.toString('base64')!==request.base64||result.handle!==request.handle||
            result.nextOffset!==request.offset+decoded.length)bad();
    }else if(request.op==='asset.seal'){
        if(result.handle!==request.handle)bad();
    }
    return reply;
}
function sendRequest({port,request,timeoutMs=DEFAULT_TIMEOUT_MS}){
    let wire,r;
    try{
        if(!Number.isInteger(port)||port<1||port>65535||!Number.isInteger(timeoutMs)||timeoutMs<100||timeoutMs>60000)
            throw Error();
        wire=Buffer.from(JSON.stringify(request),'utf8');
        r=parseRequest(wire);
        if(!validToken(r.token)||canonical({...r,token:''}).includes(r.token))throw Error();
    }catch(_){return Promise.reject(local('Invalid local SIP/1 request or connection options.'));}
    return new Promise((resolve,reject)=>{
        const response=Buffer.alloc(MAX_FRAME_BYTES);let received=0,sent=false,settled=false,socket,timer;
        function finish(error,value){
            if(settled)return;settled=true;clearTimeout(timer);socket?.destroy();
            if(error)reject(error);else resolve(value);
        }
        function failure(message){finish(sent?uncertain(message+'; outcome unconfirmed.'):local(message+' before sending.'));}
        // Absolute wall-time deadline; a slow trickle cannot extend it.
        timer=setTimeout(()=>failure('SIP/1 transport deadline exceeded'),timeoutMs);
        try{socket=net.createConnection({host:'127.0.0.1',port,family:4});}
        catch(_){failure('Cannot open local SIP/1 connection');return;}
        socket.once('connect',()=>{
            if(settled)return;
            sent=true; // conservative: any write attempt can reach peer
            try{socket.write(Buffer.concat([wire,Buffer.from([0])]));}
            catch(_){failure('SIP/1 write failed');}
        });
        socket.on('data',chunk=>{
            if(settled)return;
            const end=chunk.indexOf(0),n=end<0?chunk.length:end;
            if(!sent||n>MAX_FRAME_BYTES-received||(end>=0&&end!==chunk.length-1)){
                finish(uncertain('Unexpected, oversized or multiple SIP/1 response frames; outcome unconfirmed.'));return;
            }
            chunk.copy(response,received,0,n);received+=n;
            if(end<0)return;
            try{finish(null,validateReply(response.subarray(0,received),r));}
            catch(e){finish(e instanceof ClientError?e:uncertain('Invalid SIP/1 response; outcome unconfirmed.'));}
        });
        socket.once('error',()=>failure('Local SIP/1 transport failed'));
        socket.once('end',()=>failure('Listener closed without a complete reply'));
        socket.once('close',()=>failure('Local connection closed'));
    });
}
function writeText(stream,text){
    // Await the output write so a broken pipe is not mistaken for a
    // delivered receipt. Standard Node streams also emit 'error' after
    // a failed write callback; keep the one-time listener for that event.
    return new Promise((resolve,reject)=>{
        let done=false;
        const finish=error=>{
            if(done)return;done=true;
            if(!error)stream.removeListener('error',onError);
            if(error)reject(error);else resolve();
        };
        const onError=error=>finish(error);
        stream.once('error',onError);
        try{stream.write(text,error=>finish(error));}
        catch(error){stream.removeListener('error',onError);finish(error);}
    });
}
async function main(argv=process.argv.slice(2),env=process.env,io={stdin:process.stdin,stdout:process.stdout,stderr:process.stderr}){
    let receiptReceived=false;
    try{
        const options=parseArgs(argv);
        if(options.help){await writeText(io.stdout,usage()+'\n');return 0;}
        if(options.checkOnly){
            // Use the SAME schema and canonical wire-size validator as a
            // live send. A fresh synthetic token is never returned or sent;
            // the actual session secret and transport are not accessed.
            prepareRequest(await readTemplate(options.input,io.stdin),randomBytes(32).toString('base64url'));
            await writeText(io.stdout,JSON.stringify({ok:true,mode:'offline-template-check',sent:false,authorizationChecked:false,documentChecked:false})+'\n');
            return 0;
        }
        // Check the secret before reading anything or opening a socket.
        const token=env.SPECTRAL_SESSION_TOKEN;
        if(!validToken(token))throw local('A valid local SPECTRAL_SESSION_TOKEN is required.');
        const request=prepareRequest(await readTemplate(options.input,io.stdin),token);
        const reply=await sendRequest({...options,request});
        receiptReceived=true;
        await writeText(io.stdout,JSON.stringify(reply)+'\n');
        return reply.ok?0:2;
    }catch(e){
        const error=e instanceof ClientError?e:receiptReceived?uncertain('Could not deliver SIP/1 receipt locally; inspect before retrying.'):local('Local SIP/1 client failed.');
        try{await writeText(io.stderr,error.message+'\n');}catch(_){}
        return error.exitCode;
    }
}
if(require.main===module)main().then(code=>{process.exitCode=code;});
module.exports={parseArgs,readTemplate,prepareRequest,validateReply,sendRequest,main};
