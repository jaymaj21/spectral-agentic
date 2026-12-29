#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseReviewArgs}=require('./spectral-merge-review.cjs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {previewExport}=require('./lib/semanticMergeExport');
const usage='Usage: node spectral-merge-export.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--choices choices.json] --output-dir NEW_DIR --source-name filename.js [--approve approval.json] [--json]';
const quote=x=>JSON.stringify(x??null).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function parse(argv){
    const extra={},rest=[];
    for(let i=0;i<argv.length;i++){
        const flag=argv[i];
        if(['--output-dir','--source-name','--approve'].includes(flag)){
            if(extra[flag]!==undefined||!argv[i+1]||argv[i+1].startsWith('--'))throw Error('expected one value for '+flag);
            extra[flag]=argv[++i];
        }else rest.push(flag);
    }
    return {...parseReviewArgs(rest),directory:extra['--output-dir'],name:extra['--source-name'],approve:extra['--approve']};
}
function main(){
    try{
        const o=parse(process.argv.slice(2));
        if(o.help){console.log(usage);return;}
        const files={};for(const [i,s] of ['base','left','right'].entries())files[s]={source:o[s+'Source'],html:o.files[i]};
        const read=p=>p?parseChoiceManifest(file(p,1024*1024).text):undefined;
        const p=previewExport(files,read(o.choices),o.directory,o.name,read(o.approve));
        if(o.json)console.log(JSON.stringify(p,null,2));
        else if(p.status==='approval-required')console.log('Verified preview. No files written. Use --json to obtain exact review and approvalTemplate; set approved:true and pass --approve.\n'+quote(p.approvalTemplate));
        else if(p.status==='exported')console.log('Verified new source and companion pair: '+quote(p.directory)+'\n'+quote(p));
        else console.log('Export blocked: '+quote(p.reason));
        process.exitCode=p.status==='exported'?0:1;
    }catch(e){console.error('Spectral merge export: '+quote(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
