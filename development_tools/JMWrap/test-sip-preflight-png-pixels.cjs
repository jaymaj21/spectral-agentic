'use strict';
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const path=require('node:path');
const {preflight}=require('./sip_preflight_png_pixels.cjs');
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoZmL+DwAC/AGAIrjIdQAAAABJRU5ErkJggg==','base64');
const sha=b=>createHash('sha256').update(b).digest('hex'),input={base64:png.toString('base64'),sha256:sha(png)};
const req=x=>Buffer.from(JSON.stringify(x),'utf8');
let tests=0;function check(fn){fn();tests++;}
const p=preflight(req(input));
check(()=>assert.deepEqual(Object.keys(p).sort(),['format','height','originalBytes','originalSha256','pixelSha256','pixels','width'].sort()));
check(()=>assert.equal(p.originalSha256,input.sha256));
check(()=>assert.equal(p.originalBytes,png.length));
check(()=>assert.equal(p.format,'spectral-png-rgba-v2'));
check(()=>assert.equal(p.width*p.height,p.pixels));
for(const bad of [{...input,filename:'local.png'},{...input,sha256:'a'.repeat(64)},{...input,base64:input.base64+'='},{...input,base64:'not base64'},{base64:input.base64},null,[]]){
    check(()=>assert.throws(()=>preflight(req(bad))));
}
check(()=>assert.throws(()=>preflight(Buffer.from('{"base64":"'+input.base64+'","sha256":"'+input.sha256+'","sha256":"'+input.sha256+'"}','utf8'))));
const helper=path.join(__dirname,'sip_preflight_png_pixels.cjs');
const ok=spawnSync(process.execPath,[helper],{input:req(input),encoding:'utf8',timeout:15000,maxBuffer:4096});
check(()=>{assert.equal(ok.status,0);assert.deepEqual(JSON.parse(ok.stdout),p);assert.equal(ok.stderr,'');assert.ok(ok.stdout.length<400);});
const bad=spawnSync(process.execPath,[helper],{input:req({...input,path:'not permitted'}),encoding:'utf8',timeout:15000,maxBuffer:4096});
check(()=>{assert.equal(bad.status,2);assert.equal(bad.stdout,'');});
const args=spawnSync(process.execPath,[helper,'not-permitted'],{input:req(input),encoding:'utf8',timeout:15000,maxBuffer:4096});
check(()=>{assert.equal(args.status,2);assert.equal(args.stdout,'');});
console.log('Fixed PNG pixel preflight bridge:',tests,'assertions, strict typed stdin/stdout.');
