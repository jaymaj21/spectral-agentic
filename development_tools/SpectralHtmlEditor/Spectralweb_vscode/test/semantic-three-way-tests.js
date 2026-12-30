'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {planThreeWay}=require('../lib/semanticThreeWay');
const hash=x=>createHash('sha256').update(x).digest('hex');
function html(source,markup=source.replace(/\r?\n/g,'<br/>')){
    const metadata=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:source}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    return '<html><div id="editor">'+markup+'</div><script id="spectralweb-metadata" type="application/json">'+metadata+'</script></html>';
}
const note=(id,t)=>'<button class="note-button"'+(id?' id="'+id+'"':'')+' data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const options=(b,l,r)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const plan=(b,l,r,B=html(b),L=html(l),R=html(r))=>planThreeWay(B,L,R,options(b,l,r));
module.exports=function(test){
    test('three-way disjoint source edits produce exact source-only speculative candidate',()=>{
        const b='first = 1;\r\nsecond = 2;\r\n',l=b.replace('1','7'),r=b.replace('2','9');
        const p=plan(b,l,r);
        assert.equal(p.source.status,'candidate');assert.equal(p.source.candidate.text,'first = 7;\r\nsecond = 9;\r\n');
        assert.equal(p.source.candidate.sha256,hash(p.source.candidate.text));
        assert.equal(p.source.edits.length,2);assert.equal(p.mergeReady,false);
    });
    test('same source edits deduplicate, competing edits to same code conflict',()=>{
        const b='let x=1;',l='let x=2;',r='let x=3;';
        const same=plan(b,l,l);assert.equal(same.source.edits.length,1);assert.equal(same.source.edits[0].side,'both');
        assert.equal(same.source.candidate.text,l);
        const conflict=plan(b,l,r);assert.equal(conflict.source.status,'conflict');assert.equal(conflict.source.candidate,null);assert.equal(conflict.source.conflicts.length,1);
    });
    test('competing insertions at same position and replacement boundaries are conflicts',()=>{
        assert.equal(plan('ab','aXb','aYb').source.status,'conflict');
        assert.equal(plan('abcd','aXd','aYbcd').source.status,'conflict');
        assert.equal(plan('abcd','aXcd','abYd').source.candidate.text,'aXYd');
    });
    test('three-way plan refuses automatically synthesizing a third numeric value',()=>{
        for(const [b,l,r] of [['1000','1500','2000'],['1000','1500','1800'],['1.2','2.2','1.3'],['0x1000','0x1500','0x2000']]){
            const p=plan(b,l,r);
            assert.equal(p.source.status,'conflict',b);assert.equal(p.source.candidate,null,b);
            assert.equal(p.source.conflicts.length,1,b);
            assert.equal(p.source.conflicts[0].left.deleted,b);
            assert.equal(p.source.conflicts[0].left.inserted,l);
            assert.equal(p.source.conflicts[0].right.inserted,r);
            assert.equal(p.source.edits.length,0);
        }
        assert.equal(plan('a=1000;b=1000','a=1500;b=1000','a=1000;b=1800').source.candidate.text,'a=1500;b=1800');
        assert.equal(plan('1000','1800','1800').source.candidate.text,'1800');
    });
    test('projection or metadata without actual input bytes never yields source candidate',()=>{
        const p=planThreeWay(html('abc'),html('axc'),html('abd'));
        assert.equal(p.source.status,'review');assert.equal(p.source.candidate,null);
        assert.equal(p.source.mode,'unverified-source-text');
    });
    test('source edit plus independently edited note retains both choices for review',()=>{
        const b='x=1;',l='x=2;',r=b;
        const p=plan(b,l,r,html(b,b+note('n','one')),html(l,l+note('n','one')),html(r,r+note('n','two')));
        assert.equal(p.source.candidate.text,l);
        assert.equal(p.rich.counts.conflict,0);
        assert.equal(p.rich.decisions[0].type,'one-sided-rich-change');assert.equal(p.rich.decisions[0].status,'review');
        assert.equal(p.rich.decisions[0].right.item.notePreview,'two');
    });
    test('distinct notes changed independently are separately compatible, same note differs is conflict',()=>{
        const b='x';const B=html(b,b+note('a','A')+note('b','B'));
        const L=html(b,b+note('a','A1')+note('b','B')),R=html(b,b+note('a','A')+note('b','B2'));
        const p=plan(b,b,b,B,L,R);assert.equal(p.rich.counts.compatible,2);assert.equal(p.rich.counts.conflict,0);
        const C=html(b,b+note('a','A2')+note('b','B'));
        const q=plan(b,b,b,B,L,C);assert.equal(q.rich.decisions.find(x=>x.base.id==='a').type,'competing-rich-changes');assert.equal(q.status,'conflict');
        const s=plan(b,b,b,B,L,L);assert.equal(s.rich.decisions.find(x=>x.base.id==='a').type,'same-rich-change');
    });
    test('deletion versus modification remains conflict, same removal is classified',()=>{
        const b='x',B=html(b,b+note('a','A')),L=html(b),R=html(b,b+note('a','new'));
        assert.equal(plan(b,b,b,B,L,R).rich.decisions[0].type,'deletion-versus-change');
        assert.equal(plan(b,b,b,B,L,L).rich.decisions[0].type,'same-removal');
    });
    test('same addition deduplicates for review; competing additions at same point are conflicts',()=>{
        const b='x',B=html(b),L=html(b,b+note('a','new')),R=html(b,b+note('b','other'));
        assert.equal(plan(b,b,b,B,L,L).rich.decisions[0].type,'same-addition');
        const p=plan(b,b,b,B,L,R);assert.equal(p.rich.counts.conflict,2);assert.equal(p.status,'conflict');
    });
    test('anonymous duplicated anchors remain ambiguous instead of choosing by ordinal',()=>{
        const b='repeat\nrepeat',B=html(b,'repeat'+note('','same')+'<br/>repeat'+note('','same'));
        const L=html(b,'repeat'+note('','same')+note('','same')+'<br/>repeat');
        const p=plan(b,b,b,B,L,B);assert.ok(p.rich.ambiguities.length);assert.equal(p.status,'conflict');
        assert.equal(plan(b,b,b,B,B,B).rich.counts.unchanged,2);
    });
    test('stale metadata and malformed HTML never imply rich merge readiness',()=>{
        const p=plan('x','y','x',html('x'),html('x','x'),html('x'));
        assert.equal(p.rich.projectionsVerified,false);assert.ok(p.rich.diagnostics.length);
        assert.equal(p.source.candidate.text,'y');assert.equal(p.mergeReady,false);
        const q=plan('x','y','x',html('x'),html('y','<span>y'),html('x'));
        assert.equal(q.status,'unavailable');assert.equal(q.mergeReady,false);
    });
    test('actual kdtree code edit and note edit are planned independently without claiming a merged HTML',async()=>{
        const root=path.resolve(__dirname,'../../../'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8');
        const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
        const {reconcileRichLayer}=require('../lib/reconcileRichLayer');
        const l=b.replace('   this.left = null;','   this.left = undefined;');
        assert.notEqual(l,b);
        const result=reconcileRichLayer(extractEditorInnerHtml(B),b,l);assert.ok(result.html);
        const L=html(l,result.html);
        const R=B.replace(/(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('Independent note change').toString('base64'));
        assert.notEqual(R,B);
        const p=plan(b,l,b,B,L,R);
        assert.equal(p.source.candidate.text,l);
        assert.equal(p.rich.projectionsVerified,true);
        const changed=p.rich.decisions.filter(x=>x.right.item?.notePreview==='Independent note change');
        assert.equal(changed.length,1);assert.equal(changed[0].type,'one-sided-rich-change');assert.equal(changed[0].status,'review');
        assert.equal(p.mergeReady,false);
    });
    test('opposite relative order changes cannot be inferred identical from unchanged note payloads',()=>{
        const b='x',A=note('a','A'),B=note('b','B'),C=note('c','C');
        const p=plan(b,b,b,html(b,b+A+B+C),html(b,b+B+A+C),html(b,b+C+B+A));
        assert.ok(p.rich.decisions.some(x=>x.type==='competing-rich-changes'));
        assert.equal(p.status,'conflict');
    });
    test('source-only plan preserves supplementary characters and untouched trailing whitespace',()=>{
        const b='x=1; 😀  \r\ny=2;\r\n',l=b.replace('1','3'),r=b.replace('2','4');
        const p=plan(b,l,r);
        assert.equal(p.source.candidate.text,'x=3; 😀  \r\ny=4;\r\n');
        assert.equal(p.source.candidate.sha256,hash(p.source.candidate.text));
    });
    test('three-way CLI is read-only, carries exact bytes and distinguishes conflict exit',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-merge-plan-'));
        try{
            const values=['a=1;\r\nb=2;\r\n','a=3;\r\nb=2;\r\n','a=1;\r\nb=4;\r\n'];
            const sourceFiles=[],htmlFiles=[];
            for(let i=0;i<3;i++){const s=path.join(dir,i+'.js'),h=path.join(dir,i+'.html');sourceFiles.push(s);htmlFiles.push(h);await fs.writeFile(s,values[i]);await fs.writeFile(h,html(values[i]));}
            const original=await Promise.all([...sourceFiles,...htmlFiles].map(f=>fs.readFile(f)));
            const cmd=path.resolve(__dirname,'../spectral-merge-plan.cjs'),args=[cmd,...htmlFiles,'--base-source',sourceFiles[0],'--left-source',sourceFiles[1],'--right-source',sourceFiles[2],'--json'];
            const r=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
            const p=JSON.parse(r.stdout);assert.equal(p.source.candidate.text,'a=3;\r\nb=4;\r\n');
            assert.deepEqual(await Promise.all([...sourceFiles,...htmlFiles].map(f=>fs.readFile(f))),original);
            await fs.writeFile(sourceFiles[2],'a=9;\r\nb=2;\r\n');await fs.writeFile(htmlFiles[2],html('a=9;\r\nb=2;\r\n'));
            assert.equal(spawnSync(process.execPath,args,{encoding:'utf8'}).status,1);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
