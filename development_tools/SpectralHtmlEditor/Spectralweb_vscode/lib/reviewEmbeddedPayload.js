'use strict';
// Read-only evidence for a bounded direct embedded download/video data URL.
// Decode only base64 to hash stored bytes, never a media/file format, never
// load URL, open a file, play content, execute markup or return the payload.
const {createHash}=require('node:crypto');
const hash=x=>createHash('sha256').update(x).digest('hex');
const MAX_BYTES=2*1024*1024,MAX_MARKUP=Math.ceil(MAX_BYTES/3)*4+8192;
const MIME=/^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/i;
const B64=/^[A-Za-z0-9+/]*={0,2}$/;
const allowed={attachment:new Set(['id','class','href','download','title','aria-label','contenteditable','style']),
    video:new Set(['id','src','controls','preload','style','data-spectral-video-type','width','height','contenteditable','aria-label','title','muted','playsinline'])};
const bullet='unavailable';
function fail(){throw Error('Unsupported direct embedded payload.');}
function parseRaw(raw,kind){
    const tag=kind==='attachment'?'a':'video';
    if(!raw.startsWith('<'+tag)||!/^\s/.test(raw[tag.length+1]??'')||!raw.endsWith('</'+tag+'>'))fail();
    let i=tag.length+1;const attrs=new Map();
    while(i<raw.length){
        const end=/^\s*>/.exec(raw.slice(i));
        if(end){i+=end[0].length;break;}
        const a=/^\s+([a-z][a-z0-9-]*)(?:\s*=\s*(?:"([^"<]*)"|'([^'<]*)'))?/.exec(raw.slice(i));
        if(!a||attrs.size>=16||attrs.has(a[1])||!allowed[kind].has(a[1]))fail();
        const key=a[1],value=a[2]??a[3];
        if(value===undefined&&!['controls','muted','playsinline'].includes(key))fail();
        if(!['src','href'].includes(key)&&(value??'').length>2048)fail();
        attrs.set(key,value??'');i+=a[0].length;
    }
    // Only the direct payload-bearing tag, no fallback element, nested
    // source/track, child markup or executable attribute.
    if(raw.slice(i,raw.length-(tag.length+3)).includes('<'))fail();
    if(kind==='attachment'&&!(attrs.get('class')??'').split(/\s+/).includes('spectral-attachment'))fail();
    const url=attrs.get(kind==='attachment'?'href':'src')??'';
    const match=/^data:([^;,]*);base64,([A-Za-z0-9+/=]*)$/.exec(url);
    if(!match||(match[1]!==''&&!MIME.test(match[1]))||!B64.test(match[2])||match[2].length%4!==0)fail();
    const mime=match[1]?match[1].toLowerCase():null;
    if(kind==='video'&&(!mime?.startsWith('video/')||!match[2].length))fail();
    // Filename is display data only. Decode the few entities emitted
    // by native HTML serialization; ambiguous or directional control
    // characters omit the name, without guessing a path or filename.
    let filename=null;
    if(kind==='attachment'&&attrs.has('download')){
        const rawName=attrs.get('download');
        const known={'amp':'&','quot':'"','apos':"'",'#39':"'",'lt':'<','gt':'>'};
        if(rawName.length<=160&&!/&(?!(?:amp|quot|apos|#39|lt|gt);)/.test(rawName)){
            const name=rawName.replace(/&(amp|quot|apos|#39|lt|gt);/g,(_,k)=>known[k]);
            if(name.length<=160&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(name))filename=name;
        }
    }
    const pad=match[2].endsWith('==')?2:match[2].endsWith('=')?1:0;
    return {base64:match[2],bytes:match[2].length/4*3-pad,mime,filename};
}
function inspect(fragment,item,budget){
    try{
        if(!['attachment','video'].includes(item?.kind)||item.rawHashScope!=='subtree'||item.editorRange?.unit!=='utf16-code-unit')fail();
        const {start,end}=item.editorRange;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>fragment.length)fail();
        if(end-start>MAX_MARKUP||budget.count>=budget.maxCount)return {state:'budget'};
        budget.count++;
        const raw=fragment.slice(start,end);
        if(hash(raw)!==item.rawHash||item.rawHash!==item.subtreeHash)fail();
        const p=parseRaw(raw,item.kind);
        if(p.bytes>MAX_BYTES||p.bytes>budget.remaining)return {state:'budget'};
        budget.remaining-=p.bytes;
        const bytes=Buffer.from(p.base64,'base64');
        if(bytes.length!==p.bytes||bytes.toString('base64')!==p.base64)fail();
        return {state:'embedded-bytes',recordHash:item.rawHash,kind:item.kind,payloadHash:hash(bytes),bytes:bytes.length,declaredMime:p.mime,downloadName:p.filename};
    }catch{return {state:bullet};}
}
function createEmbeddedPayloadBudget({maxBytes=4*1024*1024,maxCount=32}={}){
    if(!Number.isSafeInteger(maxBytes)||maxBytes<0||maxBytes>8*1024*1024||!Number.isSafeInteger(maxCount)||maxCount<1||maxCount>64)throw Error('Invalid embedded payload budget.');
    const b={remaining:maxBytes,count:0,maxCount};
    return {preview:(fragment,item)=>inspect(fragment,item,b)};
}
module.exports={createEmbeddedPayloadBudget,MAX_BYTES};
