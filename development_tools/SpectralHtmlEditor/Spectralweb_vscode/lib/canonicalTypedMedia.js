'use strict';
// Recognize only host-generated, fixed-attribute inert media markup.
// Never parse arbitrary HTML in a browser or follow URLs. Revalidation
// includes exact bytes and the same bounded host typed validators.
const {createHash}=require('node:crypto');
const {canonicalPng}=require('./reviewPngThumbnail');
const {prepareInlineWav,prepareStagedWav}=require('./sipInlineWav');
const png=require('../media/sipInlinePng'),wav=require('../media/sipInlineWav');
const MAX_PNG_MARKUP=png.MAX_BASE64+8192,MAX_WAV_MARKUP=wav.MAX_STAGED_BASE64+8192;
const hash=b=>createHash('sha256').update(b).digest('hex');
const decodeAlt=s=>s.replace(/&(?:amp|quot);/g,x=>x==='&amp;'?'&':'"');
function recognizeCanonicalTypedMedia(raw,id,kind){
    try{
        if(typeof raw!=='string'||typeof id!=='string'||!['png','wav'].includes(kind)||
            raw.length>(kind==='png'?MAX_PNG_MARKUP:MAX_WAV_MARKUP))return false;
        const m=kind==='png'?/^<img id="([^"<>]+)" src="data:image\/png;base64,([A-Za-z0-9+/=]+)" alt="([^"<>]*)" width="([1-9][0-9]*)" height="([1-9][0-9]*)" contenteditable="false">$(?![\s\S])/.exec(raw):
            /^<audio id="([^"<>]+)" src="data:audio\/wav;base64,([A-Za-z0-9+/=]+)" aria-label="([^"<>]*)" controls="" preload="metadata" contenteditable="false"><\/audio>$(?![\s\S])/.exec(raw);
        if(!m||m[1]!==id||m[2].length>(kind==='png'?png.MAX_BASE64:wav.MAX_STAGED_BASE64))return false;
        const bytes=Buffer.from(m[2],'base64');
        if(bytes.toString('base64')!==m[2])return false;
        const payload={kind:'media',presentation:kind==='png'?'image':'audio',id,alt:decodeAlt(m[3]),
            asset:{kind:'inline',mime:kind==='png'?'image/png':'audio/wav',base64:m[2],sha256:hash(bytes)}};
        if(kind==='png'){
            // Decode bounded static pixels and independently check exact
            // canonical three-chunk envelope. Deflate bytes may differ
            // across platform zlib versions; do not require re-encoding
            // to the same compressed bytes when inspecting old captures.
            const checked=canonicalPng(bytes);
            return png.markup({kind:'png',id,base64:m[2],width:checked.width,height:checked.height,alt:payload.alt})===raw;
        }
        const prepared=(bytes.length>wav.MAX_BYTES?prepareStagedWav:prepareInlineWav)(payload,id);
        return prepared.markup===raw;
    }catch{return false;}
}
module.exports={recognizeCanonicalTypedMedia,MAX_PNG_MARKUP,MAX_WAV_MARKUP};
