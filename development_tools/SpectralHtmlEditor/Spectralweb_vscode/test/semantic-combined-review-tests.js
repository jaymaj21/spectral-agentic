'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {splitEnvelope}=require('../lib/semanticCompanionEnvelope');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const hash=x=>createHash('sha256').update(x).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const encode=x=>JSON.stringify(x).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
const html=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+encode({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const opts=(b,l=b,r=b)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
const src=['x=1;y=2;z=3;','x=4;y=2;z=5;','x=6;y=7;z=3;'];
const [old,L,R]=['base','left','right'].map(s=>note('a',s));
const other=note('b','other'),changed=note('b','independent');
const docs=src.map((s,i)=>html(s,s+[old,L,R][i]+(i===2?changed:other)));
const run=(m,H=docs,S=src)=>reviewCombined(...H,opts(...S),m);
function sourceChoice(p,choose){return {...p.choicesTemplate,source:{...p.choicesTemplate.source,choices:p.choicesTemplate.source.choices.map(x=>({...x,choose}))}};}
function richChoice(p,choose){return {...p.choicesTemplate,rich:{...p.choicesTemplate.rich,choices:p.choicesTemplate.rich.choices.map(x=>({...x,choose}))}};}
module.exports=function(test){
    test('combined source and rich choices retain independent source and annotation edits',()=>{
        const p=run();assert.equal(p.status,'needs-source-choices');assert.equal(p.choicesTemplate.rich,null);
        const q=run(sourceChoice(p,'left'));assert.equal(q.status,'needs-rich-choices',JSON.stringify(q));
        assert.equal(q.sourceReview.source.candidate.text,'x=4;y=7;z=5;');
        const r=run(richChoice(q,'right'));assert.equal(r.status,'verified-combined-preview',JSON.stringify(r));
        assert.equal(r.sourceCandidate,'x=4;y=7;z=5;');assert.equal(r.companionHtml,html(r.sourceCandidate,r.sourceCandidate+R+changed));
        assert.equal(r.reviewId,p.reviewId);assert.deepEqual(r.inputs,p.inputs);
        assert.equal(r.annotationContext.reviewId,p.reviewId);assert.equal(r.annotationContext.candidateSourceSha256,r.sourceSha256);
        assert.deepEqual(r.annotationContext,q.annotationContext);
        assert.ok(r.annotationContext.branches.base.summary.contextChanged>0);assert.equal(r.proof.allSourceRebasesReversible,true);
        assert.equal(r.companionSha256,hash(r.companionHtml));assert.equal(r.mergeReady,false);
    });
    test('each source and rich alternative remains independent, with no conflict markers',()=>{
        const p=run();for(const [choice,x] of [['base',1],['left',4],['right',6]]){
            const q=run(sourceChoice(p,choice));assert.equal(q.status,'needs-rich-choices',JSON.stringify(q));
            for(const [rChoice,n] of [['base',old],['left',L],['right',R]]){
                const r=run(richChoice(q,rChoice));assert.equal(r.status,'verified-combined-preview',JSON.stringify(r));
                assert.equal(r.sourceCandidate,'x='+x+';y=7;z=5;');assert.equal(r.companionHtml,html(r.sourceCandidate,r.sourceCandidate+n+changed));
            }
        }
    });
    test('all nine source and styled explanation conflict alternatives preserve exact canonical payload and provenance',()=>{
        const {prepareStyledText}=require('../lib/sipStyledText');
        const sides=['base','left','right'],styles=[{}, {bold:true,foreground:'#004488',background:'#FFEEDD'}, {underline:true,monospace:true,foreground:'#FFFFFF',background:'#16364A'}];
        const text=sides.map(n=>'  '+n+' explanation.\nLiteral: x < y & 🦉');
        const cards=sides.map((n,i)=>prepareStyledText({kind:'styled-text',text:text[i],style:styles[i]},'stable-explanation').markup);
        const other=prepareStyledText({kind:'styled-text',text:'Independent base'},'independent').markup;
        const changed=prepareStyledText({kind:'styled-text',text:'Independent right edit',style:{italic:true}},'independent').markup;
        const H=src.map((s,i)=>html(s,s+cards[i]+(i===2?changed:other)));
        const p=run(undefined,H);assert.equal(p.status,'needs-source-choices');
        for(const [i,choice] of sides.entries()){
            const q=run(sourceChoice(p,choice),H);assert.equal(q.status,'needs-rich-choices',JSON.stringify(q.refusals));
            for(const [j,rich] of sides.entries()){
                const r=run(richChoice(q,rich),H);assert.equal(r.status,'verified-combined-preview',JSON.stringify(r.refusals));
                const expected='x='+[1,4,6][i]+';y=7;z=5;';
                assert.equal(r.sourceCandidate,expected);assert.equal(r.companionHtml,html(expected,expected+cards[j]+changed));
                const record=r.outputAnnotationProvenance.records.find(x=>x.id==='stable-explanation');
                assert.equal(record.kind,'svg');assert.equal(record.origin.side,rich);
                assert.equal(record.origin.rule,'explicit-rich-choice');assert.equal(record.payloadSha256,hash(cards[j]));
                assert.equal(record.styledExplanation.text,text[j]);assert.equal(record.styledExplanation.style.bold,j===1);
            }
        }
    });
    test('combined manifest rejects stale original bytes and changed chosen source',()=>{
        const p=run(),q=run(sourceChoice(p,'left')),m=richChoice(q,'right');
        assert.throws(()=>run(m,[docs[0],docs[1],docs[2].replace(changed,note('b','changed again'))]),/different original input bytes/);
        assert.throws(()=>run({...m,source:sourceChoice(p,'right').source}),/different input bytes/);
        assert.throws(()=>run({...m,source:p.choicesTemplate.source}),/completed source choices/);
        assert.throws(()=>run({...m,extra:true}),/invalid/);
    });
    test('no competing rich changes still supports explicit source choice and complete preview',()=>{
        const H=src.map(s=>html(s,s+old)),p=run(undefined,H),r=run(sourceChoice(p,'right'),H);
        assert.equal(r.status,'verified-combined-preview',JSON.stringify(r));assert.equal(r.sourceCandidate,'x=6;y=7;z=5;');
        assert.equal(r.companionHtml,html(r.sourceCandidate,r.sourceCandidate+old));
    });
    test('cross-node source selection and incompatible outer shell are blocked',()=>{
        const S=['a12b','a34b','a56b'],H=[html(S[0],'a<span>1</span>2b'),html(S[1],S[1]),html(S[2],S[2])];
        const p=run(undefined,H,S),q=run(sourceChoice(p,'left'),H,S);
        assert.equal(q.code,'source-rebase-refused',JSON.stringify(q));assert.equal(q.companionHtml,undefined);
        const SH=[docs[0],docs[1],docs[2].replace('<head>','<head><style>x{color:blue}</style>')];
        const a=run(undefined,SH),b=run(sourceChoice(a,'left'),SH);
        assert.equal(b.code,'source-rebase-refused');assert.equal(b.companionHtml,undefined);
    });
    test('actual kdtree combined review preserves source composition and original multimedia',async()=>{
        const root=path.resolve(__dirname,'../../../'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const B=(await fs.readFile(path.join(root,'kdtree.js.html'),'utf8')).replace(/<button\b(?=[^>]*class="note-button")/,'<button id="combined-probe"');
        const l=b.replace('this.left = null;','this.left = true;'),r=b.replace('this.left = null;','this.left = false;').replace('result.nearestNode = root;','result.nearestNode = node;');
        const edit=(h,s,t,n)=>h.replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">'+t+'</span>')
            .replace(/(id="combined-probe"[^>]*data-message=")[^"]+/,'$1'+Buffer.from(n).toString('base64'))
            .replace(/(<script id="spectralweb-metadata" type="application\/json">)([\s\S]*?)(<\/script>)/,(_,a,m,z)=>a+JSON.stringify({...JSON.parse(m),plainText:s},null,2).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]))+z);
        const A=edit(B,l,'true','left payload'),D=edit(B,r,'false','right payload').replace('result.nearestNode = root;','result.nearestNode = node;');
        const H=[B,A,D],S=[b,l,r],p=run(undefined,H,S);assert.equal(p.status,'needs-source-choices');
        const q=run(sourceChoice(p,'left'),H,S);assert.equal(q.status,'needs-rich-choices',JSON.stringify(q));
        const v=run(richChoice(q,'right'),H,S);assert.equal(v.status,'verified-combined-preview',JSON.stringify(v));
        assert.equal(v.sourceCandidate,l.replace('result.nearestNode = root;','result.nearestNode = node;'));
        const expected=extractEditorInnerHtml(D).replace('.left = <span style="color:#614395">false</span>','.left = <span style="color:#614395">true</span>');
        assert.equal(extractEditorInnerHtml(v.companionHtml),expected);
        assert.equal(splitEnvelope(v.companionHtml,v.sourceCandidate).metadata.plainText,v.sourceCandidate);
        const output=v.outputAnnotationProvenance;
        assert.equal(output.summary.annotations,322);assert.equal(output.byKind.note,24);assert.equal(output.byKind.svg,21);
        assert.equal(output.summary.explicitChoices,1);assert.equal(output.summary.carrierRetained,321);
        const chosen=output.records.find(x=>x.id==='combined-probe');
        assert.equal(chosen.origin.side,'right');assert.equal(chosen.origin.rule,'explicit-rich-choice');
        assert.equal(chosen.compatibleCount,1);assert.equal(chosen.notePreview,'right payload');
        for(const side of ['base','left','right']){
            const e=v.annotationContext.branches[side];
            assert.equal(e.byKind.note,24);assert.equal(e.byKind.svg,21);
            assert.equal(e.summary.contextChanged,side==='left'?0:6);
            assert.equal(e.summary.shiftOnly,side==='right'?294:0);
            assert.equal(e.summary.annotations,322);
            assert.equal(e.candidateSourceSha256,v.sourceSha256);
            assert.ok(e.records.every(x=>x.payloadUnchanged));
        }
    });
    test('combined CLI two-round review leaves six input files byte identical',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-combined-'));
        try{
            const H=[],S=[];for(let i=0;i<3;i++){H.push(path.join(dir,i+'.html'));S.push(path.join(dir,i+'.js'));await fs.writeFile(H[i],docs[i]);await fs.writeFile(S[i],src[i]);}
            const all=[...H,...S],before=await Promise.all(all.map(f=>fs.readFile(f)));
            const args=[path.resolve(__dirname,'../spectral-merge-combined-review.cjs'),...H,'--base-source',S[0],'--left-source',S[1],'--right-source',S[2],'--json'];
            const go=m=>spawnSync(process.execPath,m?[...args,'--choices',m]:args,{encoding:'utf8',maxBuffer:4*1024*1024});
            const p=go();assert.equal(p.status,1,p.stdout+p.stderr);
            const f=path.join(dir,'choices.json');await fs.writeFile(f,JSON.stringify(sourceChoice(JSON.parse(p.stdout),'left')));
            const q=go(f);assert.equal(q.status,1,q.stdout+q.stderr);assert.equal(JSON.parse(q.stdout).status,'needs-rich-choices');
            await fs.writeFile(f,JSON.stringify(richChoice(JSON.parse(q.stdout),'right')));
            const v=go(f);assert.equal(v.status,0,v.stdout+v.stderr);assert.equal(JSON.parse(v.stdout).sourceCandidate,'x=4;y=7;z=5;');
            assert.deepEqual(await Promise.all(all.map(x=>fs.readFile(x))),before);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
