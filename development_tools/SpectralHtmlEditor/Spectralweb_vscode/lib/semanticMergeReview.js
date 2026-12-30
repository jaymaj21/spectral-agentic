'use strict';

// Explicit source conflict choices, bound to exact six input hashes.
// No source/companion writes. Rich decisions remain separate and unresolved.
const {createHash}=require('node:crypto');
const {mergeSourceHunks}=require('./mergeSourceHunks');
const {planThreeWay,overlaps}=require('./semanticThreeWay');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const short=s=>String(s??'').slice(0,240);
const same=(a,b)=>a.start===b.start&&a.end===b.end&&a.text===b.text;
const sorted=xs=>[...xs].sort((a,b)=>a.start-b.start||a.end-b.end);
function replay(base,ops){
    let cursor=0,result='';
    for(const e of sorted(ops)){
        if(e.start<cursor||e.end<e.start||e.end>base.length)throw Error('inconsistent source ranges');
        result+=base.slice(cursor,e.start)+e.text;cursor=e.end;
    }
    return result+base.slice(cursor);
}
const value=s=>({preview:short(s),sha256:hash(s),characters:s.length,truncated:s.length>240});
function sourceGroups(base,left,right){
    const hunks=mergeSourceHunks(base,left,right);
    if(hunks===null)throw Error('source edit budget exceeded');
    const [L,R]=hunks;
    if(replay(base,L)!==left||replay(base,R)!==right)throw Error('source edit replay mismatch');
    const edits=[...L.map(e=>({...e,side:'left'})),...R.map(e=>({...e,side:'right'}))];
    const parent=edits.map((_,i)=>i);
    function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
    function union(i,j){const a=root(i),b=root(j);if(a!==b)parent[b]=a;}
    const conflicting=[];
    for(let i=0;i<L.length;i++)for(let j=0;j<R.length;j++){
        if(overlaps(L[i],R[j])){
            union(i,L.length+j);
            if(!same(L[i],R[j]))conflicting.push(i);
        }
    }
    const forced=new Set(conflicting.map(root)),components=new Map();
    edits.forEach((e,i)=>{const k=root(i);if(!components.has(k))components.set(k,[]);components.get(k).push(e);});
    const groups=[],independent=[];
    for(const [k,component] of components){
        if(!forced.has(k)){
            for(const e of component)if(!independent.some(x=>same(x,e)))independent.push(e);
            continue;
        }
        const start=Math.min(...component.map(e=>e.start)),end=Math.max(...component.map(e=>e.end));
        const old=base.slice(start,end),leftOps=component.filter(e=>e.side==='left'),rightOps=component.filter(e=>e.side==='right');
        const local=ops=>ops.map(e=>({...e,start:e.start-start,end:e.end-start}));
        const alternatives={base:value(old),left:value(replay(old,local(leftOps))),right:value(replay(old,local(rightOps)))};
        const id='source-'+hash(JSON.stringify([start,end,alternatives.base.sha256,alternatives.left.sha256,alternatives.right.sha256]));
        groups.push({id,start,end,alternatives,leftOps,rightOps});
    }
    groups.sort((a,b)=>a.start-b.start||a.end-b.end);
    return {groups,independent};
}
function exactInputs(htmls,options){
    const result={};
    for(const side of ['base','left','right']){
        const h=htmls[side],s=options[side+'Source'];
        if(typeof h!=='string'||typeof s!=='string'||Buffer.from(h,'utf8').toString('utf8')!==h||
           Buffer.from(s,'utf8').toString('utf8')!==s||hash(s)!==options[side+'SourceHash'])
            throw Error('three actual verified UTF-8 source files and HTML inputs required');
        result[side]={htmlSha256:hash(h),sourceSha256:hash(s)};
    }
    return result;
}
function exactKeys(x,keys){
    return x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===[...keys].sort().join('|');
}
function parseChoiceManifest(raw){
    const manifest=JSON.parse(raw),stack=[];
    // JSON.parse validates syntax, but would silently accept duplicate
    // object keys. Tokenize string literals before structural delimiters
    // and require unique decoded keys in each object.
    const re=/"(?:\\.|[^"\\])*"|[{}\[\]:,]|true|false|null|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;
    for(const m of raw.matchAll(re)){
        const t=m[0];
        if(t==='{')stack.push(new Set());
        else if(t==='[')stack.push(null);
        else if(t==='}'||t===']')stack.pop();
        else if(t.startsWith('"')&&/^\s*:/.test(raw.slice(m.index+t.length))){
            const key=JSON.parse(t),keys=stack.at(-1);
            if(!keys||keys.has(key))throw Error('duplicate or invalid choice manifest key');
            keys.add(key);
        }
    }
    return manifest;
}
function choicesFor(manifest,reviewId,groups){
    const expected=new Set(groups.map(g=>g.id)),chosen=new Map();
    if(manifest===undefined)return chosen;
    if(!exactKeys(manifest,['format','reviewId','choices'])||manifest.format!=='spectral-source-choices-v1'||
        manifest.reviewId!==reviewId||!Array.isArray(manifest.choices))
        throw Error('choice manifest is invalid or belongs to different input bytes');
    for(const c of manifest.choices){
        if(!exactKeys(c,['id','choose'])||!expected.has(c.id)||chosen.has(c.id)||![null,'base','left','right'].includes(c.choose))
            throw Error('unknown, duplicate or invalid source conflict choice');
        chosen.set(c.id,c.choose);
    }
    return chosen;
}
function reviewMerge(baseHtml,leftHtml,rightHtml,options={},manifest){
    const inputs=exactInputs({base:baseHtml,left:leftHtml,right:rightHtml},options);
    const reviewId=hash(JSON.stringify(['spectral-merge-review-v1',inputs]));
    const plan=planThreeWay(baseHtml,leftHtml,rightHtml,options);
    const base=options.baseSource,left=options.leftSource,right=options.rightSource;
    let groupData;
    try{groupData=sourceGroups(base,left,right);}
    catch(e){return {format:'spectral-merge-review-v1',reviewId,inputs,status:'unavailable',reason:e.message,mergeReady:false};}
    const {groups,independent}=groupData;
    const chosen=choicesFor(manifest,reviewId,groups);
    const pending=groups.filter(g=>!chosen.get(g.id));
    const choicesTemplate={format:'spectral-source-choices-v1',reviewId,choices:groups.map(g=>({id:g.id,choose:chosen.get(g.id)??null}))};
    // Report source groups and rich choices independently. No "accept all"
    // or arbitrary resolution of ambiguous record correspondence.
    const source={status:pending.length?'needs-choice':'candidate',unit:'utf16-code-unit',independentEdits:independent.length,
        groups:groups.map(({id,start,end,alternatives})=>({id,start,end,alternatives,choose:chosen.get(id)??null})),pending:pending.length,candidate:null};
    if(!pending.length){
        const accepted=[...independent];
        for(const g of groups){const c=chosen.get(g.id);if(c==='left')accepted.push(...g.leftOps);if(c==='right')accepted.push(...g.rightOps);}
        const candidate=replay(base,accepted);
        if(Buffer.from(candidate,'utf8').toString('utf8')!==candidate)throw Error('resolved source not losslessly UTF-8 representable');
        source.candidate={text:candidate,sha256:hash(candidate),bytes:Buffer.byteLength(candidate)};
    }
    const rich=plan.rich;
    const richStatus=rich.status==='conflict'||rich.status==='unavailable'?'unresolved':'review-required';
    return {format:'spectral-merge-review-v1',reviewId,inputs,source,rich,richStatus,choicesTemplate,
        status:pending.length?'needs-source-choices':'source-preview',requiresReview:true,mergeReady:false,
        notice:'Source-only candidate. Rich conflicts and context remain separate; no companion assembled, no source files written.'};
}
module.exports={reviewMerge,sourceGroups,choicesFor,parseChoiceManifest};
