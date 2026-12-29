'use strict';
const assert=require('node:assert/strict'),{makeProof}=require('../lib/literalAnchorTransport');
const note='<button class="note-button" data-message="bm90ZQ==">N</button>';
const item=(index,text,affinity='after-rich')=>({target:{kind:'index',index,space:'source',affinity},payload:{kind:'source',text,eol:'verbatim'}});
module.exports=test=>{
    test('local exact anchor proof transports original order, affinity and raw projection, rejects moved/reordered atoms and changed scopes',()=>{
for(const affinity of ['before-rich','after-rich']){
    const p=makeProof('ab','a'+note+'b',[item('1.1','X',affinity)]);
    assert.equal(p.identityCount,1);assert.equal(p.proposal.sourceText,'aXb');
    assert.equal(p.proposal.editorHtml,affinity==='before-rich'?'aX'+note+'b':'a'+note+'Xb');
    assert.equal(p.verifyPrepared(p.proposal.editorHtml),1);
    const moved=affinity==='before-rich'?'a'+note+'Xb':'aX'+note+'b';
    assert.throws(()=>p.verifyPrepared(moved),/moved/);
}
const mixed=makeProof('ab','a'+note+'b',[item('1.1','A','before-rich'),item('1.1','B','after-rich')]);
assert.equal(mixed.proposal.sourceText,'aABb');assert.equal(mixed.proposal.editorHtml,'aA'+note+'Bb');
assert.equal(mixed.verifyPrepared(mixed.proposal.editorHtml),1);
assert.throws(()=>mixed.verifyPrepared(mixed.proposal.editorHtml+' '),/raw editor projection/);
const note2='<button class="note-button" data-message="b3RoZXI=">O</button>';
const ordered=makeProof('ab','a'+note+note2+'b',[item('1.1','X','before-rich')]);
assert.throws(()=>ordered.verifyPrepared('aX'+note2+note+'b'),/reordered/);
const wrap='<span class="spectral-source" id="s">head<br>mark'+note+'<br>tail</span>';
const p=makeProof('head\nmark\ntail',wrap,[item('2.0','new\n','after-rich')]);
assert.equal(p.proposal.sourceText,'head\nnew\nmark\ntail');assert.equal(p.identityCount,2);
assert.throws(()=>makeProof('abc','a<b>b</b>c',[item('1.1','X','after-rich')]).verifyPrepared('a<b>Xb</b>c'),/moved|inventory/);
assert.throws(()=>makeProof('abc','<b>abc</b>',[item('1.1','X')]),/touches/);
    });
    test('local exact anchor proof refuses declared context drift, allows distant shifts, and preserves CRLF/Unicode',()=>{
const lib=require('node:path').resolve(__dirname,'../lib');
const {createHash}=require('crypto'),{declareNoteContext}=require(lib+'/noteContextEvidence'),{declareNoteAnchorContext}=require(lib+'/noteAnchorContext'),{nativeNoteMarkup}=require(lib+'/sipNativeNote');
const original='head\nfirst\nmark\nafter\ntail',point=original.indexOf('mark')+4;
const global=declareNoteContext(createHash('sha256').update(original).digest('hex'),'context','Review mark');
const captured=nativeNoteMarkup('context','Review mark',global,declareNoteAnchorContext(global,original,point));
const markup='head<br>first<br>mark'+captured+'<br>after<br>tail';
assert.throws(()=>makeProof(original,markup,[item('3.0','new context\n')]),/context/);
const distant=makeProof(original,markup,[item('1.0','distant\n')]);assert.equal(distant.identityCount,1);
const unicode='ab🦉\r\nx',unicodeMarkup='ab'+note+'🦉<br>x';
const u=makeProof(unicode,unicodeMarkup,[item('1.2','λ','before-rich'),item('2.0','safe ')]);
assert.equal(u.proposal.sourceText,'abλ🦉\r\nsafe x');assert.equal(u.verifyPrepared(u.proposal.editorHtml),1);
    });
};
