#!/usr/bin/env node
'use strict';
// Convenience client for exactly hello/begin/chunk/seal. No insert, Save,
// source retrieval, media URL, remote file read, eval or automatic retry.
const {randomBytes}=require('node:crypto'),{performance}=require('node:perf_hooks');
const {parseArgs,readTemplate,prepareRequest,sendRequest}=require('./sip_client.cjs');
const {readJson,MAX_FRAME_BYTES}=require('./lib/sipProtocol');
const {prepareInlineMedia}=require('./lib/sipInlineMedia');
const {prepareStagedWav}=require('./lib/sipInlineWav');
const {readLocalAssetSnapshot,requireSameAsset}=require('./lib/sipLocalAssetSnapshot');
const {MAX_ASSET_BYTES,MAX_TTL_MS}=require('./lib/sipAssetStore');
const CHUNK_BYTES=131072;
const usage='Usage: node sip_stage_asset.cjs PORT --doc DOC_ID (--asset-json FILE|- | --wav-file LOCAL.wav) [--timeout-ms N]\nUse existing prepared asset JSON or explicit local strict PCM16 WAV file (up to 1 MiB, 30 seconds), and protected SPECTRAL_SESSION_TOKEN. Stages only to the explicit bound local document; no insert or Save. Exit 0 sealed, 2 refused, 3 local input/pre-stage connection failure, 4 unconfirmed/incomplete. No automatic retry.';
class StageError extends Error{constructor(code,message){super(message);this.exitCode=code;}}
const fail=(code,message)=>{throw new StageError(code,message);};
const validToken=t=>typeof t==='string'&&t.length===43&&/^[A-Za-z0-9_-]{43}$/.test(t)&&Buffer.from(t,'base64url').toString('base64url')===t;
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(p=>Object.hasOwn(x,p));
const opaque=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(s)&&!/[\r\n]/.test(s);
function options(argv){
    if(argv.length===1&&['--help','-h'].includes(argv[0]))return {help:true};
    if(![5,7].includes(argv.length)||argv[1]!=='--doc'||!opaque(argv[2])||!['--asset-json','--wav-file'].includes(argv[3])||(argv.length===7&&argv[5]!=='--timeout-ms'))
        fail(3,'Expected explicit port, doc and prepared asset JSON or local WAV input.');
    try{return {...parseArgs([argv[0],'--json',argv[4],...argv.slice(5)]),doc:argv[2],rawWav:argv[3]==='--wav-file'};}
    catch(_){fail(3,'Invalid local port, input or timeout.');}
}
function validatedAsset(input){
    let a;
    try{a=readJson(input);}catch(_){fail(3,'Expected strict bounded asset JSON.');}
    if(!keys(a,['kind','mime','base64','sha256'])||a.kind!=='inline'||!['image/png','audio/wav'].includes(a.mime))
        fail(3,'Use a locally prepared inline PNG or PCM WAV asset object only.');
    try{
        const p=prepareInlineMedia({kind:'media',presentation:a.mime==='image/png'?'image':'audio',alt:'',asset:a},'offline-stage');
        if(a.mime==='image/png'&&p.canonicalSha256!==a.sha256)fail(3,'Use the offline PNG preparation tool to remove metadata first.');
    }catch(e){if(e instanceof StageError)throw e;fail(3,'Asset did not pass bounded typed validation.');}
    const bytes=Buffer.from(a.base64,'base64');
    if(bytes.length>MAX_ASSET_BYTES)fail(3,'Asset exceeds current individual staging limit.');
    return {mime:a.mime,sha256:a.sha256,bytes};
}
function write(stream,message){return new Promise((resolve,reject)=>{const onError=e=>{stream.removeListener('error',onError);reject(e);};
    stream.once('error',onError);try{stream.write(message,e=>{stream.removeListener('error',onError);e?reject(e):resolve();});}
    catch(e){stream.removeListener('error',onError);reject(e);}});}
