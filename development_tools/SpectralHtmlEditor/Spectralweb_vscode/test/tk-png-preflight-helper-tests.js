'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {png}=require('./review-png-thumbnail-tests');
const {canonicalPng}=require('../lib/reviewPngThumbnail');
const helper=path.resolve(__dirname,'../../../JMWrap/sip_preflight_png.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
function chunk(type,body){
    const out=Buffer.alloc(body.length+12);out.writeUInt32BE(body.length);out.write(type,4);body.copy(out,8);
    let crc=~0;for(const b of out.subarray(4,out.length-4)){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
    out.writeUInt32BE((~crc)>>>0,out.length-4);return out;
}
const request=(b,alt='literal 🦉 {no eval}')=>({id:'local-image',payload:{kind:'media',presentation:'image',alt,asset:{kind:'inline',mime:'image/png',base64:b.toString('base64'),sha256:hash(b)}}});
const run=(input,args=[])=>spawnSync(process.execPath,[helper,...args],{input,encoding:'utf8',maxBuffer:2*1024*1024,timeout:15000});
module.exports=test=>{
    test('fixed local PNG preflight subprocess strips metadata and binds canonical bytes, literal alt and geometry',()=>{
        const raw=png({extra:[chunk('tEXt',Buffer.from('comment\0do not retain this metadata'))]}),q=request(raw),r=run(JSON.stringify(q));
        assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,'');
        const d=JSON.parse(r.stdout),expected=canonicalPng(raw).png;
        assert.equal(d.format,'spectral-local-png-preflight-v1');assert.equal(d.id,q.id);assert.equal(d.alt,q.payload.alt);assert.equal(d.originalSha256,hash(raw));assert.equal(d.canonicalSha256,hash(expected));
        assert.deepEqual(Buffer.from(d.base64,'base64'),expected);assert.equal(d.canonicalBytes,expected.length);assert.equal(d.width,1);assert.equal(d.height,1);assert.equal(d.pixels,1);
        assert.ok(!expected.includes(Buffer.from('tEXt')));assert.ok(!Object.hasOwn(d,'markup'));
    });
    test('fixed local PNG helper rejects wrong envelope, duplicate keys, unsafe alt, hash and executable/path fields without data echo',()=>{
        const q=request(png()),raw=JSON.stringify(q),bad=[raw.replace('"id":"local-image"','"id":"local-image","id":"other"'),JSON.stringify({...q,command:'secret marker'}),JSON.stringify({...q,payload:{...q.payload,alt:'<secret marker>'}}),
            JSON.stringify({...q,payload:{...q.payload,asset:{...q.payload.asset,sha256:'0'.repeat(64)}}}),JSON.stringify({...q,payload:{...q.payload,asset:{...q.payload.asset,path:'secret marker'}}})];
        for(const input of bad){const r=run(input);assert.equal(r.status,2);assert.equal(r.stdout,'');assert.ok(!r.stderr.includes('secret marker'));}
    });
    test('fixed local PNG helper rejects arguments, oversize input and invalid UTF-8 without receipt',()=>{
        for(const [input,args] of [[JSON.stringify(request(png())),['--anything']],[Buffer.alloc(1048577,0x20),[]],[Buffer.from([255,254]),[]]]){
            const r=run(input,args);assert.notEqual(r.status,0);assert.equal(r.stdout,'');
        }
    });
};
