'use strict';
const {createHash}=require('node:crypto');
const FORMAT='spectral-web-test-plan-v1',RECEIPT='spectral-web-shard-receipt-v1',PREFIX='SPECTRAL_WEB_SHARD_RECEIPT ';
const TARGET=90;
const hash=o=>createHash('sha256').update(JSON.stringify(o),'utf8').digest('hex');
const exact=(o,keys)=>o!==null&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
function registry(){
    const groups=[],occurrences=new Map(),tests=[];
    let active=null;
    function group(module){
        const occurrence=(occurrences.get(module)??0)+1;occurrences.set(module,occurrence);
        const g={module,occurrence,cases:[]};groups.push(g);return g;
    }
    const inline=group('inline-core');active=inline;
    function test(name,fn){
        if(typeof name!=='string'||!name||typeof fn!=='function')throw Error('Invalid test registration.');
        const row={id:active.module+'#'+active.occurrence+'#'+(active.cases.length+1),name,module:active.module,occurrence:active.occurrence};
        active.cases.push(row);tests.push({...row,fn});
    }
    function register(module,registrar){
        if(typeof module!=='string'||!module||typeof registrar!=='function')throw Error('Invalid test module registration.');
        const previous=active,g=group(module);active=g;
        try{registrar(test);}finally{active=previous;}
        if(!g.cases.length)throw Error('Empty registered test module: '+module);
    }
    function plan(){
        const shards=[];let pending=[];
        const flush=()=>{if(pending.length){shards.push({id:'web-'+String(shards.length+1).padStart(3,'0'),cases:pending});pending=[];}};
        for(const g of groups){
            if(!g.cases.length)continue;
            if(pending.length&&pending.length+g.cases.length>TARGET)flush();
            pending.push(...g.cases);
        }
        flush();
        const body={format:FORMAT,total:tests.length,shards};
        if(shards.flatMap(x=>x.cases).some((c,i)=>c.id!==tests[i]?.id))throw Error('Registration group order differs from default execution order.');
        return validatePlan({...body,planSha256:hash(body)});
    }
    return {test,register,tests,plan};
}
function validatePlan(p){
    if(!exact(p,['format','total','shards','planSha256'])||p.format!==FORMAT||!Number.isSafeInteger(p.total)||p.total<1||
        !Array.isArray(p.shards)||!p.shards.length||!/^[a-f0-9]{64}$/.test(p.planSha256))throw Error('Invalid web verification plan.');
    let n=0;const ids=new Set(),groupShard=new Map(),groupCounts=new Map();
    for(const [i,s] of p.shards.entries()){
        if(!exact(s,['id','cases'])||s.id!=='web-'+String(i+1).padStart(3,'0')||!Array.isArray(s.cases)||!s.cases.length)throw Error('Invalid web shard.');
        for(const row of s.cases){
            if(!exact(row,['id','name','module','occurrence'])||typeof row.id!=='string'||typeof row.name!=='string'||!row.name||
                typeof row.module!=='string'||!row.module||!Number.isSafeInteger(row.occurrence)||row.occurrence<1||ids.has(row.id))throw Error('Invalid or duplicate web case.');
            const group=row.module+'#'+row.occurrence;
            const ordinal=(groupCounts.get(group)??0)+1;groupCounts.set(group,ordinal);
            if(row.id!==group+'#'+ordinal)throw Error('Invalid case identity/order.');
            if(groupShard.has(group)&&groupShard.get(group)!==s.id)throw Error('Registration group split across shards.');
            groupShard.set(group,s.id);ids.add(row.id);n++;
        }
    }
    const {format,total,shards}=p;
    if(n!==total||hash({format,total,shards})!==p.planSha256)throw Error('Web plan digest/count mismatch.');
    return p;
}
function shardCases(p,id,digest){
    validatePlan(p);if(digest!==p.planSha256)throw Error('Web plan digest changed; start fresh verification.');
    const shard=p.shards.find(s=>s.id===id);if(!shard)throw Error('Unknown web shard.');
    return shard.cases;
}
function runtime(){return {node:process.version,platform:process.platform,arch:process.arch};}
function receipt(plan,id,results){
    return {format:RECEIPT,planSha256:plan.planSha256,shardId:id,runtime:runtime(),cases:results};
}
function validateReceipt(plan,id,r,expectedRuntime=runtime()){
    const cases=shardCases(plan,id,plan.planSha256);
    if(!exact(r,['format','planSha256','shardId','runtime','cases'])||r.format!==RECEIPT||r.planSha256!==plan.planSha256||r.shardId!==id||
        !exact(r.runtime,['node','platform','arch'])||Object.keys(expectedRuntime).some(k=>r.runtime[k]!==expectedRuntime[k])||
        !Array.isArray(r.cases)||r.cases.length!==cases.length)throw Error('Invalid shard receipt binding.');
    for(let i=0;i<cases.length;i++){
        const row=r.cases[i];
        if(!exact(row,['id','status'])||row.id!==cases[i].id||row.status!=='passed')throw Error('Web shard has failed, missing or unexpected case.');
    }
    return r;
}
function parseReceipt(stdout){
    if(typeof stdout!=='string')throw Error('Missing shard stdout.');
    const lines=stdout.trimEnd().split(/\r?\n/),matches=lines.filter(l=>l.startsWith(PREFIX));
    if(matches.length!==1||lines.at(-1)!==matches[0])throw Error('Missing, duplicate or nonterminal web shard receipt.');
    return JSON.parse(matches[0].slice(PREFIX.length));
}
function validateComplete(plan,receipts){
    validatePlan(plan);if(!Array.isArray(receipts)||receipts.length!==plan.shards.length)throw Error('Incomplete web shard receipts.');
    const seen=new Set();
    for(const r of receipts){if(seen.has(r?.shardId))throw Error('Duplicate web shard receipt.');validateReceipt(plan,r?.shardId,r);seen.add(r.shardId);}
    return plan.total;
}
module.exports={registry,validatePlan,shardCases,receipt,validateReceipt,parseReceipt,validateComplete,PREFIX};
