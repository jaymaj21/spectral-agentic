'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {reviewMerge,sourceGroups,parseChoiceManifest}=require('../lib/semanticMergeReview');
const hash=s=>createHash('sha256').update(s).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
function html(s,f=s.replace(/\r?\n/g,'<br/>')){
    return '<html><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]))+'</script></body></html>';
}
const options=(b,l,r)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
function review(b,l,r,choices,B=html(b),L=html(l),R=html(r)){return reviewMerge(B,L,R,options(b,l,r),choices);}
function choose(p,values){return {...p.choicesTemplate,choices:p.choicesTemplate.choices.map((c,i)=>({...c,choose:values[i]}))};}
module.exports=function(test){
    test('independent surrogate-half changes are one Unicode scalar conflict, never synthesized into a third character',()=>{
        const b='x😀;',l='x🨀;',r='x😁;';
        const p=review(b,l,r);assert.equal(p.status,'needs-source-choices');assert.equal(p.source.groups.length,1);
        const g=p.source.groups[0];assert.equal(g.start,1);assert.equal(g.end,3);
        assert.equal(g.alternatives.base.preview,'😀');assert.equal(g.alternatives.left.preview,'🨀');assert.equal(g.alternatives.right.preview,'😁');
        assert.equal(review(b,l,r,choose(p,['left'])).source.candidate.text,l);
        assert.equal(review(b,l,r,choose(p,['right'])).source.candidate.text,r);
    });
    test('source conflict groups require explicit choice and retain independent edits',()=>{
        const b='a=1;\r\nb=2;\r\nc=3;\r\nd=4;\r\n',l='a=7;\r\nb=8;\r\nc=3;\r\nd=4;\r\n',r='a=9;\r\nb=2;\r\nc=6;\r\nd=4;\r\n';
        const p=review(b,l,r);assert.equal(p.status,'needs-source-choices');assert.equal(p.source.groups.length,1);
        assert.equal(p.source.candidate,null);assert.equal(p.choicesTemplate.choices[0].choose,null);
        for(const [c,a] of [['left','7'],['right','9'],['base','1']]){
            const q=review(b,l,r,choose(p,[c]));
            assert.equal(q.source.candidate.text,'a='+a+';\r\nb=8;\r\nc=6;\r\nd=4;\r\n');
            assert.equal(q.mergeReady,false);
        }
    });
    test('separated conflicts require separate choices and identical independent changes deduplicate',()=>{
        const b='a=1;b=2;c=3',l='a=7;b=5;c=8',r='a=9;b=5;c=6';
        const p=review(b,l,r);assert.equal(p.source.groups.length,2);
        const pending=review(b,l,r,choose(p,['left',null]));assert.equal(pending.source.pending,1);assert.equal(pending.source.candidate,null);
        const q=review(b,l,r,choose(p,['left','right']));assert.equal(q.source.candidate.text,'a=7;b=5;c=6');
    });
    test('connected overlapping hunk components use one coherent branch choice',()=>{
        const b='prefix abcdefgh suffix',l='prefix X suffix',r='prefix aQcdZfgh suffix';
        const g=sourceGroups(b,l,r);assert.equal(g.groups.length,1);
        assert.ok(g.groups[0].rightOps.length>=2);
        const p=review(b,l,r);assert.equal(review(b,l,r,choose(p,['right'])).source.candidate.text,r);
        assert.equal(review(b,l,r,choose(p,['left'])).source.candidate.text,l);
    });
    test('same-position insertions require a choice, not automatic concatenation',()=>{
        const p=review('ab','aXb','aYb');assert.equal(p.source.groups.length,1);
        assert.equal(review('ab','aXb','aYb',choose(p,['right'])).source.candidate.text,'aYb');
        assert.equal(review('ab','aXb','aYb',choose(p,['base'])).source.candidate.text,'ab');
    });
    test('choices bind all six exact input hashes including previously unclassified shell changes',()=>{
        const b='x=1',l='x=2',r='x=3',p=review(b,l,r),manifest=choose(p,['left']);
        assert.throws(()=>review(b,l,'x=4',manifest),/different input bytes/);
        assert.throws(()=>review(b,l,r,manifest,html(b),html(l).replace('<body>','<body><!--changed-->'),html(r)),/different input bytes/);
        const duplicate={...manifest,choices:[...manifest.choices,...manifest.choices]};
        assert.throws(()=>review(b,l,r,duplicate),/duplicate/);
        assert.throws(()=>review(b,l,r,{...manifest,choices:[{id:'unknown',choose:'left'}]}),/unknown/);
        assert.throws(()=>review(b,l,r,{...manifest,choices:[{id:manifest.choices[0].id,choose:'both'}]}),/invalid/);
    });
    test('choice manifest duplicate decoded JSON keys are rejected',()=>{
        assert.throws(()=>parseChoiceManifest('{"format":"a","fo\\u0072mat":"b"}'),/duplicate/);
        assert.throws(()=>parseChoiceManifest('{"choices":[{"id":"x","choose":"left","choose":"right"}]}'),/duplicate/);
        assert.deepEqual(parseChoiceManifest('{"choices":[{"id":"x","choose":"left"}]}'),{choices:[{id:'x',choose:'left'}]});
    });
    test('rich conflicts stay unresolved after explicit source choice, with inert note previews',()=>{
        const b='x=1',l='x=2',r='x=3',B=html(b,b+note('n','base')),L=html(l,l+note('n','left')),R=html(r,r+note('n','right'));
        const p=review(b,l,r,undefined,B,L,R);
        const q=review(b,l,r,choose(p,['left']),B,L,R);
        assert.equal(q.source.candidate.text,l);assert.equal(q.richStatus,'unresolved');
        assert.ok(q.rich.decisions.some(d=>d.type==='competing-rich-changes'));
        assert.equal(q.mergeReady,false);assert.equal(q.companionHtml,undefined);
    });
    test('actual kdtree source conflict choice keeps independent right-branch code and separate note edit',async()=>{
        const root=path.resolve(__dirname,'../../../'),B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const l=b.replace('this.left = null;','this.left = true;'),r=b.replace('this.left = null;','this.left = false;').replace('result.nearestNode = root;','result.nearestNode = node;');
        const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
        const fragment=extractEditorInnerHtml(B);
        const m='.left = <span style="color:#614395">null</span>';
        const L=html(l,fragment.replace(m,m.replace('null','true')));
        const R=html(r,fragment.replace(m,m.replace('null','false')).replace('result.nearestNode = root;','result.nearestNode = node;')
            .replace(/(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('Independent note').toString('base64')));
        const p=reviewMerge(B,L,R,options(b,l,r));
        assert.ok(p.source.groups.length>=1);
        const q=reviewMerge(B,L,R,options(b,l,r),choose(p,p.source.groups.map(()=> 'left')));
        assert.equal(q.source.candidate.text,l.replace('result.nearestNode = root;','result.nearestNode = node;'));
        assert.ok(q.rich.decisions.some(d=>d.right.item?.notePreview==='Independent note'));
        assert.equal(q.mergeReady,false);
    });
    test('CLI source choice workflow remains read-only, stale manifest fails',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-review-'));
        try{
            const src=['x=1','x=2','x=3'],H=[],S=[];
            for(let i=0;i<3;i++){H.push(path.join(dir,i+'.html'));S.push(path.join(dir,i+'.js'));await fs.writeFile(H[i],html(src[i],src[i]+note('n',i===1?'left\u001b[31m<svg>':'base')));await fs.writeFile(S[i],src[i]);}
            const all=[...H,...S],before=await Promise.all(all.map(f=>fs.readFile(f)));
            const cli=path.resolve(__dirname,'../spectral-merge-review.cjs'),args=[cli,...H,'--base-source',S[0],'--left-source',S[1],'--right-source',S[2]];
            const first=spawnSync(process.execPath,[...args,'--json'],{encoding:'utf8'});assert.equal(first.status,1);
            const p=JSON.parse(first.stdout);const choice=path.join(dir,'choices.json');await fs.writeFile(choice,JSON.stringify(choose(p,['right'])));
            const q=spawnSync(process.execPath,[...args,'--choices',choice,'--json'],{encoding:'utf8'});
            assert.equal(q.status,0,q.stderr);assert.equal(JSON.parse(q.stdout).source.candidate.text,'x=3');
            const human=spawnSync(process.execPath,args,{encoding:'utf8'});assert.ok(!human.stdout.includes('\u001b'));
            assert.deepEqual(await Promise.all(all.map(f=>fs.readFile(f))),before);
            await fs.appendFile(H[2],'<!--drift-->');
            assert.equal(spawnSync(process.execPath,[...args,'--choices',choice,'--json'],{encoding:'utf8'}).status,2);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
