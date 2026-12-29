'use strict';
const SpectralReviewAudio=(()=>{
    // Closed renderer-only descriptor. Values become text, numeric SVG
    // geometry or a fixed local PCM data URI, never original markup.
    const MAX_PLAYBACK_BYTES=192*1024,MAX_BYTES=1048576,MAX_BINS=64;
    const wire=typeof module==='object'&&module.exports?require('./sipInlineWav'):globalThis.SIPInlineWav;
    const check=ok=>{if(!ok)throw Error('Unsafe audio review preview.');};
    function verify(p,sourceHash){
        const keys=['state','sourceHash','audioHash','pcmHash','encoding','originalBytes','bytes','channels','sampleRate','frames','peaks','pcmBase64'];
        check(p&&Object.keys(p).length===keys.length&&keys.every(k=>Object.hasOwn(p,k))&&p.state==='waveform'&&
            p.sourceHash===sourceHash&&/^[a-f0-9]{64}$/.test(sourceHash??'')&&/^[a-f0-9]{64}$/.test(p.audioHash??'')&&/^[a-f0-9]{64}$/.test(p.pcmHash??'')&&['pcm16','ulaw8-java'].includes(p.encoding)&&
            Number.isSafeInteger(p.originalBytes)&&p.originalBytes>=46&&p.originalBytes<=MAX_BYTES&&
            [1,2].includes(p.channels)&&Number.isSafeInteger(p.sampleRate)&&p.sampleRate>=8000&&p.sampleRate<=48000&&
            Number.isSafeInteger(p.frames)&&p.frames>=1&&p.frames/p.sampleRate<=30&&
            Number.isSafeInteger(p.bytes)&&p.bytes===44+p.frames*2*p.channels&&p.bytes<=MAX_BYTES&&
            Array.isArray(p.peaks)&&p.peaks.length===Math.min(MAX_BINS,p.frames)&&p.peaks.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=32768));
        check(p.encoding==='pcm16'?p.originalBytes===p.bytes&&p.audioHash===p.pcmHash:p.channels===1&&p.sampleRate===16000&&p.originalBytes===46+p.frames);
        if(p.pcmBase64===null)return true;
        check(p.bytes<=MAX_PLAYBACK_BYTES&&typeof p.pcmBase64==='string');
        wire.validate({kind:'wav',id:'spectral-review-audio',base64:p.pcmBase64,channels:p.channels,sampleRate:p.sampleRate,frames:p.frames,alt:'Embedded PCM audio preview'});
        const bytes=atob(p.pcmBase64);check(bytes.length===p.bytes&&btoa(bytes)===p.pcmBase64);
        const peaks=Array(p.peaks.length).fill(0);
        for(let f=0;f<p.frames;f++){
            const bin=Math.floor(f*peaks.length/p.frames);
            for(let ch=0;ch<p.channels;ch++){
                const i=44+2*(f*p.channels+ch);let v=bytes.charCodeAt(i)+256*bytes.charCodeAt(i+1);if(v>=32768)v-=65536;
                peaks[bin]=Math.max(peaks[bin],Math.abs(v));
            }
        }
        check(peaks.every((v,i)=>v===p.peaks[i]));return true;
    }
    const requireValid=(ok)=>{if(!ok)throw Error('Inconsistent audio comparison evidence.');};
    function compare(left,leftRawHash,right,rightRawHash){
        verify(left,leftRawHash);verify(right,rightRawHash);
        const originalEqual=left.audioHash===right.audioHash,decodedEqual=left.pcmHash===right.pcmHash;
        const sameTimeline=left.channels===right.channels&&left.sampleRate===right.sampleRate&&left.frames===right.frames;
        if(originalEqual)requireValid(decodedEqual&&left.encoding===right.encoding&&left.originalBytes===right.originalBytes);
        if(decodedEqual)requireValid(sameTimeline&&left.bytes===right.bytes&&left.peaks.length===right.peaks.length&&left.peaks.every((x,i)=>x===right.peaks[i]));
        let sampleDelta=null,envelopeDelta=null;
        if(sameTimeline){
            const bins=left.peaks.length;requireValid(bins===right.peaks.length);
            const changes=left.peaks.map((x,i)=>Math.abs(x-right.peaks[i]));
            envelopeDelta=Object.freeze({bins,changedBins:changes.filter(x=>x!==0).length,peakDifference:Math.max(...changes)});
            if(left.pcmBase64!==null&&right.pcmBase64!==null){
                // The same bounded playback descriptors are independently checked
                // for canonical PCM, exact header/frame count and peak envelope.
                // Actual per-sample comparison, not a heuristic content match.
                const a=atob(left.pcmBase64),b=atob(right.pcmBase64),count=left.frames*left.channels;
                requireValid(a.length===b.length&&a.length===44+2*count);
                const signed=(s,i)=>{let v=s.charCodeAt(i)+256*s.charCodeAt(i+1);return v>=32768?v-65536:v;};
                let different=0,peakDifference=0,sumSquares=0;
                for(let i=0;i<count;i++){
                    const delta=Math.abs(signed(a,44+2*i)-signed(b,44+2*i));if(delta)different++;
                    peakDifference=Math.max(peakDifference,delta);sumSquares+=delta*delta;
                }
                // Equal canonical PCM bytes must have equal host digest; equal
                // claimed digests must not conceal a real differing sample.
                requireValid(Number.isSafeInteger(sumSquares)&&((a===b)===decodedEqual)&&((different===0)===(a===b)));
                sampleDelta=Object.freeze({samples:count,differentSamples:different,peakDifference,sumSquares,rmsDifference:Math.sqrt(sumSquares/count)});
            }
        }
        return Object.freeze({originalEqual,decodedEqual,sameTimeline,leftDuration:left.frames/left.sampleRate,rightDuration:right.frames/right.sampleRate,
            leftEncoding:left.encoding,rightEncoding:right.encoding,leftRate:left.sampleRate,rightRate:right.sampleRate,leftChannels:left.channels,rightChannels:right.channels,
            sampleDelta,envelopeDelta});
    }
    function describe(c){
        const first=c.originalEqual?'Original audio bytes identical (markup/context may have changed).':c.decodedEqual?'Original audio encoding/bytes differ; verified decoded PCM digest identical.':'Original audio bytes and decoded PCM digest differ.';
        const timing=`Before ${c.leftDuration.toFixed(3)} s, ${c.leftRate} Hz, ${c.leftChannels} channel(s); after ${c.rightDuration.toFixed(3)} s, ${c.rightRate} Hz, ${c.rightChannels} channel(s).`;
        const extra=!c.sameTimeline?'Different duration, sample rate or channels; samples are not time-aligned, so no sample/envelope difference is claimed.':c.sampleDelta?`${c.sampleDelta.differentSamples.toLocaleString('en-US')} of ${c.sampleDelta.samples.toLocaleString('en-US')} time-aligned PCM samples differ; maximum absolute delta ${c.sampleDelta.peakDifference}, RMS delta ${c.sampleDelta.rmsDifference.toFixed(2)} (16-bit sample units).`:c.decodedEqual?'Host-verified decoded digest matches; individual sample comparison omitted by playback budget.':`${c.envelopeDelta.changedBins} of ${c.envelopeDelta.bins} aligned peak-envelope bins differ; exact sample comparison unavailable (waveform-only preview). Matching peaks do not establish identical recordings.`;
        return [first,timing,extra];
    }
    // The actual browser review page creates players with normal controls,
    // preload=none, no autoplay. This coordinator never calls play(). It stops
    // the previous player when another actually plays and stops a removed/hidden
    // active player on page/filter changes. A/B audition remains user-controlled.
    const contexts=new WeakMap();
    function registerPlayer(doc,player){
        if(typeof player.addEventListener!=='function'||typeof player.pause!=='function')return;
        let context=contexts.get(doc);
        const visible=p=>p.isConnected!==false&&!p.closest?.('[hidden]')&&!p.closest?.('details:not([open])');
        const pause=p=>{try{p.pause();}catch{}};
        if(!context){
            context={active:null,observer:null};contexts.set(doc,context);
            const Observer=doc.defaultView?.MutationObserver;
            if(typeof Observer==='function'&&doc.body){
                context.observer=new Observer(()=>{const active=context.active;if(active&&!visible(active)){context.active=null;pause(active);}});
                context.observer.observe(doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open']});
            }
        }
        player.addEventListener('play',()=>{
            if(!visible(player)){if(context.active===player)context.active=null;pause(player);return;}
            const previous=context.active;context.active=player;
            if(previous&&previous!==player)pause(previous);
        });
        for(const event of ['pause','ended','error'])player.addEventListener(event,()=>{if(context.active===player)context.active=null;});
    }
    function createNode(doc,p,sourceHash){
        verify(p,sourceHash);
        const box=doc.createElement('div');box.className='audio-review-preview';
        const ns='http://www.w3.org/2000/svg',svg=doc.createElementNS(ns,'svg');
        svg.setAttribute('viewBox','0 0 256 64');svg.setAttribute('role','img');svg.setAttribute('aria-label','Peak amplitude envelope of the embedded PCM audio');
        svg.setAttribute('class','audio-waveform');
        const width=256/p.peaks.length;
        for(let i=0;i<p.peaks.length;i++){
            const bar=doc.createElementNS(ns,'rect'),height=Math.max(1,Math.round(62*p.peaks[i]/32768));
            bar.setAttribute('x',String(i*width));bar.setAttribute('y',String((64-height)/2));
            bar.setAttribute('width',String(Math.max(1,width-1)));bar.setAttribute('height',String(height));bar.setAttribute('fill','currentColor');svg.append(bar);
        }
        box.append(svg);
        if(p.pcmBase64!==null){
            const player=doc.createElement('audio');player.setAttribute('controls','');player.setAttribute('preload','none');
            player.setAttribute('aria-label','Play verified embedded PCM audio');
            player.setAttribute('src','data:audio/wav;base64,'+p.pcmBase64);
            registerPlayer(doc,player);
            box.append(player);
        }
        return box;
    }
    return Object.freeze({verify,createNode,compare,describe,registerPlayer});
})();
if(typeof module==='object'&&module.exports)module.exports=SpectralReviewAudio;
