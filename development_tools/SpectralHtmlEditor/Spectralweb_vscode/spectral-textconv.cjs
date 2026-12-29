#!/usr/bin/env node
'use strict';
// Display-only Git textconv: never derives compiler input, executes HTML,
// reads adjacent files, writes the repository, or invokes a subprocess.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('./lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const hash=x=>createHash('sha256').update(x).digest('hex');
const json=x=>JSON.stringify(x).replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function bounded(x){
    if(typeof x!=='string'||x.length<=240)return x;
    return {preview:x.slice(0,240),utf16Units:x.length,sha256:hash(x)};
}
function sourceRows(prefix,text){
    // Each JSON string contains the physical line ending, if present.
    // No ordinal prefix, so an inserted line need not shift every row.
    return (text.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+$/g)||[]).map(x=>prefix+' '+json(x));
}
// Optional compact display for stable uniquely identified zero-width rich
// records. Do not claim cross-version identity or source authority. A
// repeated source neighborhood, ambiguous mapping, anonymous or opaque
// record falls back to projected coordinates rather than hiding a move.
function compactAnchors(inv,html){
    if(!inv.projectionVerified||inv.inventoryConfidence!=='bounded-balanced'||typeof inv.projection!=='string')return ()=>null;
    const lines=inv.projection.split('\n'),counts=new Map(),triples=[];
    if(lines.length>200000)return ()=>null;
    for(let i=0;i<lines.length;i++){
        const digest=hash(JSON.stringify([i===0?null:lines[i-1],lines[i],i+1===lines.length?null:lines[i+1]]));
        triples.push(digest);counts.set(digest,(counts.get(digest)??0)+1);
    }
    let index;try{index=createEditorBoundaryIndex(extractEditorInnerHtml(html));}catch{return ()=>null;}
    if(index.duplicateIds.size||inv.warnings.some(w=>w.startsWith('duplicate editor ID')))return ()=>null;
    return a=>{
        const x=a.anchor,n=x.line-1,context=triples[n];
        if(a.category!=='annotation'||a.rawHashScope!=='subtree'||!a.id||!index.ids.has(a.id)||!x.sourceMappingUnique||
            x.projectionStart!==x.projectionEnd||x.line!==x.endLine||x.column!==x.endColumn||counts.get(context)!==1)return null;
        return {contextSha256:context,column:x.column,parentId:bounded(x.parentId),mode:'unique-normalized-neighborhood'};
    };
}
function convert(snapshot,{compact=false}={}){
    const inv=inspectEditorHtml(snapshot.text);
    const stable=compact?compactAnchors(inv,snapshot.text):()=>null;
    const lines=[compact?'Spectral companion textconv v1 — COMPACT ANCHORS; DISPLAY ONLY; not a source or merge file':'Spectral companion textconv v1 — DISPLAY ONLY; not a source or merge file',
        'companion-sha256 '+snapshot.sha256,'editor-sha256 '+(inv.editorHash||'unavailable'),
        'inventory '+inv.inventoryConfidence,
        'source-view '+(!inv.analysisAvailable?'unavailable':inv.sourceOrigin==='metadata'?(inv.projectionVerified?'declared; normalized projection agrees (no separate source file)':'declared; projection mismatch or opaque structure'):'projection-only; no declared source')];
    for(const w of inv.warnings)lines.push('warning '+json(bounded(w)));
    if(inv.analysisAvailable){
        lines.push('SOURCE (S; JSON strings including line endings)');
        for(const row of sourceRows('S',inv.authority??''))lines.push(row);
        if(inv.sourceOrigin==='metadata'&&!inv.projectionVerified){
            lines.push('NORMALIZED RENDERER PROJECTION (P; advisory)');
            for(const row of sourceRows('P',inv.projection??''))lines.push(row);
        }
        lines.push(compact?'RICH INVENTORY (R; ordered; unique stable neighborhoods or projected UTF-16 coordinates; raw hash scope)':'RICH INVENTORY (R; ordered, projected UTF-16 coordinates, raw hash scope)');
        for(const a of inv.inventory){
            const {line,column,endLine,endColumn,parentId}=a.anchor;
            lines.push('R '+json({kind:a.kind,category:a.category,id:bounded(a.id),anchor:stable(a)??[line,column,endLine,endColumn],
                parentId:bounded(parentId),semanticSha256:a.semanticHash,rawSha256:a.rawHash,rawScope:a.rawHashScope,
                ...(a.notePreview===undefined?{}:{note:bounded(a.notePreview)})}));
        }
    }
    const text=lines.join('\n')+'\n';
    if(Buffer.byteLength(text)>32*1024*1024)throw Error('Text conversion exceeds output budget; inspect original with --no-textconv.');
    return text;
}
function main(){
    try{
        const a=process.argv.slice(2);
        if(a.length===1&&(a[0]==='--help'||a[0]==='-h')){console.log('Usage: node spectral-textconv.cjs [--compact-anchors] COMPANION.html\nRead-only Git display text conversion; no source authority or merge.');return;}
        const compact=a[0]==='--compact-anchors';if(compact)a.shift();
        const p=a[0]==='--'&&a.length===2?a[1]:a.length===1?a[0]:null;
        if(!p)throw Error('Expected exactly one literal local filename.');
        const s=readLocalReviewSnapshot(p,'html'),output=convert(s,{compact});
        verifyLocalSnapshots([s]);process.stdout.write(output);
    }catch(e){process.stderr.write('Spectral textconv: '+json(bounded(String(e.message)))+'\n');process.exitCode=2;}
}
if(require.main===module)main();
module.exports={convert};
