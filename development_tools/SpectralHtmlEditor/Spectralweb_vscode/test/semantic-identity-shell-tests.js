'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{execFileSync,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {readHistoryTriples}=require('../lib/gitReviewObjects');
const {reviewIdentityShell,normalizeIdentityShell,uriMatches}=require('../lib/semanticIdentityShell');
const {splitEnvelope}=require('../lib/semanticCompanionEnvelope');
const {reviewRelocatedHistoricalMerge}=require('../lib/relocatedHistoricalMergeReview');
const {prepareRelocationExport,previewRelocationExport}=require('../lib/relocatedHistoricalMergeExport');
const {writeReviewedPair}=require('../lib/semanticMergeExport');
const {runPage,unpack}=require('./semantic-review-page-tests');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const src='let a=1;';
const note='<button class="note-button" id="note" data-message="bm90ZQ==">N</button>';
const svg='<svg id="diagram" viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>';
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const uri=p=>'file:///c%3A/fixture/repo/'+p.split('/').map(encodeURIComponent).join('/');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
function native(s,file,p,extra='',rich=note+svg){
    return '<!doctype html>\n<html lang="en">\n<head>\n  <meta charset="utf-8">\n  <meta name="generator" content="Spectral Web Rich Editor for VS Code">\n  <title>'+escape(file)+' Spectral Web layer</title>\n</head>\n<body>\n'+extra+'<style>.editor { color: black; }</style>\n<div id="editor" class="editor" contenteditable="true" data-source-file="'+escape(file)+'">\n'+s+rich+'\n</div>\n<script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:file,sourceUri:uri(p),savedAt:'2026-12-29T10:00:00.000Z',plainText:s},null,2).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]))+'</script>\n</body>\n</html>\n';
}
function fixture(fn,{actual=false,mixed=false,mutate=(h)=>h}={}){
    const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'spectral-identity-shell-'))),repo=path.join(dir,'repo');fs.mkdirSync(repo);
    const git=(...a)=>execFileSync('git',['-C',repo,...a],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
    const root=path.resolve(__dirname,'..','..','..'),raw=actual?fs.readFileSync(path.join(root,'kdtree.js'),'utf8'):src;
    const old=actual?fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'):null;
    const paths=actual?['development_tools/kdtree.js','left folder/tree-left.js','right folder/tree-right.js']:['old/a & π.js','left/b space.js','right/c.js'];
    try{
        try{git('--version');}catch(e){if(e.code==='ENOENT')return;throw e;}
        git('init','-q');git('config','user.name','Fixture');git('config','user.email','fixture@example.invalid');git('config','core.autocrlf','false');
        const write=i=>{
            const p=paths[i],file=path.posix.basename(p),S=path.join(repo,p),H=S+'.html',text=mixed?['x=1;y=2;z=3;','x=4;y=2;z=5;','x=6;y=7;z=3;'][i]:raw;fs.mkdirSync(path.dirname(S),{recursive:true});
            if(i){git('mv','--',paths[0],p);git('mv','--',paths[0]+'.html',p+'.html');}
            // Actual walkthrough: replace only its native title, attribute and two
            // metadata strings to simulate a saved relocation. Retain all rich bytes.
            let h=actual?(i?old.replace('<title>kdtree.js Spectral Web layer</title>','<title>'+escape(file)+' Spectral Web layer</title>').replace('data-source-file="kdtree.js"','data-source-file="'+escape(file)+'"').replace('"sourceFileName": "kdtree.js"','"sourceFileName": '+JSON.stringify(file)).replace(/"sourceUri": "[^"]+"/,'"sourceUri": '+JSON.stringify(uri(p))):old):native(text,file,p,'',mixed?'<button class="note-button" id="a" data-message="'+Buffer.from(['base','left','right'][i]).toString('base64')+'">N</button><button class="note-button" id="b" data-message="'+Buffer.from(i===2?'independent':'other').toString('base64')+'">N</button>'+svg:note+svg);
            h=mutate(h,i);fs.writeFileSync(S,text);fs.writeFileSync(H,h);
            git('add','--all');git('commit','-qm','identity '+i);return git('rev-parse','HEAD').trim();
        };
        const base=write(0);git('checkout','-qb','left',base);const left=write(1);git('checkout','-qb','right',base);const right=write(2);
        fs.writeFileSync(path.join(repo,paths[2]),'dirty');
        const options={repo,base,left,right,source:paths[0],companion:paths[0]+'.html',leftSource:paths[1],leftCompanion:paths[1]+'.html',rightSource:paths[2],rightCompanion:paths[2]+'.html'};
        const cap=readHistoryTriples(options),idx=fs.readFileSync(path.join(repo,'.git/index')),head=git('rev-parse','HEAD'),refs=git('show-ref'),status=git('status','--porcelain=v1'),prior=JSON.stringify(cap);
        const unchanged=()=>{assert.equal(JSON.stringify(cap),prior);assert.deepEqual(fs.readFileSync(path.join(repo,'.git/index')),idx);assert.equal(git('rev-parse','HEAD'),head);assert.equal(git('show-ref'),refs);assert.equal(git('status','--porcelain=v1'),status);assert.equal(fs.readFileSync(path.join(repo,paths[2]),'utf8'),'dirty');};
        return fn({cap,raw,paths,unchanged,dir,options});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    test('native identity proof decodes only local path suffix data, rejects UNC, traversal, encoded delimiters and mismatches',()=>{
        assert.ok(uriMatches('file:///c%3A/parent/old/a%20%26%20%CF%80.js','old/a & π.js'));
        assert.ok(uriMatches('file:///home/user/repo/old/a.js','old/a.js'));
        for(const x of ['https://example.test/old/a.js','file://host/old/a.js','file:////host/old/a.js','file:///home/%2e%2e/old/a.js','file:///home/old%2fa.js','file:///home/old%5ca.js','file:///home/old/a.js?x','file:///home/old/a.js#x','file:///home/old/b.js','file:///home/old/a.js/','file:///home/old/%ZZ'])assert.equal(uriMatches(x,'old/a.js'),false,x);
    });
    test('actual Git native identity choices exact invert and preserve all source/rich bytes for every branch choice',()=>fixture(f=>{
        const p=reviewIdentityShell(f.cap);assert.equal(p.status,'identity-choice-required',p.reason);
        assert.equal(p.inputs.base.name,'a & π.js');assert.equal(p.inputs.base.inventoryCount,2);
        assert.ok(!JSON.stringify(p).includes('c%3A/fixture'));assert.ok(!JSON.stringify(p).includes('<button'));
        assert.throws(()=>normalizeIdentityShell(f.cap,p.choiceTemplate),/choice missing/);
        assert.throws(()=>normalizeIdentityShell(f.cap,{...p.choiceTemplate,choose:'left',extra:true}),/choice missing/);
        assert.throws(()=>normalizeIdentityShell(f.cap,{...p.choiceTemplate,identityBindingSha256:'0'.repeat(64),choose:'left'}),/stale/);
        for(const [i,side] of ['base','left','right'].entries()){
            const n=normalizeIdentityShell(f.cap,{...p.choiceTemplate,choose:side});
            for(const s of ['base','left','right']){
                const before=splitEnvelope(f.cap.inputs[s].html,f.raw),after=splitEnvelope(n.normalized[s].html,f.raw);
                assert.equal(n.normalized[s].source,f.raw);assert.equal(before.fragment,after.fragment);assert.equal(after.metadata.sourceFileName,path.posix.basename(f.paths[i]));
                assert.equal(after.metadata.sourceUri,uri(f.paths[i]));assert.equal(before.metadata.savedAt,after.metadata.savedAt);
                assert.equal(n.proof[s].exactInverse,true);assert.equal(n.normalized[s].htmlSha256,hash(n.normalized[s].html));
            }
        }
        f.unchanged();
    }));
    test('actual kdtree walkthrough native relocation proof retains all 24 notes and 21 SVGs',()=>fixture(f=>{
        const p=reviewIdentityShell(f.cap);assert.equal(p.status,'identity-choice-required',p.reason);
        const n=normalizeIdentityShell(f.cap,{...p.choiceTemplate,choose:'right'});
        for(const s of ['base','left','right']){
            const h=n.normalized[s].html;
            const a=inspectEditorHtml(h,{sourceText:f.raw,sourceByteHash:hash(f.raw)});
            assert.equal(a.projectionVerified,true);assert.equal(a.metadataMatchesFile,true);
            const fragment=splitEnvelope(h,f.raw).fragment;assert.equal((fragment.match(/class="note-button"/g)||[]).length,24);assert.equal((fragment.match(/<svg\b/g)||[]).length,21);
            assert.equal(n.proof[s].exactInverse,true);
        }f.unchanged();
    },{actual:true}));
    test('identity gate composes actual source and rich conflict choices, rejects switching identity with stale inner choices',()=>fixture(f=>{
        const p=reviewRelocatedHistoricalMerge(f.cap);assert.equal(p.status,'needs-identity-choice',p.reason);
        assert.throws(()=>reviewRelocatedHistoricalMerge(f.cap,{...p.choicesTemplate,combined:{}}),/Identity choice required/);
        const chooseIdentity=(template,side)=>({...template,identity:{...template.identity,choose:side}});
        const q=reviewRelocatedHistoricalMerge(f.cap,chooseIdentity(p.choicesTemplate,'right'));assert.equal(q.status,'needs-source-choices',q.review.reason);
        const choose=(t,layer,side)=>({...t,combined:{...t.combined,[layer]:{...t.combined[layer],choices:t.combined[layer].choices.map(c=>({...c,choose:side}))}}});
        const r=reviewRelocatedHistoricalMerge(f.cap,choose(q.choicesTemplate,'source','left'));assert.equal(r.status,'needs-rich-choices',r.review.reason);
        assert.throws(()=>reviewRelocatedHistoricalMerge(f.cap,chooseIdentity(r.choicesTemplate,'base')),/different original input bytes/);
        const final=reviewRelocatedHistoricalMerge(f.cap,choose(r.choicesTemplate,'rich','right'));assert.equal(final.status,'verified-combined-preview',final.review.reason);
        assert.equal(final.review.sourceCandidate,'x=4;y=7;z=5;');
        const env=splitEnvelope(final.review.companionHtml,final.review.sourceCandidate);assert.equal(env.metadata.sourceFileName,'c.js');assert.equal(env.metadata.sourceUri,uri(f.paths[2]));
        assert.ok(env.fragment.includes(Buffer.from('right').toString('base64')));assert.ok(env.fragment.includes(Buffer.from('independent').toString('base64')));assert.ok(env.fragment.includes(svg));
        assert.equal(final.history.bindingSha256,p.history.bindingSha256);for(const s of ['base','left','right'])assert.equal(final.normalization.proof[s].oldHtmlSha256,f.cap.inputs[s].htmlSha256);
        f.unchanged();
    },{mixed:true}));
    test('actual relocation CLI inert page downloads three explicitly chosen manifests and never offers export',()=>fixture(f=>{
        const cli=path.join(__dirname,'..','spectral-git-relocated-merge-review.cjs'),o=f.options,choice=path.join(f.dir,'choice.json');
        const args=['--repo',o.repo,'--base',o.base,'--left',o.left,'--right',o.right,'--source',o.source,'--companion',o.companion,'--left-source',o.leftSource,'--left-companion',o.leftCompanion,'--right-source',o.rightSource,'--right-companion',o.rightCompanion];
        const page=(...a)=>{const r=spawnSync(process.execPath,[cli,...args,'--page',...a],{encoding:'utf8',maxBuffer:32*1024*1024});assert.equal(r.status,0,r.stderr);return r.stdout;};
        const first=page(),d=unpack(first).data,u=runPage(first);assert.equal(d.status,'needs-identity-choice');
        assert.ok(!unpack(first).raw.includes('<'));assert.ok(!unpack(first).raw.includes('file:///'));assert.equal(u.downloads.length,0);
        const b=u.find('button','Download relocation choices.json');assert.equal(b.disabled,true);u.radio('identity','right').change();b.click();
        assert.equal(u.downloads[0].data.identity.choose,'right');assert.equal(u.downloads[0].data.combined,null);
        fs.writeFileSync(choice,JSON.stringify(u.downloads[0].data));const second=page('--choices',choice),v=runPage(second);assert.equal(unpack(second).data.status,'needs-source-choices');
        v.radio('source-0','left').change();v.find('button','Download relocation choices.json').click();fs.writeFileSync(choice,JSON.stringify(v.downloads[0].data));
        const third=page('--choices',choice),w=runPage(third);assert.equal(unpack(third).data.status,'needs-rich-choices');
        w.radio('rich-0','right').change();w.find('button','Download relocation choices.json').click();fs.writeFileSync(choice,JSON.stringify(w.downloads[0].data));
        const last=page('--choices',choice),r=unpack(last).data,z=runPage(last);assert.equal(r.status,'verified-combined-preview');assert.equal(r.complete.source,'x=4;y=7;z=5;');
        assert.ok(!z.all().some(n=>n.tagName==='button'&&/export|approval/i.test(n.textContent)));assert.equal(z.messages.length,0);
        const bad=spawnSync(process.execPath,[cli,...args,'--audit'],{encoding:'utf8'});assert.equal(bad.status,2);assert.equal(bad.stdout,'');
        f.unchanged();
    },{mixed:true}));
    function resolved(f,identity='right'){
        const p=reviewRelocatedHistoricalMerge(f.cap),q=reviewRelocatedHistoricalMerge(f.cap,{...p.choicesTemplate,identity:{...p.choicesTemplate.identity,choose:identity}});
        const choose=(t,layer,side)=>({...t,combined:{...t.combined,[layer]:{...t.combined[layer],choices:t.combined[layer].choices.map(c=>({...c,choose:side}))}}});
        const r=reviewRelocatedHistoricalMerge(f.cap,choose(q.choicesTemplate,'source','left')),final=reviewRelocatedHistoricalMerge(f.cap,choose(r.choicesTemplate,'rich','right'));
        assert.equal(final.status,'verified-combined-preview');return final;
    }
    test('relocation new-only export requires exact separate identity/history/output/destination approval and receipt',()=>fixture(f=>{
        const final=resolved(f),out=path.join(f.dir,'approved-new'),name='c.js',choices=final.choicesTemplate;
        assert.throws(()=>previewRelocationExport(f.cap,choices,path.join(f.options.repo,'bad'),name),/outside/);
        assert.throws(()=>previewRelocationExport(f.cap,choices,out,'other.js'),/selected native filename/);
        const request=previewRelocationExport(f.cap,choices,out,name);assert.equal(request.status,'approval-required');assert.equal(fs.existsSync(out),false);
        const approval={...request.approvalTemplate,approved:true};
        for(const k of ['identityBindingSha256','normalizationSha256','relocationChoicesSha256','historyBindingSha256','historyEvidenceSha256','sourceSha256','companionSha256','normalizedInputsSha256','directory','sourceName','parentIdentitySha256','repositoryLocationSha256']){
            assert.throws(()=>previewRelocationExport(f.cap,choices,out,name,{...approval,[k]:'wrong'}),/approval/);assert.equal(fs.existsSync(out),false);
        }
        const done=previewRelocationExport(f.cap,choices,out,name,approval);assert.equal(done.status,'exported');
        assert.equal(fs.readFileSync(path.join(out,name),'utf8'),final.review.sourceCandidate);assert.equal(fs.readFileSync(path.join(out,name+'.html'),'utf8'),final.review.companionHtml);
        const receipt=JSON.parse(fs.readFileSync(path.join(out,done.receiptName),'utf8'));assert.equal(receipt.format,'spectral-git-relocation-export-receipt-v1');
        assert.equal(receipt.gitHistory.bindingSha256,final.history.bindingSha256);assert.equal(receipt.identityNormalization.identityBindingSha256,final.normalization.identityBindingSha256);
        assert.equal(receipt.relocationChoices.identity.choose,'right');assert.equal(receipt.normalizedInputs.right.htmlSha256,final.review.inputs.right.htmlSha256);
        assert.throws(()=>previewRelocationExport(f.cap,choices,out,name,approval),/already exists/);f.unchanged();
    },{mixed:true}));
    test('actual relocated export CLI previews, rejects wrong approval and writes only exact new pair',()=>fixture(f=>{
        const final=resolved(f),choices=path.join(f.dir,'relocation-choices.json'),approval=path.join(f.dir,'approval.json'),out=path.join(f.dir,'new-output'),o=f.options;
        fs.writeFileSync(choices,JSON.stringify(final.choicesTemplate));
        const args=['--repo',o.repo,'--base',o.base,'--left',o.left,'--right',o.right,'--source',o.source,'--companion',o.companion,'--left-source',o.leftSource,'--left-companion',o.leftCompanion,'--right-source',o.rightSource,'--right-companion',o.rightCompanion,'--choices',choices,'--output-dir',out,'--source-name','c.js'];
        const cli=path.join(__dirname,'..','spectral-git-relocated-merge-export.cjs'),run=(...extra)=>spawnSync(process.execPath,[cli,...args,...extra],{encoding:'utf8',maxBuffer:32*1024*1024});
        const p=run();assert.equal(p.status,1,p.stderr);const request=JSON.parse(p.stdout);assert.equal(request.status,'approval-required');assert.equal(fs.existsSync(out),false);
        fs.writeFileSync(approval,JSON.stringify({...request.approvalTemplate,approved:false}));assert.equal(run('--approve',approval).status,2);assert.equal(fs.existsSync(out),false);
        fs.writeFileSync(approval,JSON.stringify({...request.approvalTemplate,approved:true}));const r=run('--approve',approval);assert.equal(r.status,0,r.stderr);const done=JSON.parse(r.stdout);
        assert.equal(fs.readFileSync(path.join(out,'c.js'),'utf8'),final.review.sourceCandidate);assert.equal(fs.readFileSync(path.join(out,'c.js.html'),'utf8'),final.review.companionHtml);
        const receipt=JSON.parse(fs.readFileSync(path.join(out,done.receiptName),'utf8'));assert.equal(receipt.format,'spectral-git-relocation-export-receipt-v1');assert.equal(run('--approve',approval).status,2);f.unchanged();
    },{mixed:true}));
    test('relocation publication refuses stale approved destination or history and rolls back only owned partial output',()=>fixture(f=>{
        const final=resolved(f),parent=path.join(f.dir,'parent'),name='c.js';fs.mkdirSync(parent);const out=path.join(parent,'new'),choices=final.choicesTemplate;
        const p=previewRelocationExport(f.cap,choices,out,name),approval={...p.approvalTemplate,approved:true};
        fs.renameSync(parent,parent+'-old');fs.mkdirSync(parent);assert.throws(()=>previewRelocationExport(f.cap,choices,out,name,approval),/approval/);assert.equal(fs.existsSync(out),false);
        const prepared=prepareRelocationExport(f.cap,choices,out,name),ok={...prepared.publication.approvalTemplate,approved:true},old=f.cap.inputs.left.source;
        const io={...fs,writeFileSync(fd,bytes){fs.writeFileSync(fd,bytes);f.cap.inputs.left.source='changed';}};
        assert.throws(()=>writeReviewedPair(prepared.publication,ok,io),/Original pinned history.*rolled back/);assert.equal(fs.existsSync(out),false);
        f.cap.inputs.left.source=old;f.unchanged();
    },{mixed:true}));
    test('native shell unknown CSS or metadata bytes never masked as identity',()=>fixture(f=>{
        const p=reviewIdentityShell(f.cap);assert.equal(p.status,'blocked');assert.match(p.reason,/Outer shell still differs/);f.unchanged();
    },{mutate:(h,i)=>i===2?h.replace('color: black','color: red'):h}));
    test('native shell stale URI, inconsistent title or identity spoof fails closed',()=>{
        fixture(f=>{const p=reviewIdentityShell(f.cap);assert.equal(p.status,'blocked');assert.match(p.reason,/identity does not match/);f.unchanged();},{mutate:(h,i)=>i===1?h.replace('/left/b%20space.js','/wrong/b%20space.js'):h});
        fixture(f=>{const p=reviewIdentityShell(f.cap);assert.equal(p.status,'blocked');assert.match(p.reason,/title identity/);f.unchanged();},{mutate:(h,i)=>i===2?h.replace('<title>c.js','<title>other.js'):h});
        fixture(f=>{const p=reviewIdentityShell(f.cap);assert.equal(p.status,'blocked');assert.match(p.reason,/attribute was not exact/);f.unchanged();},{mutate:(h,i)=>i===2?h.replace('data-source-file="c.js"','data-source-file="other.js"'):h});
    });
};
if(require.main===module){let n=0;module.exports((l,f)=>{f();n++;console.log('ok - '+l);});console.log(n+' native identity-shell tests passed');}
