#!/usr/bin/env node
'use strict';
// Explicit, locally pinned Git review snapshot. New report is outside the
// selected worktree and Git metadata directories, with no Git writes.
const fs=require('node:fs'),path=require('node:path');
const {readHistoryPairs,readHistoryBaseline,verifyHistoryCapture,explicitReviewPaths}=require('./lib/gitReviewObjects');
const {buildHistoricalVisualDiff}=require('./lib/vscodeHistoricalDiff');
const {readWorkingPairFromDisk,verifyWorkingPairOnDisk,buildWorkingVisualDiff}=require('./lib/vscodeWorkingDiffInputs');
const {renderVisualDiffHtml}=require('./lib/visualDiffPage');
const {writeNewHtmlReview}=require('./lib/vscodeAnnotationAuditFiles');
const {MAX_HTML}=require('./lib/vscodeReviewInputs');
const usage='Usage: node spectral-git-visual-diff-page.cjs --repo ROOT --source REPO/PATH --companion REPO/PATH --left REF --right REF [--right-source REPO/NEW --right-companion REPO/NEW.html] --output NEW.html\n       node spectral-git-visual-diff-page.cjs --repo ROOT --source REPO/PATH --companion REPO/PATH --working [--baseline REF] [--right-source REPO/NEW --right-companion REPO/NEW.html] --output NEW.html\nOutput must be outside the selected repository and Git metadata directories. No checkout, index or Git writes.';
function parseArgs(args){
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    const o={},values=new Set(['repo','source','companion','left','right','baseline','output','right-source','right-companion']);
    for(let i=0;i<args.length;i++){
        const a=args[i];if(!a.startsWith('--'))throw Error('Unknown argument.');
        const k=a.slice(2),field=k==='right-source'?'rightSource':k==='right-companion'?'rightCompanion':k;if(Object.hasOwn(o,field))throw Error('Duplicate option.');
        if(values.has(k)){if(i+1===args.length)throw Error('Missing option value.');o[field]=args[++i];}
        else if(k==='working')o.working=true;else throw Error('Unknown option.');
    }
    if(['repo','source','companion','output'].some(k=>!o[k]))throw Error('Repo, source, companion and new output required.');
    if(o.working?(o.left!==undefined||o.right!==undefined):(!o.left||!o.right||o.baseline!==undefined))throw Error('Choose two committed refs OR saved working mode with optional baseline.');
    explicitReviewPaths(o.rightSource,o.rightCompanion);
    return o;
}
const cmp=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
function within(a,b){const rel=path.relative(cmp(a),cmp(b));return rel===''||(!path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep));}
function outputUri(raw,locations){
    if(typeof raw!=='string'||!raw||/^[\\/]{2}/.test(raw)||raw.includes('\0'))throw Error('Choose a named local non-UNC output.');
    const filename=path.resolve(raw),parent=path.dirname(filename),canonicalParent=fs.realpathSync(parent);
    if(/^[\\/]{2}/.test(filename)||cmp(parent)!==cmp(canonicalParent))throw Error('Choose a canonical local output parent.');
    if(!locations||['root','gitDir','commonDir'].some(k=>typeof locations[k]!=='string'||within(locations[k],filename)))
        throw Error('Choose an output outside the repository and its Git metadata directories.');
    return {scheme:'file',authority:'',fsPath:filename};
}
function generate(o,io=fs){
    const capture=o.working?readHistoryBaseline({...o,left:o.baseline??'HEAD'}):readHistoryPairs(o);
    const working=o.working?readWorkingPairFromDisk(capture,explicitReviewPaths(o.rightSource,o.rightCompanion)):null,sides=working?['left']:['left','right'];
    const report=working?buildWorkingVisualDiff(capture,working):buildHistoricalVisualDiff(capture);
    const digest=working?report.workingComparison.baselineEvidenceSha256:report.history.evidenceSha256;
    const verify=()=>{
        if(!verifyHistoryCapture(capture,sides,digest))throw Error('Pinned historical bytes failed verification.');
        if(working)verifyWorkingPairOnDisk(capture,working);
        outputUri(o.output,capture.localLocations);
    };
    // Historical labels already carry commit plus literal repository-relative
    // names; remove only generated absolute working-file directory names.
    if(working)for(const k of ['sourceName','companionName'])report.branches.right[k]=path.basename(report.branches.right[k]);
    report.offline=true;
    report.notice=(working?'Pinned committed baseline versus exact saved working-copy bytes; staged and unsaved buffers are not included.':'Exact pinned committed blobs; later ref movement and checkout contents are not included.')+
        (capture.evidence.pathMapping||working?.paths?' Paths explicitly selected independently; no automatic rename detection.':'')+' Static bounded preview, no live recheck, navigation, export or complete paging. Source and annotation contents may be private. Report creation does not modify Git or originals.';
    verify();
    const page=renderVisualDiffHtml(report);if(Buffer.byteLength(page,'utf8')>MAX_HTML)throw Error('Offline visual report exceeds display budget.');
    const out=writeNewHtmlReview(outputUri(o.output,capture.localLocations),page,io,{verifyInputs:verify});
    return {format:'spectral-offline-git-visual-diff-receipt-v1',mode:working?'saved-working':'committed',filename:out.filename,bytes:out.bytes,sha256:out.sha256,inputId:report.inputId,
        evidenceSha256:working?report.workingComparison.bindingSha256:report.history.evidenceSha256,classificationVerified:report.diagnostics.classificationVerified,
        notice:'New external local HTML report only; no checkout, Git or original writes. Bounded static snapshot.'};
}
function main(){
    try{const o=parseArgs(process.argv.slice(2));if(o.help){console.log(usage);return;}console.log(JSON.stringify(generate(o),null,2));}
    catch(e){console.error('Spectral Git visual diff page: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,generate};
