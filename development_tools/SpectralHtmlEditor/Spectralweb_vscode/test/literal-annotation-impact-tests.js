'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {buildLiteralImpactAudit}=require('../lib/literalAnnotationImpactAudit');
const {ATTR,declareNoteContext}=require('../lib/noteContextEvidence');
const {png}=require('./review-png-thumbnail-tests'),{wav,payload}=require('./sip-inline-wav-tests');
const {prepareInlinePng}=require('../lib/sipInlinePng'),{prepareInlineWav}=require('../lib/sipInlineWav');
const {declareMediaContext,capturedMediaMarkup}=require('../lib/mediaContextEvidence');
const sha=b=>createHash('sha256').update(b).digest('hex'),cli=path.resolve(__dirname,'../spectral-source-insertion-preview.cjs');
const item=(index,text)=>({target:{kind:'index',space:'source',index,affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}});
const wrap=(source,f)=>'<html><body><div id="editor" data-source-file="fixture.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'fixture.js',plainText:source})+'</script></body></html>';
const run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:24*1024*1024});
function fixture(fn){const d=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-literal-impact-'));try{fn(d);}finally{fs.rmSync(d,{recursive:true,force:true});}}
function setup(d,source,html,items){const S=path.join(d,'fixture.js'),H=S+'.html',R=path.join(d,'items.json');fs.writeFileSync(S,source);fs.writeFileSync(H,html);fs.writeFileSync(R,JSON.stringify(items));return {S,H,R,args:['--source',S,'--companion',H,'--items',R],unchanged(){assert.equal(fs.readFileSync(S,'utf8'),source);assert.equal(fs.readFileSync(H,'utf8'),html);assert.equal(fs.readFileSync(R,'utf8'),JSON.stringify(items));}};}
function table(p,k,total,shown,omitted){assert.ok(p.includes('<th scope="row">'+k+'</th><td>'+total+'</td><td>'+shown+'</td><td>'+omitted+'</td>'),k);}
module.exports=test=>{
    test('literal impact review exposes changed neighborhood and capture drift for note, SVG, PNG and audio without executing payload or claiming freshness',()=>fixture(d=>{
        const source='head;\nnear;\nfar;\nmid;\ntail;',msg='<img src=x onerror=evil>\u202e note',note='<button class="note-button" id="n" data-message="'+Buffer.from(msg).toString('base64')+'" '+ATTR+'="'+declareNoteContext(sha(source),'n',msg)+'">N</button>';
        const bytes=png(),image=prepareInlinePng({kind:'media',presentation:'image',id:'image',alt:'preview',asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:sha(bytes)}},'image');
        const audio=prepareInlineWav(payload(wav(),'audio'),'audio');
        const stamp=(x,id,kind)=>capturedMediaMarkup(x.markup,declareMediaContext(sha(source),id,kind,x.markup));
        const f='head;<br>near;'+note+'<svg id="diagram"><text>SVG explanation</text></svg><br>far;'+stamp(audio,'audio','wav')+'<br>mid;<br>tail;'+stamp(image,'image','png');
        const h=wrap(source,f),files=setup(d,source,h,[item('2.2','X')]),out=run([...files.args,'--impact-page']);assert.equal(out.status,0,out.stderr);
        const page=out.stdout,raw=run([...files.args,'--complete-candidate']);assert.equal(raw.status,0,raw.stderr);const proof=JSON.parse(raw.stdout).completeCandidate;
        assert.ok(page.includes('Preservation is not correctness.')&&page.includes('Original rich payload unchanged')&&page.includes('capture evidence needs inspection'));
        assert.ok(page.includes(proof.annotationContext.evidenceSha256)&&page.includes(proof.companionFileSha256));
        assert.ok(page.includes('&lt;img src=x onerror=evil&gt;')&&page.includes('\\u202e')&&!page.includes('\u202e'));
        assert.ok(page.includes('differs-from-declaration')&&page.includes('matches-declaration'));
        assert.ok(page.includes('Record 1 · note')&&page.includes('· svg')&&page.includes('· img')&&page.includes('· audio'));
        assert.ok(!page.includes('<script>')&&!page.includes('<svg')&&!page.includes('<img ')&&!page.includes('<audio')&&!page.includes('data:audio/')&&!page.includes('data:image/')&&!page.includes('companionFileBase64'));
        assert.equal((page.match(/class="impact-row"/g)||[]).length,proof.annotationContext.summary.annotations);
        table(page,'Context changed',proof.annotationContext.summary.contextChanged,proof.annotationContext.summary.contextChanged,0);
        const auditResult=run([...files.args,'--impact-audit']);assert.equal(auditResult.status,0,auditResult.stderr);
        const audit=JSON.parse(auditResult.stdout);assert.equal(audit.recordCount,4);
        assert.equal(audit.binding.contextEvidenceSha256,proof.annotationContext.evidenceSha256);
        const n=audit.records.find(x=>x.kind==='note');assert.equal(n.payloadUnchanged,true);
        assert.equal(n.noteContextBefore.sourceText,'matches-declaration');assert.equal(n.noteContextAfter.sourceText,'differs-from-declaration');
        for(const kind of ['img','audio']){const m=audit.records.find(x=>x.kind===kind);assert.equal(m.mediaContextAfter.identityAndPayload,'matches-declaration');assert.equal(m.mediaContextAfter.sourceText,'differs-from-declaration');}
        assert.ok(!auditResult.stdout.includes('data:image/png;base64')&&!auditResult.stdout.includes('data:audio/wav;base64')&&!auditResult.stdout.includes('companionFileBase64'));
        files.unchanged();
    }));
    test('impact option refuses stale/missing complete metadata and exclusive output conflicts, ordinary proposal remains separate',()=>fixture(d=>{
        const source='abc',h=wrap('stale','abc'),f=setup(d,source,h,[item('1.end','x')]);
        const page=run([...f.args,'--impact-page']);assert.equal(page.status,1,page.stderr);assert.equal(page.stdout,'');assert.match(page.stderr,/UNVERIFIED_COMPANION_ENVELOPE/);
        assert.equal(run([...f.args,'--impact-audit']).status,1);assert.equal(run([...f.args,'--page']).status,0);
        for(const other of ['--page','--candidate','--complete-candidate','--impact-audit']){const q=run([...f.args,'--impact-page',other]);assert.equal(q.status,2);assert.equal(q.stdout,'');}
        f.unchanged();
    }));
    test('actual kdtree impact page accounts all context rows including omitted, no exact-only legacy fallback or active media',()=>fixture(d=>{
        const root=path.resolve(__dirname,'../../../'),S=path.join(root,'kdtree.js'),H=S+'.html',R=path.join(d,'items.json'),original=fs.readFileSync(S),html=fs.readFileSync(H),items=JSON.stringify([item('4.3','/* left */ '),item('5.3','/* right */ ')]);fs.writeFileSync(R,items);
        const a=['--source',S,'--companion',H,'--items',R];assert.equal(run([...a,'--impact-page']).status,1);
        const out=run([...a,'--legacy','--impact-page']);assert.equal(out.status,0,out.stderr);const page=out.stdout;
        assert.ok(page.includes('Legacy normalized projection')&&page.includes('483</dd>')&&page.includes('322</dd>')&&page.includes('142 context rows omitted'));
        table(page,'Context changed',6,6,0);assert.equal((page.match(/class="impact-row"/g)||[]).length,180);
        assert.ok(page.includes('note: 24')&&page.includes('svg: 21')&&page.includes('audio: 1')&&page.includes('img: 1'));
        assert.ok(!page.includes('<script>')&&!page.includes('<svg')&&!page.includes('<img ')&&!page.includes('<audio')&&!page.includes('data:image/')&&!page.includes('data:audio/'));
        assert.deepEqual(fs.readFileSync(S),original);assert.deepEqual(fs.readFileSync(H),html);assert.equal(fs.readFileSync(R,'utf8'),items);
    }));
    test('complete literal impact audit carries every ordered record, verifies independent digest and risk groups without candidate media',()=>fixture(d=>{
        const root=path.resolve(__dirname,'../../../'),S=path.join(root,'kdtree.js'),H=S+'.html',R=path.join(d,'items.json'),original=fs.readFileSync(S),html=fs.readFileSync(H);
        const items=JSON.stringify([item('4.3','/* left */ '),item('5.3','/* right */ ')]);fs.writeFileSync(R,items);
        const a=['--source',S,'--companion',H,'--items',R,'--legacy'];
        const r=run([...a,'--impact-audit']);assert.equal(r.status,0,r.stderr);const audit=JSON.parse(r.stdout),b=audit.binding;
        assert.equal(audit.status,'verified-complete-read-only-impact-audit');assert.equal(audit.recordCount,322);assert.equal(audit.records.length,322);
        assert.deepEqual(audit.annotationContext.summary,{annotations:322,contextChanged:6,mappingUncertain:0,shiftOnly:294,unchangedLocal:22,sourceUnchanged:0});
        assert.equal(b.itemsSha256,sha(items));assert.equal(b.originalSourceSha256,sha(original));assert.equal(b.originalCompanionSha256,sha(html));assert.equal(audit.bindingSha256,sha(JSON.stringify(b)));
        const independent=sha(JSON.stringify({originalSourceSha256:b.originalSourceSha256,candidateSourceSha256:b.candidateSourceSha256,originalEditorSha256:b.originalEditorSha256,candidateEditorSha256:b.candidateEditorSha256,records:audit.records}));
        assert.equal(independent,b.contextEvidenceSha256);assert.ok(audit.records.every((x,i)=>x.payloadUnchanged&&(i===0||x.ordinal>audit.records[i-1].ordinal)));
        assert.ok(!r.stdout.includes('sourceFileBase64')&&!r.stdout.includes('companionFileBase64')&&!r.stdout.includes('data:image/')&&!r.stdout.includes('data:audio/'));
        const page=run([...a,'--impact-page']);assert.equal(page.status,0,page.stderr);assert.ok(page.stdout.includes(independent));assert.match(page.stdout,/<details class="impact-group" open><summary>Context changed — inspect first · 6 displayed/);
        assert.match(page.stdout,/<details class="impact-group"><summary>Shift-only records · 174 displayed/);assert.equal((page.stdout.match(/class="impact-row"/g)||[]).length,180);
        assert.deepEqual(fs.readFileSync(S),original);assert.deepEqual(fs.readFileSync(H),html);assert.equal(fs.readFileSync(R,'utf8'),items);
    }));
    test('complete impact audit rejects altered/missing rows, mismatched proposal and invalid digest rather than truncating',()=>fixture(d=>{
        const source='abc',note='<button id="n" class="note-button" data-message="bm90ZQ==">N</button>',html=wrap(source,source+note);
        const {previewLiteralSourceBatch}=require('../lib/sipLiteralSourcePreview'),{assembleLiteralSourceCompanion}=require('../lib/literalSourceCompanionCandidate');
        const items=[item('1.1','x')],p=previewLiteralSourceBatch(source,source+note,items),full=assembleLiteralSourceCompanion(source,html,p,{includeAllImpact:true});
        const proposal={status:'verified-preview',sourceBeforeFileSha256:sha(source),companionBeforeFileSha256:sha(html),sourceCandidateFileSha256:full.sourceSha256,
            editorBeforeSha256:full.proof.editorBeforeSha256,editorAfterSha256:full.proof.editorAfterSha256,sourceBeforeBytes:3,sourceCandidateBytes:4,sourceEncoding:'utf8',mappingMode:'exact-raw-eol'};
        const id=sha(JSON.stringify(items)),audit=buildLiteralImpactAudit(full,proposal,id);assert.equal(audit.recordCount,1);
        assert.throws(()=>buildLiteralImpactAudit({...full,impactRows:{allRecords:[]}},proposal,id),e=>e.code==='IMPACT_AUDIT_UNVERIFIED');
        assert.throws(()=>buildLiteralImpactAudit({...full,impactRows:{allRecords:[{...full.impactRows.allRecords[0],status:'shift-only'}]}},proposal,id),e=>e.code==='IMPACT_AUDIT_UNVERIFIED');
        assert.throws(()=>buildLiteralImpactAudit(full,{...proposal,sourceCandidateFileSha256:sha('other')},id),e=>e.code==='IMPACT_AUDIT_UNVERIFIED');
    }));

};
