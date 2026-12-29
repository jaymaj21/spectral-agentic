#!/usr/bin/env node
'use strict';
const {parseArgs}=require('./spectral-git-merge-review.cjs');
const {readHistoryTriples}=require('./lib/gitReviewObjects');
const {reviewRelocatedHistoricalMerge}=require('./lib/relocatedHistoricalMergeReview');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {renderReviewHtml}=require('./lib/semanticReviewPage');
const usage='Usage: node spectral-git-relocated-merge-review.cjs --repo ROOT --base REF --left REF --right REF --source BASE/PATH --companion BASE/HTML --left-source LEFT/PATH --left-companion LEFT/HTML --right-source RIGHT/PATH --right-companion RIGHT/HTML [--choices FILE.json] [--json | --page]\nExplicit native path identity and source/rich conflict preview only. No export, checkout or source writes.';
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        if(o.audit||!o.leftSource||!o.leftCompanion||!o.rightSource||!o.rightCompanion)throw Error('All three explicit pairs required; only inert JSON or page supported.');
        const m=o.choices?readLocalReviewSnapshot(o.choices,'source'):null;
        if(m&&m.bytes>1024*1024)throw Error('Choice manifest exceeds byte budget.');
        const manifest=m?parseChoiceManifest(m.text.startsWith('\uFEFF')?m.text.slice(1):m.text):undefined;
        const result=reviewRelocatedHistoricalMerge(readHistoryTriples(o),manifest);
        if(m)verifyLocalSnapshots([m]);
        const output=o.page?renderReviewHtml(result):JSON.stringify(o.json?result:{status:result.status,reason:result.reason??null,historyBindingSha256:result.history.bindingSha256,
            identity:result.identity,normalization:result.normalization,choicesTemplate:result.choicesTemplate??null,notice:result.notice},null,2);
        if(Buffer.byteLength(output)>32*1024*1024)throw Error('Relocation review exceeds output byte budget.');
        if(o.page){process.stdout.write(output);return;}
        console.log(output.replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')));
        process.exitCode=result.status==='verified-combined-preview'?0:result.status==='blocked'?2:1;
    }catch(e){console.error('Spectral relocation review: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={main};
