'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {reviewLegacyNoteIdentity}=require('../lib/legacyNoteIdentityPromotion');
const cli=path.join(__dirname,'../spectral-note-identity-export.cjs'),sha=x=>createHash('sha256').update(x).digest('hex');
module.exports=function(test){
 test('identity export uses exact approved ancestor bytes and guarded new-only pair, with provenance receipt',()=>{
    const root=fs.mkdtempSync(path.join(os.tmpdir(),'spectral identity export '));
    try{
        const input=path.join(root,'inputs'),output=path.join(root,'outputs');fs.mkdirSync(input);fs.mkdirSync(output);
        const source=path.join(input,'kdtree.js'),companion=source+'.html',choices=path.join(input,'choices.json'),approval=path.join(input,'approval.json'),target=path.join(output,'new ancestor');
        const folder=path.join(__dirname,'../../..');fs.copyFileSync(path.join(folder,'kdtree.js'),source);fs.copyFileSync(path.join(folder,'kdtree.js.html'),companion);
        const S=fs.readFileSync(source),H=fs.readFileSync(companion),p=reviewLegacyNoteIdentity(H.toString('utf8'),S.toString('utf8'),sha(S));
        p.choiceTemplate.choices.forEach(c=>c.assign=true);const choiceBytes=JSON.stringify(p.choiceTemplate);fs.writeFileSync(choices,choiceBytes);
        const run=(dest,...extra)=>spawnSync(process.execPath,[cli,'--source',source,'--companion',companion,'--choices',choices,'--output-dir',dest,...extra],{encoding:'utf8',maxBuffer:4*1024*1024});
        const preview=run(target);assert.equal(preview.status,1,preview.stderr);const plan=JSON.parse(preview.stdout);
        assert.equal(plan.evidence.assigned.length,24);assert.equal(fs.existsSync(target),false);
        assert.equal(run(path.join(input,'refuse')).status,2);
        const approved={...plan.approvalTemplate,approved:true};fs.writeFileSync(approval,JSON.stringify({...approved,companionSha256:'0'.repeat(64)}));
        assert.equal(run(target,'--approve',approval).status,2);assert.equal(fs.existsSync(target),false);
        fs.writeFileSync(approval,JSON.stringify(approved));fs.writeFileSync(choices,choiceBytes+'\n');
        assert.equal(run(target,'--approve',approval).status,2);assert.equal(fs.existsSync(target),false);fs.writeFileSync(choices,choiceBytes);
        const good=run(target,'--approve',approval);assert.equal(good.status,0,good.stderr);
        const exported=JSON.parse(good.stdout),R=JSON.parse(fs.readFileSync(path.join(target,exported.receiptName),'utf8'));
        assert.equal(R.status,'complete');assert.equal(R.evidence.assigned.length,24);assert.deepEqual(R.approval,approved);
        assert.deepEqual(fs.readFileSync(path.join(target,'kdtree.js')),S);
        const html=fs.readFileSync(path.join(target,'kdtree.js.html'),'utf8');assert.equal(sha(html),approved.companionSha256);
        assert.equal(html.replace(/ id="spectral-note-[0-9a-f]{32}"/g,''),H.toString('utf8'));
        assert.deepEqual(fs.readFileSync(source),S);assert.deepEqual(fs.readFileSync(companion),H);
        assert.equal(run(target,'--approve',approval).status,2);assert.equal(sha(fs.readFileSync(path.join(target,'kdtree.js.html'))),approved.companionSha256);
        const git=path.join(output,'gitlike');fs.mkdirSync(git);fs.writeFileSync(path.join(git,'.git'),'gitdir: nowhere');assert.equal(run(path.join(git,'refuse')).status,2);
    }finally{fs.rmSync(root,{recursive:true,force:true});}
 });
};
if(require.main===module)module.exports((name,fn)=>{fn();console.log('PASS',name);});
