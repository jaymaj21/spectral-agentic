'use strict';
const {createHash}=require('node:crypto');
const wire=require('../media/sipInlineWav');
const {validAlt}=require('../media/sipInlinePng');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const sha=b=>createHash('sha256').update(b).digest('hex');
// Strict canonical RIFF PCM16 only. No metadata, unknown chunks, codec
// extensions, remote URL, path or arbitrary HTML. Validate before DOM use.
function inspectPcm(b){
    const str=(i,n)=>b.toString('ascii',i,i+n);
    if(b.length<46||str(0,4)!=='RIFF'||b.readUInt32LE(4)!==b.length-8||str(8,8)!=='WAVEfmt '||
        b.readUInt32LE(16)!==16||b.readUInt16LE(20)!==1||str(36,4)!=='data'||b.readUInt32LE(40)!==b.length-44)
        fail('UNSAFE_CONTENT','Invalid canonical RIFF PCM structure.');
    const channels=b.readUInt16LE(22),sampleRate=b.readUInt32LE(24),align=channels*2;
    if(![1,2].includes(channels)||sampleRate<8000||sampleRate>48000||b.readUInt32LE(28)!==sampleRate*align||
        b.readUInt16LE(32)!==align||b.readUInt16LE(34)!==16||(b.length-44)%align!==0)
        fail('UNSAFE_CONTENT','Invalid bounded PCM format.');
    const frames=(b.length-44)/align,seconds=frames/sampleRate;
    if(seconds>wire.MAX_SECONDS)fail('LIMIT','Inline WAV duration budget exceeded.');
    return {channels,sampleRate,frames,seconds};
}
function prepareWav(p,id,staged){
    const maxBytes=staged?wire.MAX_STAGED_BYTES:wire.MAX_BYTES,maxBase64=staged?wire.MAX_STAGED_BASE64:wire.MAX_BASE64;
    if(p?.kind!=='media'||p.presentation!=='audio'||p.asset?.kind!=='inline'||p.asset.mime!=='audio/wav'||p.filename!==undefined)
        fail('UNSUPPORTED_CONTENT','Only inline audio/wav PCM with no filename is supported.');
    if(!validAlt(p.alt)||typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)||/[\r\n]/.test(id))
        fail('BAD_TARGET','Invalid literal WAV identity or alternative text.');
    if(Object.keys(p).some(k=>!['kind','presentation','alt','asset','id'].includes(k))||p.id!==undefined&&p.id!==id||
        Object.keys(p.asset).length!==4||!['kind','mime','base64','sha256'].every(k=>Object.hasOwn(p.asset,k)))
        fail('UNSAFE_CONTENT','Unexpected inline audio fields.');
    const a=p.asset;
    if(typeof a.base64!=='string'||a.base64.length>maxBase64)fail('LIMIT','WAV byte budget exceeded.');
    if(a.base64.length<64||a.base64.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(a.base64)||/[\r\n]/.test(a.base64)||typeof a.sha256!=='string'||!/^[0-9a-f]{64}$/.test(a.sha256)||a.sha256.length!==64)
        fail('UNSAFE_CONTENT','Invalid canonical base64 or digest.');
    const bytes=Buffer.from(a.base64,'base64');
    if(bytes.length>maxBytes)fail('LIMIT','WAV byte budget exceeded.');
    if(bytes.toString('base64')!==a.base64||sha(bytes)!==a.sha256)
        fail('UNSAFE_CONTENT','Inline WAV hash or exact encoding mismatch.');
    // Byte equality, not ASCII's high-bit-masking aliases.
    for(const [i,s] of [[0,'RIFF'],[8,'WAVEfmt '],[36,'data']])if(!bytes.subarray(i,i+s.length).equals(Buffer.from(s)))
        fail('UNSAFE_CONTENT','Invalid RIFF tag bytes.');
    const {channels,sampleRate,frames,seconds}=inspectPcm(bytes);
    const descriptor={kind:staged?'staged-wav':'wav',id,base64:a.base64,channels,sampleRate,frames,alt:p.alt};
    return {markup:wire.markup(descriptor),descriptor,originalSha256:a.sha256,seconds};
}
const prepareInlineWav=(p,id)=>prepareWav(p,id,false);
const prepareStagedWav=(p,id)=>prepareWav(p,id,true);
module.exports={prepareInlineWav,prepareStagedWav};
