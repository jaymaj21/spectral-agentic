'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const runner=path.resolve(__dirname,'../../../..','check-spectral.cjs');
const run=(args,env={})=>spawnSync(process.execPath,[runner,...args],{encoding:'utf8',env:{...process.env,...env},timeout:30000,maxBuffer:4*1024*1024});
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
function plan(...args){
    const r=run(['--plan-json',...args]);assert.equal(r.status,0,r.stderr);const p=JSON.parse(r.stdout);
    const {planSha256,...body}=p;assert.equal(planSha256,hash(JSON.stringify(body)));assert.equal(p.suites.length,p.totalSelected);
    assert.equal(new Set(p.suites.map(x=>x.label)).size,p.totalSelected);return p;
}
function receipt(r){
    const lines=r.stdout.split('\n').filter(x=>x.startsWith('SPECTRAL_MATRIX_RECEIPT '));assert.equal(lines.length,1);
    const p=JSON.parse(lines[0].slice('SPECTRAL_MATRIX_RECEIPT '.length));
    const each=r.stdout.split('\n').filter(x=>x.startsWith('SPECTRAL_SUITE_OUTCOME ')).map(x=>JSON.parse(x.slice('SPECTRAL_SUITE_OUTCOME '.length)));
    const plans=r.stdout.split('\n').filter(x=>x.startsWith('SPECTRAL_MATRIX_PLAN '));assert.equal(plans.length,1);
    const emitted=JSON.parse(plans[0].slice('SPECTRAL_MATRIX_PLAN '.length));assert.equal(emitted.planSha256,p.planSha256);assert.equal(emitted.totalSelected,p.totalSelected);
    assert.deepEqual(each,p.outcomes);assert.equal(p.passed+p.failed+p.blocked,p.totalSelected);
    assert.ok(each.every(x=>x.planSha256===p.planSha256));
    assert.ok(each.every(x=>Number.isSafeInteger(x.durationMs)&&x.durationMs>=0));
    return p;
}
module.exports=test=>{
    test('suite plan enumerates complete default and optional matrices without running any tests',()=>{
        const core=plan(),full=plan('--browser','--tk','--host'),opt=plan('--optional-only','--browser','--tk','--host');
        assert.equal(full.totalRequested,core.totalRequested+opt.totalRequested);assert.equal(core.scope,'requested-matrix');assert.equal(opt.scope,'optional-only');
        assert.deepEqual(full.suites,[...core.suites,...opt.suites]);assert.deepEqual(new Set(opt.suites.map(s=>s.category)),new Set(['browser','tk','host']));
        const sharded=plan('--web-shards');assert.equal(sharded.totalRequested,core.totalRequested);assert.equal(sharded.suites[0].kind,'web-shards');
        const list=run(['--list','--browser','--tk','--host']);assert.equal(list.status,0);assert.match(list.stdout,/No tests run/);assert.ok(!list.stdout.includes('Suites passed'));
    });
    test('exact selected suite plans refuse unknown, duplicate, unrequested optional and incompatible flags before child process',()=>{
        for(const args of [['--suite','x'],['--suite','test_search_modes','--suite','test_search_modes'],['--suite','VS Code extension host'],['--optional-only'],['--list','--receipt-json'],['--browser','--browser'],['--suite']]){
            const r=run(args);assert.equal(r.status,1,args.join(' '));assert.ok(!r.stdout.includes('##'));assert.ok(!r.stdout.includes('SPECTRAL_MATRIX_RECEIPT'));
        }
    });
    test('actual selected Node fixture subset emits exact scoped plan, individual duration and aggregate receipt',()=>{
        const label='Fixed local PNG pixel proof (strict typed Node CLI)',args=['--suite',label],p=plan(...args),r=run([...args,'--receipt-json']);
        assert.equal(r.status,0,r.stderr);const report=receipt(r);assert.equal(report.planSha256,p.planSha256);
        assert.equal(report.scope,'explicit-subset');assert.equal(report.totalSelected,1);assert.equal(report.passed,1);assert.equal(report.outcomes[0].label,label);
        assert.match(r.stdout,/not a full matrix pass/);assert.ok(!r.stdout.includes('## Web core'));assert.ok(!r.stdout.includes('## test_search_modes'));
    });
    test('actual uninstalled optional VS Code prerequisite preserves blocked exit and subset receipt',()=>{
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-qa-selection-'));
        try{
            const label='VS Code extension host',args=['--optional-only','--host','--suite',label],p=plan(...args),r=run([...args,'--receipt-json'],{VSCODE_PATH:path.join(dir,'nonexistent.exe')});
            assert.equal(r.status,2,r.stderr);const report=receipt(r);assert.equal(report.planSha256,p.planSha256);assert.equal(report.blocked,1);assert.equal(report.failed,0);assert.equal(report.passed,0);assert.equal(report.outcomes[0].status,'blocked');
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
};
if(require.main===module){let n=0;module.exports((l,f)=>{f();n++;console.log('ok - '+l);});console.log(n+' QA suite selection tests passed');}
