'use strict';
// Actual contributed command routing, native picker/modal model and
// real immutable review host/temporary files. No native GUI claim.
const assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {unpack}=require('./semantic-review-page-tests');
const {createHash}=require('node:crypto');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
function html(source,text,{metadata=source}={}){
    return '<html><body><div id="editor">'+text+'</div>'+(metadata===null?'':'<script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:metadata}).replace(/</g,'\\u003c')+'</script>')+'</body></html>';
}
const disp=()=>({dispose(){}});
const sha=b=>createHash('sha256').update(b).digest('hex');
async function fixture(fn){
    const dir=await fsp.mkdtemp(path.join(os.tmpdir(),'spectral-paired-review-'));
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p});
    const sides=['base','left','right'],files={},paths=[],source={base:'x=1;y=2;',left:'x=3;y=2;',right:'x=1;y=4;'};
    for(const side of sides){
        const p=path.join(dir,side+' [saved version].js'),h=p+'.html';
        fs.writeFileSync(p,source[side]);fs.writeFileSync(h,html(source[side],source[side]+note('note1',side+' explanation')));
        files[side]={source:uri(p),html:uri(h)};paths.push(p,h);
    }
    const original=paths.map(x=>fs.readFileSync(x)),commands=new Map(),dialogs=[],warnings=[],modals=[],panels=[],queue=[],textDocuments=[];
    let trusted=true,approve=true,onConfirm=null,onPick=null,panelFailure=false;
    const mock={
        Uri:{file:uri},ViewColumn:{Beside:-2,One:1},Range:class{constructor(start,end){this.start=start;this.end=end;}},
        commands:{registerCommand:(id,fn)=>{commands.set(id,fn);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments,onDidSaveTextDocument:disp,onDidChangeTextDocument:disp},
        window:{registerCustomEditorProvider:disp,showInputBox:async()=>'reviewed.js',
            showOpenDialog:async options=>{dialogs.push(options);onPick?.(dialogs.length);return queue.shift();},
            showWarningMessage:async (message,options,button)=>{
                if(options?.modal){modals.push({message,options,button});await onConfirm?.();return approve?button:undefined;}
                warnings.push(message);
            },
            createWebviewPanel(type,title,column,options){
                if(panelFailure)throw Error('fixture panel failure');
                const p={type,title,column,options,visible:true,webview:{html:'',sent:[],onDidReceiveMessage(f){this.receive=f;return disp();},async postMessage(m){this.sent.push(m);return true;}},
                    onDidDispose(f){this.close=f;return disp();},onDidChangeViewState(f){this.show=f;return disp();},dispose(){this.disposed=true;this.close?.();}};
                panels.push(p);return p;
            }
        }
    };
    const entry=path.resolve(__dirname,'../extension.js'),localRequire=Module.createRequire(entry);
    const load=new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};');
    const api=load(n=>n==='vscode'?mock:localRequire(n),{exports:{}});api.activate({extensionUri:uri(path.dirname(entry)),subscriptions:[]});
    const unchanged=()=>assert.deepEqual(paths.map(p=>fs.readFileSync(p)),original);
    const open=async(mode='Diff',selection=null)=>{
        const chosen=selection??(mode==='Diff'?['left','right']:['base','left','right']).map(side=>[files[side].source]);
        queue.push(...chosen);
        try{await commands.get('spectralweb.openPairedVisual'+mode+'Review')({path:'/unselected',approve:true});return panels.at(-1);}
        finally{queue.length=0;}
    };
    async function openExplicit(mode='Diff',chosen=null){
        const used=chosen??(mode==='Diff'?['left','right']:['base','left','right']).flatMap(side=>[[files[side].source],[files[side].html]]);
        queue.push(...used);
        try{await commands.get('spectralweb.openVisual'+mode+'Review')();return panels.at(-1);}
        finally{queue.length=0;}
    }
    try{await fn({dir,files,source,paths,original,uri,commands,dialogs,warnings,modals,panels,queue,textDocuments,open,openExplicit,unchanged,mock,
        approve:x=>approve=x,trust:x=>trusted=x,onConfirm:x=>onConfirm=x,onPick:x=>onPick=x,panelFailure:x=>panelFailure=x});}
    finally{for(const p of panels)p.dispose();await fsp.rm(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    test('Explorer paired source comparison uses right-clicked primary as left, zero pickers, exact modal and rendered review',()=>fixture(async f=>{
        const command=f.commands.get('spectralweb.openExplorerPairedDiff');
        const pkg=require('../package.json');
        for(const id of ['spectralweb.openExplorerPairedDiff','spectralweb.openExplorerStandaloneDiff']){
            assert.ok(pkg.activationEvents.includes('onCommand:'+id));
            assert.ok(pkg.contributes.commands.some(c=>c.command===id));
            assert.ok(pkg.contributes.menus['explorer/context'].some(c=>c.command===id&&c.when.includes('!explorerResourceIsFolder')));
        }
        await command(f.files.right.source,[f.files.left.source,f.files.right.source]);
        assert.equal(f.dialogs.length,0);assert.equal(f.modals.length,1);assert.equal(f.panels.length,1);
        const detail=f.modals[0].options.detail;
        assert.ok(detail.indexOf(JSON.stringify(f.files.right.source.fsPath))<detail.indexOf(JSON.stringify(f.files.left.source.fsPath)));
        for(const side of ['left','right'])for(const kind of ['source','html'])assert.ok(detail.includes(sha(fs.readFileSync(f.files[side][kind].fsPath)).slice(0,12)));
        const data=unpack(f.panels[0].webview.html).data;
        assert.equal(data.branches.left.sourcePreview,f.source.right);assert.equal(data.branches.right.sourcePreview,f.source.left);
        assert.equal(data.branches.left.richItems[0].notePreview,'right explanation');assert.equal(f.warnings.length,0);f.unchanged();
    }));
    test('Explorer standalone HTML comparison has zero pickers, explicit logical-source scope and preserves rendered order',()=>fixture(async f=>{
        await f.commands.get('spectralweb.openExplorerStandaloneDiff')(f.files.right.html,[f.files.left.html,f.files.right.html]);
        assert.equal(f.dialogs.length,0);assert.equal(f.modals.length,1);assert.equal(f.panels.length,1);
        assert.match(f.modals[0].options.detail,/no independent source files are assumed or written/);
        assert.ok(f.modals[0].options.detail.indexOf(JSON.stringify(f.files.right.html.fsPath))<f.modals[0].options.detail.indexOf(JSON.stringify(f.files.left.html.fsPath)));
        const page=f.panels[0].webview.html;
        const data=JSON.parse(/id="fidelity-data">([\s\S]*?)<\/script>/.exec(page)[1]);
        assert.equal(data.verifiedCorrespondence,true);assert.equal(data.left.sourceAuthority,'derived-logical-text');
        assert.equal(data.left.tree[0].text,f.source.right);assert.equal(data.right.tree[0].text,f.source.left);
        assert.equal(f.warnings.length,0);f.unchanged();
    }));
    test('Explorer comparison refuses missing primary, malformed selection, nonlocal URI, directory and dirty source before modal',()=>fixture(async f=>{
        const a=f.files.left.source,b=f.files.right.source,c=f.files.base.source;
        const command=f.commands.get('spectralweb.openExplorerPairedDiff');
        for(const [primary,selection] of [[a,undefined],[a,[a]],[a,[a,b,c]],[c,[a,b]],[a,[a,a]],[a,[a,{scheme:'vscode-remote',authority:'remote',fsPath:b.fsPath}]],[a,[a,f.uri(f.dir)]]]){
            await command(primary,selection);
            assert.equal(f.panels.length,0);assert.equal(f.modals.length,0);assert.equal(f.dialogs.length,0);
        }
        f.textDocuments.push({uri:b,isDirty:true});await command(a,[a,b]);assert.match(f.warnings.at(-1),/unsaved changes/);
        f.textDocuments.length=0;f.trust(false);await command(a,[a,b]);assert.match(f.warnings.at(-1),/trusted local workspace/);
        assert.equal(f.panels.length,0);assert.equal(f.modals.length,0);f.unchanged();
    }));
    test('Explorer comparison refuses physical aliases and mixed file roles before confirmation',()=>fixture(async f=>{
        const src=f.files.left.source,h=f.files.left.html;
        const paired=f.commands.get('spectralweb.openExplorerPairedDiff'),standalone=f.commands.get('spectralweb.openExplorerStandaloneDiff');
        await standalone(h,[h,src]);assert.match(f.warnings.at(-1),/two saved .html or .htm/);
        if(process.platform!=='win32'){
            const alias=f.uri(path.join(f.dir,'alias.js'));
            fs.linkSync(src.fsPath,alias.fsPath);fs.linkSync(h.fsPath,alias.fsPath+'.html');
            await paired(src,[src,alias]);assert.match(f.warnings.at(-1),/physical file aliases/);
            const htmlAlias=f.uri(alias.fsPath+'.html');await standalone(h,[h,htmlAlias]);assert.match(f.warnings.at(-1),/physical file aliases/);
        }
        assert.equal(f.panels.length,0);assert.equal(f.modals.length,0);assert.equal(f.dialogs.length,0);f.unchanged();
    }));
    test('Explorer comparison decline and post-confirmation drift never reopen newer originals',()=>fixture(async f=>{
        const a=f.files.left.source,b=f.files.right.source,h=f.files.left.html,i=f.files.right.html;
        const paired=f.commands.get('spectralweb.openExplorerPairedDiff'),standalone=f.commands.get('spectralweb.openExplorerStandaloneDiff');
        f.approve(false);await paired(a,[a,b]);await standalone(h,[h,i]);
        assert.equal(f.panels.length,0);assert.equal(f.modals.length,2);assert.equal(f.warnings.length,0);f.unchanged();
        f.approve(true);f.onConfirm(()=>fs.appendFileSync(b.fsPath,'changed'));
        await paired(a,[a,b]);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed during confirmation/);
        f.onConfirm(()=>fs.appendFileSync(i.fsPath,'changed'));await standalone(h,[h,i]);
        assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed/);assert.equal(f.dialogs.length,0);
        assert.deepEqual(fs.readFileSync(a.fsPath),f.original[2]);assert.deepEqual(fs.readFileSync(h.fsPath),f.original[3]);
    }));
    test('actual paired diff command uses two source pickers and native confirmation bound to exact conventional companion snapshots',()=>fixture(async f=>{
        const p=await f.open();
        assert.equal(f.dialogs.length,2);assert.ok(f.dialogs.every(d=>d.canSelectFiles&&!d.canSelectFolders&&!d.canSelectMany&&d.openLabel==='Select source'));
        assert.equal(f.modals.length,1);const d=f.modals[0].options.detail;
        for(const side of ['left','right'])for(const kind of ['source','html']){
            const path=f.files[side][kind].fsPath;assert.ok(d.includes(JSON.stringify(path)));assert.ok(d.includes(sha(fs.readFileSync(path)).slice(0,12)));
        }
        assert.match(d,/Declared source metadata agrees/);assert.match(d,/not raw-byte identity/);assert.equal(f.warnings.length,0);
        const data=unpack(p.webview.html).data;assert.equal(data.branches.left.sourcePreview,f.source.left);assert.equal(data.branches.right.sourcePreview,f.source.right);
        assert.equal(data.branches.left.richItems[0].notePreview,'left explanation');assert.equal(data.branches.right.richItems[0].notePreview,'right explanation');
        f.unchanged();
    }));
    test('actual paired merge command confirms three exact pairs and opens ordinary verified review without export',()=>fixture(async f=>{
        const p=await f.open('Merge');assert.equal(f.dialogs.length,3);assert.equal(f.modals.length,1);
        const d=unpack(p.webview.html).data;
        for(const side of ['base','left','right']){assert.equal(d.webview.branches[side].sourcePreview,f.source[side]);assert.ok(f.modals[0].options.detail.includes(JSON.stringify(f.files[side].html.fsPath)));}
        assert.equal(d.approvalTemplate,null);assert.equal(f.warnings.length,0);f.unchanged();
    }));
    test('paired selection cancellation or native modal decline never opens a panel or writes',()=>fixture(async f=>{
        await f.open('Diff',[[f.files.left.source],undefined]);assert.equal(f.panels.length,0);assert.equal(f.modals.length,0);
        f.approve(false);await f.open();assert.equal(f.panels.length,0);assert.equal(f.modals.length,1);assert.equal(f.warnings.length,0);f.unchanged();
    }));
    test('paired review labels metadata-free legacy projection separately and refuses known stale companion metadata',()=>fixture(async f=>{
        const l=f.files.left.html.fsPath,r=f.files.right.html.fsPath;
        fs.writeFileSync(l,html(f.source.left,f.source.left,{metadata:null}));
        f.approve(false);await f.open();assert.match(f.modals[0].options.detail,/Legacy companion: renderer projection agrees; no exact declared source metadata/);assert.equal(f.panels.length,0);
        const previousModalCount=f.modals.length;
        fs.writeFileSync(r,html(f.source.right,f.source.right,{metadata:f.source.right+'\n'}));
        await f.open();assert.equal(f.modals.length,previousModalCount);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/metadata is stale/);
        assert.ok(fs.readFileSync(r,'utf8').includes('plainText'));
    }));
    test('paired review refuses missing, invalid or projection-mismatched conventional companions without guessing alternate paths',()=>fixture(async f=>{
        const left=f.files.left.html.fsPath;
        fs.renameSync(left,left+'.bak');
        // An alternative path exists but cannot be inferred in paired mode.
        fs.writeFileSync(path.join(f.dir,'left.html'),html(f.source.left,f.source.left));
        await f.open();assert.equal(f.modals.length,0);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/original explicit-file review/);assert.equal(fs.existsSync(left),false);
        fs.writeFileSync(left,'<html><body>unrelated</body></html>');await f.open();assert.equal(f.modals.length,0);assert.match(f.warnings.at(-1),/does not verify/);
        fs.writeFileSync(left,html(f.source.left,'different code;'));await f.open();assert.equal(f.modals.length,0);assert.equal(f.panels.length,0);
        assert.match(f.warnings.at(-1),/does not verify/);
    }));
    test('paired review rechecks physical bytes/identity, dirty state and workspace trust after confirmation',()=>fixture(async f=>{
        const old=f.files.left.html.fsPath,b=fs.readFileSync(old);
        f.onConfirm(()=>{fs.renameSync(old,old+'.retired');fs.writeFileSync(old,b);});
        await f.open();assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed during confirmation/);assert.deepEqual(fs.readFileSync(old),b);
        f.onConfirm(()=>f.textDocuments.push({uri:f.files.right.source,isDirty:true}));
        await f.open();assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed during confirmation/);
        f.textDocuments.length=0;f.onConfirm(()=>f.trust(false));await f.open('Merge');assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed during confirmation/);
        f.trust(true);f.onConfirm(()=>fs.appendFileSync(f.files.right.source.fsPath,'changed;'));
        await f.open();assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/changed during confirmation/);
    }));
    test('paired review rejects virtual paths, an untrusted workspace and dirty saved inputs before modal',()=>fixture(async f=>{
        f.trust(false);await f.open();assert.equal(f.dialogs.length,0);assert.equal(f.modals.length,0);assert.match(f.warnings.at(-1),/trusted local workspace/);
        f.trust(true);await f.open('Diff',[[{scheme:'vscode-remote',authority:'remote',fsPath:f.files.left.source.fsPath}]]);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/local named file/);
        f.textDocuments.push({uri:f.files.right.html,isDirty:true});await f.open();assert.equal(f.modals.length,0);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/unsaved changes/);f.unchanged();
    }));
    test('paired review refuses aliases between source and companion roles before confirmation',()=>fixture(async f=>{
        // A selected source can itself be HTML; the inferred companion
        // for the other selected source must not become that authority.
        const selectedSource=f.files.left.html;
        fs.writeFileSync(selectedSource.fsPath+'.html',html('x=1;','x=1;'));
        await f.open('Diff',[[f.files.left.source],[selectedSource]]);
        assert.equal(f.modals.length,0);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/same physical file/);
        f.unchanged();
    }));
    test('paired review retains exact BOM/CRLF/hidden source bytes while the renderer projection is normalized',()=>fixture(async f=>{
        const raw='\uFEFF  x=1;  \r\nlast;  \r\n\r\n';
        const filename=f.files.left.source.fsPath,companion=f.files.left.html.fsPath;
        fs.writeFileSync(filename,raw);
        fs.writeFileSync(companion,html(raw,'x=1;<br>last;'));
        const p=await f.open();assert.ok(p);assert.equal(f.warnings.length,0);
        const data=unpack(p.webview.html).data;
        assert.equal(data.branches.left.sourcePreview,raw);
        assert.equal(data.branches.left.sourceSha256,sha(Buffer.from(raw,'utf8')));
        assert.match(f.modals[0].options.detail,/not raw-byte identity/);
        assert.deepEqual(fs.readFileSync(filename),Buffer.from(raw));
    }));
    test('paired modal quotes local filenames instead of treating line breaks as additional authority rows',()=>fixture(async f=>{
        if(process.platform==='win32')return;
        const p=path.join(f.dir,'name\n  Source spoof.js');
        fs.writeFileSync(p,'x=1;');fs.writeFileSync(p+'.html',html('x=1;','x=1;'));
        f.approve(false);await f.open('Diff',[[f.uri(p)],[f.files.right.source]]);
        const detail=f.modals[0].options.detail;assert.ok(detail.includes(JSON.stringify(p)));
        assert.ok(!detail.includes(p));assert.equal(f.panels.length,0);
    }));
    test('paired review rejects final-component symlink companions and actual hardlinked cross-role aliases when platform permits',()=>fixture(async f=>{
        const h=f.files.left.html.fsPath,b=fs.readFileSync(h);
        if(process.platform!=='win32'){
            fs.renameSync(h,h+'.target');fs.symlinkSync(h+'.target',h);await f.open();
            assert.equal(f.modals.length,0);assert.equal(f.panels.length,0);assert.match(f.warnings.at(-1),/not a regular file/);
            fs.unlinkSync(h);fs.renameSync(h+'.target',h);
            const alias=path.join(f.dir,'alias.js');fs.linkSync(h,alias);fs.writeFileSync(alias+'.html',html('x=1;','x=1;'));
            await f.open('Diff',[[f.files.left.source],[f.uri(alias)]]);assert.equal(f.modals.length,0);assert.match(f.warnings.at(-1),/same physical file/);
            assert.deepEqual(fs.readFileSync(h),b);
        }
        f.unchanged();
    }));
};
module.exports.fixture=fixture;
module.exports.html=html;
module.exports.note=note;
