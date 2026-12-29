'use strict';
// Registered palette commands, actual real local inputs and native modal
// model. No physical VS Code window claim.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const {fixture,html,note}=require('./vscode-paired-review-tests');
const {unpack}=require('./semantic-review-page-tests');
const {openDiffReviewPanel}=require('../lib/vscodeVisualDiff');
const sha=x=>createHash('sha256').update(x).digest('hex');
const data=p=>unpack(p.webview.html).data;
function staleButton(p,mode='Diff'){
    const markup=p.webview.html;
    assert.match(markup,new RegExp(mode+' review is stale'));
    assert.match(markup,/Start fresh review of these files/);
    assert.ok(!markup.includes('review-data'));
    const m=markup.match(/<script nonce="([a-f0-9]+)">([\s\S]*?)<\/script>/);
    assert.ok(m);assert.ok(markup.includes("script-src 'nonce-"+m[1]+"'"));assert.match(markup,/default-src 'none'/);
    const messages=[];let click;
    vm.runInNewContext(m[2],{acquireVsCodeApi:()=>({postMessage:v=>messages.push(JSON.parse(JSON.stringify(v)))}),
        document:{getElementById:id=>{assert.equal(id,'restart');return{addEventListener:(type,fn)=>{assert.equal(type,'click');click=fn;}};}}});
    assert.equal(messages.length,0);click();assert.equal(messages.length,1);
    assert.deepEqual(Object.keys(messages[0]).sort(),['challenge','type']);
    assert.match(messages[0].challenge,/^[a-f0-9]{48}$/);return messages[0];
}
function rewrite(f,side,s){
    fs.writeFileSync(f.files[side].source.fsPath,s);
    fs.writeFileSync(f.files[side].html.fsPath,html(s,s+note('note1',side+' new explanation')));
}
function before(f){return f.paths.map(p=>fs.readFileSync(p));}
const unchanged=(f,b)=>assert.deepEqual(before(f),b);
async function invalidate(p,mode='Diff'){
    const d=data(p);await p.webview.receive(mode==='Diff'?{type:'checkDiffInputs',session:d.session,revision:d.revision}:
        {type:'checkInputs',session:d.webview.session,revision:d.webview.revision});return staleButton(p,mode);
}
module.exports=test=>{
    test('stale paired diff starts fresh from same explicit paths, current captured source and companion; no original writes',()=>fixture(async f=>{
        const p=await f.open(),old=data(p);rewrite(f,'right','x=8;y=9;');
        const b=before(f),request=await invalidate(p);
        assert.ok(!p.webview.html.includes(f.files.right.source.fsPath));
        await p.webview.receive(request);
        assert.equal(f.dialogs.length,2);assert.equal(f.modals.length,2);assert.equal(f.panels.length,2);assert.equal(p.disposed,true);
        const d=data(f.panels[1]);assert.notEqual(d.session,old.session);assert.equal(d.branches.right.sourcePreview,'x=8;y=9;');
        assert.equal(d.branches.right.richItems[0].notePreview,'right new explanation');
        for(const side of ['left','right'])for(const kind of ['source','html']){
            const p=f.files[side][kind].fsPath;assert.ok(f.modals[1].options.detail.includes(JSON.stringify(p)));
            assert.ok(f.modals[1].options.detail.includes(sha(fs.readFileSync(p)).slice(0,12)));
        }
        assert.match(f.modals[1].options.detail,/No earlier merge choices/);
        await f.panels[1].webview.receive({type:'checkDiffInputs',session:old.session,revision:old.revision});
        assert.equal(f.panels[1].webview.sent.length,0);await p.webview.receive(request);assert.equal(f.panels.length,2);unchanged(f,b);
    }));
    test('paired stale source alone requires verified conventional companion; decline then retry works without guessing',()=>fixture(async f=>{
        const p=await f.open();fs.writeFileSync(f.files.right.source.fsPath,'new;');
        const request=await invalidate(p);await p.webview.receive(request);
        assert.equal(f.modals.length,1);assert.equal(f.panels.length,1);assert.match(f.warnings.at(-1),/metadata is stale/);
        rewrite(f,'right','new;');const b=before(f);f.approve(false);await p.webview.receive(request);
        assert.equal(f.modals.length,2);assert.equal(f.panels.length,1);assert.ok(!p.disposed);
        f.approve(true);await p.webview.receive(request);assert.equal(f.modals.length,3);assert.equal(f.panels.length,2);unchanged(f,b);
    }));
    test('stale explicit diff keeps the explicitly chosen nonconventional companion and does not infer a sibling',()=>fixture(async f=>{
        const other=path.join(f.dir,'selected-nonstandard.html');fs.writeFileSync(other,html(f.source.right,f.source.right+note('note1','old nonstandard')));
        const p=await f.openExplicit('Diff',[[f.files.left.source],[f.files.left.html],[f.files.right.source],[f.uri(other)]]);
        fs.writeFileSync(other,html(f.source.right,f.source.right+note('note1','new nonstandard')));
        const b=before(f),request=await invalidate(p);await p.webview.receive(request);
        assert.equal(f.dialogs.length,4);assert.equal(f.modals.length,1);assert.equal(f.panels.length,2);
        assert.ok(f.modals[0].options.detail.includes(JSON.stringify(other)));assert.ok(!f.modals[0].options.detail.includes(JSON.stringify(f.files.right.html.fsPath)));
        assert.equal(data(f.panels[1]).branches.right.richItems[0].notePreview,'new nonstandard');unchanged(f,b);
        assert.match(fs.readFileSync(other,'utf8'),/note-button/);
    }));
    test('stale restart refuses dirty, untrusted and unavailable inputs before native confirmation',()=>fixture(async f=>{
        const p=await f.open();rewrite(f,'right','new;');const request=await invalidate(p);
        f.textDocuments.push({uri:f.files.right.source,isDirty:true});await p.webview.receive(request);
        assert.equal(f.modals.length,1);assert.match(f.warnings.at(-1),/unsaved/);
        f.textDocuments.length=0;f.trust(false);await p.webview.receive(request);assert.match(f.warnings.at(-1),/trusted/);
        f.trust(true);fs.unlinkSync(f.files.right.html.fsPath);await p.webview.receive(request);
        assert.equal(f.modals.length,1);assert.equal(f.panels.length,1);assert.ok(!p.disposed);
    }));
    test('stale restart rejects new cross-role physical alias, final symlink or changed parent resolution',()=>fixture(async f=>{
        if(process.platform==='win32')return;
        const root=path.join(f.dir,'real'),other=path.join(f.dir,'other'),link=path.join(f.dir,'alias');fs.mkdirSync(root);fs.mkdirSync(other);
        for(const i of [root,other]){fs.writeFileSync(path.join(i,'x.js'),'x;');fs.writeFileSync(path.join(i,'x.js.html'),html('x;','x;'));}
        fs.symlinkSync(root,link);const x=path.join(link,'x.js');const p=await f.open('Diff',[[f.files.left.source],[f.uri(x)]]);
        fs.unlinkSync(link);fs.symlinkSync(other,link);const request=await invalidate(p);await p.webview.receive(request);
        assert.match(f.warnings.at(-1),/resolves elsewhere/);assert.equal(f.panels.length,1);assert.equal(f.modals.length,1);
        fs.unlinkSync(link);fs.symlinkSync(root,link);
        const h=x+'.html';fs.unlinkSync(h);fs.symlinkSync(f.files.left.html.fsPath,h);await p.webview.receive(request);
        assert.match(f.warnings.at(-1),/not a regular file/);
        fs.unlinkSync(h);fs.linkSync(f.files.left.source.fsPath,h);await p.webview.receive(request);
        assert.match(f.warnings.at(-1),/same physical file/);assert.equal(f.modals.length,1);assert.equal(f.panels.length,1);
    }));
    test('stale modal rechecks captured bytes, dirty status and trust; leaves old review stale on changes',()=>fixture(async f=>{
        const p=await f.open();rewrite(f,'right','new;');const request=await invalidate(p);
        f.onConfirm(()=>rewrite(f,'right','late;'));await p.webview.receive(request);
        assert.equal(f.panels.length,1);assert.match(f.warnings.at(-1),/changed during confirmation/);
        f.onConfirm(()=>f.textDocuments.push({uri:f.files.right.source,isDirty:true}));await p.webview.receive(request);
        assert.equal(f.panels.length,1);assert.match(f.warnings.at(-1),/changed during confirmation/);
        f.textDocuments.length=0;f.onConfirm(()=>f.trust(false));await p.webview.receive(request);
        assert.equal(f.panels.length,1);assert.match(f.warnings.at(-1),/changed during confirmation/);
        f.trust(true);f.onConfirm(null);const b=before(f);await p.webview.receive(request);assert.equal(f.panels.length,2);unchanged(f,b);
    }));
    test('stale session refuses forged messages, duplicate clicks and late old review actions',()=>fixture(async f=>{
        const p=await f.open(),old=data(p);rewrite(f,'right','new;');const request=await invalidate(p);
        for(const m of [{...request,path:f.files.left.source.fsPath},{...request,challenge:'bad'}, {...request,type:'prepareExport'}, {type:'checkDiffInputs',session:old.session,revision:old.revision}])
            await p.webview.receive(m);
        assert.equal(f.modals.length,1);
        let release;const hold=new Promise(r=>release=r);f.onConfirm(()=>hold);
        const first=p.webview.receive(request);await Promise.resolve();assert.equal(f.modals.length,2);
        await p.webview.receive(request);assert.equal(f.modals.length,2);
        release();await first;assert.equal(f.panels.length,2);assert.equal(p.disposed,true);
    }));
    test('disposal during native confirmation or new-panel constructor failure cannot retire or replace unrelated review',()=>fixture(async f=>{
        const p=await f.open();rewrite(f,'right','new;');const request=await invalidate(p);
        f.panelFailure(true);await p.webview.receive(request);assert.equal(f.panels.length,1);assert.ok(!p.disposed);
        assert.match(f.warnings.at(-1),/fixture panel failure/);
        f.panelFailure(false);f.onConfirm(()=>p.dispose());await p.webview.receive(request);
        assert.equal(f.panels.length,1);assert.equal(p.disposed,true);assert.equal(f.modals.length,3);
    }));
    test('new merge review resets prior source choices and approvals and rejects old session',()=>fixture(async f=>{
        rewrite(f,'base','x=1;');rewrite(f,'left','x=2;');rewrite(f,'right','x=3;');
        const p=await f.open('Merge'),old=data(p);
        assert.equal(old.status,'needs-source-choices');assert.ok(old.choicesTemplate.source.choices.length);
        const choice={...old.choicesTemplate,source:{...old.choicesTemplate.source,choices:old.choicesTemplate.source.choices.map(c=>({...c,choose:'left'}))},rich:null};
        await p.webview.receive({type:'applyChoices',session:old.webview.session,revision:old.webview.revision,choices:choice});
        const chosen=data(p);assert.notEqual(chosen.status,'needs-source-choices');
        rewrite(f,'right','x=4;');const b=before(f),request=await invalidate(p,'Merge');
        await p.webview.receive(request);assert.equal(f.panels.length,2);assert.equal(p.disposed,true);
        const q=f.panels[1],d=data(q);assert.notEqual(d.webview.session,chosen.webview.session);assert.equal(d.status,'needs-source-choices');
        assert.ok(d.choicesTemplate.source.choices.every(c=>c.choose===null));assert.equal(d.approvalTemplate,null);
        const markup=q.webview.html;
        await q.webview.receive({type:'applyChoices',session:chosen.webview.session,revision:chosen.webview.revision,choices:choice});
        assert.equal(q.webview.html,markup);unchanged(f,b);
    }));
    test('fresh merge cannot reuse a prepared new-output approval or its destination',()=>fixture(async f=>{
        for(const side of ['base','left','right']){
            const code='x=1;';
            fs.writeFileSync(f.files[side].source.fsPath,code);
            fs.writeFileSync(f.files[side].html.fsPath,html(code,code+note('note1','shared original explanation')));
        }
        const p=await f.open('Merge'),d=data(p);assert.equal(d.status,'verified-combined-preview');
        f.queue.push([f.uri(f.dir)]);
        await p.webview.receive({type:'prepareExport',session:d.webview.session,revision:d.webview.revision});
        const prepared=data(p);assert.ok(prepared.approvalTemplate);
        const destination=prepared.approvalTemplate.directory;
        const oldApproval={type:'confirmExport',session:prepared.webview.session,revision:prepared.webview.revision,approved:true};
        fs.writeFileSync(f.files.right.source.fsPath,'x=1;y=5;');
        fs.writeFileSync(f.files.right.html.fsPath,html('x=1;y=5;','x=1;y=5;'+note('note1','shared original explanation')));
        const b=before(f),request=await invalidate(p,'Merge');
        await p.webview.receive(oldApproval);assert.ok(!fs.existsSync(destination));
        await p.webview.receive(request);assert.equal(f.panels.length,2);
        const q=f.panels[1],fresh=data(q);assert.equal(fresh.approvalTemplate,null);
        await q.webview.receive(oldApproval);assert.ok(!fs.existsSync(destination));unchanged(f,b);
    }));
    test('programmatic captured-preview diff stays inert without stale-file restart authority',()=>fixture(async f=>{
        const p=openDiffReviewPanel(f.mock,{subscriptions:[]},{left:f.files.left,right:f.files.right});
        const d=data(p);rewrite(f,'right','new;');await p.webview.receive({type:'checkDiffInputs',session:d.session,revision:d.revision});
        assert.match(p.webview.html,/Diff review is stale/);assert.ok(!p.webview.html.includes('Start fresh review of these files'));
        assert.ok(!p.webview.html.includes('<script'));assert.equal(f.modals.length,0);
    }));
};
