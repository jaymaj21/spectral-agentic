'use strict';
// Preserve every original
// serialized HTML byte for proven whole-line interior insertions at
// independently resolved editable structural DOM child boundaries.
const crypto=require('node:crypto');
const {createEditorBoundaryIndex,inspectEditorHtml}=require('./semanticRichDiff');
const {projectSource,projectionOrigins}=require('./sourceProjection');
const {mapRange,mapGap,wholeLinePlan}=require('./nativeEditOrigins');
const exact=(s,max)=>typeof s==='string'&&s.length<=max&&Buffer.byteLength(s,'utf8')<=max&&Buffer.from(s,'utf8').toString('utf8')===s;
const checkedInputs=(old,fragment,next,candidate)=>{if(!exact(old,250000)||!exact(next,250000)||!exact(fragment,8*1024*1024)||(candidate!==undefined&&!exact(candidate,8*1024*1024)))throw Error('Native section splice analysis budget exceeded.');};
const sha=s=>crypto.createHash('sha256').update(s,'utf8').digest('hex');
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const ranges=(t)=>{const o=projectionOrigins(t),r=[];for(let i=0;i<=o.length;i++)r.push([i?o[i-1].end:0,i<o.length?o[i].start:t.length]);return r;};
function inspect(source,fragment){
    const meta=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/</g,'\\u003c');
    const result=inspectEditorHtml('<div id="editor" class="editor">\n'+fragment+'\n</div>\n<script id="spectralweb-metadata" type="application/json">'+meta+'</script>',{sourceText:source,sourceByteHash:sha(source)});
    if(!result.projectionVerified||!result.analysisAvailable||result.inventoryConfidence!=='bounded-balanced'||result.warnings.some(w=>w.startsWith('duplicate editor ID')))throw Error('Unverified projection or IDs.');
    return result.inventory.filter(a=>a.category==='annotation'||a.category==='opaque'||['source-line','source-container'].includes(a.kind)||a.id!==null&&a.id!==undefined);
}
function verifySplice(old,fragment,next,candidate,evidence){
    checkedInputs(old,fragment,next,candidate);
    if(!evidence||evidence.base!==old||evidence.current!==next)throw Error('Wrong native witness.');
    insertionRuns(old,next,evidence,evidence.version);
    const b=inspect(old,fragment),a=inspect(next,candidate);
    if(b.length!==a.length||b.length*evidence.runs.length>2000000)throw Error('Inventory changed or exceeds budget.');
    const dest=new Map(ranges(next).map((r,i)=>[JSON.stringify(r),i]));
    const key=(atom,start,end,ps,pe)=>JSON.stringify([atom.category,atom.kind,atom.id||null,atom.rawHash,atom.anchor.parentId||null,start,end,ps,pe]);
    const local=atom=>[atom.noteContext?.localAnchor?.sourceNeighborhood??null,atom.mediaContext?.localAnchor?.sourceNeighborhood??null];
    const observed=new Map();
    for(const atom of a){
        const k=key(atom,atom.anchor.sourceStartRange,atom.anchor.sourceEndRange,atom.anchor.projectionStart,atom.anchor.projectionEnd);
        const xs=observed.get(k)||[];xs.push(local(atom));observed.set(k,xs);
    }
    const mapBound=r=>{
        if(!Array.isArray(r)||r.length!==2||r[0]>r[1])return null;
        if(r[0]===r[1]){const p=mapGap(evidence,r[0]);return p===null?null:[p,p];}
        const retained=mapRange(evidence,r[0],r[1]);return retained?[retained.start,retained.end]:null;
    };
    for(const atom of b){
        const s=atom.anchor.sourceStartRange,e=atom.anchor.sourceEndRange;
        let ns,ne;
        if(atom.kind==='source-container'||s[0]===e[1]){ns=mapBound(s);ne=mapBound(e);}
        else{
            const full=mapRange(evidence,s[0],e[1]);
            if(full){const d=full.start-s[0];ns=s.map(x=>x+d);ne=e.map(x=>x+d);}
        }
        if(!ns||!ne||!dest.has(JSON.stringify(ns))||!dest.has(JSON.stringify(ne)))throw Error('Unmappable original anchor: '+atom.kind+' '+(atom.id||''));
        const k=key(atom,ns,ne,dest.get(JSON.stringify(ns)),dest.get(JSON.stringify(ne)));
        const xs=observed.get(k)||[],before=local(atom),i=xs.findIndex(now=>before.every((v,j)=>v!=='matches-declaration'||now[j]===v));
        if(i<0)throw Error('Native splice changed anchor identity/context: '+atom.kind+' '+(atom.id||''));
        xs.splice(i,1);if(!xs.length)observed.delete(k);
    }
    if(observed.size)throw Error('Extra identities.');
    return b.length;
}
// Require pure original identity retention across every base byte. The
// inserted runs may have been produced by several events or a disjoint
// native multicursor event. No deletion or equal-text replacement qualifies.
function insertionRuns(old,next,evidence,version){
    if(!wholeLinePlan(evidence,old,next,version))throw Error('Not a whole-line native edit.');
    const insertions=[];let origin=0,current=0;
    for(const r of evidence.runs){
        if(r.origin===null){
            const text=next.slice(current,current+r.length);
            if(origin===0||origin===old.length||!/(?:\r\n|\r|\n)$/.test(text)||insertions.length>=16)
                throw Error('Not a bounded interior complete-line insertion.');
            insertions.push({at:origin,text});
        }else{
            if(r.origin!==origin)throw Error('Native section splice supports only exact source insertions, not deletion or replacement.');
            origin+=r.length;
        }
        current+=r.length;
    }
    if(origin!==old.length||current!==next.length||!insertions.length)throw Error('Native section splice requires original source identity retention.');
    return insertions;
}
function spliceInterior(old,fragment,next,evidence,version){
    checkedInputs(old,fragment,next);
    const insertions=insertionRuns(old,next,evidence,version);
    const editor=createEditorBoundaryIndex(fragment);
    if(projectSource(old)!==projectSource(editor.raw))throw Error('Old renderer projection mismatch.');
    const sourceRanges=ranges(old),editorRanges=ranges(editor.raw);
    const sourceCuts=new Map();for(let i=0;i<sourceRanges.length;i++)if(sourceRanges[i][0]===sourceRanges[i][1])sourceCuts.set(sourceRanges[i][0],i);
    const splices=[];let previous=-1;
    // Every cut is independently proved against the SAME original serialized
    // fragment, before constructing a candidate. Never resolve a later
    // location against HTML mutated by an earlier insertion.
    for(const op of insertions){
        const position=sourceCuts.get(op.at),range=editorRanges[position];
        if(position===undefined||!range||range[0]!==range[1])throw Error('Layout-only source boundary ambiguous.');
        const raw=range[0],a=editor.resolve(raw,'before-rich'),b=editor.resolve(raw,'after-rich');
        if(a.kind!=='child-boundary'||b.kind!=='child-boundary'||a.rawHtmlOffset!==b.rawHtmlOffset||
            JSON.stringify(a.parentPath)!==JSON.stringify(b.parentPath)||a.rawHtmlOffset<=previous)
            throw Error('Ambiguous, overlapping or nonmonotone editable child boundary.');
        const insert=escape(op.text.replace(/\r\n|\r/g,'\n')).replace(/\n/g,'<br/>');
        splices.push({htmlOffset:a.rawHtmlOffset,insert,sourceOffset:op.at});previous=a.rawHtmlOffset;
    }
    let cursor=0,candidate='';
    for(const cut of splices){candidate+=fragment.slice(cursor,cut.htmlOffset)+cut.insert;cursor=cut.htmlOffset;}
    candidate+=fragment.slice(cursor);
    let identities;
    try{identities=verifySplice(old,fragment,next,candidate,evidence);}
    catch(error){error.code='NATIVE_SPLICE_REVIEW_REQUIRED';throw error;}
    return {candidate,identities,splices,...(splices.length===1?{htmlOffset:splices[0].htmlOffset,insert:splices[0].insert}:{})};
}
function canProveNativeSplice(old,fragment,next,evidence,version){
    try{checkedInputs(old,fragment,next);insertionRuns(old,next,evidence,version);return true;}
    catch(_){return false;}
}
module.exports={spliceInterior,verifySplice,insertionRuns,canProveNativeSplice};
