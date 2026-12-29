'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto'),Module=require('node:module');
const lib=path.resolve(__dirname,'../lib'),root=path.resolve(__dirname,'../../../');
const {extractEditorInnerHtml}=require(path.join(lib,'spectralwebCore')),{projectSource}=require(path.join(lib,'sourceProjection'));
const sha=s=>createHash('sha256').update(s).digest('hex'),item=(index,text)=>({target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}});
async function scenario(mode){
    const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-local-scope-fixture-')),S=path.join(dir,'code.js'),H=S+'.html',R=path.join(dir,'items.json'),recoveries=new Set(),warnings=[],infos=[],modals=[];
    const uri=p=>({scheme:'file',authority:'',fsPath:p,path:p,toString:()=>p,with:v=>uri(v.path??p)}),disp=()=>({dispose(){}});
    const legacy=!['exact-scope','scope-newline'].includes(mode),source=legacy?fs.readFileSync(path.join(root,'kdtree.js'),'utf8'):'abc',html=legacy?fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'):
        '<html><body><div id="editor"><span class="spectral-source-line" id="L1">a<b>bc</b></span></div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'code.js',plainText:source})+'</script></body></html>',fragment=extractEditorInnerHtml(html);
    const eol=legacy?'\r\n':'\n',items=legacy?(mode==='ambiguous'?[item('1.0','Z')]:mode==='malformed'?[{target:{kind:'index',index:'4.3',space:'source',affinity:'after-rich'},payload:{kind:'note',text:'bad'}}]:mode==='bad-index'?[item('99999.3','Z')]:mode==='over-budget'?[item('4.3','x'.repeat(4097))]:mode==='wrong-eol'?[item('4.3','Z\n')]:[item('4.3','/*A*/ '),item('5.3','/*B*/ ')]):[item('1.2',mode==='scope-newline'?'X\n':'X')];
    const originalLines=source.split(eol),expectedLines=originalLines.slice();if(legacy){expectedLines[3]=expectedLines[3].slice(0,3)+'/*A*/ '+expectedLines[3].slice(3);expectedLines[4]=expectedLines[4].slice(0,3)+'/*B*/ '+expectedLines[4].slice(3);}else expectedLines[0]='abXc';const expected=expectedLines.join(eol);
    let current=source,picks=0,native=0,swaps=0,rich={epoch:5,plainText:projectSource(source),editorHtml:fragment};
    const doc={uri:uri(S),isDirty:false,isClosed:false,isUntitled:false,version:8,eol:legacy?2:1,getText:()=>current,
        positionAt(n){const lines=current.split(eol);let i=0;while(i<lines.length-1&&n>lines[i].length){n-=lines[i].length+eol.length;i++;}return{line:i,character:n};},
        offsetAt(p){const lines=current.split(eol);return lines.slice(0,p.line).reduce((n,x)=>n+x.length+eol.length,0)+p.character;}};
    const state={refreshGeneration:'g',refreshReady:true,conflicted:false,editorHtml:fragment,lastSavedEditorHtml:fragment,cleanLiveHtml:fragment,cleanLivePlain:projectSource(source),plainText:source,companionFingerprint:sha(html)};
    const target={document:doc,async edit(fn,opts){native++;const edits=[];fn({insert:(p,t)=>edits.push([doc.offsetAt(p),t])});for(const [at,text] of edits.slice().reverse())current=current.slice(0,at)+text+current.slice(at);doc.isDirty=true;doc.version++;assert.equal(current,expected);return true;}};
    const panel={active:true,visible:true,webview:{postMessage:async()=>true}},bridge={snapshot:async()=>({ok:true,snapshot:{...rich}}),probePreview:async f=>({ok:true,generation:'g',epoch:rich.epoch,preparedHtml:mode==='normalized-browser'?f.candidate+' ':f.candidate,plainText:f.expectedProjection}),refreshPreview:async f=>{swaps++;rich={epoch:6,editorHtml:f.candidate,plainText:f.expectedProjection};return{ok:true,generation:f.nextGeneration,preparedHtml:f.candidate,snapshot:{...rich}};}};
    const control={document:doc,panel,current:()=>true,bridge,enqueueEdit:fn=>fn(),session:null};
    let provider;const commands=new Map(),subscriptions=[];
    class Position{constructor(line,character){this.line=line;this.character=character;}}
    function collect(m){const match=String(m).match(/Recovery: ("(?:[^"\\]|\\.)*")/);if(match)recoveries.add(JSON.parse(match[1]));}
    const vscode={Uri:{file:uri,parse:uri,joinPath:(u,n)=>uri(path.join(u.fsPath,n))},EndOfLine:{LF:1,CRLF:2},Position,ViewColumn:{Beside:-2},commands:{registerCommand:(id,f)=>{commands.set(id,f);return disp();}},workspace:{isTrusted:true,textDocuments:[doc],getConfiguration:()=>({get:()=> 'off'}),onDidSaveTextDocument:disp,onDidChangeTextDocument:disp,registerTextDocumentContentProvider:disp},window:{registerCustomEditorProvider:(type,p)=>{provider=p;return disp();},showInformationMessage:m=>{collect(m);infos.push(m);},showWarningMessage:async(m,o,b)=>{collect(m);if(o?.modal){modals.push(o.detail);return b;}warnings.push(m);},showOpenDialog:async()=>[uri(R)],showQuickPick:async offers=>{picks++;assert.equal(offers.length,1);assert.match(offers[0].label,legacy?/legacy/:/scope/);if(mode==='cancel')return undefined;if(mode==='forge')return {...offers[0]};if(mode==='stale')doc.version++;if(mode==='rich-stale')rich={...rich,epoch:6};return offers[0];},showTextDocument:async()=>target}};
    try{fs.writeFileSync(S,source);fs.writeFileSync(H,html);fs.writeFileSync(R,JSON.stringify(items));
        const entry=path.resolve(__dirname,'../extension.js'),req=Module.createRequire(entry);
        new Function('require','module',fs.readFileSync(entry,'utf8')+'\nreturn {activate};')(n=>n==='vscode'?vscode:req(n),{exports:{}}).activate({subscriptions,extensionUri:uri(path.dirname(entry))});
        provider.sipControls.set(S,control);provider.stateByDocument.set(S,state);provider.panelsByDocument.set(S,panel);
        const result=await commands.get('spectralweb.reviewAndInsertLiteralSource')();if(result?.recoveryDirectory)recoveries.add(result.recoveryDirectory);
        assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);assert.equal(provider.localLiteralAdoption,undefined);assert.equal(picks,['malformed','bad-index','over-budget','wrong-eol'].includes(mode)?0:1,mode);
        if(['legacy','exact-scope'].includes(mode)){assert.equal(result?.status,'verified-unsaved-editors',warnings.join(' '));assert.equal(native,1);assert.equal(swaps,1);assert.equal(current,expected);assert.equal(state.plainText,expected);assert.equal(state.sipSaveRequiresReview,true);assert.equal(doc.isDirty,true);assert.match(modals[0],legacy?/unique-normalized-origin/:/exact-raw-eol/);assert.match(modals[0],legacy?/L4.*L5/:/L1.*formatting/);if(legacy){assert.equal((rich.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((rich.editorHtml.match(/<svg\b/g)||[]).length,21);}}
        else{assert.equal(native,0,mode);assert.equal(swaps,0);assert.equal(current,source);assert.equal(state.conflicted,false);if(mode!=='cancel')assert.ok(warnings.length,mode);}

    }finally{provider?.sipControls.clear();for(const sub of subscriptions)sub.dispose?.();for(const x of recoveries){assert.ok(path.basename(x).startsWith('spectral-literal-adoption-'));fs.rmSync(x,{recursive:true,force:true});}fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    for(const mode of ['legacy','exact-scope','cancel','forge','stale','rich-stale','ambiguous','normalized-browser','malformed','bad-index','over-budget','wrong-eol','scope-newline'])
        test('actual local command explicit source scope/legacy mode: '+mode,()=>scenario(mode));
};
