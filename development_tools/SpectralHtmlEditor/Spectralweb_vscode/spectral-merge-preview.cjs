#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseArgs}=require('./spectral-merge-plan.cjs');
const {previewThreeWay}=require('./lib/semanticMergePreview');
const usage='Usage: node spectral-merge-preview.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--json]\nRead-only, bounded merge preview. JSON includes inert editor fragment, never writes HTML. Exit 0 verified preview, 1 refused, 2 invalid invocation.';
function summary(p){
    const lines=['Spectral bounded rich merge preview (read only)','Status: '+p.status];
    if(p.status==='blocked'){
        lines.push(p.code+': '+p.reason);
        for(const r of p.refusals||[])lines.push('  '+r.carrier+': '+r.code+' — '+r.reason);
    }else{
        lines.push('Carrier: '+p.carrier+', donor: '+p.donor,'Source SHA-256: '+p.sourceSha256,'Editor fragment SHA-256: '+p.editorSha256,
            'Verified records: '+p.proof.inventoryRecords+'; selected '+p.proof.selected+'; transplanted '+p.proof.transplanted+'; inserted '+p.proof.inserted+'; removed '+p.proof.removed);
        if(p.proof.literalSourceRebaseReversible)lines.push('Both source branches composed by reversible literal text edits; --json includes exact sourceCandidate.');
        for(const s of p.selections)lines.push('  '+s.action+' '+s.kind+(s.id?' id='+JSON.stringify(s.id):'')+' at carrier record '+s.carrierOrdinal+(s.anchorReview?' [context review]':''));
        lines.push('Use --json to inspect the inert editor fragment. '+p.notice);
    }
    lines.push('No automatic commit; original files unchanged.');
    return lines.join('\n');
}
function main(){
    try{
        const o=parseArgs(process.argv.slice(2));
        if(o.help){console.log(usage);return;}
        const args={};
        for(const side of ['base','left','right']){
            if(!o[side+'Source'])throw Error('Missing --'+side+'-source');
            const s=file(o[side+'Source'],8*1024*1024);args[side+'Source']=s.text;args[side+'SourceHash']=s.hash;
        }
        const [b,l,r]=o.files.map(f=>file(f,32*1024*1024).text);
        const p=previewThreeWay(b,l,r,args);
        console.log(o.json?JSON.stringify(p,null,2):summary(p));
        process.exitCode=p.status==='verified-preview'?0:1;
    }catch(e){console.error('Spectral merge preview: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={summary};
