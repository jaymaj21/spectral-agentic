'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const cli=path.join(__dirname,'../spectral-note-identity-review.cjs');
module.exports=function(test){
 test('read-only identity CLI handles actual k-d tree and exact pinned manifest; no input writes',()=>{
    const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spectral note identity '));
    try{
        const source=path.join(tmp,'old source.js'),companion=source+'.html',choices=path.join(tmp,'notes choices.json');
        const folder=path.join(__dirname,'../../..');fs.copyFileSync(path.join(folder,'kdtree.js'),source);fs.copyFileSync(path.join(folder,'kdtree.js.html'),companion);
        const bytes=fs.readFileSync(companion),s=fs.readFileSync(source),mtime=fs.statSync(companion).mtimeMs;
        const run=(...extra)=>spawnSync(process.execPath,[cli,'--source',source,'--companion',companion,...extra],{encoding:'utf8',maxBuffer:32*1024*1024});
        const p=run();assert.equal(p.status,1,p.stderr);const r=JSON.parse(p.stdout);assert.equal(r.candidates.length,24);
        assert.equal(r.companionHtml,undefined);assert.equal(r.sourceCandidate,undefined);
        r.choiceTemplate.choices.forEach(c=>c.assign=true);fs.writeFileSync(choices,JSON.stringify(r.choiceTemplate));
        const q=run('--choices',choices);assert.equal(q.status,0,q.stderr);assert.equal(JSON.parse(q.stdout).companionHtml,undefined);
        const full=run('--choices',choices,'--candidate-json');assert.equal(full.status,0,full.stderr);const f=JSON.parse(full.stdout);
        assert.equal(f.assigned.length,24);assert.equal(f.sourceCandidate,s.toString('utf8'));assert.equal(f.companionHtml.replace(/ id="spectral-note-[0-9a-f]{32}"/g,''),bytes.toString('utf8'));
        assert.deepEqual(fs.readFileSync(companion),bytes);assert.deepEqual(fs.readFileSync(source),s);assert.equal(fs.statSync(companion).mtimeMs,mtime);
        assert.equal(run('--candidate-json').status,2);assert.equal(run('--choices',source).status,2);
        fs.writeFileSync(choices,'{"format":0,"format":0}');assert.equal(run('--choices',choices).status,2);
        fs.writeFileSync(choices,JSON.stringify(r.choiceTemplate));fs.appendFileSync(companion,'\n');assert.equal(run('--choices',choices).status,2);
        assert.deepEqual(fs.readdirSync(tmp).sort(),['notes choices.json','old source.js','old source.js.html']);
    }finally{fs.rmSync(tmp,{recursive:true,force:true});}
 });
};
if(require.main===module)module.exports((name,fn)=>{fn();console.log('PASS',name);});
