'use strict';
// Read-only native review of canonical embedded PCM16 WAV. Do not execute
// original audio markup or load network/local-file URLs. Only typed,
// independently validated audio bytes are eligible for bounded playback;
// longer clips retain a bounded waveform/metadata summary.
const {createHash}=require('node:crypto');
const {recognizeCanonicalTypedMedia,MAX_WAV_MARKUP}=require('./canonicalTypedMedia');
const {stripMediaContextSuffix,parseMediaContext}=require('./mediaContextEvidence');
const {MAX_BYTES,MAX_STAGED_BYTES}=require('../media/sipInlineWav');
const {prepareInlineWav,prepareStagedWav}=require('./sipInlineWav');
const hash=x=>createHash('sha256').update(x).digest('hex');
const MAX_PLAYBACK_BYTES=192*1024,MAX_BINS=64;
function pcmPeaks(bytes,channels,frames){
    const bins=Math.min(MAX_BINS,frames),peaks=Array(bins).fill(0);
    for(let f=0;f<frames;f++){
        const bin=Math.floor(f*bins/frames);
        for(let ch=0;ch<channels;ch++)peaks[bin]=Math.max(peaks[bin],Math.abs(bytes.readInt16LE(44+2*(f*channels+ch))));
    }
    return peaks;
}
// Actual legacy native recorder creates an audio controls="" preload="metadata"
// element with a fixed passive style and an embedded Java Sound WAV. Refuse
// arbitrary attributes, child elements, events, codec/URL and unknown chunks.
function passiveRecordedWav(raw,id){
    if(!/^<audio(?:\s|>)/.test(raw))return null;
    const attrs=new Map();let i=6;
    while(i<raw.length){
        const end=/^\s*>\s*<\/audio>$/.exec(raw.slice(i));if(end){i=raw.length;break;}
        const m=/^\s+([a-z][a-z0-9-]*)\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/.exec(raw.slice(i));
        if(!m||attrs.has(m[1])||!['id','controls','preload','src','style','contenteditable','aria-label'].includes(m[1]))return null;
        const value=m[2]??m[3];if(m[1]!=='src'&&value.length>2048)return null;
        attrs.set(m[1],value);i+=m[0].length;
    }
    if(i!==raw.length||!raw.endsWith('</audio>')||(attrs.get('id')??null)!==(id??null)||attrs.get('controls')!==''||
        !['metadata','none'].includes(attrs.get('preload'))||attrs.has('contenteditable')&&attrs.get('contenteditable')!=='false'||
        attrs.has('style')&&attrs.get('style')!=='width: 220px; height: 28px; vertical-align: middle;')return null;
    const match=/^data:audio\/wav;base64,([A-Za-z0-9+/=]+)$/.exec(attrs.get('src')??'');
    if(!match||match[1].length>Math.ceil(MAX_STAGED_BYTES/3)*4)return null;
    const bytes=Buffer.from(match[1],'base64');
    return bytes.length<=MAX_STAGED_BYTES&&bytes.toString('base64')===match[1]?bytes:null;
}
function canonicalPcm(bytes){
    const payload={kind:'media',presentation:'audio',id:'review-pcm',alt:'Verified PCM',asset:{kind:'inline',mime:'audio/wav',base64:bytes.toString('base64'),sha256:hash(bytes)}};
    (bytes.length>MAX_BYTES?prepareStagedWav:prepareInlineWav)(payload,'review-pcm');
    return bytes;
}
// Exactly the Java Sound ULAW recorder format (16 kHz mono, fmt=18,
// tag=7, no extension or extra chunks, data immediately follows fmt).
// Java writes an unpadded odd-sized data chunk; accept only its exact EOF.
// Decode G.711 mu-law arithmetically, never pass the original codec to
// a browser. The newly encoded PCM must pass the same strict typed gate.
function decodeNativeVoice(bytes){
    if(bytes.length<47||!bytes.subarray(0,4).equals(Buffer.from('RIFF'))||bytes.readUInt32LE(4)!==bytes.length-8||
        !bytes.subarray(8,16).equals(Buffer.from('WAVEfmt '))||bytes.readUInt32LE(16)!==18||
        bytes.readUInt16LE(20)!==7||bytes.readUInt16LE(22)!==1||bytes.readUInt32LE(24)!==16000||
        bytes.readUInt32LE(28)!==16000||bytes.readUInt16LE(32)!==1||bytes.readUInt16LE(34)!==8||bytes.readUInt16LE(36)!==0||
        !bytes.subarray(38,42).equals(Buffer.from('data'))||bytes.readUInt32LE(42)!==bytes.length-46)
        throw Error('Unsupported legacy voice WAV.');
    const n=bytes.length-46;if(n>16000*30||44+n*2>MAX_STAGED_BYTES)throw Error('Voice preview limit.');
    const pcm=Buffer.alloc(44+n*2);pcm.write('RIFF');pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);
    pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(16000,24);
    pcm.writeUInt32LE(32000,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);pcm.write('data',36);pcm.writeUInt32LE(n*2,40);
    for(let i=0;i<n;i++){
        const u=(~bytes[i+46])&255,mag=(((u&15)*8+132)<<((u>>4)&7))-132;
        pcm.writeInt16LE(u&128?-mag:mag,44+i*2);
    }
    return canonicalPcm(pcm);
}
function previewWav(fragment,item,{playback=true}={}){
    try{
        if(item?.kind!=='audio'||item.rawHashScope!=='subtree'||item.editorRange?.unit!=='utf16-code-unit')throw Error();
        const {start,end}=item.editorRange;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>fragment.length||end-start>MAX_WAV_MARKUP)throw Error();
        const raw=fragment.slice(start,end);
        if(hash(raw)!==item.rawHash||item.rawHash!==item.subtreeHash)throw Error();
        let typed=raw;
        if(raw.includes(' data-spectral-media-context="')){
            const stripped=stripMediaContextSuffix(raw);
            if(!stripped||parseMediaContext(stripped.declaration)?.kind!=='wav')throw Error();
            typed=stripped.markup;
        }
        let original,b,encoding='pcm16';
        if(recognizeCanonicalTypedMedia(typed,item.id,'wav')){
            const encoded=/ src="data:audio\/wav;base64,([A-Za-z0-9+/=]+)"/.exec(typed)?.[1];
            if(!encoded)throw Error();
            original=b=Buffer.from(encoded,'base64');
            if(b.length>MAX_STAGED_BYTES||b.toString('base64')!==encoded)throw Error();
        }else{
            // Only the known passive legacy editor audio element; no
            // arbitrary media source or original audio markup enters UI.
            if(typed!==raw)throw Error();
            original=passiveRecordedWav(raw,item.id);
            if(!original)throw Error();
            try{b=canonicalPcm(original);}catch(_){b=decodeNativeVoice(original);encoding='ulaw8-java';}
        }
        const channels=b.readUInt16LE(22),sampleRate=b.readUInt32LE(24),frames=(b.length-44)/(2*channels);
        const pcmBase64=playback&&b.length<=Math.min(MAX_BYTES,MAX_PLAYBACK_BYTES)?b.toString('base64'):null;
        return {state:'waveform',sourceHash:item.rawHash,audioHash:hash(original),pcmHash:hash(b),encoding,originalBytes:original.length,bytes:b.length,channels,sampleRate,frames,
            peaks:pcmPeaks(b,channels,frames),pcmBase64};
    }catch(_){return {state:'unavailable'};}
}
// Independent per-overview/page budgets also cap failed validation work.
function createAudioReviewBudget({maxCount=4,maxInputBytes=2*1024*1024,maxPlaybackChars=256*1024}={}){
    let attempts=0,inputBytes=0,playbackChars=0,shown=0;
    return {
        preview(fragment,item){
            const size=item?.bytes;
            if(!Number.isSafeInteger(size)||size<1)return {state:'unavailable'};
            if(attempts>=maxCount||inputBytes+size>maxInputBytes)return {state:'budget'};
            attempts++;inputBytes+=size;
            const p=previewWav(fragment,item,{playback:playbackChars<maxPlaybackChars});
            if(p.state!=='waveform')return p;
            shown++;
            if(p.pcmBase64!==null){
                if(playbackChars+p.pcmBase64.length>maxPlaybackChars)p.pcmBase64=null;
                else playbackChars+=p.pcmBase64.length;
            }
            return p;
        },
        count:()=>shown
    };
}
module.exports={previewWav,pcmPeaks,createAudioReviewBudget,decodeNativeVoice,MAX_PLAYBACK_BYTES,MAX_BINS};
