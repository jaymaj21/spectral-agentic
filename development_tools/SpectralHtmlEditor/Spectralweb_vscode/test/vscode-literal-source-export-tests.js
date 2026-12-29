'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module'),{createHash}=require('node:crypto'),{spawnSync}=require('node:child_process');
const {captureLocalProposal}=require('../spectral-source-insertion-preview.cjs'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
const sha=b=>createHash('sha256').update(b).digest('hex'),disp=()=>({dispose(){}}),request=(text='/* literal */')=>[{target:{kind:'index',index:'1.end',space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}}];
async function fixture(fn){
    const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-native-literal-export-')),input=path.join(root,'inputs'),parent=path.join(root,'outputs');fs.mkdirSync(input);fs.mkdirSync(parent);
    const S=path.join(input,'fixture.js'),H=S+'.html',R=path.join(input,'items.json'),source='\uFEFFx🦉\r\ny',items=JSON.stringify(request()),
        html='<html><body><div id="editor" data-source-file="fixture.js">\nx🦉'+nativeNoteMarkup('prior','note')+'<br>y\n</div><script id="spectralweb-metadata" type="application/json">'+
            JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:source})+'</script></body></html>';
    fs.writeFileSync(S,source);fs.writeFileSync(H,html);fs.writeFileSync(R,items);
    const commands=new Map(),dialogs=[],warnings=[],modals=[],infos=[],subscriptions=[],docs=[],groups=[],queue=[],choices=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p,toString:()=>p});
    let trusted=true,provider,name,confirm,afterPick,afterModal,afterDialog,afterName,panels=0;
    const mock={Uri:{file:uri,parse:uri},ViewColumn:{Beside:-2},commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments:docs,onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp},
        window:{tabGroups:{all:groups},registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},
            showWarningMessage:async (message,options,button)=>{if(options?.modal){modals.push({message,options,button});afterModal?.();return confirm;}warnings.push(message);},
            showInformationMessage:async m=>{infos.push(m);},showOpenDialog:async o=>{dialogs.push(o);const value=queue.shift();afterDialog?.(dialogs.length);return value;},
            showQuickPick:async (options,detail)=>{const v=choices.shift();afterPick?.();return options.find(x=>x.value===v);},
            showInputBox:async o=>{afterName?.();return name;},
            createWebviewPanel(){panels++;throw Error('Unexpected write-capable preview panel.');}}};
    try{
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?mock:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        const open=async(options={})=>{
            const {files=[S,H,R,parent],mode='exact',eol=null,folder='isolated',answer='Export new isolated pair'}=options;
            queue.push(...files.map(p=>p===null?undefined:[typeof p==='string'?uri(p):p]));choices.push(mode,eol);name=folder===null?undefined:folder;confirm=answer;
            try{await commands.get('spectralweb.exportIsolatedLiteralProposal')();}finally{queue.length=0;choices.length=0;}
            return path.join(typeof files[3]==='string'?files[3]:parent,folder??'isolated');
        };
        const untouched=()=>{assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);assert.equal(fs.readFileSync(R,'utf8'),items);};
        await fn({root,input,parent,S,H,R,source,html,items,provider,docs,groups,dialogs,warnings,modals,infos,uri,open,untouched,
            panels:()=>panels,setTrust:v=>trusted=v,setAfterPick:f=>afterPick=f,setAfterModal:f=>afterModal=f,setAfterDialog:f=>afterDialog=f,setAfterName:f=>afterName=f});
    }finally{for(const sub of subscriptions)sub.dispose?.();fs.rmSync(root,{recursive:true,force:true});}
}
module.exports=test=>{
    test('actual native isolated export command requires exact modal, creates verified new pair/receipt and leaves originals unchanged',()=>fixture(async f=>{
        const config=require('../package.json');assert.ok(config.activationEvents.includes('onCommand:spectralweb.exportIsolatedLiteralProposal'));assert.ok(config.contributes.commands.some(c=>c.command==='spectralweb.exportIsolatedLiteralProposal'));
        const out=await f.open();assert.ok(fs.existsSync(out),f.warnings.join(' '));assert.equal(f.dialogs.length,4);
        assert.equal(f.dialogs.at(-1).canSelectFolders,true);assert.equal(f.modals.length,1);assert.equal(f.modals[0].button,'Export new isolated pair');
        const detail=f.modals[0].options.detail,receipt=JSON.parse(fs.readFileSync(path.join(out,'spectral-source-insertion-receipt.json'),'utf8'));
        assert.equal(receipt.status,'complete');assert.ok(detail.includes(receipt.approval.sourceSha256)&&detail.includes(receipt.approval.companionSha256));
        assert.ok(detail.includes('No')||detail.includes('unchanged'));assert.ok(detail.includes('/* literal */')&&detail.includes('active markup'));
        assert.equal(sha(fs.readFileSync(path.join(out,'fixture.js'))),receipt.approval.sourceSha256);assert.equal(sha(fs.readFileSync(path.join(out,'fixture.js.html'))),receipt.approval.companionSha256);
        assert.equal(f.panels(),0);assert.equal(f.infos.length,1);f.untouched();
    }));
    test('native isolated export cancellation, bad folder, wrong modal answer, untrusted/open rich/dirty refuse before any publication',()=>fixture(async f=>{
        const out=path.join(f.parent,'isolated');
        f.setTrust(false);await f.open();assert.equal(f.dialogs.length,0);f.setTrust(true);
        for(const options of [{files:[f.S,null]},{files:[f.S,f.H,f.R,null]},{folder:null},{folder:'../escape'},{folder:'CON'},{mode:'cancel'},{eol:'cancel'},{answer:undefined},{answer:'Other'}]){
            // undefined uses default affirmative in fixture options; choose null for actual cancel.
            if(Object.hasOwn(options,'answer')&&options.answer===undefined)options.answer=null;
            await f.open(options);assert.equal(fs.existsSync(out),false);
        }
        f.docs.push({uri:f.uri(f.S),isDirty:true});await f.open();assert.match(f.warnings.at(-1),/unsaved/);f.docs.length=0;
        f.provider.panelsByDocument.set(f.H,{});await f.open();assert.match(f.warnings.at(-1),/open rich/);f.provider.panelsByDocument.clear();
        assert.equal(fs.existsSync(out),false);assert.equal(f.infos.length,0);f.untouched();
    }));
    test('native export rejects replacing source during pickers and changed content/dirty/trust/rich/parent during exact confirmation',()=>fixture(async f=>{
        const out=path.join(f.parent,'isolated');
        f.setAfterDialog(n=>{if(n===2){fs.renameSync(f.S,f.S+'.old');fs.writeFileSync(f.S,f.source);}});await f.open();assert.equal(f.modals.length,0);assert.match(f.warnings.at(-1),/identity/);f.setAfterDialog(null);
        f.setAfterName(()=>{fs.writeFileSync(f.R,JSON.stringify(request('changed before modal')));});
        await f.open();assert.equal(f.modals.length,0);assert.equal(fs.existsSync(out),false);fs.writeFileSync(f.R,f.items);f.setAfterName(null);
        f.setAfterModal(()=>{fs.writeFileSync(f.R,JSON.stringify(request('changed')));});await f.open();assert.equal(fs.existsSync(out),false);fs.writeFileSync(f.R,f.items);
        f.setAfterModal(()=>f.docs.push({uri:f.uri(f.H),isDirty:true}));await f.open();assert.equal(fs.existsSync(out),false);f.docs.length=0;
        f.setAfterModal(()=>f.setTrust(false));await f.open();assert.equal(fs.existsSync(out),false);f.setTrust(true);
        f.setAfterModal(()=>f.groups.push({tabs:[{input:{viewType:'spectralweb.richEditor',uri:f.uri(f.S)}}]}));await f.open();assert.equal(fs.existsSync(out),false);f.groups.length=0;
        f.setAfterModal(()=>{fs.renameSync(f.parent,f.parent+'.old');fs.mkdirSync(f.parent);});await f.open();assert.equal(fs.existsSync(out),false);assert.match(f.warnings.at(-1),/parent changed/);
        assert.equal(f.infos.length,0);f.untouched();
    }));
    test('actual native kdtree isolated pair uses exact legacy candidate and unchanged copied Git checkout',()=>fixture(async f=>{
        const root=path.resolve(__dirname,'../../../'),S=path.join(root,'kdtree.js'),H=S+'.html',source=path.join(f.input,'kdtree.js'),companion=source+'.html',raw=fs.readFileSync(S),html=fs.readFileSync(H);
        fs.writeFileSync(source,raw);fs.writeFileSync(companion,html);const items=path.join(f.input,'kd-items.json');fs.writeFileSync(items,JSON.stringify([{target:{kind:'index',space:'source',index:'4.3',affinity:'after-rich'},payload:{kind:'source',text:'/* proposal */ ',eol:'verbatim'}}]));
        const git=(...args)=>spawnSync('git',['-C',f.input,...args],{encoding:'utf8'});let snapshot;
        if(git('--version').status===0){for(const a of [['init','-q'],['config','user.name','Fixture'],['config','user.email','fixture@example.invalid'],['add','.'],['commit','-qm','baseline']])assert.equal(git(...a).status,0);snapshot={head:git('rev-parse','HEAD').stdout,index:fs.readFileSync(path.join(f.input,'.git','index'))};}
        const rejected=await f.open({files:[source,companion,items,f.parent],mode:'exact'});assert.equal(fs.existsSync(rejected),false);
        const out=await f.open({files:[source,companion,items,f.parent],mode:'legacy'});assert.ok(fs.existsSync(out),f.warnings.join(' '));
        const c=JSON.parse(captureLocalProposal({'--source':source,'--companion':companion,'--items':items,'--legacy':true,'--complete-candidate':true}).output).completeCandidate;
        assert.deepEqual(fs.readFileSync(path.join(out,'kdtree.js')),Buffer.from(c.sourceFileBase64,'base64'));assert.deepEqual(fs.readFileSync(path.join(out,'kdtree.js.html')),Buffer.from(c.companionFileBase64,'base64'));
        assert.deepEqual(fs.readFileSync(S),raw);assert.deepEqual(fs.readFileSync(H),html);assert.deepEqual(fs.readFileSync(source),raw);assert.deepEqual(fs.readFileSync(companion),html);
        if(snapshot){assert.equal(git('rev-parse','HEAD').stdout,snapshot.head);assert.deepEqual(fs.readFileSync(path.join(f.input,'.git','index')),snapshot.index);assert.equal(git('status','--porcelain').stdout,'');}
    }));
};
