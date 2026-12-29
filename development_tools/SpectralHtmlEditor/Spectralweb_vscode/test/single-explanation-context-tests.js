'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {EXPLANATION_FORMAT,FORMAT,buildSingleExplanationContextAudit,explanationContextAuditView,buildSingleNoteContextAudit,noteContextAuditView}=require('../lib/singleNoteContextAudit');
const {renderSingleExplanationContextHtml}=require('../lib/singleNoteContextPage');
const {prepareStyledText}=require('../lib/sipStyledText');
const {declareMediaContext,declareMediaAnchorContext,capturedMediaMarkup}=require('../lib/mediaContextEvidence');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{declareNoteContext}=require('../lib/noteContextEvidence');
const {runPage,unpack}=require('./semantic-review-page-tests');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const hostile='literal </script><img onerror="globalThis.PWNED=1"> 🦉';
const source='code;';
const wrap=(s,f)=>'<html><body><div id="editor" data-source-file="fixture.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const pair=(s,h)=>({source:s,html:h,sourceSha256:sha(s),htmlSha256:sha(h)});
const note=(id,t,s,old=t)=>nativeNoteMarkup(id,t,declareNoteContext(sha(s),id,old));
function card(id,text,captureSource,old=text,offset=null){
    const prep=t=>prepareStyledText({kind:'styled-text',text:t,style:{bold:true},id},id).markup;
    const g=declareMediaContext(sha(captureSource),id,'styled-text',prep(old));
    return capturedMediaMarkup(prep(text),g,offset===null?undefined:declareMediaAnchorContext(g,captureSource,offset));
}
const legacy='<svg id="legacy-svg" width="10"><text>diagram</text></svg>';
const other='<img id="other" src="data:image/png;base64,AAAA">';
const basic=()=>wrap(source,source+note('stale-note','why','older;')+card('stale-card',hostile,'older;')+card('edited-card','new',source,'old')+card('match-card','same',source,'same',source.length)+nativeNoteMarkup('legacy-note','manual')+legacy+other);
const crowded=()=>wrap(source,source+Array.from({length:130},(_,i)=>note('n'+i,'why '+i,'older;')).join('')+
    Array.from({length:125},(_,i)=>card('c'+i,'diagram '+i,'older;')).join('')+note('edited-note',hostile,source,'old')+card('edited-card',hostile,source,'old')+nativeNoteMarkup('legacy-note','manual')+legacy+other);
