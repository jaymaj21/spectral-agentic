'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {prepareLiteralExport,previewLiteralExport}=require('../lib/literalSourceExport'),{writeReviewedPair}=require('../lib/semanticMergeExport'),{splitEnvelope}=require('../lib/semanticCompanionEnvelope');
const {readLocalAssetSnapshot,requireSameAsset}=require('../lib/sipLocalAssetSnapshot');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{captureLocalProposal}=require('../spectral-source-insertion-preview.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex'),receipt='spectral-source-insertion-receipt.json';
const cli=path.resolve(__dirname,'../spectral-source-insertion-export.cjs');
const approve=p=>({...p.approvalTemplate,approved:true});
const item=(index,text)=>({target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}});
function fixture(fn){
    const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-literal-export-')),input=path.join(dir,'inputs'),parent=path.join(dir,'output-parent'),outputDir=path.join(parent,'isolated');
    fs.mkdirSync(input);fs.mkdirSync(parent);
    const source=path.join(input,'fixture.js'),companion=source+'.html',items=path.join(input,'items.json'),raw='\uFEFFx🦉\r\ny',
        fragment='x🦉'+nativeNoteMarkup('prior','existing note')+'<br>y',
        html='<html><body><div id="editor" data-source-file="fixture.js">\n'+fragment+'\n</div><script id="spectralweb-metadata" type="application/json">'+
          JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:raw,savedAt:'2026-12-26T00:00:00.000Z'})+'</script></body></html>',
        requests=JSON.stringify([item('1.end','/* addition */')]);
    fs.writeFileSync(source,raw);fs.writeFileSync(companion,html);fs.writeFileSync(items,requests);
    const options={source,companion,items,outputDir},originals=[source,companion,items],before=originals.map(p=>fs.readFileSync(p)),args=['--source',source,'--companion',companion,'--items',items,'--output-dir',outputDir];
    try{fn({dir,input,parent,outputDir,source,companion,items,raw,html,requests,options,args,originals,before,
        unchanged(){assert.deepEqual(originals.map(p=>fs.readFileSync(p)),before);}});}
    finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:6*1024*1024});
