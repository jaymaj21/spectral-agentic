'use strict';
const assert=require('node:assert/strict'),{makeProof}=require('../lib/literalAnchorTransport');
const note='<button class="note-button" data-message="bm90ZQ==">N</button>';
const item=(index,text,affinity='after-rich')=>({target:{kind:'index',index,space:'source',affinity},payload:{kind:'source',text,eol:'verbatim'}});
module.exports=test=>{
    test('explicit scope extension retains named line, formatting, note and ordered raw HTML ranges; rejects newlines and tamper',()=>{
const source='abc',html='<span class="spectral-source-line" id="L1">a<b>b'+note+'c</b></span>';
assert.throws(()=>makeProof(source,html,[item('1.2','X','before-rich')]),/scope/);
const p=makeProof(source,html,[item('1.2','X','before-rich'),item('1.2','Y','after-rich')],{allowScopeExpansion:true});
assert.equal(p.proposal.sourceText,'abXYc');assert.equal(p.proposal.editorHtml,'<span class="spectral-source-line" id="L1">a<b>bX'+note+'Yc</b></span>');
assert.equal(p.scopeExpansions.length,2);assert.equal(p.verifyPrepared(p.proposal.editorHtml),3);
assert.throws(()=>p.verifyPrepared('<span class="spectral-source-line" id="L1">a<b>bXY'+note+'c</b></span>'),/moved|reordered|exact layout/);
assert.throws(()=>p.verifyPrepared(p.proposal.editorHtml.replace('<b>','<i>').replace('</b>','</i>')),/moved|reordered|exact layout/);
assert.throws(()=>makeProof(source,html,[item('1.2','X\n','before-rich')],{allowScopeExpansion:true}),/new line/);
assert.throws(()=>makeProof('ab\ncd','<span class="spectral-source-line" id="L1">ab<br>cd</span>',[item('1.1','X')],{allowScopeExpansion:true}),/scope/);
assert.throws(()=>makeProof('\nabc','<span class="spectral-source-line" id="L1">abc</span>',[item('2.1','X')],{allowLegacy:true,allowScopeExpansion:true}),/scope|boundary|projection/);
const escaped=makeProof('abc','<span class="spectral-source-line" id="L1">a<b>bc</b></span>',[item('1.2','<&')],{allowScopeExpansion:true});assert.equal(escaped.proposal.editorHtml,'<span class="spectral-source-line" id="L1">a<b>b&lt;&amp;c</b></span>');assert.equal(escaped.verifyPrepared(escaped.proposal.editorHtml),2);
const strict='<span class="spectral-source-line" id="L1">a<b>bc</b></span>';assert.throws(()=>makeProof(source,strict,[item('1.2','X')]),/scope/);
const q=makeProof(source,strict,[item('1.2','X')],{allowScopeExpansion:true});assert.equal(q.identityCount,2);assert.equal(q.scopeExpansions.length,2);assert.equal(q.verifyPrepared(q.proposal.editorHtml),2);
    });
    test('actual kdtree unique legacy literal inserts extend L4/L5 and retain all 483 ordered exact identities and inverse',()=>{

const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'../../../'),s=fs.readFileSync(path.join(root,'kdtree.js'),'utf8'),h=require('../lib/spectralwebCore').extractEditorInnerHtml(fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'));
assert.throws(()=>makeProof(s,h,[item('4.3','/*A*/ ')],{allowScopeExpansion:true}),/exact raw/);
assert.throws(()=>makeProof(s,h,[item('4.3','/*A*/ ')],{allowLegacy:true}),/scope/);
const k=makeProof(s,h,[item('4.3','/*A*/ '),item('5.3','/*B*/ ')],{allowLegacy:true,allowScopeExpansion:true,documentEol:'\r\n'});
assert.equal(k.identityCount,483);assert.deepEqual(k.scopeExpansions.map(x=>x.id),['L4','L5']);assert.equal(k.proposal.mappingMode,'unique-normalized-origin');assert.equal(k.proposal.rawProjectionExact,false);
assert.equal(k.verifyPrepared(k.proposal.editorHtml),483);
assert.equal((k.proposal.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((k.proposal.editorHtml.match(/<svg\b/g)||[]).length,21);
assert.throws(()=>k.verifyPrepared(k.proposal.editorHtml+' '),/exact layout/);
const inverse=require('../lib/sipLiteralSourcePreview').undoLiteralSourcePreview(k.proposal.sourceText,k.proposal.editorHtml,k.proposal);assert.equal(inverse.sourceText,s);assert.equal(inverse.editorHtml,h);
    for(const target of ['1.0','end'])assert.throws(()=>makeProof(s,h,[item(target,'Z')],{allowLegacy:true,allowScopeExpansion:true}),/ambiguous|hidden|boundary|scope|origin|projection/i);
    });
    test('scope opt-in refuses arbitrary named or link structure and retains CRLF and Unicode',()=>{
const unsafeNamed='<span id="unknown">abc</span>',linked='<a href="#x">abc</a>';
for(const fragment of [unsafeNamed,linked])assert.throws(()=>makeProof('abc',fragment,[item('1.1','X')],{allowScopeExpansion:true}),/scope|boundary/);
const logical='a🦉b\r\nend',unicodeMarkup='<span class="spectral-source-line" id="L1">a<b>🦉b</b></span><br>end';
const u=makeProof(logical,unicodeMarkup,[item('1.2','λ')],{allowScopeExpansion:true});assert.equal(u.proposal.sourceText,'a🦉λb\r\nend');assert.equal(u.verifyPrepared(u.proposal.editorHtml),2);
    });
};
