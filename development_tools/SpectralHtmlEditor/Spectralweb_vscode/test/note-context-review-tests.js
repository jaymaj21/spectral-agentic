'use strict';
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {summarizeNoteContexts,buildNoteContextQueue,noteContextRisk,MAX_ROWS}=require('../lib/noteContextReview');
const {declareNoteContext}=require('../lib/noteContextEvidence');
const {nativeNoteMarkup}=require('../lib/sipNativeNote');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {compareAnnotationContexts}=require('../lib/annotationContextReview');
const {buildDiffAnnotationAudit,checkDiffAnnotationReview}=require('../lib/diffAnnotationReviewAudit');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {buildAnnotationReviewAudit}=require('../lib/annotationReviewAudit');
const {fileOverview}=require('../lib/vscodeReviewInputs');
const {runPage}=require('./semantic-review-page-tests');
const {renderReviewHtml}=require('../lib/semanticReviewPage');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const MATCH='matches-declaration',DIFF='differs-from-declaration',UN='unverified';
const context=(sourceText,identityAndPayload,declared=true)=>({declared,sourceText,identityAndPayload});
const rec=(ordinal,noteContext)=>({kind:'note',category:'annotation',ordinal,id:'n'+ordinal,rawHash:'x',noteContext});
const wrap=(s,f)=>'<html><body><div id="editor" data-source-file="fixture.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const input=(s,f)=>{const html=wrap(s,f);return {source:s,html,sourceSha256:hash(s),htmlSha256:hash(html)};};
const inspect=(s,f)=>inspectEditorHtml(wrap(s,f),{sourceText:s,sourceByteHash:hash(s)});
const snap=(text,filename)=>({text,filename,sha256:hash(text),bytes:Buffer.byteLength(text)});
const bind=(id,payload,source,originalPayload=payload)=>nativeNoteMarkup(id,payload,declareNoteContext(hash(source),id,originalPayload));
module.exports=test=>{
    test('capture summary counts distinct observed notes with overlapping flags, neutral legacy absence and no false match',()=>{
        const records=[rec(1,null),rec(2,context(MATCH,MATCH)),rec(3,context(DIFF,MATCH)),rec(4,context(MATCH,DIFF)),
            rec(5,context(DIFF,DIFF)),rec(6,context(UN,DIFF)),rec(7,context(MATCH,UN)),rec(8,context(UN,UN,false)),
            {kind:'svg',category:'annotation',noteContext:context(DIFF,MATCH)}, {...rec(9,context(DIFF,MATCH)),category:'structure'}];
        const s=summarizeNoteContexts(records);
        assert.deepEqual(s,{notes:8,noDeclaration:1,declarationPresent:7,validDeclaration:6,malformed:1,bothMatch:1,
            sourceDrift:2,identityPayloadDrift:3,sourceUnverified:2,identityPayloadUnverified:2,unverifiedEither:3,needsInspection:6,
            bomAmbiguous:0,localDeclarationPresent:0,localMalformed:0,localBindingDrift:0,localUnverified:0,localMatch:0,localDrift:0,localPositionShifted:0,sourceDriftLocalMatch:0});
        assert.equal(records.filter(noteContextRisk).length,6);
        assert.equal(s.declarationPresent,s.validDeclaration+s.malformed);
        assert.equal(s.notes,s.noDeclaration+s.bothMatch+s.needsInspection);
        assert.equal(summarizeNoteContexts([rec(1,context('unknown','future'))]).unverifiedEither,1);
    });
    test('bounded capture queue round-robins exclusive primary reasons without duplicates and reports omitted overlapping flags',()=>{
        const records=[...Array.from({length:250},(_,i)=>rec(i+1,context(DIFF,MATCH))),
            rec(251,context(DIFF,DIFF)),rec(252,context(UN,UN,false)),rec(253,context(MATCH,UN)),rec(254,context(UN,MATCH)),rec(255,null)];
        const q=buildNoteContextQueue(records);
        assert.equal(q.summary.notes,255);assert.equal(q.summary.needsInspection,254);assert.equal(q.summary.sourceDrift,251);
        assert.equal(q.summary.identityPayloadDrift,1);assert.equal(q.summary.unverifiedEither,3);
        assert.equal(q.rows.length,MAX_ROWS);assert.equal(q.omitted,254-MAX_ROWS);
        assert.equal(new Set(q.rows.map(x=>x.ordinal)).size,MAX_ROWS);
        assert.ok([251,252,253,254].every(i=>q.rows.some(x=>x.ordinal===i)));
        assert.equal(q.displayedSummary.sourceDrift,MAX_ROWS-3);
        assert.equal(q.displayedSummary.identityPayloadDrift,1);
        assert.equal(q.displayedSummary.noDeclaration,0);
        assert.equal(q.displayedSummary.malformed,1);
        assert.deepEqual(buildNoteContextQueue(records),q);
    });
    test('unverified or unavailable companion inventory honestly reports observed counts and no invented navigation',()=>{
        const s='a;',other='different;',n=bind('n','note',s);
        const o=fileOverview(snap(other,'source.js'),snap(wrap(s,s+n),'source.js.html'),'right');
        assert.equal(o.noteContextReview.completeInventory,true);
        assert.equal(o.noteContextReview.sourceProjectionVerified,false);
        assert.equal(o.noteContextReview.summary.sourceUnverified,1);
        assert.equal(o.noteContextReview.rows[0].sourceLocation,null);
        assert.equal(o.noteContextReview.rows[0].sourceOffset,null);
        const bad=fileOverview(snap(s,'source.js'),snap('<div id="editor"><broken','bad.html'),'right');
        assert.equal(bad.noteContextReview.completeInventory,false);assert.equal(bad.noteContextReview.summary.notes,0);
    });
    test('distant source change preserves local context and markup but complete diff audit counts every captured source drift',()=>{
        const s='start;\na;\nb;\nc;\nd;\ne;\nf;\nlast;',t=s.replace('start','changed');
        const notes=Array.from({length:195},(_,i)=>bind('n'+i,'note '+i,s)).join('')+nativeNoteMarkup('old','legacy');
        const L=input(s,s.replace(/\n/g,'<br>')+notes),R=input(t,t.replace(/\n/g,'<br>')+notes),a=buildDiffAnnotationAudit({left:L,right:R});
        assert.equal(a.summary.rows,196);
        assert.equal(a.noteContextSummary.left.bothMatch,195);assert.equal(a.noteContextSummary.right.sourceDrift,195);
        assert.equal(a.noteContextSummary.right.noDeclaration,1);assert.equal(a.noteContextSummary.right.identityPayloadDrift,0);
        assert.ok(a.allRecords.every(r=>!r.evidence.flags.payloadChanged));
        assert.ok(a.allRecords.some(r=>r.evidence.status==='shift-only'||r.evidence.status==='local-unchanged'));
        // Counts are derived presentation, not a new authority or a changed
        // checklist binding. Independently recompute original exact digest.
        const {evidenceSha256,...binding}=a.binding;
        assert.equal(evidenceSha256,hash(JSON.stringify({binding,metadata:a.metadata,diagnostics:a.diagnostics,summary:a.summary,
            groups:a.ambiguityGroups,records:a.allRecords.map(x=>x.evidence)})));
        assert.equal(checkDiffAnnotationReview(a,a.reviewTemplate).status,'review-incomplete');
        const b=compareAnnotationContexts(inspect(s,s.replace(/\n/g,'<br>')+notes),inspect(t,t.replace(/\n/g,'<br>')+notes),{includeAll:true});
        assert.equal(b.noteContextSummary.before.bothMatch,195);assert.equal(b.noteContextSummary.after.sourceDrift,195);
        assert.equal(b.summary.annotations,196);
    });
    test('selected output independently shows stale capture without source edit, full audit recomputes summary from bound rows',()=>{
        const s='code;',notes=Array.from({length:190},(_,i)=>bind('n'+i,'text '+i,'earlier')).join('')+
            bind('edited','new note',s,'old note')+nativeNoteMarkup('legacy','manual');
        const H=wrap(s,s+notes),m=reviewCombined(H,H,H,{baseSource:s,leftSource:s,rightSource:s,baseSourceHash:hash(s),leftSourceHash:hash(s),rightSourceHash:hash(s)},undefined,{includeAllOutputAnnotations:true});
        assert.equal(m.status,'verified-combined-preview',m.reason);const p=m.outputAnnotationProvenance,q=p.noteContextReview;
        assert.equal(p.records.length,180);assert.equal(p.allRecords.length,192);
        assert.equal(q.summary.notes,192);assert.equal(q.summary.sourceDrift,190);assert.equal(q.summary.identityPayloadDrift,1);
        assert.equal(q.summary.noDeclaration,1);assert.equal(q.omitted,71);
        assert.ok(q.rows.some(x=>x.id==='edited'));
        assert.equal(m.annotationContext.branches.left.noteContextSummary.after.needsInspection,191);
        const a=buildAnnotationReviewAudit(m);assert.deepEqual(a.noteContextSummary,q.summary);
        const forged={...m,outputAnnotationProvenance:{...p,noteContextReview:{...q,summary:{notes:0}}}};
        assert.deepEqual(buildAnnotationReviewAudit(forged).noteContextSummary,q.summary);
        const u=runPage(renderReviewHtml(m));
        const selector=u.all().find(x=>x['aria-label']==='Filter Selected output captured note context');
        assert.ok(selector);selector.value='payload';selector.change();
        assert.ok(u.find('p','1 of 1 displayed match filter and search. 0 additional matching flagged notes omitted by display budget. When available, the complete annotation audit includes every classified annotation.'));
        const main=u.all().find(x=>x['aria-label']==='Filter output annotations');assert.equal(main.value,'review');
        main.value='capture';main.change();
        assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.startsWith('180 of 180 listed records match')));
    });
};
