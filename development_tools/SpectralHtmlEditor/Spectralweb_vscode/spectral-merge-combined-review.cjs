#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseReviewArgs,summary:sourceSummary}=require('./spectral-merge-review.cjs');
const {summary:richSummary}=require('./spectral-merge-rich-review.cjs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {reviewCombined}=require('./lib/semanticCombinedReview');
const usage='Usage: node spectral-merge-combined-review.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--choices choices.json] [--json]';
const quote=x=>JSON.stringify(x??null).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function summary(p){
    const lines=['Spectral combined merge review (read only)','Original review ID: '+p.reviewId,'Status: '+p.status];
    if(p.reason)lines.push(quote(p.reason));
    if(p.sourceReview)lines.push(sourceSummary(p.sourceReview));
    if(p.richReview&&p.status!=='verified-combined-preview')lines.push(richSummary(p.richReview));
    if(p.annotationContext){
        lines.push('Annotation context from each original branch to chosen source (diagnostic, not semantic approval)');
        for(const side of ['base','left','right']){
            const b=p.annotationContext.branches[side],s=b.summary;
            lines.push(side+': '+s.contextChanged+' changed, '+s.mappingUncertain+' uncertain, '+s.shiftOnly+' shifted, '+s.unchangedLocal+' local unchanged, '+s.sourceUnchanged+' source unchanged; evidence SHA-256 '+b.evidenceSha256);
        }
    }
    if(p.outputAnnotationProvenance){
        const q=p.outputAnnotationProvenance,s=q.summary;
        lines.push('Output annotation construction trace: '+s.annotations+' records; '+s.contextReview+' changed context/placement; '+s.uncertain+' uncertain; '+s.alternativeContextRisk+' additional compatible-context flags. Evidence SHA-256 '+q.evidenceSha256);
    }
    if(p.companionSha256)lines.push('Exact source SHA-256: '+p.sourceSha256,'Complete companion SHA-256: '+p.companionSha256);
    lines.push('Use --json for choicesTemplate. Complete source choices first; copy the new template and choose rich payloads if needed. No files written.');
    return lines.join('\n');
}
function main(){
    try{
        const o=parseReviewArgs(process.argv.slice(2));
        if(o.help){console.log(usage);return;}
        const opts={};
        for(const s of ['base','left','right']){
            if(!o[s+'Source'])throw Error('Missing --'+s+'-source');
            const x=file(o[s+'Source'],8*1024*1024);opts[s+'Source']=x.text;opts[s+'SourceHash']=x.hash;
        }
        const [b,l,r]=o.files.map(f=>file(f,32*1024*1024).text);
        const m=o.choices?parseChoiceManifest(file(o.choices,1024*1024).text):undefined;
        const p=reviewCombined(b,l,r,opts,m);console.log(o.json?JSON.stringify(p,null,2):summary(p));
        process.exitCode=p.status==='verified-combined-preview'?0:1;
    }catch(e){console.error('Spectral combined review: '+quote(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={summary};
