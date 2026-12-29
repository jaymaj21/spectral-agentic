#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const {compareEditorHtml}=require('./lib/semanticRichDiff');
const usage='Usage: node spectral-diff.cjs LEFT.html RIGHT.html [--left-source LEFT.js --right-source RIGHT.js] [--json] [--exit-code]\nRead-only editor-div semantic diff; no DOM execution, network, or file writes.';
function parseArgs(args){
    const options={json:false,exitCode:false},positionals=[];
    for(let i=0;i<args.length;i++){
        const a=args[i];
        if(a==='--help'||a==='-h')return {help:true};
        if(a==='--json')options.json=true;
        else if(a==='--exit-code')options.exitCode=true;
        else if(a==='--left-source'||a==='--right-source'){
            if(!args[i+1]||args[i+1].startsWith('--'))throw Error(a+' requires a local file path');
            options[a==='--left-source'?'leftSource':'rightSource']=args[++i];
        }else if(a.startsWith('-'))throw Error('Unknown option '+a);
        else positionals.push(a);
    }
    if(positionals.length!==2)throw Error('Expected two companion HTML files');
    return {...options,left:positionals[0],right:positionals[1]};
}
function file(path,limit){
    const stat=fs.statSync(path);
    if(!stat.isFile()||stat.size>limit)throw Error('Not a supported local file or exceeds analysis byte limit: '+path);
    const bytes=fs.readFileSync(path);
    if(bytes.length>limit)throw Error('File exceeds analysis byte limit: '+path);
    // Preserve UTF-8 BOM in decoded source and reject invalid encoding.
    return {text:new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),
        hash:createHash('sha256').update(bytes).digest('hex')};
}
function summary(report){
    const lines=['Spectral semantic editor-div diff (read only)',''];
    const s=report.source;
    lines.push('SOURCE: '+(!s.available?'unavailable':(s.changed?'changed':'unchanged')+' ('+s.mode+')'));
    if(s.available&&s.changed){
        if(s.hunks===null)lines.push('  Detailed edit script exceeds bounded diff budget.');
        else for(const h of s.hunks)lines.push('  offset '+h.start+'..'+h.end+': -'+JSON.stringify(h.deleted)+' +'+JSON.stringify(h.inserted));
    }
    lines.push('','RICH LAYER: '+(report.rich?'compared':'unavailable'));
    if(report.unclassifiedMarkupChange)lines.push('  Editor markup bytes differ, but no classified semantic/source change was identified.');
    if(report.rich){
        const r=report.rich;
        lines.push('  '+Object.entries(r.summary).map(([k,v])=>k+'='+v).join(', '));
        lines.push('  Anchor/context/order review counts are overlapping flags, not independent totals.');
        for(const x of r.changes){
            const a=x.after||x.before;
            lines.push('  '+x.type+' '+x.category+'/'+x.kind+(a.id?' id='+JSON.stringify(a.id):'')+
                ' @ projected '+a.anchor.line+'.'+a.anchor.column+
                (x.anchorChanged?' [anchor needs review]':''));
            for(const attr of x.attributeChanges||[]){
                const describe=v=>v===null?'(absent)':v.preview!==undefined?JSON.stringify(v.preview):'hash '+v.hash.slice(0,12)+'… ('+v.characters+' chars)';
                lines.push('    attribute '+JSON.stringify(attr.name)+': '+describe(attr.before)+' → '+describe(attr.after));
            }
            if(x.before?.notePreview!==undefined)lines.push('    old note: '+JSON.stringify(x.before.notePreview));
            if(x.after?.notePreview!==undefined)lines.push('    new note: '+JSON.stringify(x.after.notePreview));
        }
        for(const x of r.ambiguous)lines.push('  AMBIGUOUS '+x.kind+': '+x.before.length+' old, '+x.after.length+' new ('+x.reason+')');
    }
    lines.push('','Diagnostic state:');
    for(const side of ['left','right']){
        const d=report[side];
        lines.push('  '+side+': '+d.inventoryConfidence+', '+(d.projectionVerified?'projection agrees with supplied/declared source':'projection not verified')+', '+d.inventoryCount+' inventory records');
        for(const w of d.warnings)lines.push('    '+JSON.stringify(w));
    }
    lines.push('','Projected line/column and text diff offsets use UTF-16 code units. Use verified JSON source boundary ranges and Unicode-scalar locations (where unique), not projected indexes, for source placement. No files were modified.');
    return lines.join('\n');
}
function main(){
    try{
        const o=parseArgs(process.argv.slice(2));
        if(o.help){console.log(usage);return;}
        const L=file(o.left,32*1024*1024),R=file(o.right,32*1024*1024);
        const LS=o.leftSource?file(o.leftSource,8*1024*1024):null,RS=o.rightSource?file(o.rightSource,8*1024*1024):null;
        const report=compareEditorHtml(L.text,R.text,{leftSource:LS?.text,rightSource:RS?.text,leftSourceHash:LS?.hash,rightSourceHash:RS?.hash});
        console.log(o.json?JSON.stringify(report,null,2):summary(report));
        if(!report.comparable||!report.source.available){process.exitCode=2;return;}
        if(o.exitCode&&(!report.projectionsVerified||report.left.inventoryConfidence!=='bounded-balanced'||report.right.inventoryConfidence!=='bounded-balanced')){process.exitCode=2;return;}
        if(o.exitCode&&(report.source.changed||report.editorMarkupChanged||report.rich.changes.length||report.rich.ambiguous.length))process.exitCode=1;
    }catch(error){console.error('Spectral diff: '+JSON.stringify(error.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,summary,file};
