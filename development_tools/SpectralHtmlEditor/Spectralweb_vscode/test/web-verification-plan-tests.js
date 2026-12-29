'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const v=require('./webVerificationPlan.cjs');
const dummy=()=>{};
function fixture(){
    const r=v.registry();r.test('inline',dummy);
    r.register('./a',t=>{for(let i=0;i<89;i++)t('a '+i,dummy);});
    r.register('./b',t=>{t('shared',dummy);t('second',dummy);});
    r.register('./b',t=>{t('shared',dummy);t('second',dummy);});
    return r;
}
const copy=x=>JSON.parse(JSON.stringify(x));
function rehash(p){const {format,total,shards}=p;p.planSha256=createHash('sha256').update(JSON.stringify({format,total,shards})).digest('hex');return p;}
function pass(p,s){return v.receipt(p,s.id,s.cases.map(c=>({id:c.id,status:'passed'})));}
module.exports=test=>{
    test('web plan partitions whole registration groups, preserving original order and repeated module occurrences',()=>{
        const r=fixture(),p=r.plan();assert.equal(p.total,94);assert.deepEqual(p.shards.map(s=>s.cases.length),[90,4]);
        assert.deepEqual(p.shards.flatMap(s=>s.cases.map(c=>c.id)),r.tests.map(c=>c.id));
        assert.deepEqual(p.shards[1].cases.map(c=>c.occurrence),[1,1,2,2]);
        assert.deepEqual(fixture().plan(),p);
        assert.throws(()=>v.shardCases(p,'missing',p.planSha256),/Unknown web shard/);
        assert.throws(()=>v.shardCases(p,p.shards[0].id,'0'.repeat(64)),/digest changed/);
    });
    test('web plan validator rejects digest changes, duplicate IDs, split groups and ordinal gaps',()=>{
        const p=fixture().plan(),a=copy(p);a.shards[0].cases[0].name='changed';assert.throws(()=>v.validatePlan(a),/digest/);
        const b=copy(p);b.shards[0].cases[1]=copy(b.shards[0].cases[0]);assert.throws(()=>v.validatePlan(rehash(b)),/duplicate/);
        const c=copy(p);c.shards[1].cases.unshift(c.shards[0].cases.pop());assert.throws(()=>v.validatePlan(rehash(c)),/split across shards/);
        const d=copy(p);d.shards[1].cases[0].id='./b#1#9';assert.throws(()=>v.validatePlan(rehash(d)),/identity\/order/);
    });
    test('web receipt binds exact shard, plan, runtime and successful individual cases',()=>{
        const p=fixture().plan(),s=p.shards[0],r=pass(p,s);assert.equal(v.validateReceipt(p,s.id,r),r);
        for(const mutate of [x=>x.planSha256='0'.repeat(64),x=>x.runtime.node='other',x=>x.cases.pop(),x=>x.shardId='web-999']){const b=copy(r);mutate(b);assert.throws(()=>v.validateReceipt(p,s.id,b));}
        const failed=copy(r);failed.cases[0].status='failed';assert.throws(()=>v.validateReceipt(p,s.id,failed),/failed, missing/);
        const reordered=copy(r);[reordered.cases[0],reordered.cases[1]]=[reordered.cases[1],reordered.cases[0]];assert.throws(()=>v.validateReceipt(p,s.id,reordered));
    });
    test('aggregate refuses partial or duplicate receipts and any failed case',()=>{
        const p=fixture().plan(),receipts=p.shards.map(s=>pass(p,s));assert.equal(v.validateComplete(p,receipts),94);
        assert.throws(()=>v.validateComplete(p,receipts.slice(0,1)),/Incomplete/);
        assert.throws(()=>v.validateComplete(p,[receipts[0],receipts[0]]),/Duplicate/);
        const wrong=copy(receipts);wrong[1].cases[0].status='failed';assert.throws(()=>v.validateComplete(p,wrong),/failed/);
    });
    test('shard receipt sentinel must be unique, terminal and valid JSON',()=>{
        const p=fixture().plan(),r=pass(p,p.shards[0]),line=v.PREFIX+JSON.stringify(r);
        assert.deepEqual(v.parseReceipt('ok - a\r\n'+line+'\r\n'),r);
        for(const s of ['plain',line+'\nextra',line+'\n'+line,v.PREFIX+'{broken'])assert.throws(()=>v.parseReceipt(s));
    });
    test('actual runner plan CLI is deterministic and invalid shard never executes tests',()=>{
        const cli=path.join(__dirname,'run-tests.js'),run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:30000,maxBuffer:4*1024*1024});
        const a=run(['--plan-json']),b=run(['--plan-json']);
        assert.equal(a.status,0,a.stderr);assert.equal(b.status,0,b.stderr);assert.equal(a.stdout,b.stdout);
        const p=v.validatePlan(JSON.parse(a.stdout));assert.ok(p.total>=829);assert.ok(p.shards.length>1);
        const bad=run(['--shard','missing','--plan-sha256',p.planSha256]);assert.equal(bad.status,2);assert.equal(bad.stdout,'');assert.match(bad.stderr,/Unknown web shard/);
    });
};
