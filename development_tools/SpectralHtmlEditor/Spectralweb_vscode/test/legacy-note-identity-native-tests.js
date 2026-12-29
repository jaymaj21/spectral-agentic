'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),Module=require('node:module');
const {createHash}=require('node:crypto'),sha=x=>createHash('sha256').update(x).digest('hex');
const disp=()=>({dispose(){}});
async function fixture(fn){
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spectral native ancestor ')),input=path.join(tmp,'inputs'),out=path.join(tmp,'outputs');
    fs.mkdirSync(input);fs.mkdirSync(out);
    const source=path.join(input,'kdtree.js'),companion=source+'.html',target=path.join(out,'prepared ancestor'),folder=path.join(__dirname,'../../..');
    fs.copyFileSync(path.join(folder,'kdtree.js'),source);fs.copyFileSync(path.join(folder,'kdtree.js.html'),companion);
    const S=fs.readFileSync(source),H=fs.readFileSync(companion),commands=new Map(),warnings=[],infos=[],subscriptions=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p,toString:()=>p});
    let provider,selection,modal,beforePick,afterChoice,openIndex=0,selectedRows,details;
    const mock={Uri:{file:uri,parse:uri},ViewColumn:{Beside:-2},
        commands:{registerCommand:(id,handler)=>{commands.set(id,handler);return disp();},executeCommand:async()=>{throw Error('No command forwarding expected');}},
        workspace:{isTrusted:true,textDocuments:[],onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp},
        window:{registerCustomEditorProvider:(id,p)=>{provider=p;return disp();},
            showOpenDialog:async()=>{beforePick?.(openIndex);return [uri([source,companion,out][openIndex++])];},
            showQuickPick:async(rows,opt)=>{assert.equal(opt.canPickMany,true);assert.equal(rows.length,24);assert.equal(rows.every(r=>r.picked===false),true);selectedRows=rows;const r=selection?selection(rows):[rows[0],rows.at(-1)];afterChoice?.();return r;},
            showInputBox:async()=>path.basename(target),
            showWarningMessage:async(m,opt,button)=>{warnings.push(m);if(opt?.modal){details=opt.detail;return modal?modal(button):button;}},
            showInformationMessage:async m=>infos.push(m)}};
    try{
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?mock:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        const run=()=>commands.get('spectralweb.prepareLegacyNoteAncestor')({untrusted:'ignored'});
        const state={run,mock,provider,uri,source,companion,S,H,out,target,warnings,infos,
            select:f=>selection=f,approve:f=>modal=f,onPick:f=>beforePick=f,onChoice:f=>afterChoice=f,getRows:()=>selectedRows,getDetails:()=>details};
        await fn(state);
    }finally{for(const sub of subscriptions)sub.dispose?.();fs.rmSync(tmp,{recursive:true,force:true});}
}
module.exports=test=>{
 test('actual native command prepares selected legacy note IDs in a new ancestor, with explicit confirmation and exact receipt',()=>fixture(async f=>{
    const r=await f.run();assert.equal(r.status,'exported',f.warnings.join('\n'));assert.match(f.getDetails(),/Selected 2 of 24/);assert.match(f.getDetails(),/SAME prepared snapshot/);
    assert.match(f.getRows()[0].detail,/One node holds one point/);assert.deepEqual(fs.readFileSync(path.join(f.target,'kdtree.js')),f.S);
    const html=fs.readFileSync(path.join(f.target,'kdtree.js.html'),'utf8');
    assert.equal((html.match(/ id="spectral-note-[0-9a-f]{32}"/g)||[]).length,2);assert.equal(html.replace(/ id="spectral-note-[0-9a-f]{32}"/g,''),f.H.toString('utf8'));
    const receipt=JSON.parse(fs.readFileSync(path.join(f.target,r.receiptName),'utf8'));
    assert.equal(receipt.approval.choiceOrigin,'native-selection');assert.equal(receipt.approval.sourceSha256,sha(f.S));assert.equal(receipt.approval.companionSha256,sha(html));
    assert.equal(receipt.evidence.assigned.length,2);assert.ok(receipt.evidence.assigned.every(x=>!Object.hasOwn(x,'notePreview')));
    assert.deepEqual(fs.readFileSync(f.source),f.S);assert.deepEqual(fs.readFileSync(f.companion),f.H);
 }));
 test('native ancestor preparation cancels, rejects forged choices, stale source, open rich draft or dirty state without writes',async()=>{
    for(const mode of ['cancel','forged','duplicate','modal-cancel','dirty-after-choice','source-change-at-modal','open-rich','trust-at-modal','wrong-basename']){
        await fixture(async f=>{
            switch(mode){
                case 'cancel': f.select(()=>undefined);break;
                case 'forged': f.select(rows=>[{...rows[0]}]);break;
                case 'duplicate': f.select(rows=>[rows[0],rows[0]]);break;
                case 'modal-cancel': f.approve(()=>undefined);break;
                case 'dirty-after-choice': f.onChoice(()=>f.mock.workspace.textDocuments.push({uri:f.uri(f.source),isDirty:true}));break;
                case 'source-change-at-modal': f.approve(button=>{fs.appendFileSync(f.source,'\n');return button;});break;
                case 'open-rich': f.provider.panelsByDocument.set(f.source,{active:true});break;
                case 'trust-at-modal': f.approve(button=>{f.mock.workspace.isTrusted=false;return button;});break;
                case 'wrong-basename': {const h=f.H.toString('utf8'),changed=h.replace(/("sourceFileName"\s*:\s*)"kdtree\.js"/,'$1"wrong.js"');assert.notEqual(changed,h);fs.writeFileSync(f.companion,changed);break;}
            }
            assert.equal(await f.run(),undefined,mode);assert.deepEqual(fs.readdirSync(f.out),[],mode);
            if(mode!=='wrong-basename')assert.deepEqual(fs.readFileSync(f.companion),f.H);if(mode!=='source-change-at-modal')assert.deepEqual(fs.readFileSync(f.source),f.S);
            if(!['cancel','modal-cancel'].includes(mode))assert.match(f.warnings.at(-1),/No files written/,mode);
        });
    }
 });
};
if(require.main===module){const cases=[];module.exports((name,fn)=>cases.push({name,fn}));(async()=>{for(const c of cases){await c.fn();console.log('PASS',c.name)}})().catch(e=>{console.error(e);process.exitCode=1});}
