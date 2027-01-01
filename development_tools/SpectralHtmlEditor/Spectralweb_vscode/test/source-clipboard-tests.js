'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8').replace(/\r\n/g,'\n');
const standalone=fs.readFileSync(path.join(__dirname,'../../spectralMultiCursor.html'),'utf8').replace(/\r\n/g,'\n');
const esc=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const text=value=>({nodeType:3,textContent:value,parentNode:null,get nodeValue(){return this.textContent;},get outerHTML(){return esc(this.textContent);}});
function element(tag='',children=[],classes=[],attrs={}){
    const n={nodeType:tag?1:11,tagName:tag.toUpperCase(),childNodes:children,parentNode:null,attrs:{...attrs},
        get dataset(){return {message:this.attrs['data-message']};},
        setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k]??null;},removeAttribute(k){delete this.attrs[k];},
        matches(selector){return selector.split(',').map(x=>x.trim()).some(x=>x.startsWith('.')?classes.includes(x.slice(1)):x==='a[onclick]'?tag==='a'&&Object.hasOwn(this.attrs,'onclick'):x===tag);},
        querySelectorAll(selector){return children.flatMap(c=>c.nodeType===1?[...(c.matches(selector)?[c]:[]),...c.querySelectorAll(selector)]:[]);},
        remove(){const p=this.parentNode;if(p)p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentNode=null;},
        replaceChild(next,old){const at=this.childNodes.indexOf(old);assert.ok(at>=0);this.childNodes[at]=next;next.parentNode=this;old.parentNode=null;return old;},
        contains(x){for(let v=x;v;v=v.parentNode)if(v===this)return true;return false;},
        appendChild(child){if(child.nodeType===11){const moved=child.childNodes.splice(0);for(const c of moved)this.appendChild(c);}else{children.push(child);child.parentNode=this;}return child;},
        get textContent(){return children.map(c=>c.textContent).join('');},
        get innerHTML(){return children.map(c=>c.outerHTML).join('');},
        get outerHTML(){if(!tag)return this.innerHTML;const props={...(classes.length?{class:classes.join(' ')}:{}),...this.attrs};const opening='<'+tag+Object.entries(props).map(([k,v])=>' '+k+'="'+esc(v).replace(/"/g,'&quot;')+'"').join('')+'>';return ['br','img','embed'].includes(tag)?opening:opening+this.innerHTML+'</'+tag+'>';},
        cloneNode(){return element(tag,children.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode()),classes.slice(),this.attrs);}
    };for(const c of children)c.parentNode=n;return n;
}
function mockDocument(root,{tamper=false}={}){
    let latest;
    return {getElementById:()=>root,createTextNode:text,createElement(tag){
        if(tag==='template')return {set innerHTML(html){assert.equal(html,latest.innerHTML);this.content=element('',latest.childNodes.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode()));if(tamper)this.content.appendChild(text('tampered source'));}};
        const n=element(tag);if(tag==='div')latest=n;return n;
    }};
}
function block(s){
    const a=s.indexOf('// BEGIN SHARED SOURCE CLIPBOARD'),b=s.indexOf('// END SHARED SOURCE CLIPBOARD',a);
    assert.ok(a>=0&&b>a,'shared source clipboard implementation missing');
    return s.slice(a,b).replace(s===web?/^    /gm:/^$/gm,'').trim();
}
function context(s){
    const c=vm.createContext({Node:{TEXT_NODE:3,ELEMENT_NODE:1}});
    vm.runInContext(block(s),c);return c;
}
function exactStandaloneContext(){
    const c=context(standalone);c.SpectralStandaloneSourceAuthority=require('../lib/standaloneSourceAuthority');
    const a=standalone.indexOf('function standaloneExactProjection(root)'),b=standalone.indexOf('function exactSourceFileName(',a);
    assert(a>=0&&b>a);vm.runInContext(standalone.slice(a,b),c);return c;
}
function oldExactProjection(c,root){
    c.clone=root.cloneNode(true);
    return vm.runInContext('stripSourceExcludedNodes(clone);SpectralStandaloneSourceAuthority.normalizeEol(sourceClipboardTreeText(clone))',c);
}
function newExactProjection(c,root){
    c.root=root;return vm.runInContext('standaloneExactProjection(root)',c);
}
function selected(root,fragment,start=root,end=root,expected={}){
    const mutations=[];
    return {startContainer:start,endContainer:end,mutations,
        cloneRange(){return {startContainer:start,endContainer:end,
            setStartAfter(n){mutations.push(['start',n]);},setEndBefore(n){mutations.push(['end',n]);},
            cloneContents(){assert.deepEqual(mutations,expected.mutations||[]);return fragment.cloneNode();}};},
        cloneContents(){throw Error('must not mutate or clone unadjusted live range directly');}
    };
}
function project(s,root,range){
    const c=context(s);c.root=root;c.range=range;return vm.runInContext('sourceClipboardText(range,root)',c);
}
module.exports=test=>{
    test('source clipboard implementation is identical in webview and standalone',()=>assert.equal(block(web),block(standalone)));
    test('live source projection equals clone-and-strip including tables without cloning or changing the DOM',()=>{
        for(const s of [web,standalone]){
            const root=element('div',[text('begin'),element('br'),element('table',[element('tr',[element('td',[text('a'),element('span',[text('hidden')],['note-button'])]),element('td',[element('b',[text('b')])])])]),element('svg',[text('diagram')]),element('span',[text('marker')],['cursor']),element('p',[text('end')])]);
            const clone=root.cloneNode(true),before=root.innerHTML,c=context(s);c.root=root;c.clone=clone;
            const expected=vm.runInContext('stripSourceExcludedNodes(clone);sourceClipboardTreeText(clone)',c);
            root.cloneNode=()=>{throw Error('live source projection must not clone');};
            assert.equal(vm.runInContext('sourceProjectionWithoutClone(root)',c),expected);
            assert.equal(root.innerHTML,before);
        }
    });
    test('actual standalone exact projection of element and fragment equals independent old clone-and-strip across authored rich atoms',()=>{
        const c=exactStandaloneContext();
        for(const tag of ['div','']){
            const root=element(tag,[text('\ufeff \tleft\r'),element('svg',[element('text',[text('diagram')],['cursor-marker'])],['line-number']),
                text('\nright  '),element('br'),element('table',[element('tr',[element('td',[text('a'),element('span',[text('hidden')],['spectral-attachment'])]),element('td',[text('b\t')])])]),
                element('p',[text('end 🦉\r')]),element('button',[text('note')]),element('span',[text('invisible')],['line-number']),text('  tail')]);
            const before=root.innerHTML,children=root.childNodes.slice(),expected=oldExactProjection(c,root);
            assert.equal(expected,'\ufeff \tleft\nright  \na\tb\nend 🦉\n  tail');
            root.cloneNode=()=>{throw Error('exact projection must not clone a live root or fragment');};
            assert.equal(newExactProjection(c,root),expected);assert.equal(root.innerHTML,before);assert.deepEqual(root.childNodes,children);
            children.forEach(n=>assert.equal(n.parentNode,root));
        }
    });
    test('actual standalone exact projection matches old clone oracle in 240 random nested element/fragment trees without node allocation',()=>{
        const c=exactStandaloneContext();let seed=957;const rand=n=>(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%n;
        const tags=['div','p','span','b','button','svg','text','img','br','li','tr','td','th','audio','table'];
        const classes=[[],['cursor'],['cursor-marker'],['line-number'],['note-button'],['spectral-attachment'],['ordinary']];
        const values=['a','\t','🦉','\r','\n','\r\n','','  ','\ufeff'];
        for(let i=0;i<240;i++){
            function make(depth){if(!depth||rand(3)===0)return text(values[rand(values.length)]);
                const tag=tags[rand(tags.length)],children=[];
                if(!['img','br'].includes(tag))for(let j=0,count=rand(5);j<count;j++)children.push(make(depth-1));
                return element(tag,children,classes[rand(classes.length)]);}
            const root=element(i%2?'div':'',Array.from({length:8},()=>make(4)));
            const before=root.innerHTML,expected=oldExactProjection(c,root),identities=[];
            function protect(n){identities.push([n,n.parentNode,n.childNodes?.slice()]);if(n.nodeType!==3)n.cloneNode=()=>{throw Error('exact source projection must not clone');};for(const child of n.childNodes||[])protect(child);}
            protect(root);assert.equal(newExactProjection(c,root),expected);assert.equal(root.innerHTML,before);
            identities.forEach(([n,parent,children])=>{assert.equal(n.parentNode,parent);assert.deepEqual(n.childNodes,children);});
        }
    });
    test('plain rich serialization takes the no-clone fast path, preserving exact HTML',()=>{
        const root=element('div',[text('int n = 1;'),element('br'),text('end;')]),expected=root.innerHTML,c=context(web);
        const start=web.indexOf('    function getEditorHtmlFrom(root)'),end=web.indexOf('    function setStatus(',start);
        vm.runInContext(web.slice(start,end),c);c.root=root;
        root.cloneNode=()=>{throw Error('plain document should not be cloned for save snapshot');};
        assert.equal(vm.runInContext('getEditorHtmlFrom(root)',c),expected);
    });
    test('source clipboard excludes all native atomic annotations and transients without modifying rich DOM',()=>{
        for(const s of [web,standalone]){
            const annotationTags=['svg','img','picture','audio','video','canvas','object','embed','iframe','button'];
            const annotationClasses=['note-button','image-button-reveal','spectral-attachment','cursor','cursor-marker','line-number'];
            const root=element('div',[text('  const '),element('b',[text('x')]),...annotationTags.map(t=>element(t,[text('DO NOT COMPILE '+t)])),
                ...annotationClasses.map(c=>element('span',[text('DO NOT COMPILE '+c)],[c])),
                text(' = "🦉";  '),element('br'),element('br'),element('br'),text('\tend  ')]);
            const r=selected(root,element('',root.childNodes.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode())));
            const before=root.textContent;
            assert.equal(project(s,root,r),'  const x = "🦉";  \n\n\n\tend  ');
            assert.equal(root.textContent,before);assert.equal(root.childNodes.length,23);
        }
    });
    test('styled explanation literal description and displayed lines are both excluded from plain source clipboard',()=>{
        const {prepareStyledText}=require('../lib/sipStyledText');
        const p=prepareStyledText({kind:'styled-text',text:'  Explain <b> 🦉  \nNext step.',style:{bold:true,underline:true}},'explanation');
        const convert=n=>typeof n==='string'?text(n):element(n.tag,n.children.map(convert));
        for(const s of [web,standalone]){
            const svg=convert(p.tree),root=element('div',[text('let x'),svg,text(' = 1;')]);
            const original=root.textContent,fragment=element('',root.childNodes.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode()));
            assert.equal(project(s,root,selected(root,fragment)),'let x = 1;');
            const desc=svg.childNodes.find(n=>n.tagName==='DESC').childNodes[0];
            assert.equal(project(s,root,selected(root,element('',[text('never')]),desc,desc)),'');
            assert.equal(root.textContent,original);
        }
    });
    test('source clipboard excludes partial selection within outermost rich ancestor',()=>{
        for(const s of [web,standalone]){
            const label=text('diagram label'),svg=element('svg',[element('text',[label])]),outer=element('span',[svg],['spectral-attachment']);
            const end=text('tail'),root=element('div',[outer,end]);
            const r=selected(root,element('',[text('tail')]),label,end,{mutations:[['start',outer]]});
            assert.equal(project(s,root,r),'tail');assert.deepEqual(r.mutations,[['start',outer]]);
            const r2=selected(root,element('',[text('head')]),root,label,{mutations:[['end',outer]]});
            assert.equal(project(s,root,r2),'head');
            const r3=selected(root,element('',[text('never')]),label,label);
            assert.equal(project(s,root,r3),'');assert.deepEqual(r3.mutations,[]);
        }
    });
    test('source clipboard uses source structural line breaks, Unicode and never trims selected spaces',()=>{
        for(const s of [web,standalone]){
            const root=element('div',[element('p',[text(' a  ')]),element('div',[text('b\r\n'),element('br')]),
                element('table',[element('tr',[element('td',[text('x')]),element('td',[text('y')])])]),text('  ')]);
            const frag=element('',root.childNodes.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode()));
            assert.equal(project(s,root,selected(root,frag)),' a  \nb\n\n\nx\ty\n  ');
        }
    });
    test('actual ordinary copy handlers keep rich HTML and source-only plain MIME separate with exact source whitespace',()=>{
        for(const s of [web,standalone]){
            const root=element('div',[text('\tlet x'),element('svg',[element('text',[text('diagram label')],['cursor'])]),element('button',[text('N')],['note-button'],{'data-message':'YmFzZQ=='}),element('span',[text('CURSOR')],['cursor']),text(' = 1;  '),element('br'),text('\t🦉')]);
            const frag=element('',root.childNodes.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode())),range=selected(root,frag);
            range.commonAncestorContainer=root;
            const before=root.innerHTML,out={},c=context(s);
            c.editor=root;c.window={getSelection:()=>({isCollapsed:false,rangeCount:1,getRangeAt:()=>range})};
            c.document=mockDocument(root);c.postProcessForEmail=()=>{throw Error('code clipboard must not use email whitespace conversion');};c.setStatus=()=>{};
            c.event={preventDefault(){c.prevented=true;},clipboardData:{setData(k,v){out[k]=v;}}};
            const start=s.indexOf(s===web?'function handleEditorCopy(event)':'function copyHandler(e)');
            const end=s.indexOf(s===web?'    function editAtCursors':'// BEGIN SHARED SOURCE CLIPBOARD',start);
            vm.runInContext(s.slice(start,end),c);vm.runInContext(s===web?'handleEditorCopy(event)':'copyHandler(event)',c);
            const style='style="white-space: pre-wrap; tab-size: 4; mso-spacerun: yes;"';
            assert.equal(out['text/html'],'<span '+style+'>\tlet x</span><svg><text class="cursor">diagram label</text></svg><button class="note-button" data-message="YmFzZQ==">N</button><span '+style+'> = 1;  </span><br><span '+style+'>\t🦉</span>');
            assert.ok(!out['text/html'].includes('&nbsp;'));
            assert.equal(out['text/plain'],'\tlet x = 1;  \n\t🦉');
            assert.equal(root.innerHTML,before);assert.equal(c.prevented,true);assert.deepEqual(range.mutations,[]);
        }
    });
    test('both actual copy handlers omit partial rich labels in HTML too, preserve complete atoms and leave clipboard unchanged on label-only selection',()=>{
        for(const s of [web,standalone]){
            const label=text('partial diagram label'),svg=element('svg',[element('text',[label])]),outer=element('span',[svg],['spectral-attachment']),
                whole=element('button',[text('N')],['note-button'],{'data-message':'note'}),tail=text('\tcode'),root=element('div',[outer,whole,tail]),
                c=context(s),out={};let range,status;
            c.editor=root;c.window={getSelection:()=>({isCollapsed:false,rangeCount:1,getRangeAt:()=>range})};
            c.document=mockDocument(root);c.setStatus=m=>status=m;c.event={preventDefault(){c.prevented=true;},clipboardData:{setData(k,v){out[k]=v;}}};
            const start=s.indexOf(s===web?'function handleEditorCopy(event)':'function copyHandler(e)');
            const end=s.indexOf(s===web?'    function editAtCursors':'// BEGIN SHARED SOURCE CLIPBOARD',start);
            vm.runInContext(s.slice(start,end),c);
            const call=()=>vm.runInContext(s===web?'handleEditorCopy(event)':'copyHandler(event)',c);
            range=selected(root,element('',[whole.cloneNode(),text(tail.textContent)]),label,tail,{mutations:[['start',outer]]});range.commonAncestorContainer=root;
            call();assert.equal(out['text/plain'],'\tcode');assert.ok(out['text/html'].includes('data-message="note"'));assert.ok(!out['text/html'].includes('partial'));
            const previous={...out};
            range=selected(root,element('',[text('orphan')]),label,label);range.commonAncestorContainer=outer;
            call();assert.deepEqual(out,previous);assert.match(status,/No complete source/);
            range=selected(root,element('',[text(tail.textContent)]),tail,tail);range.commonAncestorContainer=root;
            c.document=mockDocument(root,{tamper:true});call();assert.deepEqual(out,previous);assert.match(status,/projection changed/);
        }
    });
    test('ordinary presentation clipboard keeps exact literal whitespace, breaks and protected multimedia, while line-yank remains unstyled',()=>{
        for(const s of [web,standalone]){
            const root=element('div',[text('  \ta  \n\tb\n'),element('svg',[element('text',[text('  svg  label')])]),text('  last')]),range=selected(root,root.cloneNode());
            // The real Range clone is a document fragment; use children to model that.
            const fr=element('',root.childNodes.map(c=>c.nodeType===3?text(c.textContent):c.cloneNode()));
            const c=context(s);c.root=root;c.range=selected(root,fr);c.document=mockDocument(root);
            const before=root.innerHTML,styled=vm.runInContext('prepareSourceClipboardCopy(range,root,{presentation:true})',c);
            c.range=selected(root,fr);c.document=mockDocument(root);
            const exact=vm.runInContext('prepareSourceClipboardCopy(range,root)',c);
            assert.equal(styled.plainText,'  \ta  \n\tb\n  last');
            assert.equal(styled.plainText,exact.plainText);
            assert.match(styled.html,/white-space: pre-wrap/);assert.ok(styled.html.includes('<br>'));
            assert.ok(styled.html.includes('<svg><text>  svg  label</text></svg>'));assert.ok(!styled.html.includes('&nbsp;'));
            assert.ok(!exact.html.includes('mso-spacerun'));assert.equal(root.innerHTML,before);
        }
    });
    test('all ordinary and line copy/cut writers share the exact rich/plain serialization helper',()=>{
        assert.match(web,/function handleEditorCopy\(event\)[\s\S]*?prepareSourceClipboardCopy\(range,editor,\{presentation:true\}\)/);
        assert.match(web,/async function copyRangeToClipboard\(range,\{requireRich=false\}\=\{\}\)[\s\S]*?prepareSourceClipboardCopy\(range,editor\)/);
        assert.match(standalone,/function copyHandler\(e\)[\s\S]*?prepareSourceClipboardCopy\(range,root,\{presentation:true\}\)/);
        assert.equal((standalone.match(/await writeSourceClipboardRange\(range,editor\)/g)||[]).length,2);
        assert.match(standalone,/async function writeSourceClipboardRange\(range,editor\)[\s\S]*?prepareSourceClipboardCopy\(range,editor\)/);
    });
};

