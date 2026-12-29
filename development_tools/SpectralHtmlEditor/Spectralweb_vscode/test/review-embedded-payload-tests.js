'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {createEmbeddedPayloadBudget,MAX_BYTES}=require('../lib/reviewEmbeddedPayload'),view=require('../media/review-payload');
const hash=x=>createHash('sha256').update(x).digest('hex');
const att=(data,filename='file.bin',suffix='')=>'<a id="attachment-1" class="spectral-attachment" download="'+filename+'" href="data:application/octet-stream;base64,'+data+'"'+suffix+'>download</a>';
const vid=(data,suffix='')=>'<video id="v" controls="" preload="metadata" src="data:video/webm;base64,'+data+'"'+suffix+'></video>';
function item(raw,kind){return {kind,rawHashScope:'subtree',rawHash:hash(raw),subtreeHash:hash(raw),editorRange:{unit:'utf16-code-unit',start:0,end:raw.length}};}
const preview=(raw,kind='attachment',budget=createEmbeddedPayloadBudget())=>budget.preview(raw,item(raw,kind));
module.exports=test=>{
    test('embedded attachment and video evidence hashes exact bounded bytes without returning data or opening media',()=>{
        const b=Buffer.from([0,1,255,32]),raw=att(b.toString('base64'),'report &amp; data.bin'),d=preview(raw);
        assert.deepEqual(d,{state:'embedded-bytes',recordHash:hash(raw),kind:'attachment',payloadHash:hash(b),bytes:4,declaredMime:'application/octet-stream',downloadName:'report & data.bin'});
        assert.ok(view.verify(d,hash(raw),'attachment'));assert.ok(!JSON.stringify(d).includes(b.toString('base64')));
        const video=vid(b.toString('base64'));const r=preview(video,'video');assert.equal(r.state,'embedded-bytes');assert.equal(r.payloadHash,hash(b));
        assert.equal(r.declaredMime,'video/webm');assert.equal(r.downloadName,null);
        assert.ok(view.describe(r).some(x=>x.includes('format and safety not certified')));
        assert.equal(preview(att('')).bytes,0);
    });
    test('embedded payload descriptor separates same decoded bytes from filename changes, rejects mismatched or forged evidence',()=>{
        const a=att('AA==','old.bin'),b=att('AA==','new.bin'),c=att('AQ==','new.bin'),x=preview(a),y=preview(b),z=preview(c);
        assert.match(view.compare(x,hash(a),y,hash(b),'attachment').join(' '),/bytes identical.*download name changed/);
        assert.match(view.compare(y,hash(b),z,hash(c),'attachment').join(' '),/bytes changed/);
        assert.throws(()=>view.compare(x,hash(b),y,hash(b),'attachment'));
        assert.throws(()=>view.compare(x,hash(a),{...y,bytes:y.bytes+1},hash(b),'attachment'));
        assert.throws(()=>view.verify({...x,raw:'data:...'},hash(a),'attachment'));
        assert.throws(()=>view.verify({...x,downloadName:'x\u202e'},hash(a),'attachment'));
        const unsafe=preview(att('AA==','file\u202eexe'));assert.equal(unsafe.state,'embedded-bytes');assert.equal(unsafe.downloadName,null);
    });
    test('embedded payload evidence refuses malformed/noncanonical/remote or active/nested markup and incorrect record hashes',()=>{
        for(const raw of [att('AB=='),att('A==='),att('a b='),att('AA='),att('AA==','a',' onclick="bad()"'),att('AA==','x',' href="data:text/plain;base64,YQ=="'),
            att('AA==').replace('data:application/octet-stream;base64,AA==','https://example.invalid/file'),att('AA==').replace('download</a>','<img src="https://example.invalid">download</a>'),
            att('AA==').replace('spectral-attachment','normal-link')])
            assert.equal(preview(raw).state,'unavailable');
        for(const raw of [vid('AA==').replace('data:video/webm;base64,AA==','blob:temp'),vid('AA==',' autoplay=""'),vid('AA==').replace('</video>','<source src="https://example.invalid/no"></video>'),vid('AA==',' data-spectral-video-src="data:video/webm;base64,AA=="')])
            assert.equal(preview(raw,'video').state,'unavailable');
        const raw=att('AA=='),row=item(raw,'attachment');row.rawHash='0'.repeat(64);
        assert.equal(createEmbeddedPayloadBudget().preview(raw,row).state,'unavailable');
    });
    test('embedded byte evidence is individually and cumulatively bounded',()=>{
        const too=att(Buffer.alloc(MAX_BYTES+1,1).toString('base64'));assert.equal(preview(too).state,'budget');
        const b=createEmbeddedPayloadBudget({maxBytes:2,maxCount:2});
        assert.equal(preview(att('AA=='),'attachment',b).state,'embedded-bytes');
        assert.equal(preview(att('AAE='),'attachment',b).state,'budget');
        assert.equal(preview(att('AA=='),'attachment',b).state,'budget');
        assert.throws(()=>createEmbeddedPayloadBudget({maxBytes:99999999}));
    });
};