async function main(argv=process.argv.slice(2),env=process.env,io={stdin:process.stdin,stdout:process.stdout,stderr:process.stderr}){
    let started=false,validated;
    try{
        const o=options(argv);if(o.help){await write(io.stdout,usage+'\n');return 0;}
        const token=env.SPECTRAL_SESSION_TOKEN;if(!validToken(token))fail(3,'A valid protected local SPECTRAL_SESSION_TOKEN is required.');
        if(o.doc.includes(token))fail(3,'Do not include the credential in the document identity.');
        let input,snapshot;
        if(o.rawWav){
            if(o.input==='-')fail(3,'Raw WAV requires an explicit named local file.');
            snapshot=readLocalAssetSnapshot(o.input,{maxBytes:MAX_ASSET_BYTES,label:'Audio'});
            const a={kind:'inline',mime:'audio/wav',base64:snapshot.bytes.toString('base64'),sha256:snapshot.sha256};
            try{prepareStagedWav({kind:'media',presentation:'audio',asset:a,alt:''},'offline-stage');}
            catch(_){fail(3,'Local WAV did not pass strict staged PCM validation.');}
            requireSameAsset(snapshot,readLocalAssetSnapshot(o.input,{maxBytes:MAX_ASSET_BYTES,label:'Audio'}),'Audio');
            validated={mime:a.mime,sha256:a.sha256,bytes:snapshot.bytes};
        }else{
            if(o.input==='-')input=await readTemplate('-',io.stdin);
            else{snapshot=readLocalAssetSnapshot(o.input,{maxBytes:MAX_FRAME_BYTES,label:'Asset'});input=snapshot.bytes;}
            validated=validatedAsset(input);
            if(snapshot)requireSameAsset(snapshot,readLocalAssetSnapshot(o.input,{maxBytes:MAX_FRAME_BYTES,label:'Asset'}),'Asset');
        }
        const {bytes,mime,sha256}=validated;
        async function request(op,fields={}){
            const id='stage-'+randomBytes(16).toString('hex');
            const template={v:1,id,op,...(op==='hello'?{}:{doc:o.doc}),...fields};
            const r=prepareRequest(Buffer.from(JSON.stringify(template),'utf8'),token);
            let reply;
            try{reply=await sendRequest({port:o.port,timeoutMs:o.timeoutMs,request:r});}
            catch(e){
                if(e?.exitCode===3&&(!started||op==='asset.begin')){started=false;fail(3,'Local listener connection failed before staging.');}
                fail(4,'Transport outcome unconfirmed; no automatic retry.');
            }
            if(!reply.ok)fail(2,'Listener refused '+op+' ('+reply.error.code+').');
            return reply.result;
        }
        const hello=await request('hello');
        if(hello.doc!==o.doc||!hello.grants.includes('asset.stage')||!hello.grants.includes('rich.insert')||
            !hello.payloadKinds.includes('media')||hello.limits.assetBytes<bytes.length||hello.limits.sessionAssetBytes<bytes.length)
            fail(2,'Bound document or staging grant/limits do not match the explicit request.');
        const start=performance.now();started=true;
        const a=await request('asset.begin',{mime,bytes:bytes.length,sha256});
        if(!opaque(a.handle)||a.nextOffset!==0||a.expiresInSeconds<1||a.expiresInSeconds>MAX_TTL_MS/1000)
            fail(4,'Inconsistent reservation receipt.');
        let offset=0;
        while(offset<bytes.length){
            if(performance.now()-start>=a.expiresInSeconds*1000)fail(4,'Asset reservation may have expired.');
            const b=bytes.subarray(offset,offset+CHUNK_BYTES),r=await request('asset.chunk',{handle:a.handle,offset,base64:b.toString('base64')});
            if(r.handle!==a.handle||r.nextOffset!==offset+b.length)fail(4,'Inconsistent chunk receipt.');
            offset=r.nextOffset;
        }
        const sealed=await request('asset.seal',{handle:a.handle});
        if(sealed.handle!==a.handle||sealed.mime!==mime||sealed.bytes!==bytes.length||sealed.sha256!==sha256)
            fail(4,'Seal metadata does not match the original declaration.');
        const expiresInSeconds=Math.floor(a.expiresInSeconds-(performance.now()-start)/1000);
        if(expiresInSeconds<1)fail(4,'No verified remaining reservation lifetime.');
        await write(io.stdout,JSON.stringify({asset:{kind:'staged',handle:a.handle},doc:o.doc,mime,bytes:bytes.length,sha256,expiresInSeconds})+'\n');
        return 0;
    }catch(e){
        const code=e instanceof StageError?e.exitCode:started?4:3;
        const reason=e instanceof StageError?e.message:'Unable to complete the bounded local asset staging workflow.';
        try{await write(io.stderr,'Spectral stage uploader: '+reason+(started?' A temporary reservation may remain until expiry.':'')+' No insert or Save attempted.\n');}catch(_){}
        return code;
    }finally{validated?.bytes.fill(0);}
}
if(require.main===module)main().then(code=>{process.exitCode=code;});
module.exports={main,validatedAsset};
