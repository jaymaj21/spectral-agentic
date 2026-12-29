// Actual generated script; offline VM with independent inert DOM model.
// No navigation, network, real browser, or embedded scripts run.
const fs=require('fs'), vm=require('vm'), assert=require('assert/strict');
const script=fs.readFileSync(process.argv[2],'utf8');
const ctx=vm.createContext({window:{},document:{},console:{warn(){},log(){}},atob,btoa,TextDecoder,Uint8Array,URL,Blob,setTimeout(){},Number,Object,Array});
new vm.Script(script).runInContext(ctx,{timeout:1000});
const utf8='\uFEFFcafé \u{1f680}\n';
assert.equal(ctx.spectralUtf8(ctx.spectralBase64Bytes(Buffer.from(utf8).toString('base64'))),utf8);
assert.throws(()=>ctx.spectralBase64Bytes('YQ=Z'));
assert.throws(()=>ctx.spectralBase64Bytes('YR==')); // noncanonical padding bits
assert.equal(ctx.spectralInlineMediaURL('data:image/png;base64,YQ==','image'),true);
assert.equal(ctx.spectralInlineMediaURL('data:image/svg+xml;base64,YQ==','image'),false);
assert.equal(ctx.spectralInlineMediaURL('javascript:alert(1)','image'),false);
assert.equal(ctx.spectralLocalAssetURL('./spectral_asset_b74a6812_8.bin'),true);
assert.equal(ctx.spectralLocalAssetURL('https://example.org/spectral_asset_b74a6812_8.bin'),false);
const calls=[];
const html=ctx.showTextHtml,tsv=ctx.popupTsv,view=ctx.spectralReadOnlyPreview;
ctx.selectSpan=x=>calls.push(['select',x]);
ctx.showTextHtml=(x,id)=>calls.push(['html',x,id]);
ctx.showTextTsv=(x,id)=>calls.push(['tsv',x,id]);
const btn={id:'note',getAttribute:k=>({'data-message':'YQ==','data-spectral-format':'html','data-spectral-select':'spectral_cls_61'})[k]??null};
assert.equal(ctx.spectralNote(btn),false);
assert.deepEqual(calls,[['select','spectral_cls_61'],['html','YQ==','note']]);
ctx.showTextHtml=html;ctx.popupTsv=tsv;
// Fake inert parser's tree; actual viewer must create only fresh safe
// DOM nodes and never evaluate/insert the supplied original node.
class Node {
 constructor(tag,text='',attrs={},children=[]){
  this.tagName=tag.toUpperCase();this.nodeType=tag==='#text'?3:1;this._text=text;this.attrs={...attrs};this.childNodes=children;this.style={getPropertyValue:()=>'',setProperty(){}};
 }
 getAttribute(name){return this.attrs[name]??null;}
 setAttribute(name,val){this.attrs[name]=val;}
 appendChild(n){this.childNodes.push(n);return n;}
 get textContent(){return this._text+this.childNodes.map(n=>n.textContent).join('');}
 set textContent(v){this._text=v;this.childNodes=[];}
 set innerHTML(_){throw Error('live innerHTML must not be used');}
 set id(v){this.attrs.id=v;} get id(){return this.attrs.id;}
}
const txt=x=>new Node('#text',x);
const src=new Node('div','',{id:'editor'},[
 new Node('pre','',{},[txt('exact <source> &lt;')]),
 new Node('script','ATTACK_SCRIPT'),
 new Node('iframe','ATTACK_FRAME',{src:'https://evil.test'}),
 new Node('a','',{href:'javascript:evil()',onclick:'evil()'},[txt('literal link')]),
 new Node('img','',{src:'https://evil.test/a.png',onerror:'evil()'}),
 new Node('img','',{src:'data:image/png;base64,YQ==',onerror:'evil()'}),
 new Node('button','',{onclick:'evil()','data-spectral-label':'note 1'}),
 new Node('span','',{id:'target',onclick:'evil()','data-spectral-target-id':'target'},[txt('target text')])
]);
const body=new Node('body');
let parsed=0,selected=null;
const fakeDoc={
 body,createTextNode:txt,
 createElement(tag){
  if(tag==='template')return {set innerHTML(value){parsed++;assert.match(value,/script/);},content:{querySelector:()=>src,querySelectorAll:()=>[]}};
  return new Node(tag);
 }
};
const fakeWin={document:fakeDoc,opener:null,focus(){},eval(){throw Error('embedded eval forbidden');}};
ctx.spectralPreviewWindow=()=>fakeWin;
ctx.spectralSelectDocument=(doc,win,id)=>{assert.equal(doc,fakeDoc);assert.equal(win,fakeWin);selected=id;};
let downloaded;
ctx.spectralOriginalDownload=(doc,bytes,name)=>{downloaded=[Buffer.from(bytes).toString('utf8'),name];};
const original='<div id="editor"><script>ATTACK</script></div>';
view(original,new Uint8Array(Buffer.from(original)), 'target');
assert.equal(parsed,1);
assert.deepEqual(downloaded,[original,'spectral-original.html']);
assert.equal(selected,'target');
const flat=[];const walk=n=>{flat.push(n);n.childNodes.forEach(walk)};walk(body);
assert(!flat.some(n=>['SCRIPT','IFRAME','A','BUTTON'].includes(n.tagName)));
assert(!flat.some(n=>Object.hasOwn(n.attrs,'onclick')||Object.hasOwn(n.attrs,'onerror')));
assert(!body.textContent.includes('ATTACK_SCRIPT')&&!body.textContent.includes('ATTACK_FRAME'));
assert(body.textContent.includes('exact <source> &lt;')&&body.textContent.includes('literal link')&&body.textContent.includes('target text'));
assert(flat.some(n=>n.tagName==='IMG'&&n.src==='data:image/png;base64,YQ=='));
assert(!flat.some(n=>n.src==='https://evil.test/a.png'));
assert(body.textContent.includes('external or unsupported media omitted'));
ctx.popupTsv('<script>literal</script>\tx\n', 'tsv', new Uint8Array(Buffer.from('original')));
assert(body.textContent.includes('<script>literal</script>'));
// Actual web semantic reviewer must see the portable code projection
// and typed notes/media from the legacy Tcl export, not just DOM text.
const {inspectEditorHtml}=require('../SpectralHtmlEditor/Spectralweb_vscode/lib/semanticRichDiff');
const inspected=inspectEditorHtml(fs.readFileSync(process.argv[3],'utf8'),{sourceText:"left\nright &lt;  "});
assert(inspected.projectionVerified);
assert.equal(inspected.inventory.filter(x=>x.kind==='note').length,3);
assert.equal(inspected.inventory.filter(x=>['attachment','img'].includes(x.kind)).length,4);
console.log('actual inert media and preview JS contract passed');
