#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path');
const {readLocalReviewSnapshot,verifyLocalSnapshots,MAX_HTML}=require('./lib/vscodeReviewInputs');
const {buildVisualDiff}=require('./lib/vscodeVisualDiff');
const {renderVisualDiffHtml}=require('./lib/visualDiffPage');
const {writeNewHtmlReview}=require('./lib/vscodeAnnotationAuditFiles');
const usage='Usage: node spectral-visual-diff-page.cjs LEFT.html RIGHT.html --left-source LEFT.js --right-source RIGHT.js --output NEW.html\nGenerate a bounded private snapshot with an exclusive NEW local HTML report. Source/companion bytes are never overwritten.';
function parseArgs(argv){
    if(argv.length===1&&['--help','-h'].includes(argv[0]))return {help:true};
    const positionals=[],opts={};
    for(let i=0;i<argv.length;i++){
        const a=argv[i];
        if(['--left-source','--right-source','--output'].includes(a)){
            if(Object.hasOwn(opts,a)||!argv[i+1]||argv[i+1].startsWith('-'))throw Error('Expected one local pathname for '+a);
            opts[a]=argv[++i];
        }else if(a.startsWith('-'))throw Error('Unknown argument '+a);
        else positionals.push(a);
    }
    if(positionals.length!==2||!opts['--left-source']||!opts['--right-source']||!opts['--output'])
        throw Error('Specify exactly two companions, both authoritative source paths and a NEW output.');
    return {left:positionals[0],right:positionals[1],leftSource:opts['--left-source'],rightSource:opts['--right-source'],output:opts['--output']};
}
function localOutput(raw){
    if(typeof raw!=='string'||!raw||/^[\\/]{2}/.test(raw)||raw.includes('\0'))throw Error('Choose a named local non-UNC output file.');
    const filename=path.resolve(raw);
    if(/^[\\/]{2}/.test(filename))throw Error('Choose a named local non-UNC output file.');
    return {scheme:'file',authority:'',fsPath:filename};
}
function generateOfflineVisualDiff(o,io=fs){
    const snapshots=[readLocalReviewSnapshot(o.leftSource,'source'),readLocalReviewSnapshot(o.left,'html'),
        readLocalReviewSnapshot(o.rightSource,'source'),readLocalReviewSnapshot(o.right,'html')];
    const sources=snapshots.filter(s=>s.kind==='source'),companions=snapshots.filter(s=>s.kind==='html');
    const inode=s=>{const [dev,ino]=s.identity.split(':');return ino&&ino!=='0'?dev+':'+ino:null;};
    if(sources.some(a=>companions.some(b=>a.canonical===b.canonical||(inode(a)!==null&&inode(a)===inode(b)))))
        throw Error('Source and companion must be independently saved files, not cross-role aliases.');
    const verify=()=>verifyLocalSnapshots(snapshots,'A selected input changed during offline review; choose a fresh report.');
    verify();
    const report=buildVisualDiff({snapshots});
    for(const side of ['left','right']){
        const b=report.branches[side];
        b.sourceName=path.basename(b.sourceName);
        b.companionName=path.basename(b.companionName);
    }
    report.offline=true;
    report.notice='Captured exact saved source and companion bytes at report creation. Bounded visual preview; omitted records are counted, not hidden. No live recheck, navigation, export or complete paging. Use the native visual review or complete audit CLI for further examination. Source and annotation previews may contain private contents.';
    const page=renderVisualDiffHtml(report);
    if(Buffer.byteLength(page,'utf8')>MAX_HTML)throw Error('Offline visual report exceeds display budget.');
    verify();
    const saved=writeNewHtmlReview(localOutput(o.output),page,io,{verifyInputs:verify});
    return {format:'spectral-offline-visual-diff-receipt-v1',filename:saved.filename,bytes:saved.bytes,sha256:saved.sha256,
        inputId:report.inputId,classificationVerified:report.diagnostics.classificationVerified,richChangesOmitted:report.rich?.omitted??null,contextOmitted:report.rawContext.omitted,
        notice:'New private HTML report only; original source/companion files unchanged. Inspect projection diagnostics; report is a static snapshot.'};
}
function main(){
    try{
        const o=parseArgs(process.argv.slice(2));if(o.help){console.log(usage);return;}
        console.log(JSON.stringify(generateOfflineVisualDiff(o),null,2));
    }catch(e){console.error('Spectral visual diff page: '+JSON.stringify(e?.message??'Unknown error')+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,generateOfflineVisualDiff};
