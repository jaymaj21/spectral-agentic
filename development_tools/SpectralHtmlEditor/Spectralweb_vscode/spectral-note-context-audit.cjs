#!/usr/bin/env node
'use strict';
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {buildSingleNoteContextAudit,buildSingleExplanationContextAudit}=require('./lib/singleNoteContextAudit');
const {renderSingleNoteContextHtml,renderSingleExplanationContextHtml}=require('./lib/singleNoteContextPage');
const {serializeAudit}=require('./lib/annotationReviewAudit');
const usage='Usage: node spectral-note-context-audit.cjs COMPANION.html --source SOURCE.js [--html] [--explanations]\nRead-only exact current note inspection; --explanations includes notes and SVG/styled, image and audio annotations in a versioned distinct format. JSON contains every classified in-scope record; --html emits a bounded, inert offline page. Output to stdout only. Exit 0 verified inspection (not approval), 2 invalid/unverified.';
function parseArgs(argv){
    let source,companion,html=false,explanations=false;
    for(let i=0;i<argv.length;i++){
        const a=argv[i];
        if(a==='--help'||a==='-h')return {help:true};
        if(a==='--source'){
            if(source!==undefined||!argv[i+1]||argv[i+1].startsWith('-'))throw Error('Exactly one --source path is required.');
            source=argv[++i];
        }else if(a==='--html'){
            if(html)throw Error('Repeated --html option.');html=true;
        }else if(a==='--explanations'){
            if(explanations)throw Error('Repeated --explanations option.');explanations=true;
        }else if(a.startsWith('-')||companion!==undefined)throw Error('Expected one companion and --source; unknown/extra option or path.');
        else companion=a;
    }
    if(!source||!companion)throw Error('Both exact local source and companion are required.');
    return {source,companion,html,...(explanations?{explanations}:{})};
}
const quote=s=>JSON.stringify(String(s)).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);
        if(o.help){console.log(usage);return;}
        const s=readLocalReviewSnapshot(o.source,'source'),h=readLocalReviewSnapshot(o.companion,'html');
        if(s.canonical===h.canonical||s.identity===h.identity)throw Error('Source and companion must be distinct local files.');
        const a=(o.explanations?buildSingleExplanationContextAudit:buildSingleNoteContextAudit)({source:s.text,sourceSha256:s.sha256,html:h.text,htmlSha256:h.sha256});
        // Enforce the complete JSON byte budget for both output modes.
        const json=serializeAudit(a),output=o.html?(o.explanations?renderSingleExplanationContextHtml:renderSingleNoteContextHtml)(a):json;
        verifyLocalSnapshots([s,h]);
        console.log(output);
        process.exitCode=0;
    }catch(e){console.error('Spectral current note inspection: '+quote(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,main};
