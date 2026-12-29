'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {saveCurrentCompanion,fingerprint}=require('../lib/sipCurrentSave');
const {createNoteSession}=require('../lib/sipSession');
const {createHash}=require('node:crypto');
const source='\tlet x = "🦉";  \r\n\r\n';
const content=Buffer.from('<div id="editor">rich 🦉</div>');
async function fixture(fn){
    const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-save-'));
    const sourcePath=path.join(dir,'fixture.js'),companionPath=sourcePath+'.html',sourceBytes=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(source)]);
    await fs.writeFile(sourcePath,sourceBytes);
    let recovered=0;
    const options={sourcePath,companionPath,source,expectedBytes:content,expectedCompanion:null,recheck:async()=>true,recover:async()=>{recovered++;return true;}};
    try{
        await fn({dir,sourcePath,companionPath,sourceBytes,options,recovered:()=>recovered});
        assert.deepEqual((await fs.readdir(dir)).filter(n=>n.startsWith('.spectral-save-')),[]);
    }finally{await fs.rm(dir,{recursive:true,force:true});}
}
module.exports=function(test){
    test('guarded current-name save creates and replaces exact companion, preserves BOM/CRLF source and no-op bytes',async()=>fixture(async f=>{
        const {options,sourcePath,companionPath,sourceBytes}=f;
        const created=await saveCurrentCompanion(options);
        assert.deepEqual(created,{source:'already-current',rich:'saved',status:'saved',companionFingerprint:fingerprint(content)});
        assert.deepEqual(await fs.readFile(companionPath),content);assert.deepEqual(await fs.readFile(sourcePath),sourceBytes);
        const oldStat=await fs.stat(companionPath,{bigint:true});
        const unchanged=await saveCurrentCompanion({...options,expectedCompanion:fingerprint(content),expectedBytes:Buffer.from('new timestamp'),matchesExisting:bytes=>bytes.equals(content)});
        assert.equal(unchanged.status,'already-saved');assert.equal((await fs.stat(companionPath,{bigint:true})).mtimeNs,oldStat.mtimeNs);
        const edited=Buffer.from('richer');
        const replaced=await saveCurrentCompanion({...options,expectedCompanion:fingerprint(content),expectedBytes:edited});
        assert.equal(replaced.rich,'saved');assert.deepEqual(await fs.readFile(companionPath),edited);
        assert.deepEqual(await fs.readFile(sourcePath),sourceBytes);
    }));
    test('guarded Save rejects missing, changed or unsupported source bytes and stale or untracked companion',async()=>fixture(async f=>{
        const {options,sourcePath,companionPath,sourceBytes}=f;
        await fs.writeFile(sourcePath,Buffer.from('external'));
        const invalid=await saveCurrentCompanion(options);
        assert.equal(invalid.errorCode,'SAVE_UNCONFIRMED');assert.equal(invalid.saveState.rich,'not-attempted');
        await assert.rejects(fs.stat(companionPath),{code:'ENOENT'});
        await fs.writeFile(sourcePath,sourceBytes);
        await fs.writeFile(companionPath,'external rich');
        const stale=await saveCurrentCompanion(options);
        assert.equal(stale.errorCode,'SAVE_PARTIAL');assert.deepEqual(stale.saveState,{source:'confirmed',rich:'not-attempted',recoveryAvailable:true});
        assert.equal(await fs.readFile(companionPath,'utf8'),'external rich');
        const wrong=await saveCurrentCompanion({...options,companionPath:sourcePath,expectedCompanion:fingerprint(sourceBytes)});
        assert.equal(wrong.errorCode,'SAVE_REQUIRES_USER');assert.deepEqual(await fs.readFile(sourcePath),sourceBytes);
        await fs.unlink(sourcePath);
        assert.equal((await saveCurrentCompanion(options)).errorCode,'SAVE_UNCONFIRMED');
    }));
    test('guarded Save refuses symlink and hardlink aliases without writing source or unrelated file',async()=>fixture(async f=>{
        const {options,sourcePath,companionPath,sourceBytes}=f;
        await fs.link(sourcePath,companionPath);
        assert.equal((await saveCurrentCompanion(options)).errorCode,'SAVE_UNCONFIRMED');
        assert.deepEqual(await fs.readFile(sourcePath),sourceBytes);
        await fs.unlink(companionPath);
        // Windows accounts without symlink creation permission still test hardlinks.
        try{await fs.symlink(sourcePath,companionPath,'file');}
        catch(e){if(e.code==='EPERM'||e.code==='EACCES')return;throw e;}
        assert.equal((await saveCurrentCompanion(options)).errorCode,'SAVE_PARTIAL');
        assert.ok((await fs.lstat(companionPath)).isSymbolicLink());
        assert.deepEqual(await fs.readFile(sourcePath),sourceBytes);
    }));
    test('guarded Save rechecks concurrent source/companion edits, cancellation and post-publication uncertainty',async()=>fixture(async f=>{
        const {options,sourcePath,companionPath,sourceBytes}=f;
        let n=0;
        const external=await saveCurrentCompanion({...options,recheck:async()=>{if(++n===2)await fs.writeFile(companionPath,'external');return true;}});
        assert.equal(external.errorCode,'SAVE_PARTIAL');assert.equal(external.saveState.rich,'not-attempted');
        assert.equal(await fs.readFile(companionPath,'utf8'),'external');await fs.unlink(companionPath);
        n=0;
        const changed=await saveCurrentCompanion({...options,recheck:async()=>{if(++n===2)await fs.writeFile(sourcePath,'new');return true;}});
        assert.equal(changed.errorCode,'SAVE_UNCONFIRMED');await assert.rejects(fs.stat(companionPath),{code:'ENOENT'});
        await fs.writeFile(sourcePath,sourceBytes);
        n=0;const cancelled=await saveCurrentCompanion({...options,stillCurrent:()=>false});
        assert.equal(cancelled.errorCode,'SAVE_PARTIAL');assert.equal(cancelled.saveState.rich,'not-attempted');
        await assert.rejects(fs.stat(companionPath),{code:'ENOENT'});
        n=0;const uncertain=await saveCurrentCompanion({...options,recheck:async()=>++n<3,recover:async()=>false});
        assert.equal(uncertain.errorCode,'SAVE_PARTIAL');assert.deepEqual(uncertain.saveState,{source:'confirmed',rich:'unconfirmed',recoveryAvailable:false});
        assert.deepEqual(await fs.readFile(companionPath),content);assert.deepEqual(await fs.readFile(sourcePath),sourceBytes);
        // A disk edit during the final live-revision handshake cannot be
        // missed by performing readback before the asynchronous handshake.
        n=0;const tamper=await saveCurrentCompanion({...options,expectedCompanion:fingerprint(content),expectedBytes:Buffer.from('new rich'),
            recheck:async()=>{if(++n===3)await fs.writeFile(companionPath,'external after publish');return true;}});
        assert.equal(tamper.errorCode,'SAVE_PARTIAL');assert.equal(tamper.saveState.rich,'unconfirmed');
        assert.equal(await fs.readFile(companionPath,'utf8'),'external after publish');
    }));
    test('SIP runtime grants Save only locally, checks document/revision, records exact successes and partial outcomes idempotently',async()=>{
        let calls=0,revision='rev',mode='saved';
        const adapter={getState:()=>({documentIdentity:'same',name:'x.js',revision,sourceHash:createHash('sha256').update(source).digest('hex')}),
            insertNotes(){throw Error('not insertion');},saveCurrent(){calls++;
                if(mode==='partial')return {errorCode:'SAVE_PARTIAL',saveState:{source:'confirmed',rich:'unconfirmed',recoveryAvailable:true}};
                if(mode==='mutated')revision='newer';
                return {source:'already-current',rich:'saved',status:'saved'};
            }};
        await assert.rejects(createNoteSession({...adapter,saveCurrent:undefined},{allowSave:true}));
        const off=await createNoteSession(adapter),on=await createNoteSession(adapter,{allowSave:true});
        const request=(s,id,doc=s.doc,baseRevision=revision)=>({v:1,id,op:'save',token:s.token,doc,baseRevision});
        const send=(s,r)=>s.handle(Buffer.from(JSON.stringify(r)));
        assert.equal((await send(off,request(off,'no'))).error.code,'FORBIDDEN');assert.equal(calls,0);
        assert.deepEqual((await send(on,{v:1,id:'hello',op:'hello',token:on.token})).result.grants,['rich.insert','document.save']);
        assert.equal((await send(on,request(on,'wrong','different'))).error.code,'UNKNOWN_DOC');
        assert.equal((await send(on,request(on,'stale',on.doc,'older'))).error.code,'STALE_REVISION');assert.equal(calls,0);
        const first=request(on,'save'),saved=await send(on,first);
        assert.equal(saved.result.savedRevision,revision);assert.deepEqual(await send(on,first),saved);assert.equal(calls,1);
        mode='partial';const req=request(on,'partial'),partial=await send(on,req);
        assert.equal(partial.error.code,'SAVE_PARTIAL');assert.equal(partial.error.saveState.recoveryAvailable,true);
        assert.deepEqual(await send(on,req),partial);assert.equal(calls,2);
        mode='mutated';assert.equal((await send(on,request(on,'changed'))).error.code,'STATE_UNCERTAIN');assert.ok(on.isRevoked());
    });
};
