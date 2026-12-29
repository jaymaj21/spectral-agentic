#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {planThreeWay}=require('./lib/semanticThreeWay');
const usage='Usage: node spectral-merge-plan.cjs BASE.html LEFT.html RIGHT.html [--base-source BASE.js --left-source LEFT.js --right-source RIGHT.js] [--json]\nRead-only plan. No HTML merge or file writes; conflicts return 1, unavailable 2, reviewable plan 0.';
function parseArgs(args){
    const files=[],opts={json:false};
    for(let i=0;i<args.length;i++){
        const a=args[i];
        if(a==='--help'||a==='-h')return {help:true};
        if(a==='--json')opts.json=true;
        else if(/^--(base|left|right)-source$/.test(a)){
            if(!args[i+1]||args[i+1].startsWith('--'))throw Error(a+' requires a local file path');
            opts[a.slice(2,-7)+'Source']=args[++i];
        }else if(a.startsWith('-'))throw Error('Unknown option '+a);
        else files.push(a);
    }
    if(files.length!==3)throw Error('Expected base, left and right companion HTML files');
    return {...opts,files};
}
function summary(p){
    const lines=['Spectral three-way planning (read only)','Status: '+p.status,'SOURCE: '+p.source.status+' ('+p.source.mode+')'];
    if(p.source.reason)lines.push('  '+p.source.reason);
    if(p.source.candidate)lines.push('  Source-only candidate: '+p.source.candidate.bytes+' bytes, SHA-256 '+p.source.candidate.sha256);
    for(const e of p.source.edits)lines.push('  '+e.side+' '+e.start+'..'+e.end+': -'+JSON.stringify(e.deleted)+' +'+JSON.stringify(e.inserted));
    for(const c of p.source.conflicts)lines.push('  CONFLICT left '+c.left.start+'..'+c.left.end+', right '+c.right.start+'..'+c.right.end);
    lines.push('RICH: '+p.rich.status);
    if(p.rich.reason)lines.push('  '+p.rich.reason);
    if(p.rich.counts)lines.push('  '+Object.entries(p.rich.counts).map(([k,v])=>k+'='+v).join(', '));
    for(const d of p.rich.decisions){
        const a=d.base||d.left.item||d.right.item;
        lines.push('  '+d.status+' '+d.type+' '+a.kind+(a.id?' id='+JSON.stringify(a.id):'')+' @ projected '+a.anchor.line+'.'+a.anchor.column+': '+d.reason);
    }
    for(const a of p.rich.ambiguities)lines.push('  AMBIGUOUS '+a.side+' '+a.kind+': '+a.reason);
    for(const d of p.rich.diagnostics)lines.push('  '+JSON.stringify(d));
    for(const [side,d] of Object.entries(p.inputs))for(const w of d.warnings)lines.push('  '+side+': '+JSON.stringify(w));
    lines.push('No HTML assembly, automatic commit or file writes. Review the original three inputs; JSON includes speculative source-only text when verified input bytes permit.');
    return lines.join('\n');
}
function main(){
    try{
        const o=parseArgs(process.argv.slice(2));
        if(o.help){console.log(usage);return;}
        const args={};
        for(const side of ['base','left','right']){
            if(o[side+'Source']){
                const s=file(o[side+'Source'],8*1024*1024);args[side+'Source']=s.text;args[side+'SourceHash']=s.hash;
            }
        }
        const [b,l,r]=o.files.map(f=>file(f,32*1024*1024).text);
        const p=planThreeWay(b,l,r,args);
        console.log(o.json?JSON.stringify(p,null,2):summary(p));
        process.exitCode=p.status==='unavailable'?2:p.status==='conflict'?1:0;
    }catch(e){console.error('Spectral merge plan: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,summary};
