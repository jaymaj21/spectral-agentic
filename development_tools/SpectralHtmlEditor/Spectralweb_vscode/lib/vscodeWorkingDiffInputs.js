'use strict';
// A pinned Git baseline is immutable; the explicitly named saved worktree
// pair is not. Never follow aliases/symlinks outside its captured root.
const fs=require('node:fs'),path=require('node:path');
const {literalPath,explicitReviewPaths,repositoryDirectoryIdentity,verifyHistoryCapture}=require('./gitReviewObjects');
const {snapshotInputs,verifySnapshots,readLocalReviewSnapshot,verifyLocalSnapshots,hash}=require('./vscodeReviewInputs');
const {historyInput}=require('./vscodeHistoricalSource');
const {buildVisualDiff}=require('./vscodeVisualDiff');
const cmp=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
function workingPath(capture,literal){
    const root=capture.localLocations?.root;
    if(typeof root!=='string'||typeof capture.localRootIdentity!=='string'||repositoryDirectoryIdentity(root)!==capture.localRootIdentity)
        throw Error('Selected worktree root identity changed or could not be verified.');
    const parts=literalPath(literal).split('/');
    if(parts.some(s=>s.toLowerCase()==='.git'||(process.platform==='win32'&&(/[<>:"|?*]/.test(s)||/[. ]$/.test(s)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s)))))
        throw Error('Not a supported literal saved worktree path.');
    const candidate=path.resolve(root,...parts),rel=path.relative(cmp(root),cmp(candidate));
    if(!rel||path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))throw Error('Saved file is outside selected worktree.');
    let current=root;
    for(const [index,part] of parts.entries()){
        current=path.join(current,part);
        const st=fs.lstatSync(current);
        if(st.isSymbolicLink()||(index===parts.length-1?!st.isFile():!st.isDirectory()))
            throw Error('Saved worktree path must contain regular directories and a regular file, no symlinks.');
    }
    if(cmp(fs.realpathSync(candidate))!==cmp(candidate))throw Error('Saved worktree path resolves elsewhere.');
    return candidate;
}
function selectedPaths(capture,explicit){
    if(explicit===null||explicit===undefined)return {source:capture.evidence.left.source.path,companion:capture.evidence.left.companion.path};
    if(typeof explicit!=='object'||Array.isArray(explicit)||Object.keys(explicit).length!==2||
       !Object.hasOwn(explicit,'source')||!Object.hasOwn(explicit,'companion'))throw Error('Choose an explicit saved source and companion pair.');
    const paths=explicitReviewPaths(explicit.source,explicit.companion);if(!paths)throw Error('Choose both explicit saved paths.');
    return paths;
}
function verifyWorkingPaths(capture,working){
    const selected=selectedPaths(capture,working.paths);
    for(const [index,kind] of ['source','companion'].entries()){
        if(cmp(workingPath(capture,selected[kind]))!==cmp(working.snapshots[index].filename))
            throw Error('Saved working copy no longer matches selected repository paths.');
    }
    if(working.paths){
        const [s,h]=working.snapshots;
        if(s.canonical===h.canonical||s.identity.split(':').slice(0,2).join(':')===h.identity.split(':').slice(0,2).join(':'))
            throw Error('Explicit working source and companion must be distinct regular files, not aliases.');
    }
}
function verifyWorkingPair(vscode,capture,working){
    if(vscode.workspace.isTrusted===false)throw Error('Trusted workspace required.');
    verifyWorkingPaths(capture,working);verifySnapshots(vscode,working.snapshots);
}
function verifyWorkingPairOnDisk(capture,working){
    verifyWorkingPaths(capture,working);verifyLocalSnapshots(working.snapshots);
}
function readWorkingPairFromDisk(capture,explicit=null){
    if(!verifyHistoryCapture(capture,['left']))throw Error('Committed baseline evidence unavailable.');
    const paths=selectedPaths(capture,explicit),s=readLocalReviewSnapshot(workingPath(capture,paths.source),'source'),h=readLocalReviewSnapshot(workingPath(capture,paths.companion),'html');
    const working={snapshots:[s,h],...(explicit?{paths}: {})};verifyWorkingPairOnDisk(capture,working);return working;
}
function readWorkingPair(vscode,capture,explicit=null){
    if(!verifyHistoryCapture(capture,['left']))throw Error('Committed baseline evidence unavailable.');
    const paths=selectedPaths(capture,explicit);
    const files={right:{source:vscode.Uri.file(workingPath(capture,paths.source)),html:vscode.Uri.file(workingPath(capture,paths.companion))}};
    const working=snapshotInputs(vscode,files,['right']);if(explicit)working.paths=paths;
    verifyWorkingPair(vscode,capture,working);return working;
}
function workingComparisonEvidence(capture,working){
    if(!verifyHistoryCapture(capture,['left']))throw Error('Committed baseline byte evidence unavailable.');
    if(working.snapshots.length!==2||working.snapshots.some(x=>Buffer.from(x.text,'utf8').toString('utf8')!==x.text||
        hash(x.text)!==x.sha256||Buffer.byteLength(x.text)!==x.bytes))throw Error('Saved working-copy byte evidence unavailable.');
    const [s,h]=working.snapshots,baseline=capture.evidence.left,baselineEvidenceSha256=hash(JSON.stringify(capture.evidence));
    const paths=selectedPaths(capture,working.paths);
    const workingEvidence={source:{path:paths.source,bytes:s.bytes,sha256:s.sha256},companion:{path:paths.companion,bytes:h.bytes,sha256:h.sha256}};
    const comparison={mode:'committed-baseline-vs-saved-worktree',baseline,baselineEvidenceSha256,working:workingEvidence,...(working.paths?{pathMapping:'explicitly-selected-working-pair'}:{})};
    return {...comparison,bindingSha256:hash(JSON.stringify(comparison))};
}
function buildWorkingVisualDiff(capture,working,options={}){
    const workingComparison=workingComparisonEvidence(capture,working),input=historyInput(capture,['left']);input.snapshots.push(...working.snapshots);
    const result=buildVisualDiff(input,options);
    return {...result,workingComparison,
        notice:'Pinned committed baseline versus exact saved working-copy files. '+(working.paths?'Paths explicitly selected independently; no automatic rename detection. ':'Same repository paths. ')+'Unsaved editor or rich drafts and staged index contents are not included. Checkout edits invalidate the review. No source, companion or Git writes.'};
}
function workingAuditInputs(capture,working){
    const [s,h]=working.snapshots;return {left:capture.inputs.left,right:{source:s.text,sourceSha256:s.sha256,html:h.text,htmlSha256:h.sha256}};
}
module.exports={workingPath,readWorkingPair,verifyWorkingPair,readWorkingPairFromDisk,verifyWorkingPairOnDisk,workingComparisonEvidence,buildWorkingVisualDiff,workingAuditInputs};
