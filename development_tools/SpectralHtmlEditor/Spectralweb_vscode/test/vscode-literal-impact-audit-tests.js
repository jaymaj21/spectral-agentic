'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),Module=require('node:module');
const {createHash}=require('node:crypto'),{previewLocal}=require('../spectral-source-insertion-preview.cjs'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
const sha=b=>createHash('sha256').update(b).digest('hex'),disp=()=>({dispose(){}}),request=(text='/* proposal */')=>[{target:{kind:'index',index:'1.end',space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}}];
async function fixture(fn){
    const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-native-impact-audit-'));
    const S=path.join(root,'fixture.js'),H=S+'.html',R=path.join(root,'items.json'),O=path.join(root,'impact.json');
    const source='\uFEFFx🦉\r\ny',items=JSON.stringify(request()),html='<html><body><div id="editor" data-source-file="fixture.js">\nx🦉'+nativeNoteMarkup('prior','note')+'<br>y\n</div><script id="spectralweb-metadata" type="application/json">'+
        JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:source})+'</script></body></html>';
    fs.writeFileSync(S,source);fs.writeFileSync(H,html);fs.writeFileSync(R,items);
    const commands=new Map(),dialogs=[],saves=[],warnings=[],infos=[],subscriptions=[],docs=[],groups=[],queue=[],choices=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p,toString:()=>p});
    let trusted=true,provider,destination,afterSavePicker;
    const mock={Uri:{file:uri,parse:uri},ViewColumn:{Beside:-2},commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},
        workspace:{get isTrusted(){return trusted;},textDocuments:docs,onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp},
        window:{tabGroups:{all:groups},registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},
            showWarningMessage:m=>warnings.push(m),showInformationMessage:m=>infos.push(m),
            showOpenDialog:async o=>{dialogs.push(o);return queue.shift();},
            showQuickPick:async options=>{const value=choices.shift();return options.find(x=>x.value===value);},
            showSaveDialog:async o=>{saves.push(o);afterSavePicker?.();return destination;},
            createWebviewPanel(){throw Error('Unexpected webview.');}}};
    try{
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?mock:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        const open=async({files=[S,H,R],out=O,mode='exact',eol=null}={})=>{
            queue.push(...files.map(p=>p===null?undefined:[typeof p==='string'?uri(p):p]));choices.push(mode,eol);
            destination=out===null?undefined:typeof out==='string'?uri(out):out;
            try{await commands.get('spectralweb.saveLiteralImpactAudit')();}finally{queue.length=0;choices.length=0;}
        };
        const untouched=()=>{assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);assert.equal(fs.readFileSync(R,'utf8'),items);};
        await fn({root,S,H,R,O,items,source,html,provider,docs,groups,dialogs,saves,warnings,infos,uri,open,untouched,setTrust:v=>trusted=v,setAfterSave:f=>afterSavePicker=f});
    }finally{for(const sub of subscriptions)sub.dispose?.();fs.rmSync(root,{recursive:true,force:true});}
}
module.exports=test=>{
    test('actual native impact audit command publishes only CLI-equivalent new JSON including digest and exact record count',()=>fixture(async f=>{
        const config=require('../package.json');assert.ok(config.activationEvents.includes('onCommand:spectralweb.saveLiteralImpactAudit'));assert.ok(config.contributes.commands.some(c=>c.command==='spectralweb.saveLiteralImpactAudit'));
        await f.open();assert.ok(fs.existsSync(f.O),f.warnings.join(' '));assert.equal(f.dialogs.length,3);assert.equal(f.saves.length,1);assert.match(f.saves[0].title,/1 record/);
        const bytes=fs.readFileSync(f.O),expected=previewLocal({'--source':f.S,'--companion':f.H,'--items':f.R,'--impact-audit':true})+'\n';
        assert.equal(bytes.toString('utf8'),expected);assert.equal(f.infos.length,1);assert.ok(f.infos[0].includes(sha(bytes))&&f.infos[0].includes(f.O));
        await f.open();assert.match(f.warnings.at(-1),/already exists/);assert.equal(f.infos.length,1);assert.deepEqual(fs.readFileSync(f.O),bytes);f.untouched();
    }));
    test('native impact audit refuses cancellation, unsafe paths, dirty/open-rich, untrusted and stale saved input after picker',()=>fixture(async f=>{
        await f.open({out:null});assert.equal(f.infos.length,0);assert.equal(f.warnings.length,0);
        await f.open({files:[f.S,null]});assert.equal(f.saves.length,1);
        f.setTrust(false);await f.open();assert.equal(f.saves.length,1);f.setTrust(true);
        for(const p of [f.S,f.H,f.R]){f.docs.push({uri:f.uri(p),isDirty:true});await f.open();assert.match(f.warnings.at(-1),/unsaved/);f.docs.length=0;}
        f.provider.panelsByDocument.set(f.H,{});await f.open();assert.match(f.warnings.at(-1),/open rich/);f.provider.panelsByDocument.clear();
        for(const p of [f.S,f.H,f.R,path.join(f.root,'device:stream.json'),path.join(f.root,'NUL.json'),{scheme:'vscode-remote',fsPath:f.O}]){
            await f.open({out:p});assert.equal(f.infos.length,0);
        }
        if(process.platform!=='win32'){
            const dir=path.join(f.root,'real'),alias=path.join(f.root,'alias');fs.mkdirSync(dir);fs.symlinkSync(dir,alias);
            await f.open({out:path.join(alias,'audit.json')});assert.match(f.warnings.at(-1),/parent/);assert.deepEqual(fs.readdirSync(dir),[]);
            fs.linkSync(f.R,f.O);await f.open();assert.match(f.warnings.at(-1),/already exists/);fs.unlinkSync(f.O);
        }
        f.setAfterSave(()=>fs.writeFileSync(f.R,JSON.stringify(request('changed'))));await f.open();assert.match(f.warnings.at(-1),/changed/);fs.writeFileSync(f.R,f.items);
        f.setAfterSave(()=>f.setTrust(false));await f.open();assert.match(f.warnings.at(-1),/Trusted/);f.setTrust(true);
        f.setAfterSave(()=>f.docs.push({uri:f.uri(f.S),isDirty:true}));await f.open();assert.match(f.warnings.at(-1),/unsaved/);f.docs.length=0;
        f.setAfterSave(()=>f.groups.push({tabs:[{input:{viewType:'spectralweb.richEditor',uri:f.uri(f.H)}}]}));await f.open();assert.match(f.warnings.at(-1),/open rich/);f.groups.length=0;
        f.setAfterSave(()=>{fs.renameSync(f.R,f.R+'.old');fs.writeFileSync(f.R,f.items);});await f.open();assert.match(f.warnings.at(-1),/identity changed/);
        assert.equal(f.infos.length,0);assert.equal(fs.existsSync(f.O),false);f.untouched();
    }));
    test('native impact audit detects selected file changed while writing and preserves uncertain new output without success',()=>fixture(async f=>{
        const original=fs.writeFileSync;let injected=false;
        fs.writeFileSync=function(target,value,...args){
            original.call(this,target,value,...args);
            if(typeof target==='number'&&!injected){injected=true;original(f.R,JSON.stringify(request('changed during write')));}
        };
        try{await f.open();}finally{fs.writeFileSync=original;}
        assert.equal(injected,true);assert.equal(f.infos.length,0);assert.match(f.warnings.at(-1),/incomplete or changed file may remain/);
        assert.ok(fs.existsSync(f.O));assert.equal(JSON.parse(fs.readFileSync(f.O,'utf8')).recordCount,1);
        fs.writeFileSync(f.R,f.items);f.untouched();
    }));
    test('actual copied kdtree impact audit retains all 322 ordered records in exact CLI JSON',()=>fixture(async f=>{
        const src=path.resolve(__dirname,'../../../kdtree.js'),s=path.join(f.root,'kdtree.js'),h=s+'.html',r=path.join(f.root,'kd-items.json');
        fs.copyFileSync(src,s);fs.copyFileSync(src+'.html',h);
        fs.writeFileSync(r,JSON.stringify([{target:{kind:'index',index:'4.3',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'/* proposal */ ',eol:'verbatim'}}]));
        const before=[s,h,r].map(p=>fs.readFileSync(p));
        await f.open({files:[s,h,r],mode:'exact'});assert.equal(fs.existsSync(f.O),false);
        await f.open({files:[s,h,r],mode:'legacy'});assert.ok(fs.existsSync(f.O),f.warnings.join(' '));
        const text=fs.readFileSync(f.O,'utf8'),a=JSON.parse(text);
        assert.equal(text,previewLocal({'--source':s,'--companion':h,'--items':r,'--legacy':true,'--impact-audit':true})+'\n');
        assert.equal(a.recordCount,322);assert.equal(a.records.length,322);assert.ok(a.records.every((x,i)=>i===0||x.ordinal>a.records[i-1].ordinal));
        [s,h,r].forEach((p,i)=>assert.deepEqual(fs.readFileSync(p),before[i]));f.untouched();
    }));
};
