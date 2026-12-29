#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseArgs}=require('./spectral-merge-plan.cjs');
const {previewCompanion}=require('./lib/semanticCompanionEnvelope');
const usage='Usage: node spectral-merge-companion.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--json]\nRead-only complete companion preview. JSON includes inert source/companion text; never writes or opens HTML. Exit 0 verified preview, 1 refused, 2 invalid invocation.';
function summary(p){
    const lines=['Spectral full companion preview (read only)','Status: '+p.status];
    if(p.status==='blocked')lines.push(p.code+': '+p.reason);
    else lines.push('Carrier shell: '+p.carrier,'Source SHA-256: '+p.sourceSha256,'Companion SHA-256: '+p.companionSha256,
        'Existing save timestamp inherited (not a new save): '+JSON.stringify(p.provenance.savedAtInherited),
        'Use --json to inspect exact source and companion text. '+p.notice);
    lines.push('Review required; no automatic commit or file writes.');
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
        const p=previewCompanion(b,l,r,args);
        console.log(o.json?JSON.stringify(p,null,2):summary(p));
        process.exitCode=p.status==='verified-companion-preview'?0:1;
    }catch(e){console.error('Spectral companion preview: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={summary};
