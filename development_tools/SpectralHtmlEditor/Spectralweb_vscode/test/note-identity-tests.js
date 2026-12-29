'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {reviewRich}=require('../lib/semanticRichReview');
const {createHash}=require('node:crypto');
const web=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8');
const standalone=fs.readFileSync(path.join(__dirname,'../../spectralMultiCursor.html'),'utf8');
const prefix='spectral-note-',id=n=>prefix+n.toString(16).padStart(2,'0').repeat(16);
const hash=s=>createHash('sha256').update(s).digest('hex');
function node(id=''){return {id,attrs:{},setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k];},removeAttribute(k){if(k==='id')this.id='';else delete this.attrs[k];},addEventListener(){}};}
function root(notes,others=[]){return {notes,others,querySelectorAll(sel){return sel==='[id]'?[...notes,...others].filter(n=>n.id):notes;},appendChild(n){notes.push(n);}};}
function context(source,values=[1,2,3,4,5]){
    const n=root([]),c=vm.createContext({editor:n,crypto:{getRandomValues(b){if(!values.length)throw Error('no random');b.fill(values.shift());}},document:{createElement:()=>node(),getElementById:()=>n},
        noteButtonClickHandler(){},scheduleSend(){c.sends=(c.sends||0)+1;},getInsertionRange(){return c.range;},insertNodeAtRange(n,r){assert.equal(r.collapsed,true);c.inserted=n;},
        savedEditorRange:null,setStatus(){},window:{getSelection:()=>({removeAllRanges(){},addRange(){}})}});
    const start=source.indexOf('function spectralNoteNodes(');
    const end=source.indexOf(source===web?'function makeMessageButton(':'function createMessageButton(',start);
    assert.ok(start>=0&&end>start);vm.runInContext(source.slice(start,end),c);
    if(source===web){
        const e=source.indexOf('    function getNoteButtonFromTarget(',end);
        vm.runInContext(source.slice(end,e),c);
    }else{
        const e=source.indexOf('function saveEditorRange()',end);
        vm.runInContext(source.slice(end,e),c);
    }
    return c;
}
module.exports=function(test){
    test('new webview notes receive unique cryptographic IDs and keep supplied legacy IDs',()=>{
        const c=context(web,[1,1,2,3]);c.editor.others.push(node(id(1)));
        const a=vm.runInContext('makeMessageButton("", "b25l")',c);
        assert.equal(a.id,id(2));c.editor.notes.push(a);
        const b=vm.runInContext('makeMessageButton("", "dHdv")',c);
        assert.equal(b.id,id(3));assert.equal(a.getAttribute('data-message'),'b25l');
        const legacy=node('user-selected-id');c.legacy=legacy;
        assert.equal(vm.runInContext('giveNewSpectralNoteId(legacy,editor)',c),'user-selected-id');
    });
    test('native new-note creation at a selected code range collapses without deletion',()=>{
        const c=context(web,[5]);c.range={collapsed:false,collapse(end){assert.equal(end,false);this.collapsed=true;},deleteContents(){throw Error('source selection must not be deleted');}};
        vm.runInContext('createMessageButton("", "bm90ZQ==")',c);
        assert.equal(c.inserted.id,id(5));assert.equal(c.sends,1);
    });
    test('standalone authoring shares the identical ID policy and preserves selection text',()=>{
        const c=context(standalone,[7]);c.editor.contains=()=>true;
        c.savedEditorRange={commonAncestorContainer:{},collapse(end){assert.equal(end,false);this.collapsed=true;},insertNode(n){assert.equal(this.collapsed,true);c.inserted=n;},deleteContents(){throw Error('selection deletion');}};
        vm.runInContext('createMessageButton("", "bm90ZQ==")',c);
        assert.equal(c.inserted.id,id(7));assert.equal(c.inserted.getAttribute('data-message'),'bm90ZQ==');
        const start=source=>{const text=source.slice(source.indexOf('function spectralNoteNodes('),source.indexOf(source===web?'function makeMessageButton(':'function createMessageButton('));return (source===web?text.replace(/^    /gm,''):text).trim();};
        assert.equal(start(web),start(standalone));
    });
    test('copied generated and anonymous notes get fresh identities without relabeling preexisting notes',()=>{
        for(const source of [web,standalone]){
            const c=context(source,[1,2,3,4]);const old=node(id(1)),legacy=node('custom'),copy=node(id(1)),anon=node();
            c.editor.notes.push(old,legacy);c.fragment=root([copy,anon],[]);
            vm.runInContext('refreshInsertedSpectralNotes(fragment,editor)',c);
            assert.equal(old.id,id(1));assert.equal(legacy.id,'custom');assert.equal(copy.id,id(2));assert.equal(anon.id,id(3));
            c.editor.notes.push(copy,anon);const duplicate=node(id(1));c.previous=new Set(c.editor.notes);c.editor.notes.unshift(duplicate);
            vm.runInContext('refreshInsertedSpectralNotes(editor,editor,previous)',c);
            assert.equal(duplicate.id,id(4));assert.equal(old.id,id(1));assert.equal(copy.id,id(2));
        }
    });
    test('randomness failure leaves note payload usable, copied generated ID removed instead of duplicated',()=>{
        const c=context(web,[]),note=node(id(1));note.setAttribute('data-message','eA==');c.fragment=root([note]);
        const fresh=vm.runInContext('makeMessageButton("", "eA==")',c);assert.equal(fresh.id,'');assert.equal(fresh.getAttribute('data-message'),'eA==');
        vm.runInContext('refreshInsertedSpectralNotes(fragment,editor)',c);assert.equal(note.id,'');assert.equal(note.getAttribute('data-message'),'eA==');
    });
    test('editor-generated note ID persists in native semantic diff and independent payload choices',()=>{
        const c=context(web,[8]),n=vm.runInContext('makeMessageButton("", "b2xk")',c),src='x;';
        const layer=payload=>'<html><body><div id="editor" data-source-file="x.js">\n'+src+'<button class="note-button" id="'+n.id+'" data-message="'+Buffer.from(payload).toString('base64')+'">N</button>\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:src})+'</script></body></html>';
        const B=layer('old'),L=layer('left'),R=layer('right'),o={baseSource:src,leftSource:src,rightSource:src,baseSourceHash:hash(src),leftSourceHash:hash(src),rightSourceHash:hash(src)};
        const p=reviewRich(B,L,R,o);assert.equal(p.status,'needs-rich-choices',JSON.stringify(p));assert.equal(p.groups[0].recordId,n.id);
        const m=p.choicesTemplate;m.choices[0].choose='left';const q=reviewRich(B,L,R,o,m);
        assert.equal(q.status,'verified-rich-choice-preview');assert.equal(q.companionHtml,L);
        assert.equal(inspectEditorHtml(q.companionHtml,{sourceText:src,sourceByteHash:hash(src)}).projectionVerified,true);
    });
};
