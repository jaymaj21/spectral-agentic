'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {decodeRecording,saveRecordingRecovery}=require('../lib/localRecordingRecovery');
const wav=Buffer.from('524946460400000057415645','hex'),webm=Buffer.from('1a45dfa3616263','hex');
const data=(mime,b)=>'data:'+mime+';base64,'+b.toString('base64');
module.exports=test=>{
    test('local recording recovery decodes bounded fixed media kinds and rejects arbitrary markup or malformed container',()=>{
        assert.equal(decodeRecording(data('audio/wav',wav)).ext,'.wav');
        assert.equal(decodeRecording(data('video/webm;codecs=vp8,opus',webm)).ext,'.webm');
        assert.throws(()=>decodeRecording(data('text/html',Buffer.from('<script>'))),/supported media/);
        assert.throws(()=>decodeRecording(data('audio/wav',Buffer.from('not wave'))),/container/);
        assert.throws(()=>decodeRecording('data:audio/wav;base64,@@@@'),/supported media/);
    });
    test('local recording recovery uses exact new sibling file and does not touch source or companion',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-recording-recovery-'));
        try{
            const source=path.join(dir,'test.js');await fs.writeFile(source,'source');await fs.writeFile(source+'.html','companion');
            const a=await saveRecordingRecovery(source,data('audio/wav',wav)),b=await saveRecordingRecovery(source,data('video/webm',webm));
            assert.match(a.fileName,/test\.js\.spectral-recording-recovery-[a-f0-9-]+\.wav/);
            assert.match(b.fileName,/\.webm$/);
            assert.deepEqual(await fs.readFile(path.join(dir,a.fileName)),wav);
            assert.deepEqual(await fs.readFile(path.join(dir,b.fileName)),webm);
            assert.equal(await fs.readFile(source,'utf8'),'source');assert.equal(await fs.readFile(source+'.html','utf8'),'companion');
            await assert.rejects(saveRecordingRecovery(source,data('audio/wav',Buffer.from('bad'))),/container/);
            assert.equal((await fs.readdir(dir)).length,4);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
