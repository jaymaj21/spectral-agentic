'use strict';
const {createHash}=require('node:crypto');
const {canonicalPng}=require('./reviewPngThumbnail');
const wire=require('../media/sipInlinePng');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const sha=b=>createHash('sha256').update(b).digest('hex');
// The input is an inline asset, not an arbitrary URL or filename.
// Existing protocol shape remains closed; explicit local opt-in is
// enforced by the session. This narrower host preflight is fail-closed.
function prepareInlinePng(p,id){
    if(p?.kind!=='media'||p.presentation!=='image'||p.asset?.kind!=='inline'||p.asset.mime!=='image/png'||p.filename!==undefined)
        fail('UNSUPPORTED_CONTENT','Only an inline image/png image with no filename is supported.');
    if(!wire.validAlt(p.alt)||typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)||/[\r\n]/.test(id))
        fail('BAD_TARGET','Invalid literal PNG identity or alternative text.');
    if(Object.keys(p).some(k=>!['kind','presentation','alt','asset','id'].includes(k))||p.id!==undefined&&p.id!==id||
        Object.keys(p.asset).length!==4||!['kind','mime','base64','sha256'].every(k=>Object.hasOwn(p.asset,k)))
        fail('UNSAFE_CONTENT','Unexpected inline image fields.');
    const a=p.asset;
    if(typeof a.base64!=='string'||a.base64.length>wire.MAX_BASE64)fail('LIMIT','PNG inline byte budget exceeded.');
    if(!wire.validBase64(a.base64)||typeof a.sha256!=='string'||!/^[0-9a-f]{64}$/.test(a.sha256)||a.sha256.length!==64)
        fail('UNSAFE_CONTENT','Invalid canonical base64 or digest.');
    const bytes=Buffer.from(a.base64,'base64');
    if(bytes.length>wire.MAX_BYTES||bytes.toString('base64')!==a.base64||sha(bytes)!==a.sha256)
        fail('UNSAFE_CONTENT','Inline PNG hash or exact encoding mismatch.');
    let canonical;
    try{canonical=canonicalPng(bytes);}catch{fail('UNSAFE_CONTENT','PNG did not pass bounded static validation.');}
    if(canonical.png.length>wire.MAX_BYTES)fail('LIMIT','Canonical inline PNG exceeds byte budget.');
    const descriptor={kind:'png',id,base64:canonical.png.toString('base64'),width:canonical.width,height:canonical.height,alt:p.alt};
    return {markup:wire.markup(descriptor),descriptor,originalSha256:a.sha256,canonicalSha256:sha(canonical.png),pixels:canonical.width*canonical.height};
}
module.exports={prepareInlinePng};