if(require.main===module){
    if(process.argv[2]){
        const {performance}=require('node:perf_hooks'),raw=fs.readFileSync(process.argv[2],'utf8'),normalized=raw.replace(/\r\n|\r/g,'\n'),lines=normalized.split('\n'),children=[];
        for(let i=0;i<lines.length;i++){if(i)children.push(element('br'));if(lines[i])children.push(text(lines[i]));}
        const root=element('div',children),c=exactStandaloneContext(),originalClone=root.cloneNode.bind(root),rows=[];
        for(let i=0;i<2;i++){
            root.cloneNode=originalClone;const start=performance.now(),old=oldExactProjection(c,root),oldMs=performance.now()-start;
            root.cloneNode=()=>{throw Error('must not clone');};const t=performance.now(),now=newExactProjection(c,root),newMs=performance.now()-t;
            assert.equal(old,now);assert.equal(now,normalized);c.clone=null;
            rows.push({oldMs:+oldMs.toFixed(2),newMs:+newMs.toFixed(2),clonedOld:children.length+1,clonedNew:0});
        }
        assert(root.childNodes.every(n=>n.parentNode===root));console.log(JSON.stringify({lines:lines.length,sourceChars:raw.length,rows,exact:true}));
    }else{let n=0;module.exports((name,fn)=>{fn();console.log('PASS '+name);n++});console.log(n+' focused tests passed');}
}
