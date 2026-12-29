'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{createHash}=require('node:crypto'),{compare,describe,registerPlayer}=require('../media/review-audio');
const web=path.resolve(__dirname,'..'),{wav,payload}=require(path.join(web,'test/sip-inline-wav-tests')),{prepareInlineWav,prepareStagedWav}=require(path.join(web,'lib/sipInlineWav')),{previewWav}=require(path.join(web,'lib/reviewAudioPreview')),{voiceMarkup}=require(path.join(web,'test/review-audio-preview-tests'));
const {declareMediaContext,capturedMediaMarkup}=require(path.join(web,'lib/mediaContextEvidence'));
const sha=s=>createHash('sha256').update(s).digest('hex');
const item=(raw,id='audio')=>({kind:'audio',id,bytes:Buffer.byteLength(raw),rawHash:sha(raw),subtreeHash:sha(raw),rawHashScope:'subtree',editorRange:{start:0,end:raw.length,unit:'utf16-code-unit'}});
const typed=(bytes,id='audio')=>(bytes.length>393216?prepareStagedWav:prepareInlineWav)(payload(bytes,id),id).markup;
const desc=(raw,id='audio')=>previewWav(raw,item(raw,id));
module.exports=test=>{
    test('verified audio comparison checks actual aligned PCM deltas, changed metadata and waveform-only evidence, refuses inconsistent proof',()=>{
const before=wav({channels:2,frames:4}),after=Buffer.from(before);[-32768,120,400,900,-800,200,1,250].forEach((v,i)=>before.writeInt16LE(v,44+i*2));before.copy(after);after.writeInt16LE(32767,44);after.writeInt16LE(100,50);
const rawA=typed(before),rawB=typed(after),a=desc(rawA),b=desc(rawB),delta=compare(a,sha(rawA),b,sha(rawB));
assert.equal(delta.originalEqual,false);assert.equal(delta.decodedEqual,false);assert.equal(delta.sameTimeline,true);assert.equal(delta.sampleDelta.samples,8);assert.equal(delta.sampleDelta.differentSamples,2);assert.equal(delta.sampleDelta.peakDifference,65535);assert.equal(delta.sampleDelta.sumSquares,65535**2+800**2);assert.equal(delta.sampleDelta.rmsDifference,Math.sqrt((65535**2+800**2)/8));assert.match(describe(delta)[2],/2 of 8/);
const context=declareMediaContext(sha('source'),'audio','wav',rawA),captured=capturedMediaMarkup(rawA,context),c=desc(captured),same=compare(a,sha(rawA),c,sha(captured));assert.equal(same.originalEqual,true);assert.equal(same.decodedEqual,true);assert.equal(same.sampleDelta.differentSamples,0);assert.match(describe(same)[0],/identical/);
const recorded=voiceMarkup(),v=desc(recorded,'recorded'),decoded=typed(Buffer.from(v.pcmBase64,'base64'),'decoded'),d=desc(decoded,'decoded'),voice=compare(v,sha(recorded),d,sha(decoded));assert.equal(voice.originalEqual,false);assert.equal(voice.decodedEqual,true);assert.equal(voice.sampleDelta.differentSamples,0);assert.match(describe(voice)[0],/decoded PCM digest identical/);
const short=typed(wav({sampleRate:16000,frames:17})),different=compare(a,sha(rawA),desc(short),sha(short));assert.equal(different.sameTimeline,false);assert.equal(different.sampleDelta,null);assert.equal(different.envelopeDelta,null);assert.match(describe(different)[2],/not time-aligned/);
const longA=wav({frames:140000}),longB=Buffer.from(longA);longB.writeInt16LE(10000,44);const lrA=typed(longA),lrB=typed(longB),la=desc(lrA),lb=desc(lrB),long=compare(la,sha(lrA),lb,sha(lrB));assert.equal(la.pcmBase64,null);assert.equal(lb.pcmBase64,null);assert.equal(long.sameTimeline,true);assert.equal(long.sampleDelta,null);assert.equal(long.envelopeDelta.changedBins,1);assert.match(describe(long)[2],/waveform-only/);
assert.throws(()=>compare(a,sha(rawA),{...b,pcmHash:a.pcmHash},sha(rawB)),/Inconsistent|Unsafe/);
assert.throws(()=>compare(a,sha(rawA),{...a,pcmHash:'0'.repeat(64)},sha(rawA)),/Inconsistent|Unsafe/);
assert.throws(()=>compare(a,sha(rawA),{...b,peaks:b.peaks.map(()=>32768)},sha(rawB)),/Unsafe/);
assert.throws(()=>compare(a,sha(rawA),b,'0'.repeat(64)),/Unsafe/);
    });
    test('audio audition coordinator pauses previous, removed, hidden or collapsed player and never starts playback',()=>{
let observed,paused=[];
class Observer{constructor(fn){observed=fn;}observe(body,opts){assert.deepEqual(opts.attributeFilter,['hidden','open']);}}
const doc={body:{},defaultView:{MutationObserver:Observer}};
function player(id){const listeners={};return {id,isConnected:true,hidden:false,closed:false,paused:true,addEventListener(k,f){listeners[k]=f;},closest(q){return q==='[hidden]'?this.hidden:q==='details:not([open])'?this.closed:false;},pause(){this.paused=true;paused.push(id);listeners.pause?.();},userPlay(){this.paused=false;listeners.play?.();},userPause(){this.paused=true;listeners.pause?.();},play(){assert.fail('must never autoplay')}};}
const p=player('A'),q=player('B');registerPlayer(doc,p);registerPlayer(doc,q);p.userPlay();assert.equal(p.paused,false);q.userPlay();assert.equal(p.paused,true);assert.equal(q.paused,false);assert.deepEqual(paused,['A']);q.hidden=true;observed();assert.equal(q.paused,true);assert.deepEqual(paused,['A','B']);p.hidden=false;p.userPlay();p.isConnected=false;observed();assert.equal(p.paused,true);q.hidden=false;q.userPlay();q.closed=true;observed();assert.equal(q.paused,true);q.userPlay();assert.equal(q.paused,true);assert.deepEqual(paused,['A','B','A','B','B']);
    });
};
