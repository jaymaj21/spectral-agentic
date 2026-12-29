'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {wav}=require('./sip-inline-wav-tests'),{prepareInlineWav}=require('../lib/sipInlineWav');
const sha=b=>createHash('sha256').update(b).digest('hex');
const cli=path.join(__dirname,'../sip_prepare_wav.cjs');
const run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:2*1024*1024});
function fixture(fn){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-wav-prep-'));try{fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
module.exports=test=>{
    test('offline PCM WAV preparation emits exact original bytes and digest with no other writes or listener',()=>fixture(dir=>{
        const file=path.join(dir,'audio & explanation 🦉.wav'),original=wav({channels:2,sampleRate:44100,frames:441});
        fs.writeFileSync(file,original);const stat=fs.statSync(file,{bigint:true});
        const r=run([file]);assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,'');
        const asset=JSON.parse(r.stdout);assert.deepEqual(asset,{kind:'inline',mime:'audio/wav',base64:original.toString('base64'),sha256:sha(original)});
        assert.deepEqual(require('../sip_prepare_wav.cjs').prepareLocalWav(file),asset);
        const prepared=prepareInlineWav({kind:'media',presentation:'audio',alt:'label',asset},'audio');
        assert.equal(prepared.descriptor.frames,441);assert.equal(prepared.descriptor.sampleRate,44100);assert.equal(prepared.seconds,0.01);
        assert.deepEqual(fs.readFileSync(file),original);assert.equal(fs.statSync(file,{bigint:true}).mtimeNs,stat.mtimeNs);
        assert.deepEqual(fs.readdirSync(dir),[path.basename(file)]);assert.ok(!r.stdout.includes(file));assert.equal(run(['--help']).status,0);
    }));
    test('offline WAV CLI refuses malformed and oversized files, unsupported types, UNC, symlinks and extra arguments without exposing paths',()=>fixture(dir=>{
        const valid=path.join(dir,'valid.wav'),original=wav();fs.writeFileSync(valid,original);
        const bad=path.join(dir,'bad.wav'),big=path.join(dir,'big.wav'),empty=path.join(dir,'empty.wav'),extended=path.join(dir,'extended.wav'),compressed=path.join(dir,'compressed.wav');
        fs.writeFileSync(bad,'not audio');fs.writeFileSync(big,Buffer.alloc(393217));fs.writeFileSync(empty,'');fs.writeFileSync(extended,Buffer.concat([original,Buffer.from('JUNK')]));
        const nonPcm=Buffer.from(original);nonPcm.writeUInt16LE(3,20);fs.writeFileSync(compressed,nonPcm);
        const cases=[[bad],[big],[empty],[extended],[compressed],[dir],[path.join(dir,'missing.wav')],['\\\\server\\audio.wav'],[],['--json',valid],[valid,'--port','123']];
        if(process.platform!=='win32'){const link=path.join(dir,'link.wav');fs.symlinkSync(valid,link);cases.push([link]);}
        for(const args of cases){const r=run(args);assert.equal(r.status,2,JSON.stringify(r));assert.equal(r.stdout,'');assert.ok(r.stderr.includes('Spectral WAV preparation'));assert.ok(!r.stderr.includes(dir));}
        assert.deepEqual(fs.readFileSync(valid),original);
    }));
    test('shared offline asset reader refuses same-size in-flight replacement and retains original file-path privacy',()=>fixture(dir=>{
        const file=path.join(dir,'racing.wav'),original=wav(),altered=Buffer.from(original);altered[44]^=1;
        fs.writeFileSync(file,original);const originalRead=fs.readSync;let changed=false;
        const {prepareLocalWav}=require('../sip_prepare_wav.cjs');
        // Deterministic race injection on the disposable source only. Real
        // file replacement occurs after the first read, not a mocked stat.
        fs.readSync=function(...args){
            const result=originalRead.apply(this,args);
            if(!changed){changed=true;fs.writeFileSync(file,altered);fs.utimesSync(file,1,1);}
            return result;
        };
        try{assert.throws(()=>prepareLocalWav(file),/changed while reading/i);assert.equal(changed,true);}
        finally{fs.readSync=originalRead;}
        assert.deepEqual(fs.readFileSync(file),altered);
    }));
};
