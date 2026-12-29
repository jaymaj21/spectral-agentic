'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {wav}=require('./sip-inline-wav-tests'),{png}=require('./review-png-thumbnail-tests');
const sha=b=>createHash('sha256').update(b).digest('hex');
const code=c=>e=>e.code===c;
const declare=(b,mime='audio/wav')=>({mime,bytes:b.length,sha256:sha(b)});
function upload(s,b,mime,parts=[b.length]){
    const d=declare(b,mime),start=s.begin(d);let offset=0;
    for(const n of parts){
        const c=s.chunk({handle:start.handle,offset,base64:b.subarray(offset,offset+n).toString('base64')});
        offset+=n;assert.deepEqual(c,{handle:start.handle,nextOffset:offset});
    }
    assert.equal(offset,b.length);assert.deepEqual(s.seal({handle:start.handle}),{handle:start.handle,...d});
    return start.handle;
}
module.exports=test=>{
    test('staging exact PNG and PCM bytes with arbitrary aligned or single-byte chunk boundaries and private handle resolution',()=>{
        const {createAssetStore}=require('../lib/sipAssetStore'),{prepareInlineMedia}=require('../lib/sipInlineMedia');
        const s=createAssetStore(),b=wav({channels:2,sampleRate:16000,frames:31}),p=png();
        const h=upload(s,b,'audio/wav',[1,2,3,4,b.length-10]),hp=upload(s,p,'image/png',[1,p.length-1]);
        assert.notEqual(h,hp);assert.match(h,/^[A-Za-z0-9_-]{1,128}$/);
        const a=s.resolve({handle:h,presentation:'audio'}),i=s.resolve({handle:hp,presentation:'image'});
        assert.deepEqual(a,{kind:'inline',mime:'audio/wav',base64:b.toString('base64'),sha256:sha(b)});
        assert.deepEqual(i,{kind:'inline',mime:'image/png',base64:p.toString('base64'),sha256:sha(p)});
        assert.equal(prepareInlineMedia({kind:'media',presentation:'audio',alt:'',asset:a},'audio').descriptor.frames,31);
        assert.equal(prepareInlineMedia({kind:'media',presentation:'image',alt:'',asset:i},'image').descriptor.kind,'png');
        a.base64='changed';assert.equal(s.resolve({handle:h,presentation:'audio'}).base64,b.toString('base64'));
        assert.throws(()=>s.resolve({handle:h,presentation:'image'}),code('BAD_ASSET'));
        assert.throws(()=>createAssetStore().resolve({handle:h,presentation:'audio'}),code('BAD_ASSET'));s.clear();
    });
    test('staging refuses gaps, overlaps, malformed canonical base64, excess, unknown handle, pre-seal access and incomplete seal without changing valid offset',()=>{
        const {createAssetStore}=require('../lib/sipAssetStore'),s=createAssetStore(),b=wav();
        const {handle}=s.begin(declare(b));
        assert.throws(()=>s.resolve({handle,presentation:'audio'}),code('BAD_ASSET'));
        assert.throws(()=>s.seal({handle}),code('BAD_ASSET'));
        for(const [offset,base64] of [[1,'AA=='],[-1,'AA=='],[0,'AA'],[0,'AB=='],[0,'AA='],[0,'AA==\n'],[0,''],[0,'////'.repeat(200000)],[0,Buffer.alloc(b.length+1).toString('base64')]])
            assert.throws(()=>s.chunk({handle,offset,base64}),e=>['BAD_ASSET','LIMIT'].includes(e.code));
        assert.throws(()=>s.chunk({handle:'unknown',offset:0,base64:'AA=='}),code('BAD_ASSET'));
        assert.equal(s.chunk({handle,offset:0,base64:b.subarray(0,1).toString('base64')}).nextOffset,1);
        assert.throws(()=>s.chunk({handle,offset:0,base64:'AA=='}),code('BAD_ASSET'));
        assert.equal(s.chunk({handle,offset:1,base64:b.subarray(1).toString('base64')}).nextOffset,b.length);
        assert.deepEqual(s.seal({handle}),{handle,...declare(b)});
        assert.throws(()=>s.chunk({handle,offset:b.length,base64:'AA=='}),code('BAD_ASSET'));
        assert.deepEqual(s.seal({handle}),{handle,...declare(b)});s.clear();
    });
    test('staging rejects wrong digest, disguised/unsupported/unsafe media and releases invalid complete reservations',()=>{
        const {createAssetStore}=require('../lib/sipAssetStore'),b=wav(),s=createAssetStore({maxSessionBytes:128,maxAssetBytes:128,maxHandles:2});
        for(const invalid of [{...declare(b),mime:'audio/mpeg'},{...declare(b),mime:'text/html'},{...declare(b),bytes:129},{...declare(b),bytes:0},{...declare(b),sha256:'x'},{...declare(b),path:'/etc/passwd'}])
            assert.throws(()=>s.begin(invalid));
        for(const [bytes,mime,wrong] of [[b,'audio/wav',true],[b,'image/png',false],[Buffer.from('<svg onload="bad()"/>'),'audio/wav',false]]){
            const d=declare(bytes,mime);if(wrong)d.sha256='0'.repeat(64);
            const {handle}=s.begin(d);s.chunk({handle,offset:0,base64:bytes.toString('base64')});
            assert.throws(()=>s.seal({handle}),e=>['BAD_ASSET','UNSAFE_CONTENT'].includes(e.code));
            assert.throws(()=>s.resolve({handle,presentation:'audio'}),code('BAD_ASSET'));
            assert.deepEqual(s.stats(),{handles:0,reservedBytes:0,sealed:0});
        }
        const h=upload(s,b,'audio/wav');assert.ok(h);s.clear();
    });
    test('staging quota reserves declared bytes, exact TTL does not renew on chunk/seal/resolve, purge and permanent clear release capacity',()=>{
        const {createAssetStore}=require('../lib/sipAssetStore'),b=wav(),n=b.length;let now=0;
        const s=createAssetStore({now:()=>now,ttlMs:1000,maxAssetBytes:2*n,maxSessionBytes:2*n,maxHandles:2});
        const a=s.begin(declare(b)),c=s.begin(declare(b));assert.equal(a.expiresInSeconds,1);assert.notEqual(a.handle,c.handle);
        assert.deepEqual(s.stats(),{handles:2,reservedBytes:2*n,sealed:0});assert.throws(()=>s.begin(declare(b)),code('LIMIT'));
        now=998;s.chunk({handle:a.handle,offset:0,base64:b.toString('base64')});s.seal({handle:a.handle});
        s.resolve({handle:a.handle,presentation:'audio'});now=999;assert.equal(s.stats().sealed,1);
        now=1000;s.purge();assert.deepEqual(s.stats(),{handles:0,reservedBytes:0,sealed:0});
        for(const fn of [()=>s.chunk({handle:c.handle,offset:0,base64:'AA=='}),()=>s.seal({handle:c.handle}),()=>s.resolve({handle:a.handle,presentation:'audio'})])assert.throws(fn,code('BAD_ASSET'));
        const d=s.begin(declare(b));assert.notEqual(d.handle,a.handle);s.clear();assert.deepEqual(s.stats(),{handles:0,reservedBytes:0,sealed:0});
        assert.throws(()=>s.begin(declare(b)),code('SESSION_EXPIRED'));assert.throws(()=>s.seal({handle:d.handle}),code('SESSION_EXPIRED'));s.clear();
    });
    test('staging larger WAV only preserves PNG bound and checks duration and exact 1 MiB limit',()=>{
        const {createAssetStore,MAX_ASSET_BYTES}=require('../lib/sipAssetStore'),big=wav({channels:2,sampleRate:48000,frames:262133});
        assert.equal(big.length,MAX_ASSET_BYTES);const s=createAssetStore(),h=upload(s,big,'audio/wav',[393216,393216,262144]);
        assert.deepEqual(Buffer.from(s.resolve({handle:h,presentation:'audio'}).base64,'base64'),big);
        assert.throws(()=>s.begin(declare(big,'image/png')),code('LIMIT'));
        assert.throws(()=>s.begin(declare(wav({channels:2,sampleRate:48000,frames:262134}))),e=>['LIMIT','BAD_ASSET'].includes(e.code));
        s.clear();const u=createAssetStore(),tooLong=wav({sampleRate:16000,frames:480001}),d=u.begin(declare(tooLong));
        let offset=0;while(offset<tooLong.length){const b=tooLong.subarray(offset,offset+393216);offset=u.chunk({handle:d.handle,offset,base64:b.toString('base64')}).nextOffset;}
        assert.throws(()=>u.seal({handle:d.handle}),code('LIMIT'));assert.equal(u.stats().reservedBytes,0);u.clear();
    });
    test('staging exact seal metadata conforms to existing strict response schema and default bounds cannot be widened by local options',()=>{
        const {createAssetStore,MAX_ASSET_BYTES,MAX_SESSION_BYTES,MAX_HANDLES}=require('../lib/sipAssetStore'),{isResponse}=require('../lib/sipProtocol');
        for(const opts of [{maxAssetBytes:MAX_ASSET_BYTES+1},{maxSessionBytes:MAX_SESSION_BYTES+1},{maxHandles:MAX_HANDLES+1},{ttlMs:300001},{maxAssetBytes:0}])assert.throws(()=>createAssetStore(opts));
        const s=createAssetStore(),b=wav(),a=s.begin(declare(b)),c=s.chunk({handle:a.handle,offset:0,base64:b.toString('base64')}),d=s.seal({handle:a.handle});
        for(const [op,result] of [['asset.begin',a],['asset.chunk',c],['asset.seal',d]])assert.ok(isResponse({v:1,id:'sample',op,ok:true,result}));s.clear();
    });
};
