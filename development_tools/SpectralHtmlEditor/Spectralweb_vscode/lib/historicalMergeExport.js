'use strict';
// Historical new-only export from verified immutable captured Git blobs.
// No temporary checkout, Git merge command or repository write.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {verifyHistoryCapture}=require('./gitReviewObjects');
const {reviewHistoricalMerge}=require('./historicalMergeReview');
const {destination,prepareReviewedOutput,writePair}=require('./semanticMergeExport');
const sides=['base','left','right'],hash=x=>createHash('sha256').update(x).digest('hex');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
function contains(root,child){
    const relative=path.relative(comparable(root),comparable(child));
    return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep));
}
function checkOutside(capture,directory){
    const locations=capture.localLocations;
    if(!locations||Object.keys(locations).length!==3||!['root','gitDir','commonDir'].every(k=>typeof locations[k]==='string'&&path.isAbsolute(locations[k])))
        throw Error('Historical repository locations are unavailable.');
    const roots=Object.values(locations);
    for(const root of roots){
        if(comparable(fs.realpathSync(root))!==comparable(root)||!fs.statSync(root).isDirectory())throw Error('Captured repository location changed; reopen before exporting.');
    }
    if(path.basename(locations.commonDir).toLowerCase()==='.git')roots.push(path.dirname(locations.commonDir));
    if(roots.some(root=>contains(root,directory))||path.resolve(directory).split(path.sep).some(x=>x.toLowerCase()==='.git'))
        throw Error('Choose a NEW output folder outside the selected Git repository and Git administrative directories.');
}
function prepareHistoricalExport(capture,manifest,directory,name,{verifyAdditional=null}={}){
    const dst=destination(directory,name);
    checkOutside(capture,dst.directory);
    if(!verifyHistoryCapture(capture,sides))throw Error('Historical capture could not be verified.');
    const result=reviewHistoricalMerge(capture,manifest);
    if(result.status!=='verified-combined-preview')return {status:'blocked',reason:result.review.reason??result.status,review:result.review,history:result.history};
    const historical={history:result.history,choicesTemplate:result.choicesTemplate,repositoryLocationSha256:hash(JSON.stringify(capture.localLocations))};
    const verifyInputs=()=>{
        if(!verifyHistoryCapture(capture,sides,result.history.evidenceSha256)||hash(JSON.stringify(capture.localLocations))!==historical.repositoryLocationSha256)
            throw Error('Captured historical inputs or repository evidence changed after review.');
        checkOutside(capture,dst.directory);
        if(verifyAdditional)verifyAdditional();
    };
    verifyInputs();
    return prepareReviewedOutput(result.review,dst,name,{verifyInputs,historical});
}
function previewHistoricalExport(capture,manifest,directory,name,approval,options){
    const p=prepareHistoricalExport(capture,manifest,directory,name,options);
    if(p.status!=='ready')return p;
    if(approval!==undefined)return writePair(p,approval);
    return {status:'approval-required',approvalTemplate:p.approvalTemplate,sourceBytes:p.source.length,companionBytes:p.companion.length,
        review:p.review,history:p.historical.history,historicalChoices:p.historical.choicesTemplate,
        notice:'No files written. Inspect exact output, then approve the bound new destination outside the selected repository. Never applies to Git.'};
}
module.exports={prepareHistoricalExport,previewHistoricalExport,checkOutside};
