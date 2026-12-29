'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {wav,payload}=require('./sip-inline-wav-tests');
const {prepareInlineWav,prepareStagedWav}=require('../lib/sipInlineWav');
const {previewWav,createAudioReviewBudget}=require('../lib/reviewAudioPreview');
const browser=require('../media/review-audio');
const {declareMediaContext,capturedMediaMarkup}=require('../lib/mediaContextEvidence');
const sha=x=>createHash('sha256').update(x).digest('hex');
const item=(raw,id='audio')=>({kind:'audio',id,bytes:Buffer.byteLength(raw),rawHash:sha(raw),subtreeHash:sha(raw),rawHashScope:'subtree',editorRange:{start:0,end:raw.length,unit:'utf16-code-unit'}});
const typed=(bytes=wav(),id='audio')=>(bytes.length>393216?prepareStagedWav:prepareInlineWav)(payload(bytes,id),id).markup;
function fakeDoc(){
    const mk=tag=>({tag,attrs:{},children:[],setAttribute(k,v){this.attrs[k]=v;},append(...xs){this.children.push(...xs);}});
    return {createElement:mk,createElementNS:(_ns,tag)=>mk(tag)};
}
// Actual odd-frame Java Sound ULAW output from synthetic diagnostic PCM;
// independently decoded by Java AudioSystem to exact PCM WAV. No recording
// or third-party audio used.
const voiceB64='UklGRocAAABXQVZFZm10IBIAAAAHAAEAgD4AAIA+AAABAAgAAABkYXRhYQAAAC8vMTI0NTc4Ojs9PkBDRklMT1VbY2/2593X0c3Kx8TBv728urm3trSzsbCvrq2trKuqqamop6ampaSjo6KhoKCfn56enp2dnZycm5ubmpqamZmYmJiXl5aWlpWVlZSUk5M=';
const voiceMarkup=(id='recorded')=>'<audio controls="" preload="metadata" src="data:audio/wav;base64,'+voiceB64+'" style="width: 220px; height: 28px; vertical-align: middle;" id="'+id+'"></audio>';
module.exports=test=>{
    test('actual Java Sound native voice WAV is decoded arithmetically to the independently verified PCM waveform and player',()=>{
        const raw=voiceMarkup(),p=previewWav(raw,item(raw,'recorded'));
        assert.equal(p.state,'waveform');assert.equal(p.encoding,'ulaw8-java');assert.equal(p.originalBytes,143);assert.equal(p.bytes,238);assert.equal(p.frames,97);
        assert.equal(p.audioHash,'4f38802d6fd026ab92dc24722447f699aff77c8340af5e530e8f65411aa866d6');
        assert.equal(p.pcmHash,'43856b39bd9eac26b78ca45d6a12ea6aa604cebce98268fbaf57ab59625a7f57');
        assert.equal(sha(Buffer.from(p.pcmBase64,'base64')),p.pcmHash);
        const node=browser.createNode(fakeDoc(),p,sha(raw));assert.equal(node.children[1].attrs.src,'data:audio/wav;base64,'+p.pcmBase64);
        const bad=raw.replace(' controls=""',' controls="" autoplay=""');assert.equal(previewWav(bad,item(bad,'recorded')).state,'unavailable');
        const hostile=Buffer.from(voiceB64,'base64');hostile.writeUInt32LE(9999,24);
        const malformed=raw.replace(voiceB64,hostile.toString('base64'));assert.equal(previewWav(malformed,item(malformed,'recorded')).state,'unavailable');
        const extra=Buffer.concat([Buffer.from(voiceB64,'base64'),Buffer.from('junk')]);extra.writeUInt32LE(extra.length-8,4);
        const trailing=raw.replace(voiceB64,extra.toString('base64'));assert.equal(previewWav(trailing,item(trailing,'recorded')).state,'unavailable');
    });
    test('canonical PCM review reveals actual peak envelope and only bounded closed playback controls',()=>{
        const b=wav({channels:2,frames:4});
        [-32768,120,400,900,-800,200,1,250].forEach((v,i)=>b.writeInt16LE(v,44+i*2));
        const raw=typed(b),p=previewWav(raw,item(raw));
        assert.equal(p.state,'waveform');assert.deepEqual(p.peaks,[32768,900,800,250]);assert.equal(p.frames,4);
        assert.equal(p.pcmBase64,b.toString('base64'));assert.equal(p.audioHash,sha(b));
        const node=browser.createNode(fakeDoc(),p,sha(raw));
        assert.equal(node.children[0].tag,'svg');assert.equal(node.children[0].children.length,4);
        assert.equal(node.children[1].tag,'audio');assert.deepEqual(Object.keys(node.children[1].attrs),['controls','preload','aria-label','src']);
        assert.equal(node.children[1].attrs.preload,'none');assert.equal(node.children[1].attrs.src,'data:audio/wav;base64,'+b.toString('base64'));
    });
    test('safe waveform accepts verified typed captured WAV and strips the declaration rather than loading original HTML',()=>{
        const canonical=typed(),context=declareMediaContext(sha('source'),'audio','wav',canonical);
        const raw=capturedMediaMarkup(canonical,context);assert.notEqual(raw,canonical);
        const p=previewWav(raw,item(raw));assert.equal(p.state,'waveform');assert.equal(p.audioHash,sha(wav()));assert.equal(p.sourceHash,sha(raw));
    });
    test('long canonical audio is waveform-only; budget separates validation work and playback payload',()=>{
        const long=wav({frames:140000}),raw=typed(long),p=previewWav(raw,item(raw));
        assert.equal(p.state,'waveform');assert.equal(p.peaks.length,64);assert.equal(p.pcmBase64,null);
        const n=browser.createNode(fakeDoc(),p,sha(raw));assert.equal(n.children.length,1);
        const small=typed(),budget=createAudioReviewBudget({maxCount:2,maxInputBytes:10000,maxPlaybackChars:120});
        const a=budget.preview(small,item(small)),b=budget.preview(small,item(small)),c=budget.preview(small,item(small));
        assert.equal(a.state,'waveform');assert.ok(a.pcmBase64);assert.equal(b.pcmBase64,null);assert.equal(c.state,'budget');
        assert.equal(budget.count(),2);
    });
    test('audio review never follows URLs or original media event/autoplay/child markup, unsafe codec or forged inventory',()=>{
        const valid=typed(),bad=[valid.replace('data:audio/wav;base64,','https://example.invalid/'),
            valid.replace(' controls=""',' autoplay="" controls=""'),valid.replace(' controls=""',' onerror="alert(1)" controls=""'),
            valid.replace('</audio>','<source src="https://example.invalid/"></audio>'),valid.replace('audio/wav','audio/mpeg')];
        for(const raw of bad)assert.equal(previewWav(raw,item(raw)).state,'unavailable');
        assert.equal(previewWav(valid,{...item(valid),rawHash:'0'.repeat(64)}).state,'unavailable');
        const b=wav();b.writeUInt16LE(3,20);
        const raw=valid.replace(wav().toString('base64'),b.toString('base64'));assert.equal(previewWav(raw,item(raw)).state,'unavailable');
    });
    test('browser audio review independently refuses forged peak or PCM descriptor and never creates arbitrary nodes',()=>{
        const raw=typed(),p=previewWav(raw,item(raw));
        const bad=[{...p,frames:p.frames+1},{...p,peaks:p.peaks.map(()=>32768)},{...p,pcmBase64:'https://example.invalid'},
            {...p,autoplay:true},{...p,bytes:p.bytes+1},{...p,sourceHash:'0'.repeat(64)}];
        for(const q of bad)assert.throws(()=>browser.createNode({createElement(){assert.fail('unsafe node');}},q,sha(raw)),/Unsafe audio|Invalid closed/);
    });
};

module.exports.voiceMarkup=voiceMarkup;
