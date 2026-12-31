'use strict';
// Common bounded saved-file snapshot and inert visual overview for
// the local merge and diff panels. No filesystem writes.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {extractEditorInnerHtml}=require('./spectralwebCore');
const {previewSvgThumbnail}=require('./mergeSvgThumbnail');
const {previewPngThumbnail}=require('./reviewPngThumbnail');
const {createAudioReviewBudget}=require('./reviewAudioPreview');
const {createEmbeddedPayloadBudget}=require('./reviewEmbeddedPayload');
const {editHunks}=require('./sourceProjection');
const {lineStarts,lineAt}=require('./annotationContextReview');
const {buildNoteContextQueue,buildMediaContextQueue,buildRasterAudioContextQueue,captureContextRisk}=require('./noteContextReview');
const cap={source:2*1024*1024,html:8*1024*1024},MAX_TOTAL=24*1024*1024,MAX_HTML=24*1024*1024;
const hash=x=>createHash('sha256').update(x).digest('hex');
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.prototype.hasOwnProperty.call(x,y));
const err=m=>Error(m);
function localPath(uri){
    if(!uri||uri.scheme!=='file'||uri.authority||typeof uri.fsPath!=='string'||!path.isAbsolute(uri.fsPath)||/^[\\/]{2}/.test(uri.fsPath))
        throw err('Select a local named file, not a virtual or remote URI.');
    return path.resolve(uri.fsPath);
}
function comparable(p){const n=path.resolve(p);return process.platform==='win32'?n.toLowerCase():n;}
function canonical(p){try{return comparable(fs.realpathSync(p));}catch{return comparable(p);}}
const identity=s=>[s.dev,s.ino,s.size,s.mtimeNs??s.mtimeMs,s.ctimeNs??s.ctimeMs].map(String).join(':');
function snapshot(uri,kind){
    const filename=localPath(uri),before=fs.lstatSync(filename,{bigint:true});
    if(!before.isFile()||before.size>BigInt(cap[kind]))throw err('Selected file is not a regular file or exceeds the review budget.');
    // Do not follow final-component symlinks; a replacement or FIFO
    // must not turn the bounded read into an unbounded/blocking read.
    const flags=fs.constants.O_RDONLY|(process.platform==='win32'?0:(fs.constants.O_NOFOLLOW??0)|(fs.constants.O_NONBLOCK??0));
    const fd=fs.openSync(filename,flags);
    try{
        const opened=fs.fstatSync(fd,{bigint:true});
        if(!opened.isFile()||identity(opened)!==identity(before))throw err('Selected file changed while opening.');
        const bytes=Buffer.alloc(Number(opened.size)+1);
        let n=0;
        while(n<bytes.length){const got=fs.readSync(fd,bytes,n,bytes.length-n,null);if(!got)break;n+=got;}
        if(n!==Number(opened.size)||identity(fs.fstatSync(fd,{bigint:true}))!==identity(opened)||
            identity(fs.lstatSync(filename,{bigint:true}))!==identity(opened))throw err('Selected file changed while reading.');
        const raw=bytes.subarray(0,n);
        const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw);
        if(!Buffer.from(text,'utf8').equals(raw))throw err('Selected file is not lossless UTF-8.');
        return {uri,filename,canonical:canonical(filename),kind,text,sha256:hash(raw),bytes:n,identity:identity(opened)};
    }finally{fs.closeSync(fd);}
}
function dirtyInput(vscode,snapshots){
    const paths=new Set(snapshots.flatMap(x=>[comparable(x.filename),x.canonical]));
    return (vscode.workspace.textDocuments??[]).some(d=>{
        if(!d.isDirty||d.uri?.scheme!=='file')return false;
        try{const p=localPath(d.uri);return paths.has(comparable(p))||paths.has(canonical(p));}catch{return false;}
    });
}
function readLocalReviewSnapshot(filename,kind){
    if(typeof filename!=='string'||!filename.length||/^[\\/]{2}/.test(filename)||!['source','html'].includes(kind))
        throw err('Select a named local non-UNC file.');
    const absolute=path.resolve(filename);
    if(/^[\\/]{2}/.test(absolute))throw err('Select a named local non-UNC file.');
    return snapshot({scheme:'file',authority:'',fsPath:absolute},kind);
}
function verifyLocalSnapshots(snapshots,staleMessage='A selected file changed during inspection. Rerun with fresh originals.'){
    for(const old of snapshots){
        const now=snapshot(old.uri,old.kind);
        if(now.sha256!==old.sha256||now.identity!==old.identity||now.canonical!==old.canonical)
            throw err(staleMessage);
    }
}
function verifySnapshots(vscode,snapshots){
    if(vscode.workspace.isTrusted===false||dirtyInput(vscode,snapshots))throw err('A selected file has unsaved changes or workspace trust changed. Reopen the review after saving/reviewing the originals.');
    verifyLocalSnapshots(snapshots,'A selected file changed. Close this panel and reopen a fresh merge review.');
}
function snapshotInputs(vscode,files,sides){
    const snapshots=[],htmls={},options={};
    if(vscode.workspace.isTrusted===false)throw err('Open the local project in a trusted workspace to review it.');
    let total=0;
    for(const side of sides){
        for(const kind of ['source','html']){
            const s=snapshot(files[side][kind],kind);snapshots.push(s);
            total+=s.bytes;if(total>MAX_TOTAL)throw err('Selected inputs exceed the total input byte budget.');
            if(kind==='source'){options[side+'Source']=s.text;options[side+'SourceHash']=s.sha256;}
            else htmls[side]=s.text;
        }
    }
    verifySnapshots(vscode,snapshots);
    return {snapshots,htmls,options};
}
function fileOverview(s,h,side,{inventory=null,priorityOrdinals=[]}={}){
    const inv=inventory??inspectEditorHtml(h.text,{sourceText:s.text,sourceByteHash:s.sha256});
    const records=inv.inventory.filter(x=>x.category==='annotation'&&x.kind!=='formatting');
    const fragment=extractEditorInnerHtml(h.text);
    let thumbs=0,nodes=0,bytes=0,rasters=0,rasterBytes=0,rasterPixels=0;
    const audio=createAudioReviewBudget(),embedded=createEmbeddedPayloadBudget();
    const preferred=new Set(priorityOrdinals);
    const displayed=[...records].sort((a,b)=>Number(preferred.has(b.ordinal))-Number(preferred.has(a.ordinal))||Number(captureContextRisk(b))-Number(captureContextRisk(a))||a.ordinal-b.ordinal).slice(0,120).sort((a,b)=>a.ordinal-b.ordinal);
    const richItems=displayed.map(x=>{
        const row={ordinal:x.ordinal,id:x.id,kind:x.kind,rawHash:x.rawHash,notePreview:x.notePreview??null,...(x.styledExplanation?{styledExplanation:x.styledExplanation}:{}),...(x.typedLink?{typedLink:x.typedLink}:{}),...(x.noteContext?{noteContext:x.noteContext}:{}),...(x.mediaContext?{mediaContext:x.mediaContext}:{}),
            line:x.anchor.line,column:x.anchor.column,sourceLocation:x.anchor.sourceMappingUnique?x.anchor.sourceStartLocation:null,sourceOffset:x.anchor.sourceMappingUnique?x.anchor.sourceStartRange[0]:null};
        if(x.kind==='svg'){
            // Separate read-only preview budget. Never attach raw
            // markup or allow unlimited DOM nodes/file resources.
            if(!inv.projectionVerified||!fragment)row.thumbnail={state:'unavailable'};
            else if(thumbs>=16||nodes>=1536||bytes>=256*1024)row.thumbnail={state:'budget'};
            else{
                const thumb=previewSvgThumbnail(fragment,x,'review-'+side+'-'+x.ordinal);
                if(thumb.state==='static'){
                    const n=Buffer.byteLength(JSON.stringify(thumb),'utf8');
                    if(thumb.nodes+nodes>1536||n+bytes>256*1024)row.thumbnail={state:'budget'};
                    else{row.thumbnail=thumb;thumbs++;nodes+=thumb.nodes;bytes+=n;}
                }else row.thumbnail=thumb;
            }
        }
        if(x.kind==='img'){
            if(!inv.projectionVerified||!fragment)row.rasterThumbnail={state:'unavailable'};
            else if(rasters>=4||rasterBytes>=768*1024||rasterPixels>=3000000)row.rasterThumbnail={state:'budget'};
            else{
                const p=previewPngThumbnail(fragment,x);
                if(p.state==='raster'){
                    if(rasterBytes+p.encodedBytes>768*1024||rasterPixels+p.width*p.height>3000000)row.rasterThumbnail={state:'budget'};
                    else{row.rasterThumbnail=p;rasters++;rasterBytes+=p.encodedBytes;rasterPixels+=p.width*p.height;}
                }else row.rasterThumbnail=p;
            }
        }
        if(x.kind==='audio')row.audioPreview=inv.projectionVerified&&fragment?audio.preview(fragment,x):{state:'unavailable'};
        if(['attachment','video'].includes(x.kind))row.embeddedPayload=inv.projectionVerified&&fragment?embedded.preview(fragment,x):{state:'unavailable'};
        return row;
    });
    return {sourceName:s.filename,companionName:h.filename,sourceSha256:s.sha256,companionSha256:h.sha256,
        sourceBytes:s.bytes,companionBytes:h.bytes,sourcePreview:s.text.slice(0,48000),sourceTruncated:s.text.length>48000,
        projectionVerified:inv.projectionVerified,inventoryConfidence:inv.inventoryConfidence,
        annotationCount:inv.inventory.filter(x=>x.category==='annotation').length,
        noteContextReview:buildNoteContextQueue(inv.inventory,{completeInventory:inv.inventoryConfidence==='bounded-balanced',sourceProjectionVerified:inv.projectionVerified}),
        mediaContextReview:buildMediaContextQueue(inv.inventory,{completeInventory:inv.inventoryConfidence==='bounded-balanced',sourceProjectionVerified:inv.projectionVerified}),
        rasterAudioContextReview:buildRasterAudioContextQueue(inv.inventory,{completeInventory:inv.inventoryConfidence==='bounded-balanced',sourceProjectionVerified:inv.projectionVerified}),richItems,diagramThumbnails:thumbs,rasterThumbnails:rasters,audioPreviews:audio.count(),richItemsOmitted:Math.max(0,records.length-120)};
}
function branchOverview(inputs,sides){
    return Object.fromEntries(sides.map((side,i)=>[side,fileOverview(inputs.snapshots[i*2],inputs.snapshots[i*2+1],side)]));
}
function sourceDifference(base,other){
    const edits=editHunks(base,other,512,4000000);
    if(edits===null)return {status:'unavailable',reason:'Source diff budget exceeded.'};
    let cursor=0,replay='';
    for(const e of edits){if(e.start<cursor||e.end<e.start||e.end>base.length)throw err('Invalid source diff range.');replay+=base.slice(cursor,e.start)+e.text;cursor=e.end;}
    if(replay+base.slice(cursor)!==other)throw err('Source diff replay failed.');
    const value=s=>{
        // Myers ranges operate on UTF-16 code units and may split an
        // astral scalar. Hash such a substring as exact little-endian
        // code units, not UTF-8's replacement character.
        const scalarSafe=Buffer.from(s,'utf8').toString('utf8')===s;
        return {preview:s.slice(0,500),truncated:s.length>500,sha256:hash(scalarSafe?s:Buffer.from(s,'utf16le')),
            hashEncoding:scalarSafe?'utf8':'utf16le',length:s.length,scalarBoundaryWarning:!scalarSafe};
    };
    const A=lineStarts(base),B=lineStarts(other);
    function neighborhood(s,ls,start,end){
        const first=lineAt(ls,start),last=lineAt(ls,end),lo=Math.max(0,first-1),hi=Math.min(ls.length-1,last+1);
        const exact=s.slice(ls[lo],ls[hi+1]??s.length);
        return {line:first+1,column:start-ls[first],firstLine:lo+1,lastLine:hi+1,sha256:hash(exact),
            preview:exact.length>800?exact.slice(0,390)+'\n…\n'+exact.slice(-390):exact,truncated:exact.length>800};
    }
    let delta=0;
    const hunks=edits.slice(0,80).map(e=>{
        const targetStart=e.start+delta,targetEnd=targetStart+e.text.length;
        delta+=e.text.length-(e.end-e.start);
        return {start:e.start,end:e.end,targetStart,targetEnd,before:value(base.slice(e.start,e.end)),after:value(e.text),
            beforeContext:neighborhood(base,A,e.start,e.end),afterContext:neighborhood(other,B,targetStart,targetEnd)};
    });
    return {status:edits.length?'changed':'unchanged',count:edits.length,omitted:Math.max(0,edits.length-80),hunks};
}
async function selectInputs(vscode,sides,labels,mode,{sourceSuggestion=null}={}){
    const files={};
    for(const side of sides){
        files[side]={};
        for(const kind of ['source','html']){
            // Suggest an existing conventional companion only after
            // the source was explicitly selected. The user still
            // selects/validates the actual companion; no inferred input.
            let suggestion=kind==='source'&&sides.length===1?sourceSuggestion:null;
            if(kind==='html'&&vscode.Uri?.file){
                try{
                    const candidate=localPath(files[side].source)+'.html';
                    if(fs.lstatSync(candidate).isFile())suggestion=vscode.Uri.file(candidate);
                }catch{}
            }
            const result=await vscode.window.showOpenDialog({...(suggestion?{defaultUri:suggestion}:{}),canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
                title:'Spectral '+mode+': '+labels[side]+' '+(kind==='source'?'authoritative source':'Spectral HTML companion'),
                openLabel:kind==='source'?'Select source':'Select companion',...(kind==='html'?{filters:{'Spectral HTML':['html','htm']}}:{})});
            if(!result?.length)return null;
            if(result.length!==1)throw err('Select exactly one input file.');
            localPath(result[0]);files[side][kind]=result[0];
        }
    }
    return files;
}
const inodeKey=s=>{
    const [dev,ino]=s.identity.split(':');
    return dev&&ino&&ino!=='0'?dev+':'+ino:null;
};
const samePhysicalFile=(a,b)=>a.canonical===b.canonical||(inodeKey(a)!==null&&inodeKey(a)===inodeKey(b));
function rejectCrossRoleAliases(input){
    const sourceRows=input.snapshots.filter(x=>x.kind==='source'),htmlRows=input.snapshots.filter(x=>x.kind==='html');
    if(sourceRows.some(a=>htmlRows.some(b=>samePhysicalFile(a,b))))
        throw err('A source and companion refer to the same physical file. Select independently saved source and rich companion files.');
}
function conventionalPairDetails(input,sides,labels){
    rejectCrossRoleAliases(input);
    const detail=[];
    for(const [i,side] of sides.entries()){
        const source=input.snapshots[i*2],html=input.snapshots[i*2+1];
        if(comparable(source.filename+'.html')!==comparable(html.filename))
            throw err(labels[side]+': the original conventional companion path no longer matches. Use the explicit-file review.');
        const inv=inspectEditorHtml(html.text,{sourceText:source.text,sourceByteHash:source.sha256});
        if(!inv.projectionVerified||inv.metadataMatchesFile===false)
            throw err(labels[side]+': the conventional companion does not verify against the selected saved source, or its metadata is stale. Use the explicit-file review or reconcile/review the pair first.');
        // JSON quoting keeps control characters in local filenames from
        // spoofing separate rows of the native confirmation.
        detail.push(labels[side]+':\n  Source '+JSON.stringify(source.filename)+' · SHA-256 '+source.sha256.slice(0,12)+
            '\n  Companion '+JSON.stringify(html.filename)+' · SHA-256 '+html.sha256.slice(0,12)+
            '\n  '+(inv.metadataMatchesFile===true?'Declared source metadata agrees; renderer projection agrees.':'Legacy companion: renderer projection agrees; no exact declared source metadata.'));
    }
    return detail;
}
// Opt-in fast path for the conventional selected-source + ".html"
// layout. No inferred pair is used without an explicit native confirmation.
// A mismatching/stale companion goes to the original explicit file-picker
// workflow, never a guessed merge or an implicit attempt to reconcile it.
async function selectConventionalPairs(vscode,sides,labels,mode){
    if(vscode.workspace.isTrusted===false)throw err('Open a trusted local workspace to review saved pairs.');
    const files={};
    for(const side of sides){
        const selected=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
            title:'Spectral Paired '+mode+': '+labels[side]+' authoritative source',openLabel:'Select source'});
        if(!selected?.length)return null;
        if(selected.length!==1)throw err('Select exactly one input source.');
        const source=selected[0],filename=localPath(source);
        const html=vscode.Uri.file(filename+'.html');
        files[side]={source,html};
    }
    return confirmConventionalPairs(vscode,files,sides,labels);
}
// Explorer callback is not file authority: require the two actual selected
// URIs and a primary included in that selection. The right-clicked file is
// left, the other right. Never guess or silently fall back to a picker.
function explorerSelection(primary,selected){
    if(!Array.isArray(selected)||selected.length!==2)
        throw err('Select exactly two files in the Explorer, then right-click the intended left file.');
    const first=comparable(localPath(primary)),paths=selected.map(x=>comparable(localPath(x)));
    if(paths[0]===paths[1]||!paths.includes(first))
        throw err('Select two different local files and right-click one of them.');
    const index=paths.indexOf(first);
    return [selected[index],selected[1-index]];
}
async function confirmConventionalPairs(vscode,files,sides,labels,{distinct=false}={}){
    let input;
    try{input=snapshotInputs(vscode,files,sides);}
    catch(e){throw err('Could not verify the conventional saved source + .html pairs. Use the original explicit-file review for other layouts, or save/review the originals first. '+(e?.message??''));}
    if(distinct&&(samePhysicalFile(input.snapshots[0],input.snapshots[2])||samePhysicalFile(input.snapshots[1],input.snapshots[3])))
        throw err('Select two independently saved source/HTML pairs, not physical file aliases.');
    const detail=conventionalPairDetails(input,sides,labels);
    verifySnapshots(vscode,input.snapshots);
    const approval='Open paired review';
    const selected=await vscode.window.showWarningMessage('Open '+sides.length+' conventional saved source/HTML pairs?',{modal:true,detail:detail.join('\n\n')+
        '\n\nThe selected saved source bytes remain authoritative. Renderer projection agreement is not raw-byte identity or a claim that every annotation is current. Review opens read-only; no original file will be written.'},approval);
    if(selected!==approval)return null;
    try{verifySnapshots(vscode,input.snapshots);}
    catch{throw err('A selected pair, unsaved edit or workspace trust changed during confirmation. Start a fresh paired review. Nothing was written.');}
    return {files,input};
}
// A stale local review can only recapture its originally selected names.
// There is deliberately no browser path input and no fallback to inferred
// or different files. Preserve the original explicit vs conventional mode.
async function captureReviewRestart(vscode,prior,sides,labels,mode,provenance,isLive){
    if(!['explicit','paired'].includes(provenance)||!isLive())return null;
    const files=Object.fromEntries(sides.map((side,i)=>[side,{
        source:vscode.Uri.file(prior.snapshots[2*i].filename),
        html:vscode.Uri.file(prior.snapshots[2*i+1].filename)
    }]));
    const input=snapshotInputs(vscode,files,sides);
    if(input.snapshots.some((x,i)=>x.canonical!==prior.snapshots[i].canonical))
        throw err('An original path now resolves elsewhere. Select the intended files in a new review.');
    if(provenance==='explicit')rejectCrossRoleAliases(input);
    const detail=provenance==='paired'?conventionalPairDetails(input,sides,labels):sides.map((side,i)=>{
        const a=input.snapshots[2*i],b=input.snapshots[2*i+1];
        return labels[side]+':\n  Source '+JSON.stringify(a.filename)+' · SHA-256 '+a.sha256.slice(0,12)+
            '\n  Companion '+JSON.stringify(b.filename)+' · SHA-256 '+b.sha256.slice(0,12);
    });
    verifySnapshots(vscode,input.snapshots);
    if(!isLive())return null;
    const approval='Start fresh review';
    const selected=await vscode.window.showWarningMessage('Start a fresh '+mode.toLowerCase()+' review with these saved files?',
        {modal:true,detail:detail.join('\n\n')+(provenance==='paired'?'\n\nRenderer projection agreement is not raw-byte identity or a claim that every annotation is current.':'')+'\n\nNo earlier merge choices, export approvals or paging state will be carried over. The new review uses these exact saved bytes, not unsaved editor state. No original or previous output file will be written.'},approval);
    if(selected!==approval||!isLive())return null;
    try{verifySnapshots(vscode,input.snapshots);}
    catch{throw err('A selected input, unsaved edit or workspace trust changed during confirmation. Try again after reviewing/saving the originals. No files were written.');}
    return isLive()?{files,input}:null;
}
// User-invoked source navigation, only to a previously selected local
// snapshot. No webview-supplied raw path, range or editor command.
// VS Code omits a leading BOM; require getText roundtrip, offsetAt
// roundtrip, and no split surrogate/CRLF before claiming a selection.
async function openSourceSnapshot(vscode,snapshot,offset,recheck){
    if(!recheck())return {status:'stale'};
    const doc=await vscode.workspace.openTextDocument(snapshot.uri);
    if(!recheck())return {status:'stale'};
    if(doc.isDirty||canonical(localPath(doc.uri))!==snapshot.canonical)throw err('Selected source is no longer the verified document.');
    const text=doc.getText();
    const bom=snapshot.text.startsWith('\uFEFF')&&text===snapshot.text.slice(1)?1:0;
    const adjusted=offset===null?null:Math.max(0,offset-bom);
    let selection=null;
    if(adjusted!==null&&text===snapshot.text.slice(bom)&&adjusted<=text.length&&
        !(text.charCodeAt(adjusted-1)>=0xd800&&text.charCodeAt(adjusted-1)<=0xdbff&&text.charCodeAt(adjusted)>=0xdc00&&text.charCodeAt(adjusted)<=0xdfff)&&
        !(text[adjusted-1]==='\r'&&text[adjusted]==='\n')){
        const pos=doc.positionAt(adjusted);
        if(doc.offsetAt(pos)===adjusted)selection=new vscode.Range(pos,pos);
    }
    if(!recheck())return {status:'stale'};
    await vscode.window.showTextDocument(doc,{preview:false,preserveFocus:false,...(vscode.ViewColumn.One?{viewColumn:vscode.ViewColumn.One}:{}),...(selection?{selection}:{})});
    return {status:'opened',exactSelection:offset===null?null:!!selection};
}
module.exports={openSourceSnapshot,localPath,readLocalReviewSnapshot,verifyLocalSnapshots,snapshotInputs,verifySnapshots,dirtyInput,fileOverview,branchOverview,sourceDifference,selectInputs,selectConventionalPairs,confirmConventionalPairs,explorerSelection,samePhysicalFile,captureReviewRestart,MAX_HTML,hash,exact,err};
