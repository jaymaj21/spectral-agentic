'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {reviewLegacyNoteIdentity:review}=require('../lib/legacyNoteIdentityPromotion');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {reviewRich}=require('../lib/semanticRichReview');
const sha=x=>createHash('sha256').update(x).digest('hex');
const note=(text,attrs='')=>'<button class="note-button"'+attrs+' data-message="'+Buffer.from(text).toString('base64')+'">N</button>';
const html=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const s='x;y;',h=html(s,'x;'+note('old')+'y;'+note('other'));
const all=p=>({...p.choiceTemplate,choices:p.choiceTemplate.choices.map(c=>({...c,assign:true}))});
const check=(h,s)=>review(h,s,sha(s));
module.exports=function(test){
 test('legacy note identity choices are deterministic, explicit and exactly reversible',()=>{
    const p=check(h,s);assert.equal(p.status,'needs-identity-promotion-choice');assert.equal(p.candidates.length,2);
    assert.deepEqual(p,check(h,s));assert.equal(p.companionHtml,undefined);
    assert.equal(p.choiceTemplate.choices.every(c=>c.assign===false),true);
    const q=review(h,s,sha(s),all(p));assert.equal(q.status,'verified-identity-promotion-preview',q.reason);
    assert.equal(q.assigned.length,2);assert.notEqual(q.assigned[0].proposedId,q.assigned[1].proposedId);
    assert.equal(q.companionHtml.replace(/ id="spectral-note-[0-9a-f]{32}"/g,''),h);
    assert.equal(q.sourceCandidate,s);assert.equal(q.proof.exactInverse,true);
    assert.equal(check(q.companionHtml,s).status,'no-eligible-anonymous-notes');
    const m=all(p);m.choices[1].assign=false;const partial=review(h,s,sha(s),m);
    assert.equal(partial.status,'verified-identity-promotion-preview',partial.reason);assert.equal(partial.assigned.length,1);
    assert.equal(check(partial.companionHtml,s).candidates.length,1);
    const none=review(h,s,sha(s),p.choiceTemplate);assert.equal(none.companionHtml,h);
 });
 test('legacy identity migration refuses stale, reordered and malformed manifest',()=>{
    const p=check(h,s),m=all(p);
    assert.throws(()=>review(h.replace(note('old'),note('new')),s,sha(s),m),/stale/);
    for(const bad of [{...m,extra:true},{...m,choices:[...m.choices].reverse()},{...m,choices:m.choices.slice(1)},{...m,choices:[...m.choices,m.choices[0]]}])assert.throws(()=>review(h,s,sha(s),bad));
    assert.equal(review(h,s,'0'.repeat(64)).status,'blocked');
    assert.equal(check(h,'other').status,'blocked');
 });
 test('existing authored IDs including empty and legacy active or context notes are never reassigned',()=>{
    const x=html('x','x'+note('eligible')+note('fixed',' id="kept"')+note('empty',' id=""')+note('legacy',' onclick="ignored()"')+note('context',' data-spectral-note-context="untrusted"'));
    const p=check(x,'x');assert.equal(p.candidates.length,1,p.reason);
    const q=review(x,'x',sha('x'),all(p));assert.equal(q.status,'verified-identity-promotion-preview',q.reason);
    assert.equal(q.companionHtml.replace(/ id="spectral-note-[0-9a-f]{32}"/g,''),x);
 });
 test('one promoted ancestor enables real independent annotation branch conflict resolution',()=>{
    const p=check(h,s),q=review(h,s,sha(s),all(p));assert.equal(q.status,'verified-identity-promotion-preview');
    const b=q.companionHtml,L=b.replace('data-message="b2xk"','data-message="bGVmdA=="'),R=b.replace('data-message="b2xk"','data-message="cmlnaHQ="');
    const opts={baseSource:s,leftSource:s,rightSource:s,baseSourceHash:sha(s),leftSourceHash:sha(s),rightSourceHash:sha(s)};
    const r=reviewRich(b,L,R,opts);assert.equal(r.status,'needs-rich-choices',r.reason);assert.equal(r.groups.length,1);assert.equal(r.groups[0].recordId,q.assigned[0].proposedId);
    const selected=reviewRich(b,L,R,opts,{...r.choicesTemplate,choices:r.choicesTemplate.choices.map(c=>({...c,choose:'left'}))});
    assert.equal(selected.status,'verified-rich-choice-preview',selected.reason);assert.equal(selected.companionHtml,L);
 });
 test('real k-d tree ancestor promotes its 24 anonymous notes without touching 21 SVGs or source',()=>{
    const folder=path.join(__dirname,'../../..'),H=fs.readFileSync(path.join(folder,'kdtree.js.html'),'utf8'),S=fs.readFileSync(path.join(folder,'kdtree.js'),'utf8');
    const p=check(H,S);assert.equal(p.candidates.length,24,p.reason);const q=review(H,S,sha(S),all(p));assert.equal(q.status,'verified-identity-promotion-preview',q.reason);
    assert.equal(q.assigned.length,24);assert.equal(q.proof.originalInventoryCount,483);
    assert.equal(q.companionHtml.replace(/ id="spectral-note-[0-9a-f]{32}"/g,''),H);
    const a=inspectEditorHtml(H,{sourceText:S,sourceByteHash:sha(S)}),b=inspectEditorHtml(q.companionHtml,{sourceText:S,sourceByteHash:sha(S)});
    const media=x=>x.inventory.filter(i=>i.kind==='svg').map(i=>i.subtreeHash);
    assert.equal(media(a).length,21);assert.deepEqual(media(a),media(b));assert.equal(q.sourceCandidate,S);
 });
};
if(require.main===module){let n=0;module.exports((name,fn)=>{fn();console.log('PASS',name);n++});console.log(n+' tests passed');}
