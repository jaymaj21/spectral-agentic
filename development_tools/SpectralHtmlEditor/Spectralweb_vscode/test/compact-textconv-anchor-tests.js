'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{createHash}=require('node:crypto'),{execFileSync}=require('node:child_process');
const {convert}=require('../spectral-textconv.cjs'),sha=s=>createHash('sha256').update(s).digest('hex');
const note=(id='stable-note')=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="bm90ZQ==">N</button>';
const html=(s,body)=>'<html><body><div id="editor">\n'+body+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const source='first;\nprior;\nmarked;\nafter;\nlast;',b=html(source,'first;<br>prior;<br>marked;'+note()+'<br>after;<br>last;'),a=html('inserted;\n'+source,'inserted;<br>first;<br>prior;<br>marked;'+note()+'<br>after;<br>last;');
const view=(x,compact=true)=>convert({text:x,sha256:sha(x)},{compact});
const rows=x=>x.split('\n').filter(l=>l.startsWith('R ')).map(l=>JSON.parse(l.slice(2)));
module.exports=test=>{
 test('compact unique stable anchors suppress unrelated line-shift noise but preserve move and source changes',()=>{
    assert.deepEqual(rows(view(b)),rows(view(a)));assert.notDeepEqual(rows(view(b,false)),rows(view(a,false)));
    assert.notEqual(view(b),view(a));assert.match(view(a),/S "inserted;\\n"/);
    const moved=html(source,'first;<br>prior;<br>marked;<br>after;'+note()+'<br>last;');assert.notDeepEqual(rows(view(b)),rows(view(moved)));
    assert.equal(rows(view(b))[0].anchor.mode,'unique-normalized-neighborhood');
 });
 test('ambiguous context, anonymous identity and hidden duplicate IDs fall back to coordinates',()=>{
    const s='prior;\nmarked;\nafter;\nprior;\nmarked;\nafter;';
    const repeated=html(s,'prior;<br>marked;'+note()+'<br>after;<br>prior;<br>marked;<br>after;');
    assert.ok(Array.isArray(rows(view(repeated))[0].anchor));
    assert.ok(Array.isArray(rows(view(b.replace(' id="stable-note"','')))[0].anchor));
    const duplicate=b.replace('</div>','<svg id="svg1"><g id="stable-note"></g></svg></div>');
    assert.ok(Array.isArray(rows(view(duplicate)).find(r=>r.kind==='note').anchor));
    const mismatch=b.replace('marked;<button','mismarked;<button');assert.ok(Array.isArray(rows(view(mismatch)).find(r=>r.kind==='note').anchor));
 });
 test('actual local Git compact textconv displays inserted code without changed stable note row',()=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral compact diff '));
    try{
        const git=(...args)=>execFileSync('git',['-C',dir,...args],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe','pipe']});
        git('init','-q');git('config','user.name','Spectral fixture');git('config','user.email','fixture@example.invalid');
        const relative='program space.js.html',file=path.join(dir,relative),cli=path.join(__dirname,'../spectral-textconv.cjs'),quote=x=>"'"+x.replace(/'/g,"'\\''")+"'";
        fs.writeFileSync(path.join(dir,'.gitattributes'),'*.js.html diff=spectral\n');git('config','diff.spectral.textconv',quote(process.execPath)+' '+quote(cli)+' --compact-anchors');
        fs.writeFileSync(file,b);git('add','.');git('commit','-qm','fixture');const index=git('write-tree'),head=git('rev-parse','HEAD');
        fs.writeFileSync(file,a);const diff=git('diff','--textconv','--',relative);assert.match(diff,/^\+S "inserted;/m);assert.doesNotMatch(diff,/^[+-]R /m);
        assert.match(diff,/^[-+]companion-sha256 /m);assert.equal(git('write-tree'),index);assert.equal(git('rev-parse','HEAD'),head);assert.equal(fs.readFileSync(file,'utf8'),a);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
 });
 test('real k-d tree keeps all 24 anonymous note coordinates, 21 SVGs, and raw digests',()=>{
    const file=path.join(__dirname,'../../../kdtree.js.html'),R=rows(view(fs.readFileSync(file,'utf8'))),notes=R.filter(r=>r.kind==='note');
    assert.equal(notes.length,24);assert.ok(notes.every(r=>Array.isArray(r.anchor)));
    assert.equal(R.filter(r=>r.kind==='svg').length,21);assert.ok(R.every(r=>/^[a-f0-9]{64}$/.test(r.rawSha256)));
 });
};
if(require.main===module)module.exports((name,fn)=>{fn();console.log('PASS',name);});
