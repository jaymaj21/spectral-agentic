#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseReviewArgs}=require('./spectral-merge-review.cjs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {reviewRich}=require('./lib/semanticRichReview');
const usage='Usage: node spectral-merge-rich-review.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--choices choices.json] [--json]';
const quote=x=>JSON.stringify(x??null).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function summary(p){
    const lines=['Spectral explicit rich conflict review (read only)','Review ID: '+p.reviewId,'Status: '+p.status];
    if(p.reason)lines.push(quote(p.reason));
    for(const g of p.groups||[]){
        lines.push(g.id+' record '+quote(g.recordId)+' choice '+quote(g.choose));
        for(const s of ['base','left','right'])lines.push('  '+s+': '+quote(g.alternatives[s].notePreview)+' sha256='+g.alternatives[s].subtreeHash);
    }
    for(const d of p.unsupported||[])lines.push('Unsupported: '+quote(d.type)+' '+quote(d.base?.id));
    if(p.companionSha256)lines.push('Companion SHA-256: '+p.companionSha256,'Source SHA-256: '+p.sourceSha256);
    lines.push('Use --json for choicesTemplate and inert output. No files written.');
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
        const manifest=o.choices?parseChoiceManifest(file(o.choices,1024*1024).text):undefined;
        const p=reviewRich(b,l,r,opts,manifest);
        console.log(o.json?JSON.stringify(p,null,2):summary(p));
        process.exitCode=p.status==='verified-rich-choice-preview'?0:1;
    }catch(e){console.error('Spectral rich review: '+quote(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={summary};