module.exports=test=>{
    test('explicit isolated literal export verifies pair, exact shell and source bytes, receipt separate from merge; preview no write',()=>fixture(f=>{
        const p=previewLiteralExport(f.options);assert.equal(p.status,'approval-required');assert.equal(p.approvalTemplate.approved,false);assert.equal(fs.existsSync(f.outputDir),false);
        assert.equal(p.approvalTemplate.sourceName,'fixture.js');assert.equal(p.approvalTemplate.companionName,'fixture.js.html');
        const r=previewLiteralExport(f.options,approve(p));assert.equal(r.status,'exported');assert.equal(r.receiptName,receipt);
        const s=fs.readFileSync(path.join(f.outputDir,r.sourceName)),h=fs.readFileSync(path.join(f.outputDir,r.companionName)),q=JSON.parse(fs.readFileSync(path.join(f.outputDir,receipt),'utf8'));
        assert.deepEqual(s,Buffer.from('\uFEFFx🦉/* addition */\r\ny'));assert.equal(sha(s),p.approvalTemplate.sourceSha256);assert.equal(sha(h),p.approvalTemplate.companionSha256);
        assert.equal(splitEnvelope(h.toString(),s.toString()).shellHash,splitEnvelope(f.html,f.raw).shellHash);
        assert.equal(q.format,'spectral-literal-source-export-receipt-v1');assert.equal(q.status,'complete');assert.deepEqual(q.approval,approve(p));assert.equal(q.proof.fullCompanionInverseVerified,true);assert.equal(q.proof.notSaved,true);
        assert.deepEqual(fs.readdirSync(f.outputDir).sort(),['fixture.js','fixture.js.html',receipt].sort());f.unchanged();
        assert.throws(()=>previewLiteralExport(f.options,approve(p)),/already exists/);
    }));
    test('isolated export refuses changed approval fields, same-byte original/input and output-parent replacements',()=>fixture(f=>{
        const p=previewLiteralExport(f.options),a=approve(p);
        for(const key of ['inputBindingSha256','itemsFileSha256','originalSourceSha256','originalCompanionSha256','proofSha256','sourceSha256','companionSha256','parentIdentitySha256','directory','sourceName']){
            assert.throws(()=>previewLiteralExport(f.options,{...a,[key]:'wrong'}),/approval/);assert.equal(fs.existsSync(f.outputDir),false);
        }
        assert.throws(()=>previewLiteralExport(f.options,{...a,approved:'true'}),/approval/);assert.throws(()=>previewLiteralExport({...f.options,legacy:true},a),/approval/);
        fs.renameSync(f.items,f.items+'.old');fs.writeFileSync(f.items,f.requests);
        assert.throws(()=>previewLiteralExport(f.options,a),/approval/);assert.equal(fs.existsSync(f.outputDir),false);
        const q=previewLiteralExport(f.options),approved=approve(q);fs.renameSync(f.parent,f.parent+'.old');fs.mkdirSync(f.parent);
        assert.throws(()=>previewLiteralExport(f.options,approved),/approval/);assert.equal(fs.existsSync(f.outputDir),false);f.unchanged();
    }));

    test('generic publisher refuses prepared destination/name/parent mutation even with unchanged exact approval',()=>fixture(f=>{
        const p=prepareLiteralExport(f.options).prepared,a=approve(p),other=path.join(f.parent,'unapproved');
        const original={...p.dst};p.dst.directory=other;
        assert.throws(()=>writeReviewedPair(p,a),/destination.*approval/);assert.equal(fs.existsSync(other),false);
        Object.assign(p.dst,original);p.dst.sourceName='other.js';p.dst.companionName='other.js.html';assert.throws(()=>writeReviewedPair(p,a),/destination.*approval/);
        Object.assign(p.dst,original);p.dst.parentIdentity='other';assert.throws(()=>writeReviewedPair(p,a),/destination.*approval/);
        assert.equal(fs.existsSync(f.outputDir),false);f.unchanged();
    }));
    test('isolated literal export refuses source subfolder, Git worktree/admin, existing output, symlink/metadata mismatch',()=>fixture(f=>{
        assert.throws(()=>previewLiteralExport({...f.options,outputDir:path.join(f.input,'child')}),/outside/);
        const placeholder=path.join(f.parent,'.git');fs.mkdirSync(placeholder);assert.equal(previewLiteralExport(f.options).status,'approval-required');fs.rmdirSync(placeholder);
        const repo=path.join(f.dir,'repo');fs.mkdirSync(repo);fs.mkdirSync(path.join(repo,'.git'));fs.writeFileSync(path.join(repo,'.git','HEAD'),'ref: refs/heads/main\n');assert.throws(()=>previewLiteralExport({...f.options,outputDir:path.join(repo,'new')}),/outside/);
        assert.throws(()=>previewLiteralExport({...f.options,outputDir:path.join(repo,'.git','new')}),/outside/);
        if(process.platform!=='win32'){const alias=path.join(f.dir,'alias');fs.symlinkSync(f.parent,alias);assert.throws(()=>previewLiteralExport({...f.options,outputDir:path.join(alias,'new')}),/alias/);}
        fs.mkdirSync(f.outputDir);const marker=path.join(f.outputDir,'existing');fs.writeFileSync(marker,'unchanged');assert.throws(()=>previewLiteralExport(f.options),/already exists/);assert.equal(fs.readFileSync(marker,'utf8'),'unchanged');fs.rmSync(f.outputDir,{recursive:true});
        fs.writeFileSync(f.companion,f.html.replace('"sourceFileName":"fixture.js"','"sourceFileName":"other.js"'));
        assert.throws(()=>previewLiteralExport(f.options),/sourceFileName/);assert.equal(fs.existsSync(f.outputDir),false);
    }));
    test('isolated publisher rolls back a partial new file or changed input and preserves foreign replacement',()=>fixture(f=>{
        let p=prepareLiteralExport(f.options).prepared,writes=0;
        let io={...fs,writeFileSync(fd,b){if(++writes===2){fs.writeFileSync(fd,b.subarray(0,7));throw Error('injected partial fault');}fs.writeFileSync(fd,b);}};
        assert.throws(()=>writeReviewedPair(p,approve(p),io),/rolled back/);assert.equal(fs.existsSync(f.outputDir),false);f.unchanged();
        p=prepareLiteralExport(f.options).prepared;writes=0;
        io={...fs,writeFileSync(fd,b){fs.writeFileSync(fd,b);if(++writes===2)fs.writeFileSync(f.items,JSON.stringify([item('1.end','external change')]));}};
        assert.throws(()=>writeReviewedPair(p,approve(p),io),/changed.*rolled back/);assert.equal(fs.existsSync(f.outputDir),false);assert.notEqual(fs.readFileSync(f.items,'utf8'),f.requests);
        fs.writeFileSync(f.items,f.requests);p=prepareLiteralExport(f.options).prepared;writes=0;
        const target=path.join(f.outputDir,'fixture.js'),moved=path.join(f.dir,'moved');
        io={...fs,writeFileSync(fd,b){fs.writeFileSync(fd,b);if(++writes===2){fs.renameSync(target,moved);fs.writeFileSync(target,'foreign replacement');throw Error('injected fault');}}};
        assert.throws(()=>writeReviewedPair(p,approve(p),io),/export failed/);assert.equal(fs.readFileSync(target,'utf8'),'foreign replacement');assert.ok(!fs.existsSync(path.join(f.outputDir,receipt)));f.unchanged();
    }));

    test('isolated publication rolls back if the separately captured approval file changes mid-write',()=>fixture(f=>{
        const p=previewLiteralExport(f.options),a=approve(p),A=path.join(f.dir,'approval.json');fs.writeFileSync(A,JSON.stringify(a));
        const snap=readLocalAssetSnapshot(A,{maxBytes:1048576,label:'Asset'}),prepared=prepareLiteralExport({...f.options,approvalPath:A},{verifyAdditional:()=>requireSameAsset(snap,readLocalAssetSnapshot(A,{maxBytes:1048576,label:'Asset'}),'Asset')}).prepared;
        let n=0;const io={...fs,writeFileSync(fd,b){fs.writeFileSync(fd,b);if(++n===2)fs.writeFileSync(A,JSON.stringify({...a,approved:false}));}};
        assert.throws(()=>writeReviewedPair(prepared,a,io),/changed.*rolled back/);assert.equal(fs.existsSync(f.outputDir),false);
        assert.equal(JSON.parse(fs.readFileSync(A,'utf8')).approved,false);f.unchanged();
    }));
    test('actual local literal export CLI requires separate exact approved JSON, accepts BOM, refuses duplicate keys and stale re-use',()=>fixture(f=>{
        const p=run(f.args);assert.equal(p.status,1,p.stderr);assert.equal(fs.existsSync(f.outputDir),false);
        const a=approve(JSON.parse(p.stdout)),A=path.join(f.dir,'approval.json');
        fs.writeFileSync(A,JSON.stringify(a).replace('"approved":true','"approved":true,"approved":true'));
        let q=run([...f.args,'--approve',A]);assert.equal(q.status,2);assert.equal(fs.existsSync(f.outputDir),false);
        fs.writeFileSync(A,'\uFEFF'+JSON.stringify(a));q=run([...f.args,'--approve',A]);assert.equal(q.status,0,q.stderr);assert.equal(JSON.parse(q.stdout).status,'exported');f.unchanged();
        assert.equal(run([...f.args,'--approve',A]).status,2);
    }));
    test('actual kdtree isolated literal export creates exact candidate pair with all original annotations and context proof, preserves originals',()=>fixture(f=>{
        const root=path.resolve(__dirname,'../../../'),s=path.join(root,'kdtree.js'),h=s+'.html',source=path.join(f.input,'kdtree.js'),companion=source+'.html',original=fs.readFileSync(s),originalHtml=fs.readFileSync(h);
        fs.writeFileSync(source,original);fs.writeFileSync(companion,originalHtml);fs.writeFileSync(f.items,JSON.stringify([item('4.3','/* A */ '),item('5.3','/* B */ ')]));
        const git=(...args)=>spawnSync('git',['-C',f.input,...args],{encoding:'utf8'});let repoState;
        if(git('--version').status===0){
            for(const a of [['init','-q'],['config','user.name','Disposable fixture'],['config','user.email','fixture@example.invalid'],['add','.'],['commit','-qm','baseline']])assert.equal(git(...a).status,0);
            repoState={head:git('rev-parse','HEAD').stdout,index:fs.readFileSync(path.join(f.input,'.git','index'))};
        }
        const options={source,companion,items:f.items,outputDir:f.outputDir,legacy:true},p=previewLiteralExport(options),r=previewLiteralExport(options,approve(p));
        const candidate=JSON.parse(captureLocalProposal({'--source':source,'--companion':companion,'--items':f.items,'--legacy':true,'--complete-candidate':true}).output).completeCandidate;
        assert.deepEqual(fs.readFileSync(path.join(f.outputDir,r.sourceName)),Buffer.from(candidate.sourceFileBase64,'base64'));
        assert.deepEqual(fs.readFileSync(path.join(f.outputDir,r.companionName)),Buffer.from(candidate.companionFileBase64,'base64'));
        const q=JSON.parse(fs.readFileSync(path.join(f.outputDir,receipt),'utf8'));assert.equal(q.proof.inventoryRecords,483);assert.equal(q.annotationContext.byKind.note,24);assert.equal(q.annotationContext.byKind.svg,21);
        assert.deepEqual(fs.readFileSync(source),original);assert.deepEqual(fs.readFileSync(companion),originalHtml);assert.deepEqual(fs.readFileSync(s),original);assert.deepEqual(fs.readFileSync(h),originalHtml);
        if(repoState){assert.equal(git('rev-parse','HEAD').stdout,repoState.head);assert.deepEqual(fs.readFileSync(path.join(f.input,'.git','index')),repoState.index);assert.equal(git('status','--porcelain').stdout,'');}
    }));
};
