#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseArgs}=require('./spectral-merge-plan.cjs');
const {reviewMerge,parseChoiceManifest}=require('./lib/semanticMergeReview');
const usage='Usage: node spectral-merge-review.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--choices choices.json] [--json]\nInert merge review and explicit source-only conflict choices. Exit 0 source preview, 1 choices pending, 2 unavailable/invalid.';
const quoted=x=>JSON.stringify(x??null).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function parseReviewArgs(argv){
    const rest=[];let choices;
    for(let i=0;i<argv.length;i++){
        if(argv[i]==='--choices'){
            if(choices!==undefined||!argv[i+1]||argv[i+1].startsWith('--'))throw Error('one --choices file is allowed');
            choices=argv[++i];
        }else rest.push(argv[i]);
    }
    return {...parseArgs(rest),choices};
}
function summary(p){
    const lines=['Spectral explicit merge review (read only)','Review ID: '+p.reviewId,'Status: '+p.status];
    if(!p.source){lines.push(quoted(p.reason));return lines.join('\n');}
    lines.push('','SOURCE: '+p.source.status+'; independent edits '+p.source.independentEdits+'; choices pending '+p.source.pending);
    for(const g of p.source.groups){
        lines.push('  '+g.id+' at base '+g.start+'..'+g.end+' choice='+quoted(g.choose));
        for(const s of ['base','left','right'])lines.push('    '+s+': '+quoted(g.alternatives[s].preview)+(g.alternatives[s].truncated?' [truncated]':'')+' sha256='+g.alternatives[s].sha256);
    }
    if(p.source.candidate)lines.push('  Source-only candidate SHA-256: '+p.source.candidate.sha256);
    lines.push('','RICH: '+p.richStatus+' (separate decisions, not resolved by source choices)');
    for(const d of p.rich.decisions){
        const a=d.base||d.left.item||d.right.item;
        lines.push('  '+d.status+' '+d.type+' '+quoted(a.kind)+' id='+quoted(a.id)+' projected '+a.anchor.line+'.'+a.anchor.column);
        if(d.left.item?.notePreview!==undefined)lines.push('    left note: '+quoted(d.left.item.notePreview));
        if(d.right.item?.notePreview!==undefined)lines.push('    right note: '+quoted(d.right.item.notePreview));
    }
    for(const a of p.rich.ambiguities)lines.push('  AMBIGUOUS '+quoted(a.kind)+' '+quoted(a.reason));
    for(const d of p.rich.diagnostics)lines.push('  '+quoted(d));
    lines.push('','Copy choicesTemplate from --json, set each choose to base, left, or right, and pass --choices. '+p.notice);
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
        const p=reviewMerge(b,l,r,opts,manifest);
        console.log(o.json?JSON.stringify(p,null,2):summary(p));
        process.exitCode=p.status==='unavailable'?2:p.status==='needs-source-choices'?1:0;
    }catch(e){console.error('Spectral merge review: '+quoted(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseReviewArgs,summary};