module.exports=test=>{
    test('combined exact explanation audit binds all note and SVG records, unknown matching and excluded counts separately; note v1 unchanged',()=>{
        const p=pair(source,basic()),a=buildSingleExplanationContextAudit(p),n=buildSingleNoteContextAudit(p),v=explanationContextAuditView(a);
        assert.equal(a.format,EXPLANATION_FORMAT);assert.equal(n.format,FORMAT);assert.notEqual(a.binding.inspectionId,n.binding.inspectionId);
        assert.equal(a.binding.recordCount,7);assert.equal(a.diagnostics.annotationRecords,7);assert.equal(a.diagnostics.excludedAnnotationRecords,0);
        assert.deepEqual(a.summary.noteContextSummary,n.summary);assert.equal(v.queue.summary.notes,2);assert.equal(v.queue.summary.noDeclaration,1);
        assert.equal(v.mediaQueue.summary.svgAnnotations,4);assert.equal(v.mediaQueue.summary.noDeclaration,2);
        assert.equal(v.mediaQueue.summary.bothMatch,1);assert.equal(v.mediaQueue.summary.sourceDrift,1);assert.equal(v.mediaQueue.summary.identityPayloadDrift,1);
        assert.equal(v.mediaQueue.summary.localMatch,1);assert.equal(v.mediaQueue.rows.length,2);
        const {evidenceSha256,...binding}=a.binding,records=a.allRecords.map(x=>x.evidence);
        assert.equal(evidenceSha256,sha(JSON.stringify({binding,metadata:a.metadata,diagnostics:a.diagnostics,summary:a.summary,records})));
        assert.ok(a.allRecords.every(x=>x.recordId===sha(JSON.stringify([EXPLANATION_FORMAT,evidenceSha256,x.evidence.ordinal,x.evidence]))));
        assert.deepEqual(records.filter(x=>x.kind==='note'),n.allRecords.map(x=>x.evidence));
        assert.equal(records.find(x=>x.id==='stale-card').styledExplanation.text,hostile);assert.equal(records.find(x=>x.id==='legacy-svg').mediaContext,null);
        assert.equal(a.reviewTemplate,undefined);assert.equal(v.allRecords,undefined);assert.throws(()=>noteContextAuditView(a));assert.throws(()=>explanationContextAuditView(n));
    });
    test('combined bounded view keeps independent 120-row queues and complete exact counts, rare note and media payload flags, all content inert',()=>{
        const a=buildSingleExplanationContextAudit(pair(source,crowded())),v=explanationContextAuditView(a);
        assert.equal(a.binding.recordCount,260);assert.equal(v.queue.rows.length,120);assert.equal(v.mediaQueue.rows.length,120);
        assert.equal(v.queue.omitted,11);assert.equal(v.mediaQueue.omitted,6);
        assert.ok(v.queue.rows.some(x=>x.id==='edited-note'));assert.ok(v.mediaQueue.rows.some(x=>x.id==='edited-card'));
        const page=renderSingleExplanationContextHtml(a),u=runPage(page),{raw,js,data}=unpack(page);
        assert.equal(data.allRecords,undefined);assert.ok(!raw.includes('<'));assert.ok(page.includes("script-src 'sha256-"+createHash('sha256').update(js).digest('base64')+"'"));
        for(const label of ['Current captured note context','Current captured media context']){
            const ctl=u.all().find(x=>x['aria-label']==='Filter '+label);ctl.value='payload';ctl.change();
        }
        assert.equal(u.all().filter(x=>x.tagName==='p'&&x.textContent.startsWith('1 of 1 displayed match filter')).length,2);
        assert.equal(u.all().filter(x=>x.tagName==='pre'&&x.textContent===hostile).length,2);
        assert.equal(u.all().filter(x=>['img','svg'].includes(x.tagName)).length,0);assert.equal(u.ctx.PWNED,undefined);
    });
    test('combined inspection refuses stale/wrong/duplicate inputs and altered digest, summary, scope and record identity',()=>{
        const h=basic(),a=buildSingleExplanationContextAudit(pair(source,h));
        for(const p of [pair('different',h),pair(source,h.replace('"plainText":"code;"','"plainText":"other;"')),pair(source,h.replace('id="legacy-svg"','id="stale-card"')),{...pair(source,h),htmlSha256:sha('wrong')}])
            assert.throws(()=>buildSingleExplanationContextAudit(p));
        const alter=f=>{const b=JSON.parse(JSON.stringify(a));f(b);assert.throws(()=>explanationContextAuditView(b));};
        alter(b=>b.allRecords.pop());alter(b=>b.allRecords[0].recordId=sha('wrong'));alter(b=>b.summary.mediaContextSummary.sourceDrift++);
        alter(b=>b.allRecords.find(x=>x.evidence.kind==='svg').evidence.mediaContext={});alter(b=>b.diagnostics.excludedAnnotationRecords=1);
        const none=buildSingleExplanationContextAudit(pair(source,wrap(source,source)));
        assert.equal(none.binding.recordCount,0);assert.equal(none.summary.noteContextSummary.notes,0);assert.equal(none.summary.mediaContextSummary.svgAnnotations,0);
        assert.ok(runPage(renderSingleExplanationContextHtml(none)).find('p','No classified SVG/styled, image and audio annotations in this saved companion.'));
    });
    test('actual combined CLI accepts explicit scope with separate format, --html and immutable local originals, rejects repeated flags',()=>{
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-explanation-audit-'));
        try{
            const s=path.join(dir,'source file.js'),h=path.join(dir,'companion file.html'),markup=basic(),cli=path.join(__dirname,'../spectral-note-context-audit.cjs');
            fs.writeFileSync(s,source);fs.writeFileSync(h,markup);
            const run=more=>spawnSync(process.execPath,[cli,h,'--source',s,...more],{encoding:'utf8',maxBuffer:8*1024*1024});
            const old=run([]),json=run(['--explanations']),visual=run(['--html','--explanations']);
            assert.equal(old.status,0,old.stderr);assert.equal(json.status,0,json.stderr);assert.equal(visual.status,0,visual.stderr);
            assert.deepEqual(JSON.parse(old.stdout),buildSingleNoteContextAudit(pair(source,markup)));
            const expected=buildSingleExplanationContextAudit(pair(source,markup));assert.deepEqual(JSON.parse(json.stdout),expected);
            assert.deepEqual(unpack(visual.stdout).data.binding,expected.binding);
            assert.equal(run(['--explanations','--explanations']).status,2);
            assert.deepEqual(fs.readdirSync(dir).sort(),['companion file.html','source file.js']);assert.equal(fs.readFileSync(s,'utf8'),source);assert.equal(fs.readFileSync(h,'utf8'),markup);
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
};
module.exports.combinedFixture={card,note,crowded,basic,source,pair,hostile};
