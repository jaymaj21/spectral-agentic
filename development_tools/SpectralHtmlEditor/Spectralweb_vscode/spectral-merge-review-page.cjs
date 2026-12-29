#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseReviewArgs}=require('./spectral-merge-review.cjs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {reviewCombined}=require('./lib/semanticCombinedReview');
const {previewExport}=require('./lib/semanticMergeExport');
const {renderReviewHtml}=require('./lib/semanticReviewPage');
const usage='Usage: node spectral-merge-review-page.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--choices choices.json] [--output-dir NEW_DIR --source-name filename.js] > review.html';
function parse(argv){
    const rest=[],extra={};
    for(let i=0;i<argv.length;i++){
        const f=argv[i];if(['--output-dir','--source-name'].includes(f)){
            if(extra[f]!==undefined||!argv[i+1]||argv[i+1].startsWith('--'))throw Error('expected one value for '+f);extra[f]=argv[++i];
        }else rest.push(f);
    }
    if(Boolean(extra['--output-dir'])!==Boolean(extra['--source-name']))throw Error('supply both --output-dir and --source-name or neither');
    return {...parseReviewArgs(rest),directory:extra['--output-dir'],name:extra['--source-name']};
}
function main(){
    try{
        const o=parse(process.argv.slice(2));if(o.help){console.log(usage);return;}
        const opts={},files={},htmls=[];
        for(const [i,s] of ['base','left','right'].entries()){
            if(!o[s+'Source'])throw Error('Missing --'+s+'-source');
            files[s]={source:o[s+'Source'],html:o.files[i]};
            if(!o.directory){const x=file(files[s].source,8*1024*1024);opts[s+'Source']=x.text;opts[s+'SourceHash']=x.hash;htmls.push(file(files[s].html,32*1024*1024).text);}
        }
        const manifest=o.choices?parseChoiceManifest(file(o.choices,1024*1024).text):undefined;
        const p=o.directory?previewExport(files,manifest,o.directory,o.name):reviewCombined(...htmls,opts,manifest);
        process.stdout.write(renderReviewHtml(p));process.exitCode=0;
    }catch(e){console.error('Spectral review page: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
