'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8').replace(/\r\n/g,'\n');
const stand=fs.readFileSync(path.join(__dirname,'../../spectralMultiCursor.html'),'utf8').replace(/\r\n/g,'\n');
const cut=(s,a,b)=>{a=s.indexOf(a);b=s.indexOf(b,a);assert.ok(a>=0&&b>a);return s.slice(a,b);};
const normalization=s=>cut(s,'// BEGIN SHARED GUARDED NORMALIZATION','// END SHARED GUARDED NORMALIZATION').replace(s===web?/^    /gm:/^$/gm,'').trim();
const decoded=s=>s.replace(/&(?:nbsp|lt|gt|amp|quot);/g,v=>({'&nbsp;':'\u00a0','&lt;':'<','&gt;':'>','&amp;':'&','&quot;':'"'})[v]);
const encoded=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\u00a0/g,'&nbsp;');
const voids=new Set(['br','img','input','embed','source','hr','meta','link']);
function dom(){
    const d={};
    function make(type,tag,value='',attrs={}){
        const node={nodeType:type,tagName:tag?.toUpperCase(),nodeValue:type===3?value:null,attrs:{...attrs},ownerDocument:d,parentNode:null,childNodes:[],
            get firstChild(){return this.childNodes[0]??null;},
            get outerHTML(){if(type===3)return encoded(this.nodeValue);if(type===11)return this.innerHTML;
                const attr=Object.entries(this.attrs).map(([k,v])=>' '+k+'="'+encoded(v).replace(/"/g,'&quot;')+'"').join('');
                return '<'+tag+attr+'>'+(!voids.has(tag)?this.innerHTML+'</'+tag+'>':'');},
            get innerHTML(){return this.childNodes.map(c=>c.outerHTML).join('');},
            set innerHTML(html){for(const c of this.childNodes)c.parentNode=null;this.childNodes=[];for(const c of parse(html).childNodes.slice())this.appendChild(c);},
            get textContent(){return type===3?this.nodeValue:this.childNodes.map(c=>c.textContent).join('');},
            getAttributeNames(){return Object.keys(this.attrs);},
            matches(selector){return selector.split(',').map(x=>x.trim()).some(x=>{
                if(x[0]==='.')return String(this.attrs.class??'').split(/\s+/).includes(x.slice(1));
                const m=x.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
                if(m)return Object.hasOwn(this.attrs,m[1])&&(m[2]===undefined||this.attrs[m[1]]===m[2]);
                return x===tag;
            });},
            querySelectorAll(sel){return this.childNodes.flatMap(c=>[...(c.nodeType===1&&c.matches(sel)?[c]:[]),...c.querySelectorAll(sel)]);},
            cloneNode(deep){const n=make(type,tag,value,this.attrs);if(type===3)n.nodeValue=this.nodeValue;if(deep)for(const c of this.childNodes)n.appendChild(c.cloneNode(true));return n;},
            contains(x){for(let n=x;n;n=n.parentNode)if(n===this)return true;return false;},
            appendChild(n){if(n.nodeType===11){for(const c of n.childNodes.slice())this.appendChild(c);return n;}if(n.parentNode)n.parentNode.removeChild(n);n.parentNode=this;this.childNodes.push(n);return n;},
            removeChild(n){const i=this.childNodes.indexOf(n);assert.ok(i>=0,'not child');this.childNodes.splice(i,1);n.parentNode=null;return n;},
            remove(){this.parentNode?.removeChild(this);},
            replaceWith(n){this.parentNode.replaceChild(n,this);},
            replaceChild(n,old){const i=this.childNodes.indexOf(old);assert.ok(i>=0,'not child');
                const list=n.nodeType===11?n.childNodes.slice():[n];for(const x of list)if(x.parentNode)x.parentNode.removeChild(x);
                this.childNodes.splice(i,1,...list);old.parentNode=null;for(const x of list)x.parentNode=this;return old;}
        };return node;
    }
    function parse(html){
        const root=make(11),stack=[root],tokens=String(html).match(/<\/?[A-Za-z][^>]*>|[^<]+|</g)??[];
        for(const token of tokens){
            const m=token.match(/^<(\/?)([A-Za-z][A-Za-z0-9-]*)([^>]*)>$/);
            if(!m){stack.at(-1).appendChild(make(3,undefined,decoded(token)));continue;}
            const tag=m[2].toLowerCase();
            if(m[1]){assert.equal(stack.at(-1).tagName,tag.toUpperCase());stack.pop();continue;}
            const attrs={};for(const a of m[3].matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g))attrs[a[1]]=decoded(a[2]);
            const n=make(1,tag,'',attrs);stack.at(-1).appendChild(n);if(!voids.has(tag))stack.push(n);
        }
        assert.equal(stack.length,1,'fixture markup balanced');return root;
    }
    d.createElement=tag=>{
        if(tag==='template'){const t={content:make(11),get innerHTML(){return this.content.innerHTML;},set innerHTML(v){this.content=parse(v);}};return t;}
        return make(1,tag);
    };
    d.createDocumentFragment=()=>make(11);d.createTextNode=s=>make(3,undefined,s);
    return d;
}
function fixture(code,markup){
    const document=dom(),editor=document.createElement('div');editor.innerHTML=markup;editor.isConnected=true;editor.isContentEditable=true;
    document.getElementById=()=>editor;
    const messages=[],copy=[],events=[];let snapshotHook=()=>{},clipboardFailure=false;
    const c=vm.createContext({Node:{TEXT_NODE:3,ELEMENT_NODE:1},document,editor,savedEditorRange:{},setStatus:m=>messages.push(m),
        scheduleSend:()=>events.push('send'),saveSnapshot:()=>{events.push('snapshot');snapshotHook();},save:()=>{events.push('snapshot');snapshotHook();},
        navigator:{clipboard:{writeText:async t=>{copy.push(t);if(clipboardFailure)throw Error('fixture clipboard denied');}}},
        copyTextToClipboardRobust:async t=>{copy.push(t);if(clipboardFailure)throw Error('fixture clipboard denied');}});
    vm.runInContext(cut(code,'// BEGIN SHARED SOURCE CLIPBOARD','// END SHARED SOURCE CLIPBOARD'),c);
    vm.runInContext(cut(code,'function protectSvgBlocksForStringProcessing(html)',code===web?'    function showMultiRegexHighlightPopup':'function copyEditorToClipboard'),c);
    vm.runInContext(cut(code,'// BEGIN SHARED GUARDED NORMALIZATION','function normalizeEditorDom('),c);
    return {editor,c,copy,events,messages,run:s=>vm.runInContext(s,c),setSnapshotHook:f=>snapshotHook=f,setClipboardFailure:v=>clipboardFailure=v};
}
module.exports=test=>{
    test('guarded normalization proof/commit code is shared identically by VS Code and standalone',()=>assert.equal(normalization(web),normalization(stand)));
    test('actual normalize handlers refuse before-fix tab-to-NBSP, leading spaces, blank runs and protected fragment change without snapshot/live write',()=>{
        for(const code of [web,stand]){
            for(const raw of ['\tcode  <br>\t\tmore;','  code\nmore','x\n\n  y','x<button class="note-button" data-message="bm90ZQ=="> N</button>y','x<a href="#id">a\nb</a>y']){
                const f=fixture(code,raw),original=f.editor.innerHTML,children=f.editor.childNodes.slice();
                assert.equal(f.run('sanitizeHtml()'),'refused',f.messages.at(-1));
                assert.equal(f.editor.innerHTML,original);assert.deepEqual(f.editor.childNodes,children);assert.deepEqual(f.events,[]);
                assert.match(f.messages.at(-1),/source|protected|verified local normalization/);
            }
        }
    });
    test('guarded newline-only normalization commits local BR replacements with source and original rich node identities preserved',()=>{
        for(const code of [web,stand]){
            const raw='alpha\nbeta<br><svg width="10"><text>diagram</text></svg><button class="note-button" data-message="bm90ZQ==">N</button><audio src="data:audio/wav;base64,AA==">fallback</audio><img src="data:image/png;base64,AA==">end';
            const f=fixture(code,raw),svg=f.editor.querySelectorAll('svg')[0],note=f.editor.querySelectorAll('button')[0],audio=f.editor.querySelectorAll('audio')[0],image=f.editor.querySelectorAll('img')[0];
            const prior=f.run('normalizationEvidence(editor)');
            assert.equal(f.run('sanitizeHtml()'),'normalized',f.messages.at(-1));assert.equal(f.editor.innerHTML,raw.replace('alpha\nbeta','alpha<br>beta'));
            assert.equal(f.editor.querySelectorAll('svg')[0],svg);assert.equal(f.editor.querySelectorAll('button')[0],note);assert.equal(f.editor.querySelectorAll('audio')[0],audio);assert.equal(f.editor.querySelectorAll('img')[0],image);
            assert.deepEqual(JSON.parse(JSON.stringify(f.run('normalizationEvidence(editor)'))),JSON.parse(JSON.stringify(prior)));
            assert.deepEqual(f.events,code===web?['snapshot','send']:['snapshot']);
            assert.equal(f.run('sanitizeHtml()'),'unchanged');assert.deepEqual(f.events,code===web?['snapshot','send']:['snapshot']);
        }
    });
    test('guarded normalization refuses arbitrary structural or metadata-bearing line-break change and stale snapshot',()=>{
        for(const code of [web,stand]){
            let f=fixture(code,'<span data-owner="user">a\nb</span>');
            assert.equal(f.run('sanitizeHtml()'),'refused');assert.deepEqual(f.events,[]);
            assert.match(f.messages.at(-1),/verified local normalization/);
            f=fixture(code,'a\nb');f.setSnapshotHook(()=>{f.editor.innerHTML='changed by editor';});
            assert.equal(f.run('sanitizeHtml()'),'refused');assert.equal(f.editor.innerHTML,'changed by editor');assert.deepEqual(f.events,['snapshot']);
            assert.match(f.messages.at(-1),/changed during snapshot/);
            f=fixture(code,'a\nb');f.editor.isContentEditable=false;assert.equal(f.run('sanitizeHtml()'),'refused');assert.deepEqual(f.events,[]);
        }
    });
    test('partial live mutation failure rolls back exact original node objects and does not send success',()=>{
        for(const code of [web,stand]){
            const f=fixture(code,'a\nb<span>c\nd</span>'),old=f.editor.childNodes[0],span=f.editor.childNodes[1],nested=span.firstChild,original=f.editor.innerHTML;
            const fail=span.replaceChild;span.replaceChild=function(n,o){if(o===nested)throw Error('fixture mutation failure');return fail.call(this,n,o);};
            assert.equal(f.run('sanitizeHtml()'),'rolled-back',f.messages.at(-1));
            assert.equal(f.editor.innerHTML,original);assert.equal(f.editor.firstChild,old);assert.equal(span.firstChild,nested);assert.deepEqual(f.events,['snapshot']);
            assert.match(f.messages.at(-1),/original nodes restored/);
        }
    });
    test('post-normalization proof failure and injected foreign rollback uncertainty are not a successful source update',()=>{
        for(const code of [web,stand]){
            let f=fixture(code,'a\nb'),old=f.editor.firstChild,restore=f.editor.replaceChild;
            f.editor.replaceChild=function(n,o){const result=restore.call(this,n,o);if(o===old)this.firstChild.nodeValue='different';return result;};
            assert.equal(f.run('sanitizeHtml()'),'rolled-back');assert.equal(f.editor.firstChild,old);assert.equal(f.editor.innerHTML,'a\nb');assert.deepEqual(f.events,['snapshot']);
            f=fixture(code,'a\nb');old=f.editor.firstChild;restore=f.editor.replaceChild;
            f.editor.replaceChild=function(n,o){const result=restore.call(this,n,o);if(o===old)this.removeChild(this.firstChild);return result;};
            assert.equal(f.run('sanitizeHtml()'),'uncertain');assert.match(f.messages.at(-1),/not verified/);assert.deepEqual(f.events,['snapshot']);
        }
    });
    test('obsolete literal Email HTML action is removed; ordinary rich Copy owns presentation',()=>{
        const extension=fs.readFileSync(path.join(__dirname,'../extension.js'),'utf8');
        assert.doesNotMatch(extension,/id="copy-email-html"/);
        for(const code of [web,stand]){
            assert.doesNotMatch(code,/copyEmailPresentationHtml|Email HTML<\/button>/);
            assert.match(code,/prepareSourceClipboardCopy\(range,(?:editor|root),\{presentation:true\}\)/);
            const f=fixture(code,'\tcode<br>\tmore'),before=f.editor.innerHTML;
            assert.equal(f.run('sanitizeHtml()'),'refused');assert.equal(f.editor.innerHTML,before);assert.deepEqual(f.events,[]);
            assert.match(f.messages.at(-1),/Use Ctrl\+C/);
        }
    });
};
