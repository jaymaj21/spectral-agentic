#!/usr/bin/env node
'use strict';
const {parseArgs}=require('./spectral-git-merge-export.cjs');
const {readHistoryTriples}=require('./lib/gitReviewObjects');
const {previewRelocationExport}=require('./lib/relocatedHistoricalMergeExport');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const usage='Usage: node spectral-git-relocated-merge-export.cjs --repo ROOT --base REF --left REF --right REF --source BASE/PATH --companion BASE/HTML --left-source LEFT/PATH --left-companion LEFT/HTML --right-source RIGHT/PATH --right-companion RIGHT/HTML --choices FINAL-RELOCATION-CHOICES.json --output-dir NEW_OUTSIDE_REPO --source-name CHOSEN_NATIVE_NAME [--approve EXACT-APPROVAL.json]\nNo output before separate exact approval; never applies a merge to Git.';
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        if(!o.choices||!o.leftSource||!o.leftCompanion||!o.rightSource||!o.rightCompanion)throw Error('Explicit three pairs and completed relocation choices required.');
        const snapshots=[];
        function read(file){if(file===undefined)return undefined;
            const s=readLocalReviewSnapshot(file,'source');if(s.bytes>1024*1024)throw Error('Manifest exceeds byte budget.');
            snapshots.push(s);return parseChoiceManifest(s.text.startsWith('\uFEFF')?s.text.slice(1):s.text);
        }
        const choices=read(o.choices),approval=read(o.approve),capture=readHistoryTriples(o);
        const r=previewRelocationExport(capture,choices,o['output-dir'],o['source-name'],approval,{verifyAdditional:()=>verifyLocalSnapshots(snapshots)});
        console.log(JSON.stringify(r,null,2));
        process.exitCode=r.status==='exported'?0:r.status==='approval-required'?1:2;
    }catch(e){console.error('Spectral relocated export: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={main};
