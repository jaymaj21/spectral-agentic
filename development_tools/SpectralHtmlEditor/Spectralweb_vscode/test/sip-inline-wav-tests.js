'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const digest=b=>createHash('sha256').update(b).digest('hex');
function wav({channels=1,sampleRate=8000,frames=8}={}){
    const b=Buffer.alloc(44+frames*channels*2);
    b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(channels,22);
    b.writeUInt32LE(sampleRate,24);b.writeUInt32LE(sampleRate*channels*2,28);
    b.writeUInt16LE(channels*2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);
    for(let i=44;i<b.length;i+=2)b.writeInt16LE((i%31)-15,i);
    return b;
}
const payload=(bytes=wav(),id='audio',alt='Audio & "literal" 🦉')=>({kind:'media',presentation:'audio',asset:{kind:'inline',mime:'audio/wav',base64:bytes.toString('base64'),sha256:digest(bytes)},alt,...(id?{id}:{})});
module.exports=test=>{
    test('inline WAV validates exact canonical PCM samples and creates only closed native audio controls',()=>{
        const {prepareInlineWav}=require('../lib/sipInlineWav'),wire=require('../media/sipInlineWav');
        for(const channels of [1,2])for(const sampleRate of [8000,16000,44100,48000]){
            const bytes=wav({channels,sampleRate,frames:37}),r=prepareInlineWav(payload(bytes),'audio');
            assert.deepEqual(r.descriptor,{kind:'wav',id:'audio',base64:bytes.toString('base64'),channels,sampleRate,frames:37,alt:'Audio & "literal" 🦉'});
            assert.equal(r.originalSha256,digest(bytes));assert.equal(r.seconds,37/sampleRate);
            const node=wire.createNode({createElement:tag=>({tag,attrs:{},setAttribute(k,v){this.attrs[k]=v;}})},r.descriptor);
            assert.equal(node.tag,'audio');assert.deepEqual(Object.keys(node.attrs),['id','src','aria-label','controls','preload','contenteditable']);
            assert.equal(node.attrs.src,'data:audio/wav;base64,'+bytes.toString('base64'));assert.equal(node.attrs.controls,'');assert.equal(node.attrs.preload,'metadata');
            assert.match(r.markup,/aria-label="Audio &amp; &quot;literal&quot; 🦉" controls="" preload="metadata" contenteditable="false"><\/audio>$/);
        }
    });
    test('WAV rejects noncanonical RIFF, compressed/extended formats, oversized/trailing/nonaligned or hash/encoding mismatch',()=>{
        const {prepareInlineWav}=require('../lib/sipInlineWav'),wire=require('../media/sipInlineWav');
        const valid=wav(),invalid=[Buffer.alloc(0),valid.subarray(0,43),Buffer.concat([valid,Buffer.from('JUNK')]),wav({channels:3}),wav({sampleRate:7999}),wav({sampleRate:48001}),wav({frames:0}),wav({frames:196587})];
        for(const [at,value,size] of [[4,55,4],[16,18,4],[20,3,2],[20,17,2],[28,19000,4],[32,4,2],[34,8,2],[40,3,4]]){
            const b=Buffer.from(valid);size===4?b.writeUInt32LE(value,at):b.writeUInt16LE(value,at);invalid.push(b);
        }
        for(const at of [0,8,12,36]){const b=Buffer.from(valid);b[at]^=1;invalid.push(b);}
        for(const b of invalid)assert.throws(()=>prepareInlineWav(payload(b),'audio'),e=>['UNSAFE_CONTENT','LIMIT'].includes(e.code));
        const p=payload(),a=p.asset;
        for(const bad of [{...p,filename:'x.wav'},{...p,presentation:'image'},{...p,asset:{kind:'staged',handle:'a'}},{...p,asset:{...a,mime:'audio/mpeg'}},
            {...p,asset:{...a,sha256:'0'.repeat(64)}},{...p,asset:{...a,base64:a.base64+'\n'}},{...p,asset:{...a,path:'/tmp/audio'}},{...p,url:'https://invalid.example'},{...p,alt:'<bad>'}])assert.throws(()=>prepareInlineWav(bad,'audio'));
        const d=prepareInlineWav(p,'audio').descriptor;
        for(const bad of [{...d,frames:999},{...d,sampleRate:44100},{...d,channels:2},{...d,autoplay:true},{...d,alt:'<bad>'},{...d,base64:'https://invalid.example'},...invalid.slice(1).map(b=>({...d,base64:b.toString('base64')}))])
            assert.throws(()=>wire.createNode({createElement(){assert.fail('must not create DOM');}},bad),/Invalid closed/);
    });
    test('larger staged WAV uses separate host and browser descriptor, exact limits, no inline widening',()=>{
        const {prepareInlineWav,prepareStagedWav}=require('../lib/sipInlineWav'),wire=require('../media/sipInlineWav');
        const thirty=wav({sampleRate:16000,frames:480000}),max=wav({channels:2,sampleRate:48000,frames:262133});
        assert.equal(max.length,1048576);
        for(const bytes of [thirty,max]){
            assert.throws(()=>prepareInlineWav(payload(bytes),'audio'),e=>e.code==='LIMIT');
            const r=prepareStagedWav(payload(bytes),'audio');assert.equal(r.descriptor.kind,'staged-wav');assert.equal(r.originalSha256,digest(bytes));
            assert.equal(wire.validate(r.descriptor).base64,bytes.toString('base64'));
            for(const bad of [{...r.descriptor,kind:'wav'},{...r.descriptor,frames:r.descriptor.frames+1},{...r.descriptor,autoplay:true},{...r.descriptor,base64:r.descriptor.base64+'='}])
                assert.throws(()=>wire.validate(bad),/Invalid closed/);
            assert.ok(r.markup.startsWith('<audio ')&&!r.markup.includes('staged-wav'));
        }
        for(const bytes of [wav({sampleRate:16000,frames:480001}),wav({channels:2,sampleRate:48000,frames:262134})])
            assert.throws(()=>prepareStagedWav(payload(bytes),'audio'),e=>e.code==='LIMIT');
        const malformed=Buffer.from(thirty);malformed[0]|=128;
        assert.throws(()=>prepareStagedWav(payload(malformed),'audio'),e=>e.code==='UNSAFE_CONTENT');
        const small=payload(),inline=prepareInlineWav(small,'audio'),stage=prepareStagedWav(small,'audio');assert.equal(inline.markup,stage.markup);
    });
    test('mixed typed WAV and note preview preserve exact source projection and inventory with duration budget',()=>{
        const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview'),{createEditorBoundaryIndex,inspectEditorHtml}=require('../lib/semanticRichDiff');
        const source='alpha 🦉 beta;\r\nsecond;',html='alpha 🦉 beta;<br>second;',target={kind:'index',space:'source',index:'1.8',affinity:'after-rich'};
        const items=[{target,payload:payload()},{target,payload:{kind:'note',id:'message',text:'note'}}];
        const result=previewStaticRichBatch(source,html,items);
        assert.equal(result.plans[0].descriptor.kind,'wav');assert.equal(createEditorBoundaryIndex(result.editorHtml).raw,createEditorBoundaryIndex(html).raw);
        const inv=inspectEditorHtml('<div id="editor">'+result.editorHtml+'</div>',{sourceText:source,sourceByteHash:digest(source)});
        assert.equal(inv.inventory.find(a=>a.id==='audio').kind,'audio');assert.equal(inv.projectionVerified,true);
        const bytes=wav({frames:176000}),large=[0,1,2].map(i=>({target,payload:payload(bytes,'audio'+i)}));
        assert.equal(previewStaticRichBatch(source,html,large.slice(0,2)).plans.length,2);
        assert.throws(()=>previewStaticRichBatch(source,html,large),e=>e.code==='LIMIT');
    });
};
module.exports.wav=wav;
module.exports.payload=payload;
