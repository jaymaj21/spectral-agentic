'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8').replace(/\r\n/g,'\n');
const stand=fs.readFileSync(path.join(__dirname,'../../spectralMultiCursor.html'),'utf8').replace(/\r\n/g,'\n');
const cut=(s,a,b)=>{a=s.indexOf(a);b=s.indexOf(b,a);assert.ok(a>=0&&b>a);return s.slice(a,b);};
function block(s){return cut(s,'// BEGIN SHARED PROTECTED SPAN NORMALIZATION','// END SHARED PROTECTED SPAN NORMALIZATION').replace(s===web?/^    /gm:/^$/gm,'').trim();}
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function fixture(code){
    const normalizeCalls=[],statuses=[],sends=[];
    function create(type,tag,value='',attrs={}){
        const node={nodeType:type,tagName:tag?.toUpperCase(),nodeValue:type===3?value:null,parentNode:null,childNodes:[],attrs:{...attrs},
            get attributes(){return Object.entries(this.attrs).map(([name,value])=>({name,value}));},
            get id(){return this.attrs.id??'';},get className(){return this.attrs.class??'';},
            getAttributeNames(){return Object.keys(this.attrs);},hasAttribute(n){return Object.hasOwn(this.attrs,n);},getAttribute(n){return this.attrs[n]??null;},
            get firstChild(){return this.childNodes[0]??null;},get nextSibling(){return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this)+1]??null;},
            get textContent(){return type===3?this.nodeValue:this.childNodes.map(n=>n.textContent).join('');},
            get innerHTML(){return this.childNodes.map(n=>n.outerHTML).join('');},
            get outerHTML(){if(type===3)return esc(this.nodeValue);if(type===11)return this.innerHTML;
                const attr=Object.entries(this.attrs).map(([k,v])=>' '+k+'="'+esc(v).replace(/"/g,'&quot;')+'"').join('');
                return '<'+tag+attr+'>'+(['br','img','input'].includes(tag)?'':this.innerHTML+'</'+tag+'>');},
            matches(sel){return sel.split(',').map(x=>x.trim()).some(x=>{
                if(x.startsWith('.'))return this.className.split(/\s+/).includes(x.slice(1));
                const m=x.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);if(m)return this.hasAttribute(m[1])&&(m[2]===undefined||this.attrs[m[1]]===m[2]);
                return x===tag;
            });},
            closest(sel){for(let n=this;n;n=n.parentNode)if(n.nodeType===1&&n.matches(sel))return n;return null;},
            querySelectorAll(sel){return this.childNodes.flatMap(c=>[...(c.nodeType===1&&c.matches(sel)?[c]:[]),...c.querySelectorAll(sel)]);},querySelector(sel){return this.querySelectorAll(sel)[0]??null;},
            contains(n){for(let p=n;p;p=p.parentNode)if(p===this)return true;return false;},
            appendChild(n){if(n.parentNode)n.parentNode.removeChild(n);this.childNodes.push(n);n.parentNode=this;return n;},
            removeChild(n){const i=this.childNodes.indexOf(n);assert.ok(i>=0);this.childNodes.splice(i,1);n.parentNode=null;return n;},
            remove(){this.parentNode?.removeChild(this);},
            replaceWith(...children){const p=this.parentNode,i=p.childNodes.indexOf(this);for(const c of children)if(c.parentNode)c.parentNode.removeChild(c);p.childNodes.splice(i,1,...children);this.parentNode=null;for(const c of children)c.parentNode=p;},
            cloneNode(deep){const n=create(type,tag,this.nodeValue,this.attrs);if(deep)for(const c of this.childNodes)n.appendChild(c.cloneNode(true));return n;},
            normalize(){
                normalizeCalls.push(this);
                for(let i=0;i<this.childNodes.length;){
                    const c=this.childNodes[i];
                    if(c.nodeType===3){
                        if(!c.nodeValue){this.removeChild(c);continue;}
                        while(c.nextSibling?.nodeType===3){const n=c.nextSibling;c.nodeValue+=n.nodeValue;this.removeChild(n);}
                    }else c.normalize();
                    i++;
                }
            }
        };return node;
    }
    const t=s=>create(3,undefined,s),e=(tag,children=[],attrs={})=>{const n=create(1,tag,'',attrs);for(const c of children)n.appendChild(c);return n;},
        f=children=>{const n=create(11);for(const c of children)n.appendChild(c);return n;};
    const root=e('div',[],{id:'editor',contenteditable:'true','data-source-file':'fixture.js'});
    const context=vm.createContext({Node:{ELEMENT_NODE:1,TEXT_NODE:3,DOCUMENT_FRAGMENT_NODE:11},editor:root,root,document:{getElementById:()=>root},
        setStatus:m=>statuses.push(m),scheduleSend:()=>sends.push('send'),getComputedStyle:n=>({display:n.tagName==='SPAN'?((n.attrs.style?.match(/(?:^|;)\s*display\s*:\s*([^;]+)/)?.[1]?.trim()??'inline')):'block'})});
    vm.runInContext(cut(code,'// BEGIN SHARED SOURCE CLIPBOARD','// END SHARED SOURCE CLIPBOARD'),context);
    vm.runInContext(cut(code,'// BEGIN SHARED GUARDED NORMALIZATION','// END SHARED GUARDED NORMALIZATION'),context);
    vm.runInContext(block(code),context);
    const run=(target=root,quiet=true)=>{context.target=target;context.quiet=quiet;return JSON.parse(JSON.stringify(vm.runInContext('normalizeEditorDom(target,{quiet})',context)));};
    const evidence=(target=root)=>{context.target=target;return JSON.parse(JSON.stringify(vm.runInContext('normalizationEvidence(target)',context)));};
    return {root,t,e,f,run,evidence,normalizeCalls,statuses,sends};
}
const coords=[web,stand];
module.exports=test=>{
    test('protected span normalization helper and mutation rules are equivalent across active editors',()=>{
        // Only web publishes its already-established explicit nonquiet change.
        const a=block(web).replace(/\n        if\(stats\.removedEmptySpans\|\|stats\.unwrappedPlainSpans\|\|stats\.mergedSpans\)scheduleSend\(\);/,'');
        const b=block(stand).replace("root = document.getElementById('editor')","root = editor");
        assert.equal(a,b);
    });
    test('actual quiet normalizeEditorDom preserves two adjacent class-only attachment identities, metadata and all descendants',()=>{
        for(const code of coords){
            const x=fixture(code),a=x.e('span',[x.e('span',[x.t('A')]),x.e('span')],{class:'spectral-attachment'}),b=x.e('span',[x.t('B')],{class:'spectral-attachment'});
            x.root.appendChild(a);x.root.appendChild(b);
            const before=x.evidence(),aHtml=a.outerHTML,bHtml=b.outerHTML,kids=a.childNodes.slice(),aText=a.firstChild.firstChild;
            assert.deepEqual(x.run(),{removedEmptySpans:0,unwrappedPlainSpans:0,mergedSpans:0});
            assert.equal(x.root.childNodes[0],a);assert.equal(x.root.childNodes[1],b);assert.equal(a.outerHTML,aHtml);assert.equal(b.outerHTML,bHtml);
            assert.deepEqual(a.childNodes,kids);assert.equal(a.firstChild.firstChild,aText);assert.deepEqual(x.evidence(),before);assert.deepEqual(x.normalizeCalls,[]);
            assert.deepEqual(x.statuses,[]);assert.deepEqual(x.sends,[]);
        }
    });
    test('normalization never enters protected rich media, anchors, metadata, editable islands, transient cursors or wrappers containing them',()=>{
        for(const code of coords){
            const x=fixture(code),opaque=[
                x.e('svg',[x.e('text',[x.t('diagram')]),x.e('span',[x.t('art')])]),
                x.e('button',[x.e('span',[x.t('N')])],{class:'note-button','data-message':'QQ=='}),
                x.e('span',[x.e('img',[],{src:'data:image/png;base64,AA=='})]),
                x.e('span',[x.e('audio',[x.t('fallback')],{src:'data:audio/wav;base64,AA=='})]),
                x.e('a',[x.e('span',[x.t('jump')])],{href:'#id'}),
                x.e('span',[x.e('span',[x.t('meta')])],{'data-owner':'human'}),
                x.e('span',[x.e('span',[x.t('identity')])],{id:'keep'}),
                x.e('span',[x.e('span',[x.t('semantic')])],{role:'note'}),
                x.e('span',[x.e('span',[x.t('readonly')])],{contenteditable:'false'}),
                x.e('span',[x.e('span',[x.t('editable')])],{contenteditable:'true'}),
                x.e('span',[x.e('span',[x.t('cursor')])],{class:'cursor'}),
                x.e('table',[x.e('tr',[x.e('td',[x.e('span',[x.t('cell')])])])]),
                x.e('custom-explanation',[x.e('span',[x.t('custom')])]),
                x.e('span',[x.e('span',[x.t('unknown Spectral carrier')])],{class:'spectral-custom-explanation'})
            ];
            const safe=x.e('div',[x.e('span'),x.e('span',[x.t('source')])]);x.root.appendChild(x.t('left'));x.root.appendChild(x.t(' right '));
            for(const n of opaque)x.root.appendChild(n);x.root.appendChild(safe);
            const before=x.evidence(),snapshots=opaque.map(n=>[n,n.outerHTML,n.firstChild]);
            assert.deepEqual(x.run(),{removedEmptySpans:1,unwrappedPlainSpans:1,mergedSpans:0});
            for(const [n,raw,kid] of snapshots){assert.equal(n.outerHTML,raw);assert.equal(n.firstChild,kid);assert.ok(x.root.contains(n));assert.ok(x.normalizeCalls.every(c=>!n.contains(c)&&!c.contains(n)));}
            assert.equal(x.root.childNodes[0].nodeValue,'left');assert.equal(x.root.childNodes[1].nodeValue,' right ');
            assert.deepEqual(x.evidence(),before);assert.ok(x.normalizeCalls.includes(safe));assert.deepEqual(x.sends,[]);
        }
    });
    test('ordinary pure source spans still unwrap/remove/merge safely with native normalization and explicit status',()=>{
        for(const code of coords){
            const x=fixture(code),a=x.e('span',[x.t('a')],{class:'highlight',style:'color:red'}),b=x.e('span',[x.t('b')],{class:'highlight',style:'color:red'});
            for(const n of [x.e('span'),x.e('span',[x.t(' '),x.t('code')]),a,b,x.e('span',[x.t('C')],{style:'display:block'}),x.e('span',[x.t('D')],{style:'display:block'})])x.root.appendChild(n);
            const before=x.evidence(),stats=x.run(x.root,false);
            assert.deepEqual(stats,{removedEmptySpans:1,unwrappedPlainSpans:1,mergedSpans:1});
            assert.equal(a.textContent,'ab');assert.equal(b.parentNode,null);assert.ok(x.root.contains(a));assert.ok(x.root.innerHTML.includes('display:block'));
            assert.deepEqual(x.evidence(),before);assert.ok(x.normalizeCalls.includes(x.root));assert.match(x.statuses.at(-1),/merged 1/);
            assert.deepEqual(x.sends,code===web?['send']:[]);
            x.run(x.root,false);assert.deepEqual(x.sends,code===web?['send']:[]);
        }
    });
    test('explicit opaque root and mixed document fragment cannot normalize protected content but clean ordinary siblings',()=>{
        for(const code of coords){
            const x=fixture(code),a=x.e('span',[x.e('span',[x.t('atom')])],{class:'spectral-attachment'}),plain=x.e('div',[x.e('span',[x.t('code')])]),fragment=x.f([a,plain]),before=x.evidence(fragment);
            assert.deepEqual(x.run(a),{removedEmptySpans:0,unwrappedPlainSpans:0,mergedSpans:0});assert.deepEqual(x.normalizeCalls,[]);
            assert.deepEqual(x.run(fragment),{removedEmptySpans:0,unwrappedPlainSpans:1,mergedSpans:0});
            assert.deepEqual(x.evidence(fragment),before);assert.ok(!x.normalizeCalls.includes(a)&&!x.normalizeCalls.includes(fragment)&&x.normalizeCalls.includes(plain));
        }
    });
};
