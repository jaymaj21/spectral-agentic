'use strict';
// Independent bounded webview decoder. No media URL/attributes beyond
// fixed native controls; no autoplay, loop, pathname or arbitrary HTML.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.SIPInlineWav=api;})(globalThis,()=>{
    const MAX_BYTES=393216,MAX_BASE64=524288,MAX_STAGED_BYTES=1048576,MAX_STAGED_BASE64=1398104,MAX_SECONDS=30,MAX_BATCH_SECONDS=60;
    const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const fail=()=>{throw Error('Invalid closed inline WAV descriptor.');};
    function validAlt(t){return typeof t==='string'&&Array.from(t).length<=1024&&!/[\x00-\x1f\x7f-\x9f\u00a0<>]/.test(t)&&
        Array.from(t).every(x=>{const n=x.codePointAt(0);return n<0xd800||n>0xdfff;});}
    function inspect(s,staged){
        const maxBytes=staged?MAX_STAGED_BYTES:MAX_BYTES,maxBase64=staged?MAX_STAGED_BASE64:MAX_BASE64;
        if(typeof s!=='string'||s.length<64||s.length>maxBase64||s.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(s)||/[\r\n]/.test(s))fail();
        if(s.endsWith('==')&&(alphabet.indexOf(s[s.length-3])&15)!==0||s.endsWith('=')&&!s.endsWith('==')&&(alphabet.indexOf(s[s.length-2])&3)!==0)fail();
        const length=s.length/4*3-(s.endsWith('==')?2:s.endsWith('=')?1:0);
        if(length<46||length>maxBytes)fail();
        // Only header bytes are needed to validate fixed-layout PCM;
        // the base64 grammar above validates the entire data segment.
        const b=new Uint8Array(45);let at=0;
        for(let i=0;i<60;i+=4){
            const a=alphabet.indexOf(s[i]),c=alphabet.indexOf(s[i+1]),d=alphabet.indexOf(s[i+2]),e=alphabet.indexOf(s[i+3]);
            b[at++]=(a<<2)|(c>>4);b[at++]=((c&15)<<4)|(d>>2);b[at++]=((d&3)<<6)|e;
        }
        const tag=(i,t)=>Array.from(t).every((v,j)=>b[i+j]===v.charCodeAt(0));
        const u16=i=>b[i]+256*b[i+1],u32=i=>u16(i)+65536*u16(i+2);
        if(!tag(0,'RIFF')||u32(4)!==length-8||!tag(8,'WAVEfmt ')||u32(16)!==16||u16(20)!==1||
            !tag(36,'data')||u32(40)!==length-44)fail();
        const channels=u16(22),sampleRate=u32(24),align=channels*2;
        if(![1,2].includes(channels)||sampleRate<8000||sampleRate>48000||u32(28)!==sampleRate*align||
            u16(32)!==align||u16(34)!==16||(length-44)%align!==0)fail();
        const frames=(length-44)/align;if(frames/sampleRate>MAX_SECONDS)fail();
        return {channels,sampleRate,frames};
    }
    function validate(p){
        const keys=['kind','id','base64','channels','sampleRate','frames','alt'];
        if(!p||Object.keys(p).length!==keys.length||!keys.every(k=>Object.prototype.hasOwnProperty.call(p,k))||
            !['wav','staged-wav'].includes(p.kind)||typeof p.id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(p.id)||/[\r\n]/.test(p.id)||!validAlt(p.alt))fail();
        const h=inspect(p.base64,p.kind==='staged-wav');
        if(h.channels!==p.channels||h.sampleRate!==p.sampleRate||h.frames!==p.frames)fail();
        return p;
    }
    function attributes(p){validate(p);return [['id',p.id],['src','data:audio/wav;base64,'+p.base64],['aria-label',p.alt],['controls',''],['preload','metadata'],['contenteditable','false']];}
    const escape=t=>t.replace(/&/g,'&amp;').replace(/"/g,'&quot;');
    function markup(p){return '<audio'+attributes(p).map(([k,v])=>' '+k+'="'+escape(v)+'"').join('')+'></audio>';}
    function createNode(document,p){const attrs=attributes(p),n=document.createElement('audio');for(const [k,v] of attrs)n.setAttribute(k,v);return n;}
    // Only the canonical fixed PCM data carrier is recognized. No src
    // URL, child source tag, autoplay, loop or author event attribute.
    function parseCanonicalMarkup(html,id){
        if(typeof html!=='string'||html.length>MAX_STAGED_BASE64+4096)return null;
        const m=/^<audio id="([A-Za-z][A-Za-z0-9_.:-]{0,127})" src="data:audio\/wav;base64,([A-Za-z0-9+/]+={0,2})" aria-label="([^"<>]*)" controls="" preload="metadata" contenteditable="false"><\/audio>$/.exec(html);
        if(!m||m[1]!==id)return null;
        const alt=m[3].replace(/&(?:amp|quot);/g,x=>x==='&amp;'?'&':'"'),staged=m[2].length>MAX_BASE64;
        try{
            const h=inspect(m[2],staged),p={kind:staged?'staged-wav':'wav',id,base64:m[2],channels:h.channels,sampleRate:h.sampleRate,frames:h.frames,alt};
            return markup(p)===html?p:null;
        }catch{return null;}
    }
    return {MAX_BYTES,MAX_BASE64,MAX_STAGED_BYTES,MAX_STAGED_BASE64,MAX_SECONDS,MAX_BATCH_SECONDS,validate,markup,createNode,parseCanonicalMarkup};
});
