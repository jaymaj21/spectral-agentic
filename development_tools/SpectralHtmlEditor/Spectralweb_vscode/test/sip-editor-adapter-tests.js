'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module'),net=require('node:net');
const {projectSource}=require('../lib/sourceProjection');
const {createSipEditorBridge,createSipEditorAdapter,nativeNoteMarkup,verifyNoteReceipt,planNoteTransaction,expectedNoteHtml}=require('../lib/sipEditorAdapter');
const {createNoteSession}=require('../lib/sipSession');
const {startSipLoopback}=require('../lib/sipLoopback');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {createHash}=require('node:crypto');
const {spawn}=require('node:child_process');
const src='\tlet owl = "🦉";  \r\n\r\n',projection=projectSource(src);
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const js=sync.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8');
const wavScript=sync.readFileSync(path.join(__dirname,'../media/sipInlineWav.js'),'utf8');
const pngScript=sync.readFileSync(path.join(__dirname,'../media/sipInlinePng.js'),'utf8');
const svgScript=sync.readFileSync(path.join(__dirname,'../media/sipStaticSvg.js'),'utf8');
const linkScript=sync.readFileSync(path.join(__dirname,'../media/sipTypedLink.js'),'utf8');
const {prepareStaticSvg}=require('../lib/sipStaticSvg');
const helper=js.slice(js.indexOf('function currentSipEpoch('),js.indexOf('function getEditorHtmlForSave()'));
assert.ok(helper.includes('function handleSipInsertNotes('));
function actualWebview(html=projection,plain=projection){
    let records=0,serial=0,mutateProjection=false;
    const posts=[],selection={cloneRange(){return this;}};
    const raw={outerHTML:html,id:'old-existing-markup'};
    const children=[raw];
    const editor={
        id:'editor',get firstChild(){return children[0]||null;},contains(n){return children.includes(n);},
        insertBefore(fragment,node){const at=node?children.indexOf(node):children.length;children.splice(at,0,...fragment.childNodes);fragment.childNodes=[];records++;},
        appendChild(fragment){children.push(...fragment.childNodes);fragment.childNodes=[];records++;}
    };
    const esc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    function svgElement(ns,tag){
        assert.equal(ns,'http://www.w3.org/2000/svg');
        const attrs={},kids=[];
        return {get id(){return attrs.id||'';},setAttribute(k,v){attrs[k]=v;},
            setAttributeNS(ns,k,v){assert.equal(ns,'http://www.w3.org/2000/xmlns/');assert.equal(k,'xmlns');attrs[k]=v;},
            appendChild(n){kids.push(n);},
            get outerHTML(){return '<'+tag+Object.entries(attrs).map(([k,v])=>' '+k+'="'+esc(v).replace(/"/g,'&quot;')+'"').join('')+'>'+kids.map(n=>n.outerHTML).join('')+'</'+tag+'>';},
            remove(){const i=children.indexOf(this);if(i>=0){children.splice(i,1);records++;}}
        };
    }
    const doc={
        querySelectorAll(){return [editor,{id:'toolbar-id'},...children].filter(n=>n.id);},
        createDocumentFragment(){return {childNodes:[],appendChild(n){this.childNodes.push(n);}};},
        createElementNS:svgElement,createTextNode(data){return {outerHTML:esc(data)};},
        createElement(tag){
            if(tag==='img'||tag==='audio'){
                const attrs={};return{get id(){return attrs.id||'';},setAttribute(k,v){attrs[k]=v;},
                    get outerHTML(){return '<'+tag+Object.entries(attrs).map(([k,v])=>' '+k+'="'+esc(v).replace(/"/g,'&quot;')+'"').join('')+'>'+(tag==='audio'?'</audio>':'');},
                    remove(){const i=children.indexOf(this);if(i>=0){children.splice(i,1);records++;}}};
            }
            assert.equal(tag,'button');
            return {type:'',className:'',id:'',textContent:'',encoded:'',noteContext:undefined,noteAnchorContext:undefined,
                setAttribute(k,v){if(k==='data-spectral-note-context')this.noteContext=v;else if(k==='data-spectral-note-anchor-context')this.noteAnchorContext=v;else{assert.equal(k,'data-message');this.encoded=v;}},addEventListener(k,fn){assert.equal(k,'click');assert.equal(typeof fn,'function');},
                get outerHTML(){return '<button type="'+this.type+'" class="'+this.className+'" id="'+this.id+'" data-message="'+this.encoded+'"'+(this.noteContext===undefined?'':' data-spectral-note-context="'+this.noteContext+'"')+(this.noteAnchorContext===undefined?'':' data-spectral-note-anchor-context="'+this.noteAnchorContext+'"')+'>'+this.textContent+'</button>';},
                remove(){const i=children.indexOf(this);if(i>=0){children.splice(i,1);records++;}}
            };
        }
    };
    const c=vm.createContext({URL,document:doc,editor,sipEpoch:0,sipObserver:{takeRecords(){const r=records;records=0;return new Array(r);}},
        getPlainText(){return mutateProjection&&children.length>1?'SOURCE CORRUPTED':plain;},
        getEditorHtmlForSave(){return children.map(x=>x.outerHTML).join('');},
        savedEditorRange:selection,undoStack:[],redoStack:[1],sendTimer:1,window:{clearTimeout(){c.cleared=true;}},
        freshSpectralNoteId(used){let id;do{id='spectral-note-'+(++serial).toString(16).padStart(32,'0');}while(used.has(id));used.add(id);return id;},
        base64EncodeUtf8:s=>Buffer.from(s,'utf8').toString('base64'),noteButtonClickHandler(){},setStatus(){},
        vscode:{postMessage(m){posts.push(JSON.parse(JSON.stringify(m)));}}});
    vm.runInContext(svgScript,c);vm.runInContext(pngScript,c);vm.runInContext(wavScript,c);vm.runInContext(linkScript,c);vm.runInContext(helper,c);
    function handle(message){c.message=message;vm.runInContext(message.type==='sipSnapshot'?'handleSipSnapshot(message)':'handleSipInsertNotes(message)',c);return posts.at(-1);}
    function snapshot(){return handle({type:'sipSnapshot',requestId:'snap'}).snapshot;}
    return {c,posts,children,snapshot,handle,edit(html,plainText=plain){raw.outerHTML=html;plain=plainText;records++;},
        corruptProjection(){mutateProjection=true;}};
}
// Small independent live DOM model: actual production handler parses no
// HTML here. Text serialization, Range splitting and transient removal
// are modelled separately from the host's inert parser.
function indexedWebview() {
    let records=0,serial=0,corrupt=false;
    const posts=[];let root;
    const connected=n=>{while(n){if(n===root)return true;n=n.parentNode;}return false;};
    const escape=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    const text=data=>({nodeType:3,data,parentNode:null});
    function element(tag,attrs={}) {
        const e={nodeType:1,tag,attrs:{...attrs},childNodes:[],parentNode:null,
            get firstChild(){return this.childNodes[0]||null;},
            get id(){return this.attrs.id||'';},set id(v){this.attrs.id=v;},
            set type(v){this.attrs.type=v;},set className(v){this.attrs.class=v;},
            classList:{contains(c){return (e.attrs.class||'').split(' ').includes(c);}},
            setAttribute(k,v){this.attrs[k]=v;},setAttributeNS(ns,k,v){assert.equal(ns,'http://www.w3.org/2000/xmlns/');this.attrs[k]=v;},addEventListener(){},
            set textContent(v){this.childNodes=[text(v)];this.childNodes[0].parentNode=this;},
            get outerHTML(){return serialize(this,false);},
            contains(n){return n===this||this.childNodes.some(c=>c===n||c.contains?.(n));},
            insertBefore(incoming,ref){
                const i=ref?this.childNodes.indexOf(ref):this.childNodes.length;assert.ok(i>=0);
                const nodes=incoming.nodeType===11?[...incoming.childNodes]:[incoming];
                this.childNodes.splice(i,0,...nodes);for(const n of nodes)n.parentNode=this;
                if(incoming.nodeType===11)incoming.childNodes=[];if(connected(this))records++;
            },
            appendChild(n){this.insertBefore(n,null);},
            remove(){const p=this.parentNode;if(p){p.childNodes.splice(p.childNodes.indexOf(this),1);this.parentNode=null;records++;}}
        };return e;
    }
    const transient=n=>n.nodeType===1&&['cursor','cursor-marker','line-number'].some(c=>n.classList.contains(c));
    function serialize(n,clean){
        if(n.nodeType===3)return escape(n.data);
        if(clean&&transient(n))return '';
        const start='<'+n.tag+Object.entries(n.attrs).map(([k,v])=>' '+k+'="'+escape(v).replace(/"/g,'&quot;')+'"').join('')+'>';
        return n.tag==='br'||n.tag==='img'?start:start+n.childNodes.map(c=>serialize(c,clean)).join('')+'</'+n.tag+'>';
    }
    function raw(n){
        if(n.nodeType===3)return n.data;
        if(transient(n)||['button','img','svg','audio'].includes(n.tag))return '';
        if(n.tag==='br')return '\n';
        return n.childNodes.map(raw).join('');
    }
    root=element('div',{id:'editor'});const span=element('span',{class:'syntax'});
    root.appendChild(span);span.appendChild(text('al'));const cursor=element('i',{class:'cursor-marker'});
    cursor.appendChild(text('ignored'));span.appendChild(cursor);span.appendChild(text('pha & 🦉 beta'));span.appendChild(text(''));
    root.appendChild(element('img',{id:'asset'}));root.appendChild(text('!'));root.appendChild(element('br'));root.appendChild(text('second'));
    const source='alpha & 🦉 beta!\r\nsecond';
    function ids(n){return n.nodeType===1?[n,...n.childNodes.flatMap(ids)]:[];}
    const doc={querySelectorAll(){return [...ids(root),{id:'toolbar-id'}].filter(n=>n.id);},
        createDocumentFragment(){return {nodeType:11,childNodes:[],appendChild(n){this.childNodes.push(n);}};},
        createElement:element,createElementNS(ns,tag){assert.equal(ns,'http://www.w3.org/2000/svg');return element(tag);},createTextNode:text,
        createRange(){return {setStart(node,offset){this.node=node;this.offset=offset;},collapse(){},
            insertNode(fragment){
                const n=this.node,p=n.parentNode;assert.ok(p);assert.ok(this.offset<=n.data.length);
                const tail=text(n.data.slice(this.offset)),ref=p.childNodes[p.childNodes.indexOf(n)+1]||null;
                n.data=n.data.slice(0,this.offset);p.insertBefore(tail,ref);p.insertBefore(fragment,tail);
            }
        };}
    };
    const c=vm.createContext({URL,document:doc,editor:root,sipEpoch:0,sipObserver:{takeRecords(){const r=records;records=0;return new Array(r);}},
        getPlainText(){return corrupt&&ids(root).some(n=>n.tag==='button')?'CORRUPTED':projectSource(raw(root));},
        getEditorHtmlForSave(){return root.childNodes.map(n=>serialize(n,true)).join('');},
        savedEditorRange:{cloneRange(){return this;}},undoStack:[],redoStack:[],sendTimer:1,window:{clearTimeout(){}},
        freshSpectralNoteId(used){let id;do{id='spectral-note-'+(++serial).toString(16).padStart(32,'0');}while(used.has(id));used.add(id);return id;},
        base64EncodeUtf8:s=>Buffer.from(s,'utf8').toString('base64'),noteButtonClickHandler(){},setStatus(){},
        vscode:{postMessage(m){posts.push(JSON.parse(JSON.stringify(m)));}}});
    vm.runInContext(svgScript,c);vm.runInContext(pngScript,c);vm.runInContext(wavScript,c);vm.runInContext(linkScript,c);vm.runInContext(helper,c);
    function handle(message){c.message=message;vm.runInContext(message.type==='sipSnapshot'?'handleSipSnapshot(message)':'handleSipInsertNotes(message)',c);return posts.at(-1);}
    return {root,span,c,source,projection:projectSource(source),handle,snapshot:()=>handle({type:'sipSnapshot',requestId:'snap'}).snapshot,
        corruptProjection(){corrupt=true;},raw:()=>raw(root)};
}
const svgItem=(target,id,svg='<svg viewBox="0 0 100 20"><path d="M 0 10 H 100" stroke="#222222"/><text x="2" y="10">A &amp; 🦉</text></svg>')=>({target,payload:{kind:'svg',svg,alt:'diagram & "label"',...(id?{id}:{})}});
const pngItem=(target,id,bytes=require('./review-png-thumbnail-tests').png(),alt='Raster & "label" 🦉')=>({target,payload:{kind:'media',presentation:'image',alt,
    asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:createHash('sha256').update(bytes).digest('hex')},...(id?{id}:{})}});
const wavItem=(target,id,bytes=require('./sip-inline-wav-tests').wav())=>({target,payload:require('./sip-inline-wav-tests').payload(bytes,id||null,'Audio & "label" 🦉')});
const styledItem=(target,id,text='  Why?  A & <b> 日本語 🦉  \n\nSecond line.',style={bold:true,italic:true,underline:true,monospace:true,foreground:'#004488',background:'#FFEEDD'})=>
    ({target,payload:{kind:'styled-text',text,style,...(id?{id}:{})}});

const indexItem=(index,id,affinity='before-rich')=>({target:{kind:'index',space:'source',index,affinity},payload:{kind:'note',id,text:'literal <script> 🦉 '+id}});
const item=(at,text,id)=>({target:{kind:'editor-edge',at},payload:{kind:'note',text,...(id?{id}:{})}});
const h=(s,id='hello')=>({v:1,id,token:s.token,op:'hello'});
const req=(s,revision,items,id='insert')=>({...h(s,id),op:'insert',doc:s.doc,baseRevision:revision,items});
async function run(s,r){return await s.handle(Buffer.from(JSON.stringify(r)));}
function loopbackClient(port){
    return new Promise((resolve,reject)=>{
        const socket=net.connect({host:'127.0.0.1',port});socket.once('error',reject);
        let buf=Buffer.alloc(0),waiter;
        socket.on('data',data=>{buf=Buffer.concat([buf,data]);const off=buf.indexOf(0);if(off>=0&&waiter){const msg=JSON.parse(buf.subarray(0,off));buf=buf.subarray(off+1);const w=waiter;waiter=null;w.resolve(msg);}});
        socket.on('close',()=>{if(waiter){waiter.reject(Error('closed'));waiter=null;}});
        socket.on('connect',()=>resolve({send(r){return new Promise((resolve,reject)=>{waiter={resolve,reject};socket.write(JSON.stringify(r)+'\0');});},close(){socket.destroy();}}));
    });
}
function cliStage(port,token,doc,asset,rawFile){
    return new Promise((resolve,reject)=>{
        const p=spawn(process.execPath,[path.join(__dirname,'../sip_stage_asset.cjs'),String(port),'--doc',doc,rawFile?'--wav-file':'--asset-json',rawFile||'-'],
            {env:{...process.env,SPECTRAL_SESSION_TOKEN:token},windowsHide:true});
        let out='',err='';p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);
        p.stdin.on('error',()=>{});p.once('error',reject);p.once('close',code=>{
            try{assert.equal(code,0,err);assert.equal(err,'');assert.ok(!out.includes(token));resolve(JSON.parse(out));}catch(e){reject(e);}
        });p.stdin.end(rawFile?undefined:JSON.stringify(asset));
    });
}
function assertCapturedMedia(fragment,source,prepared,id,kind,local=true){
    const inv=inspectEditorHtml('<div id="editor" data-source-file="preview">\n'+fragment+'\n</div>',{sourceText:source,sourceByteHash:hash(source)});
    const entry=inv.inventory.find(x=>x.id===id),e=entry.mediaContext;
    assert.equal(e.kind,kind);assert.equal(e.canonicalPayloadVerified,true);assert.equal(e.identityAndPayload,'matches-declaration');
    assert.equal(e.sourceText,'matches-declaration');assert.equal(e.payloadSha256,hash(prepared.markup));
    const raw=fragment.slice(entry.editorRange.start,entry.editorRange.end);
    assert.equal(require('../lib/mediaContextEvidence').stripMediaContextSuffix(raw).markup,prepared.markup);
    if(local)assert.equal(e.localAnchor.sourceNeighborhood,'matches-declaration');else assert.equal(e.localAnchor,undefined);
    return e;
}
function cliCall(port,token,request){
    return new Promise((resolve,reject)=>{
        // Keep the ordinary web suite on Node. The separate Tcl CLI
        // conformance group reruns selected actual-provider/VM tests
        // through the independent Tcl process and same TCP endpoint.
        const tcl=process.env.SPECTRAL_TEST_TCL_CLIENT==='1';
        const command=tcl?(process.env.TCLSH||'tclsh'):process.execPath;
        const script=tcl?path.join(__dirname,'../../../JMWrap/sip_client.tcl'):path.join(__dirname,'../sip_client.cjs');
        const p=spawn(command,[script,String(port),'--json','-'],
            {env:{...process.env,SPECTRAL_SESSION_TOKEN:token},windowsHide:true});
        let out='',err='';p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');
        p.stdout.on('data',x=>out+=x);p.stderr.on('data',x=>err+=x);p.stdin.on('error',()=>{});
        p.once('error',reject);p.once('close',code=>{
            try{assert.equal(code,0,err);assert.equal(err,'');assert.ok(!out.includes(token));resolve(JSON.parse(out));}
            catch(e){reject(e);}
        });
        p.stdin.end(JSON.stringify(request));
    });
}
function adapterFixture(){
    const model=actualWebview(),host={plainText:src,editorHtml:projection,conflicted:false};
    let source=src,version=1,live=true,bridge,late=[],recovery=[],beforeReply=null;
    const doc={getText:()=>source,get version(){return version;}};
    const webview={async postMessage(message){
        const reply=model.handle(message);
        if(beforeReply)await beforeReply(message,reply);
        bridge.receive(reply);
        return true;
    }};
    bridge=createSipEditorBridge(webview,{timeoutMs:200,onLateInsert:(fields,context,reply)=>late.push({fields,context,reply})});
    const adapter=createSipEditorAdapter({document:doc,identity:'panel',name:'fixture.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
        getHostState:()=>host,projectSource,isCurrent:()=>live,acceptSnapshot:(state,s)=>{state.editorHtml=s.editorHtml;state.sipEpoch=s.epoch;},
        recoverSnapshot:async(source,snapshot)=>recovery.push({source,snapshot})});
    return {adapter,host,model,bridge,late,recovery,onReply:f=>{beforeReply=f;},external(s){source=s;version++;host.conflicted=true;},close(){live=false;bridge.dispose();}};
}
module.exports=function(test){
    test('live indexed SIP maps adjacent text through transient nodes, Unicode/entity boundaries, media affinity and mixed edges',()=>{
        const m=indexedWebview(),before=m.snapshot();
        const items=[indexItem('1.2','split'),indexItem('1.9','unicode'),indexItem('1.9','same'),indexItem('1.14','before_asset'),
            indexItem('1.14','after_asset','after-rich'),indexItem('2.3','line2'),item('start','edge','first'),item('end','edge','last')];
        const anchors=planNoteTransaction(m.source,before.editorHtml,items);
        const r=m.handle({type:'sipInsertNotes',requestId:'batch',expected:before,items,anchors});
        assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.snapshot.editorHtml,expectedNoteHtml(before.editorHtml,items,r.insertedIds,anchors));
        assert.deepEqual(verifyNoteReceipt(before,items,r,anchors),r.snapshot);
        assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));assert.equal(m.c.undoStack.length,1);
        assert.ok(r.snapshot.editorHtml.includes('before_asset'));assert.ok(r.snapshot.editorHtml.indexOf('before_asset')<r.snapshot.editorHtml.indexOf('id="asset"'));
        assert.ok(r.snapshot.editorHtml.indexOf('after_asset')>r.snapshot.editorHtml.indexOf('id="asset"'));
        assert.ok(r.snapshot.editorHtml.indexOf('id="unicode"')<r.snapshot.editorHtml.indexOf('id="same"'));
        assert.ok(m.span.childNodes.some(n=>n.classList?.contains('cursor-marker')));
    });
    test('indexed live preflight rejects impossible path and rolls back only inserted notes if projection changes',()=>{
        const m=indexedWebview(),before=m.snapshot(),items=[indexItem('1.3','valid'),indexItem('2.2','other')];
        const anchors=planNoteTransaction(m.source,before.editorHtml,items);
        let r=m.handle({type:'sipInsertNotes',requestId:'bad',expected:before,items,anchors:[anchors[0],{...anchors[1],path:[999]}]});
        assert.equal(r.ok,false);assert.equal(r.rejected,'UNMAPPABLE_TARGET');assert.deepEqual(r.snapshot,before);
        m.corruptProjection();r=m.handle({type:'sipInsertNotes',requestId:'fail',expected:before,items,anchors});
        assert.equal(r.ok,false);assert.equal(r.snapshot.editorHtml,before.editorHtml);assert.equal(r.snapshot.plainText,before.plainText);
        assert.equal(m.c.undoStack.length,0);assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
    });
    test('actual local passive reference adapter and webview transaction prove source placement; remote session still refuses link',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1};
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'link-local',name:'idx.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        const items=[
            {target:{kind:'index',space:'source',index:'1.3',affinity:'after-rich'},payload:{kind:'link',id:'link-one',label:'Read <&> 🦉',target:{kind:'https',url:'https://example.org/?x=1&y=2'}}},
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'link',id:'link-two',label:'See image',target:{kind:'editor-id',id:'asset'}}}];
        try{
            const before=await adapter.getState({});
            const out=await adapter.insertPassiveLinks({expectedRevision:before.revision,items});
            assert.deepEqual(out.insertedIds,['link-one','link-two']);assert.equal(m.c.undoStack.length,1);
            assert.equal(host.plainText,m.source);assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
            const inv=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            assert.equal(inv.projectionVerified,true);assert.equal(inv.inventory.find(x=>x.id==='link-one').typedLink.label,'Read <&> 🦉');
            assert.equal(inv.inventory.find(x=>x.id==='link-two').typedLink.target.id,'asset');
            await assert.rejects(adapter.insertPassiveLinks({expectedRevision:before.revision,items}),/snapshot/);
            const session=await createNoteSession(adapter,{positionKinds:['index'],indexSpaces:['source']}),hello=await run(session,h(session));
            assert.ok(!hello.result.payloadKinds.includes('link'));
            const r=await run(session,req(session,hello.result.revision,[{...items[0],payload:{...items[0].payload,id:'not-granted'}}],'no-link'));
            assert.equal(r.ok,false);assert.equal(m.c.undoStack.length,1);
        }finally{bridge.dispose();}
    });
    test('actual local reference reuse catalogue is revision-bound, creates independent identity, and never changes source',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1};
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'reuse-local',name:'idx.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        const item={target:{kind:'editor-edge',at:'end'},payload:{kind:'link',id:'original',label:'Review <&> 🦉',target:{kind:'editor-id',id:'asset'}}};
        try{
            const before=await adapter.getState({});await adapter.insertPassiveLinks({expectedRevision:before.revision,items:[item]});
            const original=m.snapshot(),proof=await adapter.getReusablePassiveReferences({});
            assert.equal(proof.total,1);assert.deepEqual(proof.references,[{id:'original',label:item.payload.label,target:item.payload.target}]);
            assert.deepEqual(m.snapshot(),original);assert.equal(m.c.undoStack.length,1);
            const p=proof.references[0],reused={target:{kind:'editor-edge',at:'end'},payload:{kind:'link',label:p.label,target:p.target}};
            const result=await adapter.insertPassiveLinks({expectedRevision:proof.revision,items:[reused]});
            assert.match(result.insertedIds[0],/^spectral-link-[0-9a-f]{32}$/);assert.notEqual(result.insertedIds[0],p.id);
            assert.equal(m.c.undoStack.length,2);assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
            const twice=await adapter.getReusablePassiveReferences({});assert.equal(twice.total,2);assert.deepEqual(twice.references.map(r=>r.target),[p.target,p.target]);
            assert.equal(m.snapshot().editorHtml.slice(0,original.editorHtml.length),original.editorHtml);
            const after=m.snapshot();doc.version++;
            await assert.rejects(adapter.insertPassiveLinks({expectedRevision:twice.revision,items:[reused]}),/changed/);
            assert.deepEqual(m.snapshot(),after);
            // The authenticated wire grammar remains closed: no enumeration op.
            const session=await createNoteSession(adapter,{positionKinds:['index'],indexSpaces:['source'],allowPassiveLinksOnly:true}),hello=await run(session,h(session));
            const bad=await run(session,{v:1,id:'read-catalog',op:'getReusablePassiveReferences',token:session.token,doc:hello.result.doc});
            assert.equal(bad.ok,false);assert.equal(m.c.undoStack.length,2);
        }finally{bridge.dispose();}
    });
    test('separate locally granted passive-reference TCP session permits only inert indexed links and exact idempotent receipts',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1};
        let bridge,listener;bridge=createSipEditorBridge({async postMessage(msg){bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'link-wire',name:'idx.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        try{
            await assert.rejects(createNoteSession(adapter,{allowPassiveLinksOnly:true,allowSvg:true}),/separate insert-only/);
            await assert.rejects(createNoteSession(adapter,{allowPassiveLinksOnly:true,allowSave:true}));
            const session=await createNoteSession(adapter,{positionKinds:['editor-edge','source','index'],indexSpaces:['source'],allowPassiveLinksOnly:true});
            listener=await startSipLoopback(session);
            const hello=await cliCall(listener.port,session.token,{v:1,id:'hello',op:'hello'});assert.deepEqual(hello.result.payloadKinds,['link']);
            assert.deepEqual(hello.result.grants,['rich.insert']);
            const request=(id,payload)=>({v:1,id,op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[{target:{kind:'index',space:'source',index:'1.3',affinity:'after-rich'},payload}]});
            const invalid=await run(session,{...request('bad',{kind:'link',id:'bad',label:'Bad',target:{kind:'https',url:'https://user:secret@example.org/'}}),token:session.token});
            assert.equal(invalid.error.code,'BAD_TARGET');assert.equal(m.c.undoStack.length,0);assert.equal(session.isRevoked(),false);
            const noteResult=await run(session,{...request('not-note',{kind:'note',id:'note',text:'literal'}),token:session.token});assert.equal(noteResult.error.code,'UNSUPPORTED_CONTENT');
            const save=await run(session,{v:1,id:'not-save',op:'save',token:session.token,doc:hello.result.doc,baseRevision:hello.result.revision});
            assert.equal(save.error.code,'FORBIDDEN');
            const req=request('link',{kind:'link',id:'wire-link',label:'Read diagram 🦉',target:{kind:'editor-id',id:'asset'}});
            const result=await cliCall(listener.port,session.token,req);assert.equal(result.ok,true,JSON.stringify(result));
            assert.equal(result.result.sourceBytesAdded,0);assert.equal(result.result.saveRequested,false);assert.equal(result.result.sourceChanged,false);
            const retry=await cliCall(listener.port,session.token,req);assert.deepEqual(retry,result);assert.equal(m.c.undoStack.length,1);
            assert.equal(host.plainText,m.source);assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
            const inspected=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            assert.equal(inspected.inventory.find(x=>x.id==='wire-link').typedLink.target.id,'asset');
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('actual local passive reference DOM failure rolls back without source or rich loss',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1};
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){if(msg.type==='sipInsertNotes')m.corruptProjection();bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'link-failure',name:'idx.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{assert.equal(s.editorHtml,host.editorHtml);host.sipEpoch=s.epoch;}});
        try{
            const state=await adapter.getState({}),original=host.editorHtml;
            const result=await adapter.insertPassiveLinks({expectedRevision:state.revision,items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'link',label:'Safe',target:{kind:'https',url:'https://example.org'}}}]});
            assert.ok(result.rejected);assert.equal(m.c.undoStack.length,0);assert.equal(host.editorHtml,original);
            assert.equal(m.snapshot().editorHtml,original);assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
        }finally{bridge.dispose();}
    });
    test('actual indexed host/session/bridge transaction rejects bad batch without mutation, then verifies exact mixed note receipt',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1};
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'idx',name:'idx.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        let listener;
        try{
            const session=await createNoteSession(adapter,{positionKinds:['editor-edge','source','index'],indexSpaces:['source']});
            listener=await startSipLoopback(session);
            const hello=await cliCall(listener.port,session.token,{v:1,id:'hello',op:'hello'});
            assert.deepEqual(hello.result.indexSpaces,['source']);
            const rejected=await run(session,req(session,hello.result.revision,[indexItem('1.3','valid'),indexItem('8.1','bad')],'bad'));
            assert.equal(rejected.error.code,'BAD_TARGET');assert.equal(m.c.undoStack.length,0);assert.equal(session.isRevoked(),false);
            const items=[indexItem('1.3','one'),{target:{kind:'source',line:2,column:2,affinity:'after-rich'},payload:{kind:'note',id:'two',text:'two'}},item('end','edge note','edge')];
            const result=await cliCall(listener.port,session.token,{v:1,id:'valid',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items});
            assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.result.sourceChanged,false);
            assert.equal(m.c.undoStack.length,1);assert.ok(host.editorHtml.includes('id="two"'));assert.equal(host.plainText,m.source);
            const inv=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            for(const [id,offset] of [['one',3],['two',m.source.indexOf('second')+2]]){
                const c=inv.inventory.find(x=>x.id===id).noteContext.localAnchor;
                assert.equal(c.sourceNeighborhood,'matches-declaration');assert.equal(c.binding,'matches-declaration');
                assert.equal(c.capturedUtf16Offset,offset);assert.equal(c.currentUtf16Offset,offset);
            }
            assert.equal(inv.inventory.find(x=>x.id==='edge').noteContext.localAnchor,undefined);
            const latest=await run(session,h(session,'local-fresh'));
            const forged=await run(session,req(session,latest.result.revision,[{...indexItem('1.4','forged'),noteAnchorContext:'forged'}],'fake-local'));
            assert.equal(forged.ok,false);assert.equal(m.c.undoStack.length,1);
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('actual webview SIP transaction inserts both editor edges, exact inert notes, one undo and no source/selection change',()=>{
        const model=actualWebview(),before=model.snapshot(),items=[item('end','<script>no</script> 🦉','after'),item('start','[exec]','before'),item('start','second')];
        const after=model.handle({type:'sipInsertNotes',requestId:'insert',expected:before,items});
        assert.equal(after.ok,true);assert.equal(after.snapshot.plainText,before.plainText);
        assert.equal(after.insertedIds[0],'after');assert.equal(after.insertedIds[1],'before');
        assert.equal(after.snapshot.editorHtml,nativeNoteMarkup('before','[exec]')+nativeNoteMarkup(after.insertedIds[2],'second')+before.editorHtml+nativeNoteMarkup('after','<script>no</script> 🦉'));
        assert.equal(model.c.undoStack.length,1);assert.equal(model.c.undoStack[0].html,before.editorHtml);
        assert.ok(model.c.savedEditorRange);assert.equal(model.c.redoStack.length,0);assert.equal(model.c.cleared,true);
        assert.equal(model.posts.filter(x=>x.type==='changed'||x.type==='saveAll').length,0);
    });
    test('actual webview preflights all batch IDs and refuses stale DOM or failed projection without deleting old content',()=>{
        const m=actualWebview(),b=m.snapshot();
        for(const items of [[item('end','ok','new'),item('start','bad','toolbar-id')],[item('end','x','same'),item('end','y','same')]]){
            const r=m.handle({type:'sipInsertNotes',requestId:'bad',expected:b,items});
            assert.equal(r.ok,false);assert.deepEqual(r.snapshot,b);assert.equal(m.c.undoStack.length,0);
        }
        m.edit('changed');m.edit(b.editorHtml); // ABA: epoch changed although same markup
        const stale=m.handle({type:'sipInsertNotes',requestId:'stale',expected:b,items:[item('end','x')]});
        assert.equal(stale.ok,false);assert.ok(stale.snapshot.epoch>b.epoch);assert.equal(stale.snapshot.editorHtml,b.editorHtml);
        const now=m.snapshot();m.corruptProjection();
        const rejected=m.handle({type:'sipInsertNotes',requestId:'reject',expected:now,items:[item('end','x')]});
        assert.equal(rejected.ok,false);assert.equal(rejected.snapshot.editorHtml,now.editorHtml);assert.equal(m.c.undoStack.length,0);
    });
    test('host adapter uses fresh actual webview state and independently proves exact native note receipt',async()=>{
        const f=adapterFixture();try{
            const s=await createNoteSession(f.adapter),hello=await run(s,h(s));
            f.model.edit(projection+'<button class="note-button">N</button>');
            const stale=await run(s,req(s,hello.result.revision,[item('end','x')]));
            assert.equal(stale.error.code,'STALE_REVISION');assert.equal(f.model.c.undoStack.length,0);
            const fresh=await run(s,h(s,'fresh'));
            const r=await run(s,req(s,fresh.result.revision,[item('end','hello 🦉','fresh_note')],'new'));
            assert.equal(r.ok,true);assert.equal(f.host.plainText,src);assert.ok(f.host.editorHtml.includes('fresh_note'));assert.equal(f.model.c.undoStack.length,1);
            assert.ok(f.host.sipEpoch>0);assert.equal(f.recovery.length,0);
            const inv=inspectEditorHtml('<div id="editor">'+f.host.editorHtml+'</div>',{sourceText:src,sourceByteHash:hash(src)});
            const n=inv.inventory.find(x=>x.id==='fresh_note');
            assert.equal(n.noteContext.sourceText,'matches-declaration');
            assert.equal(n.noteContext.identityAndPayload,'matches-declaration');
            assert.equal(n.noteContext.sourceTextSha256,hash(src));
            const changed=await run(s,h(s,'context-fresh'));
            const fake={...item('end','forged','forged'),noteContext:'anything'};
            const rejected=await run(s,req(s,changed.result.revision,[fake],'forge'));
            assert.equal(rejected.ok,false);assert.equal(f.model.c.undoStack.length,1);

        }finally{f.close();}
    });
    test('SIP host refuses a modified context receipt and preserves the disputed draft only',async()=>{
        const f=adapterFixture();try{
            const s=await createNoteSession(f.adapter),hello=await run(s,h(s));
            f.onReply((message,reply)=>{
                if(message.type==='sipInsertNotes'&&reply.ok)reply.snapshot.editorHtml=reply.snapshot.editorHtml.replace(/ data-spectral-note-context="[^"]+"/,'');
            });
            const r=await run(s,req(s,hello.result.revision,[item('end','context','bound')]));
            assert.equal(r.ok,false);assert.equal(f.host.editorHtml,projection);
            assert.equal(f.recovery.length,1);assert.equal(f.recovery[0].source,src);
        }finally{f.close();}
    });
    test('actual indexed host refuses tampered local-capture receipt and preserves separate disputed draft',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},recovered=[];
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){
            const r=m.handle(msg);
            if(msg.type==='sipInsertNotes'&&r.ok)r.snapshot.editorHtml=r.snapshot.editorHtml.replace(/ data-spectral-note-anchor-context="[^"]+"/,'');
            bridge.receive(r);return true;
        }});
        const original=host.editorHtml;
        const adapter=createSipEditorAdapter({document:doc,identity:'local',name:'fixture.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;},
            recoverSnapshot:async(source,snapshot)=>recovered.push({source,snapshot})});
        try{
            const session=await createNoteSession(adapter,{positionKinds:['index'],indexSpaces:['source']}),hello=await run(session,h(session));
            const r=await run(session,req(session,hello.result.revision,[indexItem('1.3','tampered')]));
            assert.equal(r.ok,false);assert.equal(r.error.code,'STATE_UNCERTAIN');assert.equal(host.editorHtml,original);
            assert.equal(recovered.length,1);assert.equal(recovered[0].source,m.source);assert.equal(session.isRevoked(),true);
        }finally{bridge.dispose();}
    });
    test('host adapter catches external source change after DOM commit and preserves only separate recovery',async()=>{
        const f=adapterFixture();try{
            const s=await createNoteSession(f.adapter),hello=await run(s,h(s));
            f.onReply(async message=>{if(message.type==='sipInsertNotes')f.external('newer source');});
            const res=await run(s,req(s,hello.result.revision,[item('end','keep me','n1')]));
            assert.equal(res.error.code,'STATE_UNCERTAIN');assert.equal(s.isRevoked(),true);
            assert.equal(f.host.editorHtml,projection);assert.equal(f.recovery.length,1);assert.equal(f.recovery[0].source,src);
            assert.ok(f.recovery[0].snapshot.editorHtml.includes('n1'));
        }finally{f.close();}
    });
    test('bridge rejects wrong panel nonce/type, aborts pending wait and recognizes only correlated late insertion',async()=>{
        let sent,late;const bridge=createSipEditorBridge({async postMessage(m){sent=m;return true;}},{timeoutMs:100,onLateInsert:(fields,context,reply)=>late={fields,context,reply}});
        const abort=new AbortController(),p=bridge.insert({epoch:0},[item('end','x')],abort.signal,{source:src});
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(bridge.receive({type:'sipInsertNotesResult',requestId:'wrong'}),false);
        assert.equal(bridge.receive({type:'sipSnapshotResult',requestId:sent.requestId}),false);
        abort.abort();await assert.rejects(p,/aborted/);
        assert.equal(bridge.receive({type:'sipInsertNotesResult',requestId:sent.requestId,ok:true}),true);
        await new Promise(resolve=>setImmediate(resolve));
        assert.equal(late.context.source,src);assert.equal(bridge.receive({type:'sipInsertNotesResult',requestId:sent.requestId,ok:true}),false);
        bridge.dispose();
    });
    test('host receipt proof rejects smuggled markup, substituted IDs and projection changes',()=>{
        const before={epoch:0,plainText:projection,editorHtml:projection},items=[item('end','x','n')],reply={ok:true,insertedIds:['n'],
            snapshot:{epoch:1,plainText:projection,editorHtml:projection+nativeNoteMarkup('n','x')}};
        assert.deepEqual(verifyNoteReceipt(before,items,reply),reply.snapshot);
        assert.throws(()=>verifyNoteReceipt(before,items,{...reply,snapshot:{...reply.snapshot,editorHtml:reply.snapshot.editorHtml+'<script>bad</script>'}}));
        assert.throws(()=>verifyNoteReceipt(before,items,{...reply,insertedIds:['replaced']}));
        assert.throws(()=>verifyNoteReceipt(before,items,{...reply,snapshot:{...reply.snapshot,plainText:'other'}}));
    });
    test('mixed live static SVG and notes use typed namespace DOM, exact indexed placement and safe hostile rejection through real CLI',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},sent=[];
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){sent.push(msg);bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'svg',name:'diagram.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'};
        let listener;
        try{
            const off=await createNoteSession(adapter),offHello=await run(off,h(off));
            assert.deepEqual(offHello.result.payloadKinds,['note']);
            assert.equal((await run(off,req(off,offHello.result.revision,[svgItem({kind:'editor-edge',at:'end'},'denied')]))).error.code,'UNSUPPORTED_CONTENT');
            const session=await createNoteSession(adapter,{allowSvg:true,positionKinds:['editor-edge','source','index'],indexSpaces:['source']});
            listener=await startSipLoopback(session);
            const hello=await cliCall(listener.port,session.token,{v:1,id:'hello',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg']);
            const before=m.snapshot();
            const bad=await run(session,req(session,hello.result.revision,[indexItem('1.2','first'),svgItem(t,'bad','<svg viewBox="0 0 1 1"><script/></svg>')],'bad'));
            assert.equal(bad.error.code,'UNSAFE_CONTENT');assert.deepEqual(m.snapshot(),before);assert.equal(m.c.undoStack.length,0);
            const items=[svgItem(t,'first_svg'),indexItem('1.9','same_note'),svgItem({kind:'editor-edge',at:'end'})];
            const result=await cliCall(listener.port,session.token,{v:1,id:'mix',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items});
            assert.equal(result.result.sourceChanged,false);assert.equal(result.result.richItemsAdded,3);
            assert.match(result.result.insertedIds[2],/^spectral-media-[a-f0-9]{32}$/);
            const wire=sent.find(x=>x.type==='sipInsertNotes');
            assert.ok(wire.items[0].payload.tree);assert.equal(wire.items[0].payload.svg,undefined);
            assert.equal(wire.items[2].payload.svg,undefined);assert.equal(wire.items[1].payload.kind,'note');
            assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));assert.equal(m.c.undoStack.length,1);
            assert.ok(host.editorHtml.includes('🦉<svg'));assert.ok(host.editorHtml.indexOf('id="first_svg"')<host.editorHtml.indexOf('id="same_note"'));
            assert.ok(host.editorHtml.includes('A &amp; 🦉'));assert.ok(host.editorHtml.includes('aria-label="diagram &amp; &quot;label&quot;"'));
            const {stripMediaContextSuffix}=require('../lib/mediaContextEvidence');
            const inv=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            for(const [i,id] of [[0,'first_svg'],[2,result.result.insertedIds[2]]]){
                const a=inv.inventory.find(x=>x.id===id),raw=host.editorHtml.slice(a.editorRange.start,a.editorRange.end),c=a.mediaContext;
                assert.equal(c.sourceTextSha256,hash(m.source));assert.equal(c.identityAndPayload,'matches-declaration');
                assert.equal(c.canonicalPayloadVerified,true);assert.equal(stripMediaContextSuffix(raw).markup,prepareStaticSvg(items[i].payload,id).markup);
                assert.equal(stripMediaContextSuffix(raw).declaration,wire.items[i].mediaContext);
                assert.equal(stripMediaContextSuffix(raw).localDeclaration,wire.items[i].mediaAnchorContext);
                if(i===0){
                    assert.equal(c.localAnchor.binding,'matches-declaration');assert.equal(c.localAnchor.sourceNeighborhood,'matches-declaration');
                    assert.equal(c.localAnchor.currentUtf16Offset,Array.from(m.source.split('\r\n')[0]).slice(0,9).join('').length);
                }else assert.equal(c.localAnchor,undefined);
                assert.equal(wire.items[i].payload.tree.attrs.some(([k])=>k==='data-spectral-media-context'||k==='data-spectral-media-anchor-context'),false);
            }
            const fresh=await run(session,h(session,'media-fresh')),forged=await run(session,req(session,fresh.result.revision,[{...svgItem(t,'forged'),mediaContext:wire.items[0].mediaContext}],'media-forged'));
            assert.equal(forged.ok,false);assert.equal(m.c.undoStack.length,1);
            const forgedAnchor=await run(session,req(session,fresh.result.revision,[{...svgItem(t,'forged_anchor'),mediaAnchorContext:wire.items[0].mediaAnchorContext}],'media-anchor-forged'));
            assert.equal(forgedAnchor.ok,false);assert.equal(m.c.undoStack.length,1);
            // An invalid local typed tree, even if someone bypasses the
            // host planner, is refused before connected DOM mutation.
            const current=m.snapshot(),unsafe=prepareStaticSvg(svgItem(t,'evil').payload,'evil').tree;
            unsafe.children.push({tag:'script',attrs:[],children:['alert(1)']});
            const rejected=m.handle({type:'sipInsertNotes',requestId:'bad-tree',expected:current,items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'svg',id:'evil',tree:unsafe}}],
                anchors:[{kind:'edge',at:'end',rawHtmlOffset:current.editorHtml.length}]});
            assert.equal(rejected.ok,false);assert.equal(rejected.rejected,'UNSAFE_CONTENT');assert.deepEqual(rejected.snapshot,current);
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('explicit styled grant permits only typed literal explanations in a mixed indexed transaction, both ordinary grants remain narrow',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},sent=[];
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){sent.push(msg);bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'styled',name:'styled.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'};
        const options={positionKinds:['editor-edge','source','index'],indexSpaces:['source']};
        let listener;
        try{
            await assert.rejects(createNoteSession(adapter,{allowStyledText:true}),/capability/);
            for(const opts of [{},{allowSvg:true}]){
                const session=await createNoteSession(adapter,{...options,...opts}),hello=await run(session,h(session));
                assert.ok(!hello.result.payloadKinds.includes('styled-text'));
                const old=m.snapshot();
                assert.equal((await run(session,req(session,hello.result.revision,[styledItem(t,'denied')]))).error.code,'UNSUPPORTED_CONTENT');
                assert.deepEqual(m.snapshot(),old);session.revoke();
            }
            const session=await createNoteSession(adapter,{...options,allowSvg:true,allowStyledText:true});
            listener=await startSipLoopback(session);
            const hello=await cliCall(listener.port,session.token,{v:1,id:'hello-styled',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg','styled-text']);
            assert.deepEqual(hello.result.grants,['rich.insert']);
            const before=m.snapshot();
            // A mixed batch that ends with a low-contrast or unsupported
            // literal must leave even the preceding note uninserted.
            for(const [id,invalid] of [['contrast',styledItem(t,'bad','x',{foreground:'#AAAAAA',background:'#BBBBBB'})],
                ['control',styledItem(t,'bad','x\r\ny')],['overflow',styledItem(t,'bad','a'.repeat(73))]]){
                const bad=await run(session,req(session,hello.result.revision,[indexItem('1.2','first'),invalid],id));
                assert.equal(bad.error.code,id==='overflow'?'LIMIT':'UNSAFE_CONTENT');assert.deepEqual(m.snapshot(),before);
                assert.equal(m.c.undoStack.length,0);
            }
            const items=[styledItem(t,'first_expl'),indexItem('1.9','same_note'),svgItem(t,'same_diagram'),styledItem({kind:'editor-edge',at:'end'})];
            const result=await cliCall(listener.port,session.token,{v:1,id:'mixed-expl',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items});
            assert.equal(result.result.sourceChanged,false);assert.equal(result.result.sourceBytesAdded,0);assert.equal(result.result.richItemsAdded,4);
            assert.match(result.result.insertedIds[3],/^spectral-media-[a-f0-9]{32}$/);
            const wire=sent.find(x=>x.type==='sipInsertNotes');
            assert.deepEqual(wire.items.map(x=>x.payload.kind),['svg','note','svg','svg']);
            assert.ok(wire.items[0].payload.tree);assert.equal(wire.items[0].payload.text,undefined);assert.equal(wire.items[0].payload.style,undefined);
            assert.ok(host.editorHtml.includes('&lt;b&gt; 日本語 🦉'));assert.ok(!host.editorHtml.includes('<b>'));
            assert.ok(host.editorHtml.includes('text-decoration="underline" white-space="pre"'));
            assert.ok(host.editorHtml.indexOf('id="first_expl"')<host.editorHtml.indexOf('id="same_note"'));
            assert.ok(host.editorHtml.indexOf('id="same_note"')<host.editorHtml.indexOf('id="same_diagram"'));
            assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));assert.equal(m.c.undoStack.length,1);
            const inv=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            for(const id of ['first_expl',result.result.insertedIds[3]]){
                const a=inv.inventory.find(x=>x.id===id);assert.equal(a.mediaContext.kind,'styled-text');
                assert.equal(a.mediaContext.identityAndPayload,'matches-declaration');assert.equal(a.mediaContext.sourceText,'matches-declaration');
                assert.equal(a.styledExplanation.text,items[0].payload.text);
                if(id==='first_expl')assert.equal(a.mediaContext.localAnchor.sourceNeighborhood,'matches-declaration');else assert.equal(a.mediaContext.localAnchor,undefined);
            }
            const save=await run(session,{...h(session,'save-denied'),op:'save',doc:session.doc,baseRevision:result.result.revision});
            assert.equal(save.error.code,'FORBIDDEN');
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('explicit inline PNG grant uses independently re-encoded typed image descriptor in an exact mixed indexed transaction',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},sent=[];
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){sent.push(msg);bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'png',name:'png.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'},options={positionKinds:['editor-edge','source','index'],indexSpaces:['source']};
        let listener;
        try{
            await assert.rejects(createNoteSession(adapter,{allowPng:true}),/capability/);
            for(const opts of [{},{allowSvg:true},{allowSvg:true,allowStyledText:true}]){
                const session=await createNoteSession(adapter,{...options,...opts}),hello=await run(session,h(session));
                assert.ok(!hello.result.payloadKinds.includes('media'));assert.equal(hello.result.limits.assetBytes,0);
                const before=m.snapshot();assert.equal((await run(session,req(session,hello.result.revision,[pngItem(t,'denied')]))).error.code,'UNSUPPORTED_CONTENT');
                assert.deepEqual(m.snapshot(),before);session.revoke();
            }
            const session=await createNoteSession(adapter,{...options,allowSvg:true,allowStyledText:true,allowPng:true});
            listener=await startSipLoopback(session);
            const hello=await cliCall(listener.port,session.token,{v:1,id:'hello-png',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg','styled-text','media']);assert.deepEqual(hello.result.grants,['rich.insert']);
            assert.equal(hello.result.limits.assetBytes,393216);assert.equal(hello.result.limits.sessionAssetBytes,0);
            const before=m.snapshot(),good=pngItem(t,'image');
            const wrongHash=JSON.parse(JSON.stringify(good));wrongHash.payload.asset.sha256='0'.repeat(64);
            const hostile=pngItem(t,'evil',Buffer.from('<svg onload="bad()"/>'));
            const staged={...good,payload:{...good.payload,asset:{kind:'staged',handle:'other'}}};
            const audio={...good,payload:{...good.payload,presentation:'audio'}};
            const otherMime={...good,payload:{...good.payload,asset:{...good.payload.asset,mime:'image/svg+xml'}}};
            const named={...good,payload:{...good.payload,filename:'path.png'}};
            for(const [id,bad,code] of [['hash',wrongHash,'UNSAFE_CONTENT'],['hostile',hostile,'UNSAFE_CONTENT'],['staged',staged,'UNSUPPORTED_CONTENT'],
                ['audio',audio,'UNSUPPORTED_CONTENT'],['other-mime',otherMime,'UNSUPPORTED_CONTENT'],['filename',named,'UNSUPPORTED_CONTENT']]){
                const r=await run(session,req(session,hello.result.revision,[indexItem('1.2','first'),bad],id));
                assert.equal(r.error.code,code,JSON.stringify(r));assert.deepEqual(m.snapshot(),before);assert.equal(m.c.undoStack.length,0);
            }
            const items=[good,indexItem('1.9','same_note'),svgItem(t,'same_diagram'),styledItem(t,'same_card'),pngItem({kind:'editor-edge',at:'end'})];
            const r=await cliCall(listener.port,session.token,{v:1,id:'mixed-png',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items});
            assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.result.sourceChanged,false);assert.equal(r.result.sourceBytesAdded,0);assert.equal(r.result.richItemsAdded,5);
            const wire=sent.find(x=>x.type==='sipInsertNotes');
            assert.deepEqual(wire.items.map(x=>x.payload.kind),['png','note','svg','svg','png']);
            assert.deepEqual(Object.keys(wire.items[0].payload).sort(),['alt','base64','height','id','kind','width']);
            const {prepareInlinePng}=require('../lib/sipInlinePng'),prepared=prepareInlinePng(good.payload,'image');
            assert.deepEqual(wire.items[0].payload,prepared.descriptor);assertCapturedMedia(host.editorHtml,m.source,prepared,'image','png');
            assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));assert.equal(m.c.undoStack.length,1);
            assert.ok(host.editorHtml.indexOf('id="image"')<host.editorHtml.indexOf('id="same_note"'));
            const inv=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            const png=inv.inventory.find(x=>x.id==='image');assert.equal(png.kind,'img');assert.equal(png.anchor.sourceStartRange[0],10);
            const thumbnail=require('../lib/reviewPngThumbnail').previewPngThumbnail(host.editorHtml,png);assert.equal(thumbnail.state,'raster');assert.equal(thumbnail.previewHash,prepared.canonicalSha256);
            const save=await run(session,{...h(session,'save-denied'),op:'save',doc:session.doc,baseRevision:r.result.revision});assert.equal(save.error.code,'FORBIDDEN');
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('explicit inline WAV grant uses exact native audio and rejects old image grants, forged descriptors and bad mixed batches',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},sent=[],recovery=[];
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){sent.push(msg);const r=m.handle(msg);
            if(msg.type==='sipInsertNotes'&&r.ok&&msg.items.some(x=>x.payload.id==='tamper'))r.snapshot.editorHtml=r.snapshot.editorHtml.replace('id="tamper"','id="changed"');
            bridge.receive(r);return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'wav',name:'audio.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;},
            recoverSnapshot:async(source,snapshot)=>recovery.push({source,snapshot})});
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'},opts={positionKinds:['editor-edge','source','index'],indexSpaces:['source'],allowSvg:true,allowStyledText:true,allowPng:true};
        let listener;
        try{
            await assert.rejects(createNoteSession(adapter,{allowWav:true}),/capability/);
            const old=await createNoteSession(adapter,opts),oldHello=await run(old,h(old)),before=m.snapshot();
            assert.equal((await run(old,req(old,oldHello.result.revision,[wavItem(t,'denied')]))).error.code,'UNSUPPORTED_CONTENT');
            assert.deepEqual(m.snapshot(),before);old.revoke();
            const session=await createNoteSession(adapter,{...opts,allowWav:true});listener=await startSipLoopback(session);
            const hello=await cliCall(listener.port,session.token,{v:1,id:'hello-wav',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg','styled-text','media']);assert.deepEqual(hello.result.grants,['rich.insert']);
            const good=wavItem(t,'audio'),bad=wavItem(t,'invalid',Buffer.from('not RIFF')),named={...good,payload:{...good.payload,filename:'a.wav'}};
            for(const [id,item,code] of [['bad',bad,'UNSAFE_CONTENT'],['named',named,'UNSUPPORTED_CONTENT']]){
                const r=await run(session,req(session,hello.result.revision,[indexItem('1.2','note'),item],id));
                assert.equal(r.error.code,code);assert.deepEqual(m.snapshot(),before);assert.equal(m.c.undoStack.length,0);
            }
            const prepared=require('../lib/sipInlineWav').prepareInlineWav(good.payload,'audio'),anchors=planNoteTransaction(m.source,before.editorHtml,[good]);
            for(const payload of [{...prepared.descriptor,frames:999},{...prepared.descriptor,autoplay:true},{...prepared.descriptor,base64:'https://example.invalid'}]){
                const r=m.handle({type:'sipInsertNotes',requestId:'forged',expected:before,items:[{target:t,payload}],anchors});
                assert.equal(r.ok,false);assert.deepEqual(r.snapshot,before);
            }
            const items=[good,indexItem('1.9','note'),pngItem(t,'image'),svgItem(t,'diagram'),wavItem({kind:'editor-edge',at:'end'})];
            const r=await cliCall(listener.port,session.token,{v:1,id:'mixed-wav',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items});
            assert.equal(r.ok,true,JSON.stringify(r));assert.equal(r.result.richItemsAdded,5);assert.equal(r.result.sourceBytesAdded,0);
            const wire=sent.find(x=>x.type==='sipInsertNotes');
            assert.deepEqual(wire.items.map(x=>x.payload.kind),['wav','note','png','svg','wav']);assert.deepEqual(wire.items[0].payload,prepared.descriptor);
            assertCapturedMedia(host.editorHtml,m.source,prepared,'audio','wav');assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));assert.equal(m.c.undoStack.length,1);
            const inv=inspectEditorHtml('<div id="editor">'+host.editorHtml+'</div>',{sourceText:m.source,sourceByteHash:hash(m.source)});
            assert.equal(inv.inventory.find(a=>a.id==='audio').kind,'audio');assert.equal(inv.projectionVerified,true);
            const denied=await run(session,{...h(session,'save-denied'),op:'save',doc:session.doc,baseRevision:r.result.revision});assert.equal(denied.error.code,'FORBIDDEN');
            const prior=host.editorHtml,tampered=await run(session,req(session,r.result.revision,[wavItem(t,'tamper')],'tamper'));
            assert.equal(tampered.error.code,'STATE_UNCERTAIN');assert.equal(session.isRevoked(),true);assert.equal(host.editorHtml,prior);
            assert.equal(recovery.length,1);assert.equal(recovery[0].source,m.source);assert.ok(recovery[0].snapshot.editorHtml.includes('id="changed"'));assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('explicit staged media grant streams exact validated bytes through real CLI, replays safely and inserts beyond one frame atomically',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1};let now=0;
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){bridge.receive(m.handle(msg));return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'stage',name:'stage.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;}});
        const opts={positionKinds:['editor-edge','source','index'],indexSpaces:['source'],allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,now:()=>now};
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'},assetBytes=require('./sip-inline-wav-tests').wav({channels:2,sampleRate:48000,frames:98000});
        const dec={mime:'audio/wav',bytes:assetBytes.length,sha256:hash(assetBytes)};
        const staged=(handle,id,presentation='audio')=>({target:t,payload:{kind:'media',presentation,alt:'Audio literal 🦉',asset:{kind:'staged',handle},id}});
        let listener;
        try{
            await assert.rejects(createNoteSession(adapter,{allowStage:true}),/capability/);
            const old=await createNoteSession(adapter,opts),oldHello=await run(old,h(old)),original=m.snapshot();
            assert.equal((await run(old,{...h(old,'no-stage'),op:'asset.begin',doc:old.doc,...dec})).error.code,'FORBIDDEN');
            assert.equal((await run(old,req(old,oldHello.result.revision,[staged('unknown','denied')]))).error.code,'UNSUPPORTED_CONTENT');old.revoke();
            const s=await createNoteSession(adapter,{...opts,allowStage:true});listener=await startSipLoopback(s);
            const hello=await cliCall(listener.port,s.token,{v:1,id:'hello-stage',op:'hello'});
            assert.deepEqual(hello.result.grants,['rich.insert','asset.stage']);assert.equal(hello.result.limits.sessionAssetBytes,1572864);
            const begin={...h(s,'begin'),op:'asset.begin',doc:s.doc,...dec};
            assert.equal((await run(s,{...begin,token:'A'.repeat(43)})).error.code,'UNAUTHORIZED');
            assert.equal((await run(s,{...begin,id:'wrong-doc',doc:'other'})).error.code,'UNKNOWN_DOC');
            const a=await cliCall(listener.port,s.token,{v:1,id:'begin',op:'asset.begin',doc:s.doc,...dec});
            assert.deepEqual(await run(s,begin),a);assert.equal((await run(s,{...begin,sha256:'0'.repeat(64)})).error.code,'ID_CONFLICT');
            const handle=a.result.handle;assert.equal((await run(s,req(s,hello.result.revision,[staged(handle,'early')],'early'))).error.code,'BAD_ASSET');
            const chunk={...h(s,'chunk-1'),op:'asset.chunk',doc:s.doc,handle,offset:0,base64:assetBytes.subarray(0,12345).toString('base64')};
            let q={...chunk};delete q.token;const c=await cliCall(listener.port,s.token,q);assert.equal(c.result.nextOffset,12345);
            assert.deepEqual(await run(s,chunk),c);assert.equal((await run(s,{...chunk,id:'overlap'})).error.code,'BAD_ASSET');
            assert.equal((await run(s,{...h(s,'incomplete'),op:'asset.seal',doc:s.doc,handle})).error.code,'BAD_ASSET');
            const last=await cliCall(listener.port,s.token,{v:1,id:'chunk-2',op:'asset.chunk',doc:s.doc,handle,offset:12345,base64:assetBytes.subarray(12345).toString('base64')});
            assert.equal(last.result.nextOffset,assetBytes.length);
            const sealed=await cliCall(listener.port,s.token,{v:1,id:'seal',op:'asset.seal',doc:s.doc,handle});
            assert.deepEqual(sealed.result,{handle,...dec});assert.deepEqual(await run(s,{...h(s,'seal'),op:'asset.seal',doc:s.doc,handle}),sealed);
            const pngBytes=require('./review-png-thumbnail-tests').png(),pngDecl={mime:'image/png',bytes:pngBytes.length,sha256:hash(pngBytes)};
            const pngReserve=await cliCall(listener.port,s.token,{v:1,id:'begin-png',op:'asset.begin',doc:s.doc,...pngDecl});
            const pngHandle=pngReserve.result.handle;
            await cliCall(listener.port,s.token,{v:1,id:'chunk-png',op:'asset.chunk',doc:s.doc,handle:pngHandle,offset:0,base64:pngBytes.toString('base64')});
            assert.deepEqual((await cliCall(listener.port,s.token,{v:1,id:'seal-png',op:'asset.seal',doc:s.doc,handle:pngHandle})).result,{handle:pngHandle,...pngDecl});
            assert.deepEqual(m.snapshot(),original);assert.equal(m.c.undoStack.length,0);
            // Cross-session handle is inaccessible even if the new token
            // separately grants staging; exact previous doc cannot be used.
            const other=await createNoteSession(adapter,{...opts,allowStage:true}),otherHello=await run(other,h(other));
            assert.equal((await run(other,req(other,otherHello.result.revision,[staged(handle,'cross')]))).error.code,'BAD_ASSET');other.revoke();
            assert.equal((await run(s,req(s,'stale',[staged(handle,'stale')],'stale'))).error.code,'STALE_REVISION');
            assert.equal((await run(s,req(s,hello.result.revision,[staged(handle,'wrong','image')],'wrong-media'))).error.code,'BAD_ASSET');
            const tooMany=Array.from({length:5},(_,i)=>staged(handle,'oversize'+i));
            assert.equal((await run(s,req(s,hello.result.revision,tooMany,'expanded-limit'))).error.code,'LIMIT');assert.deepEqual(m.snapshot(),original);
            // Three copies expand to >1 MiB of verified inline media from
            // a compact request, below the independent 2 MiB markup cap.
            const items=[staged(handle,'staged_1'),indexItem('1.9','stage-note'),staged(handle,'staged_2'),staged(handle,'staged_3'),staged(pngHandle,'staged_image','image'),pngItem(t,'inline_image')];
            const insert={v:1,id:'insert-staged',op:'insert',doc:s.doc,baseRevision:hello.result.revision,items};
            const r=await cliCall(listener.port,s.token,insert);assert.equal(r.result.sourceBytesAdded,0);assert.equal(r.result.richItemsAdded,6);
            assert.ok(host.editorHtml.length>1048576);assert.equal(m.c.undoStack.length,1);assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
            for(const id of ['staged_1','staged_2','staged_3']){
                const expected=require('../lib/sipInlineWav').prepareInlineWav({...staged(handle,id).payload,asset:{kind:'inline',mime:dec.mime,base64:assetBytes.toString('base64'),sha256:dec.sha256}},id);
                assertCapturedMedia(host.editorHtml,m.source,expected,id,'wav');
            }
            const expectedImage=require('../lib/sipInlinePng').prepareInlinePng({...staged(pngHandle,'staged_image','image').payload,asset:{kind:'inline',mime:pngDecl.mime,base64:pngBytes.toString('base64'),sha256:pngDecl.sha256}},'staged_image');
            assertCapturedMedia(host.editorHtml,m.source,expectedImage,'staged_image','png');
            const after=m.snapshot();assert.deepEqual(await run(s,{...insert,token:s.token}),r);assert.deepEqual(m.snapshot(),after);
            now=300000;assert.equal(s.isRevoked(),false);
            // Old receipts remain historical; new request cannot recreate
            // or extend an expired handle and cannot insert again.
            assert.deepEqual(await run(s,begin),a);
            assert.equal((await run(s,req(s,r.result.revision,[staged(handle,'expired')],'expired'))).error.code,'BAD_ASSET');
            assert.deepEqual(m.snapshot(),after);
            const forbidden=await run(s,{...h(s,'save'),op:'save',doc:s.doc,baseRevision:r.result.revision});assert.equal(forbidden.error.code,'FORBIDDEN');
            s.revoke();assert.equal((await run(s,begin)).error.code,'SESSION_EXPIRED');
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('explicit larger staged WAV grant reaches trusted descriptor, rejects inline and forged marker, preserves exact source and recovers tampered receipt',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},recovery=[],sent=[];
        let tamper=false,bridge;bridge=createSipEditorBridge({async postMessage(msg){sent.push(msg);const r=m.handle(msg);
            if(tamper&&msg.type==='sipInsertNotes'&&r.ok)r.snapshot.editorHtml=r.snapshot.editorHtml.replace('id="tamper_large"','id="changed_large"');
            bridge.receive(r);return true;}});
        const adapter=createSipEditorAdapter({document:doc,identity:'larger-stage',name:'large.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;host.sipEpoch=s.epoch;},
            recoverSnapshot:async(source,snapshot)=>recovery.push({source,snapshot})});
        const opts={positionKinds:['index'],indexSpaces:['source'],allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowStage:true};
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'},bytes=require('./sip-inline-wav-tests').wav({sampleRate:16000,frames:480000});
        const definition={mime:'audio/wav',bytes:bytes.length,sha256:hash(bytes)},direct=wavItem(t,'long_inline',bytes);let listener;
        try{
            const session=await createNoteSession(adapter,opts);listener=await startSipLoopback(session);const hello=await cliCall(listener.port,session.token,{v:1,id:'hello-large',op:'hello'});
            assert.equal(hello.result.limits.assetBytes,1048576);const before=m.snapshot();
            for(const fake of [req(session,hello.result.revision,[direct],'too-large-inline'),req(session,hello.result.revision,[{...wavItem(t,'fake'),stagedMedia:true}],'fake-marker')]){
                const r=await run(session,fake);assert.ok(!r.ok&&['LIMIT','BAD_REQUEST'].includes(r.error.code));assert.deepEqual(m.snapshot(),before);
            }
            const a=await cliCall(listener.port,session.token,{v:1,id:'begin-large',op:'asset.begin',doc:session.doc,...definition}),handle=a.result.handle;
            for(let offset=0;offset<bytes.length;){
                const b=bytes.subarray(offset,offset+300000),r=await cliCall(listener.port,session.token,{v:1,id:'chunk-'+offset,op:'asset.chunk',doc:session.doc,handle,offset,base64:b.toString('base64')});
                assert.equal(r.result.nextOffset,offset+b.length);offset=r.result.nextOffset;
            }
            assert.deepEqual((await cliCall(listener.port,session.token,{v:1,id:'seal-large',op:'asset.seal',doc:session.doc,handle})).result,{handle,...definition});
            assert.deepEqual(m.snapshot(),before);assert.equal(m.c.undoStack.length,0);
            const staged=(id)=>({target:t,payload:{kind:'media',presentation:'audio',alt:'long PCM',id,asset:{kind:'staged',handle}}});
            assert.equal((await run(session,req(session,hello.result.revision,[staged('too1'),staged('too2')],'big-batch'))).error.code,'LIMIT');
            assert.deepEqual(m.snapshot(),before);
            const descriptor=require('../lib/sipInlineWav').prepareStagedWav({...direct.payload,id:'bad',alt:'long PCM'},'bad').descriptor;
            const anchor=planNoteTransaction(m.source,before.editorHtml,[{...direct,payload:{...direct.payload,id:'bad'}}]);
            for(const p of [{...descriptor,kind:'wav'},{...descriptor,frames:1},{...descriptor,autoplay:true}]){
                const r=m.handle({type:'sipInsertNotes',requestId:'forged',expected:before,items:[{target:t,payload:p}],anchors:anchor});
                assert.equal(r.ok,false);assert.deepEqual(r.snapshot,before);
            }
            const r=await cliCall(listener.port,session.token,{v:1,id:'insert-large',op:'insert',doc:session.doc,baseRevision:hello.result.revision,items:[staged('long_audio'),indexItem('1.9','note')]});
            assert.equal(r.result.sourceBytesAdded,0);const wire=sent.find(x=>x.type==='sipInsertNotes');assert.equal(wire.items[0].payload.kind,'staged-wav');
            assert.equal(wire.items[0].payload.frames,480000);assert.equal(wire.items[0].payload.base64,bytes.toString('base64'));
            assert.ok(host.editorHtml.includes('id="long_audio" src="data:audio/wav;base64,'+bytes.toString('base64')));assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));assert.equal(m.c.undoStack.length,1);
            assert.ok(!host.editorHtml.includes(handle)&&!host.editorHtml.includes('staged-wav'));
            assertCapturedMedia(host.editorHtml,m.source,require('../lib/sipInlineWav').prepareStagedWav({...direct.payload,id:'long_audio',alt:'long PCM'},'long_audio'),'long_audio','wav');
            const prior=host.editorHtml;tamper=true;const failed=await run(session,req(session,r.result.revision,[staged('tamper_large')],'tamper'));
            assert.equal(failed.error.code,'STATE_UNCERTAIN');assert.equal(session.isRevoked(),true);assert.equal(host.editorHtml,prior);
            assert.equal(recovery.length,1);assert.equal(recovery[0].source,m.source);assert.ok(recovery[0].snapshot.editorHtml.includes('id="changed_large"'));
            assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
        }finally{if(listener)await listener.stop();bridge.dispose();}
    });
    test('PNG receipt tamper is uncertain and recoverable; malformed host descriptor cannot mutate the live editor',async()=>{
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},recovery=[];
        const t={kind:'index',space:'source',index:'1.9',affinity:'after-rich'},item=pngItem(t,'png_tamper'),before=m.snapshot();
        const prepared=require('../lib/sipInlinePng').prepareInlinePng(item.payload,item.payload.id);
        const anchor=planNoteTransaction(m.source,before.editorHtml,[item]);
        for(const p of [{...prepared.descriptor,base64:'https://invalid.example/x'},{...prepared.descriptor,width:100},{...prepared.descriptor,url:'x'}]){
            const r=m.handle({type:'sipInsertNotes',requestId:'fake',expected:before,items:[{target:t,payload:p}],anchors:anchor});
            assert.equal(r.ok,false);assert.deepEqual(r.snapshot,before);assert.equal(m.c.undoStack.length,0);
        }
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){
            const r=m.handle(msg);if(msg.type==='sipInsertNotes'&&r.ok)r.snapshot.editorHtml=r.snapshot.editorHtml.replace('alt="Raster &amp; &quot;label&quot; 🦉"','alt="changed"');
            bridge.receive(r);return true;
        }});
        const adapter=createSipEditorAdapter({document:doc,identity:'tamper',name:'png.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;},
            recoverSnapshot:async(source,snapshot)=>recovery.push({source,snapshot})});
        try{
            const session=await createNoteSession(adapter,{allowSvg:true,allowStyledText:true,allowPng:true,positionKinds:['index'],indexSpaces:['source']});
            const hello=await run(session,h(session)),r=await run(session,req(session,hello.result.revision,[item]));
            assert.equal(r.error.code,'STATE_UNCERTAIN');assert.equal(session.isRevoked(),true);assert.equal(host.editorHtml,before.editorHtml);
            assert.equal(recovery.length,1);assert.equal(recovery[0].source,m.source);assert.ok(recovery[0].snapshot.editorHtml.includes('alt="changed"'));
            assert.equal(m.raw(),m.source.replace(/\r\n/g,'\n'));
        }finally{bridge.dispose();}
    });
    test('actual typed media host refuses tampered whole or local capture receipt and preserves separate disputed draft',async()=>{
        for(const field of ['data-spectral-media-context','data-spectral-media-anchor-context']){
        const m=indexedWebview(),host={plainText:m.source,editorHtml:m.snapshot().editorHtml},doc={getText:()=>m.source,version:1},recovered=[];
        let bridge;bridge=createSipEditorBridge({async postMessage(msg){
            const r=m.handle(msg);
            if(msg.type==='sipInsertNotes'&&r.ok)r.snapshot.editorHtml=r.snapshot.editorHtml.replace(new RegExp(' '+field+'="[^"]+"'),'');
            bridge.receive(r);return true;
        }});
        const original=host.editorHtml,adapter=createSipEditorAdapter({document:doc,identity:'media',name:'fixture.js',bridge,enqueueEdit:fn=>Promise.resolve().then(fn),
            getHostState:()=>host,projectSource,isCurrent:()=>true,acceptSnapshot:(_h,s)=>{host.editorHtml=s.editorHtml;},
            recoverSnapshot:async(source,snapshot)=>recovered.push({source,snapshot})});
        try{
            const session=await createNoteSession(adapter,{allowSvg:true,positionKinds:['index'],indexSpaces:['source']}),hello=await run(session,h(session));
            const r=await run(session,req(session,hello.result.revision,[svgItem({kind:'index',space:'source',index:'1.3',affinity:'after-rich'},'tampered')]));
            assert.equal(r.ok,false);assert.equal(r.error.code,'STATE_UNCERTAIN');assert.equal(host.editorHtml,original);
            assert.equal(recovered.length,1);assert.equal(recovered[0].source,m.source);assert.equal(session.isRevoked(),true);
        }finally{bridge.dispose();}
        }
    });
    test('actual provider separately granted Save through real CLI confirms exact source/companion, no-op/replay and safe refusals',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-sip-save-provider-'));
        let provider,client,token,dirty=false,companionDirty=false,saveCalls=0,applied=0,consent=false;
        const uri=p=>({scheme:'file',path:p,fsPath:p,toString:()=>p,with:x=>uri(x.path)});
        const source=uri(path.join(dir,'fixture.js')),companion=source.path+'.html',warnings=[];
        const doc={uri:source,getText:()=>src,version:1,get isDirty(){return dirty;},isUntitled:false,async save(){saveCalls++;throw Error('remote Save must not write dirty source');}};
        const mock={Uri:{joinPath:(base,...parts)=>uri(path.join(base.path,...parts))},
            workspace:{textDocuments:[{uri:uri(companion),get isDirty(){return companionDirty;}}],onDidChangeTextDocument(){return {dispose(){}};},fs:{readFile:u=>fs.readFile(u.fsPath),writeFile:(u,b)=>fs.writeFile(u.fsPath,b)},
                async applyEdit(){applied++;throw Error('unexpected source edit');}},
            env:{clipboard:{async writeText(t){token=t;}}},window:{
                async showWarningMessage(m){warnings.push(m);return consent&&m.startsWith('Start a local SIP')?'Start and copy token':undefined;},
                showInformationMessage(){},showErrorMessage(m){warnings.push(m);},setStatusBarMessage(){}}};
        const entry=path.join(__dirname,'../extension.js'),localRequire=Module.createRequire(entry);
        const api=new Function('require','module',await fs.readFile(entry,'utf8')+'\nreturn {SpectralWebEditorProvider};')(n=>n==='vscode'?mock:localRequire(n),{exports:{}});
        try{
            const disk=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from(src)]);
            await fs.writeFile(source.path,disk);
            provider=new api.SpectralWebEditorProvider({extensionUri:uri(path.dirname(entry))});
            provider.getWebviewHtml=(_w,_d,html)=>html;
            let model;
            const view={onDidReceiveMessage(fn){this.receive=fn;},async postMessage(message){
                if(message.type==='sipSnapshot'||message.type==='sipInsertNotes') await this.receive(model.handle(message));
                return true;
            }};
            const panel={active:true,webview:view,onDidDispose(fn){this.close=fn;}};
            await provider.resolveCustomTextEditor(doc,panel);model=actualWebview(view.html,projection);
            await provider.startActiveSipNoteSession({allowSave:true});assert.equal(token,undefined);
            consent=true;await provider.startActiveSipNoteSession({allowSave:true});
            const ctl=provider.sipControls.get(source.toString());let port=ctl.listener.port;
            assert.ok(warnings.some(m=>m.includes('session with Save')&&m.includes('No source editing')));
            let hello=await cliCall(port,token,{v:1,id:'hello',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note']);
            assert.deepEqual(hello.result.grants,['rich.insert','document.save']);
            const insert=await cliCall(port,token,{v:1,id:'insert',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[item('end','save this 🦉','to_save')]});
            await assert.rejects(fs.stat(companion),{code:'ENOENT'});
            client=await loopbackClient(port);
            let request={v:1,id:'save',op:'save',doc:hello.result.doc,baseRevision:insert.result.revision};
            dirty=true;
            const denied=await client.send({...request,id:'dirty',token});
            assert.equal(denied.error.code,'SAVE_REQUIRES_USER');assert.equal(denied.error.saveState.rich,'not-attempted');
            assert.equal(saveCalls,0);await assert.rejects(fs.stat(companion),{code:'ENOENT'});
            dirty=false;companionDirty=true;
            assert.equal((await client.send({...request,id:'dirty-companion',token})).error.code,'SAVE_REQUIRES_USER');
            companionDirty=false;
            const state=provider.stateByDocument.get(source.toString());state.sipSaveRequiresReview=true;
            assert.equal((await client.send({...request,id:'review-required',token})).error.code,'SAVE_REQUIRES_USER');
            state.sipSaveRequiresReview=false;
            const saved=await cliCall(port,token,request);
            assert.deepEqual(saved.result,{doc:hello.result.doc,revision:insert.result.revision,savedRevision:insert.result.revision,name:'fixture.js',
                source:'already-current',rich:'saved',status:'saved'});
            const canonical=await fs.readFile(companion),stat=await fs.stat(companion,{bigint:true});
            assert.ok(canonical.toString('utf8').includes('id="to_save"'));
            assert.deepEqual(await fs.readFile(source.path),disk);assert.equal(applied,0);assert.equal(saveCalls,0);
            assert.deepEqual(await client.send({...request,token}),saved,'identical request replay is recorded');
            const noop=await cliCall(port,token,{...request,id:'no-op'});
            assert.equal(noop.result.status,'already-saved');assert.equal(noop.result.rich,'already-current');
            assert.equal((await fs.stat(companion,{bigint:true})).mtimeNs,stat.mtimeNs);
            assert.deepEqual(await fs.readFile(companion),canonical);
            client.close();await provider.stopActiveSipNoteSession();await provider.startActiveSipNoteSession({allowSave:true,allowSvg:true});
            port=ctl.listener.port;client=await loopbackClient(port);
            hello=await cliCall(port,token,{v:1,id:'hello-diagram',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg']);assert.ok(warnings.some(m=>m.includes('diagram session with Save')));
            request={...request,doc:hello.result.doc,baseRevision:hello.result.revision};
            const next=await cliCall(port,token,{v:1,id:'second',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[item('end','keep me','second_note'),svgItem({kind:'editor-edge',at:'end'},'saved_diagram')]});
            const stale=await client.send({...request,id:'stale',token});
            assert.equal(stale.error.code,'STALE_REVISION');
            const replaced=await cliCall(port,token,{...request,id:'save-replaced',baseRevision:next.result.revision});
            assert.equal(replaced.result.rich,'saved');
            assert.ok((await fs.readFile(companion,'utf8')).includes('second_note'));
            assert.ok((await fs.readFile(companion,'utf8')).includes('id="saved_diagram"'));
            assert.equal(await provider.loadInitialEditorHtml(doc),model.snapshot().editorHtml,'normal reopen retains saved SVG');
            const deniedStyled=await client.send({v:1,id:'styled-not-granted',op:'insert',token,doc:hello.result.doc,baseRevision:next.result.revision,items:[styledItem({kind:'editor-edge',at:'end'},'not_granted')]});
            assert.equal(deniedStyled.error.code,'UNSUPPORTED_CONTENT');
            client.close();await provider.stopActiveSipNoteSession();
            // Separate local confirmation, not an extension of the older
            // Diagram grant. No implicit Save: it still needs a save frame.
            consent=false;token=undefined;
            await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowSave:true});assert.equal(token,undefined);
            consent=true;await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowSave:true});
            port=ctl.listener.port;client=await loopbackClient(port);
            hello=await cliCall(port,token,{v:1,id:'hello-explanation',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg','styled-text']);
            assert.deepEqual(hello.result.grants,['rich.insert','document.save']);
            assert.ok(warnings.some(m=>m.includes('explanation session with Save')&&m.includes('bounded styled literal')));
            const staged=await cliCall(port,token,{v:1,id:'styled-save-insert',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,
                items:[styledItem({kind:'editor-edge',at:'end'},'saved_explanation')]});
            assert.equal(staged.result.sourceChanged,false);
            assert.ok(!(await fs.readFile(companion,'utf8')).includes('saved_explanation'));
            request={...request,doc:hello.result.doc,baseRevision:staged.result.revision};
            const savedStyled=await cliCall(port,token,{...request,id:'save-explanation'});
            assert.equal(savedStyled.result.rich,'saved');
            const stored=await fs.readFile(companion,'utf8');
            assert.ok(stored.includes('id="saved_explanation"')&&stored.includes('text-decoration="underline"'));
            assert.equal(await provider.loadInitialEditorHtml(doc),model.snapshot().editorHtml,'normal reopen retains styled explanation exactly');
            const savedInv=inspectEditorHtml(stored,{sourceText:src,sourceByteHash:hash(src)});
            const styled=savedInv.inventory.find(x=>x.id==='saved_explanation');
            assert.equal(styled.mediaContext.kind,'styled-text');assert.equal(styled.mediaContext.identityAndPayload,'matches-declaration');assert.ok(styled.styledExplanation);
            assert.equal(savedInv.inventory.find(x=>x.id==='saved_diagram').mediaContext.canonicalPayloadVerified,true);
            assert.deepEqual(await fs.readFile(source.path),disk);
            const deniedImage=await client.send({v:1,id:'png-not-granted',op:'insert',token,doc:hello.result.doc,baseRevision:staged.result.revision,items:[pngItem({kind:'editor-edge',at:'end'},'not_granted_png')]});
            assert.equal(deniedImage.error.code,'UNSUPPORTED_CONTENT');
            client.close();await provider.stopActiveSipNoteSession();consent=false;token=undefined;
            await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowSave:true});assert.equal(token,undefined);
            consent=true;await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowSave:true});
            port=ctl.listener.port;client=await loopbackClient(port);hello=await cliCall(port,token,{v:1,id:'hello-image',op:'hello'});
            assert.deepEqual(hello.result.payloadKinds,['note','svg','styled-text','media']);assert.ok(warnings.some(m=>m.includes('bounded inline static PNG')));
            const savedImage=pngItem({kind:'editor-edge',at:'end'},'saved_png');
            const imageInsert=await cliCall(port,token,{v:1,id:'png-insert',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[savedImage]});
            assert.equal(imageInsert.ok,true,JSON.stringify(imageInsert));assert.ok(!(await fs.readFile(companion,'utf8')).includes('saved_png'));
            request={...request,doc:hello.result.doc,baseRevision:imageInsert.result.revision};
            const imageSave=await cliCall(port,token,{...request,id:'save-image'});assert.equal(imageSave.result.rich,'saved');
            const imageStored=await fs.readFile(companion,'utf8');
            assertCapturedMedia(require('../lib/spectralwebCore').extractEditorInnerHtml(imageStored),src,require('../lib/sipInlinePng').prepareInlinePng(savedImage.payload,'saved_png'),'saved_png','png',false);
            assert.equal(await provider.loadInitialEditorHtml(doc),model.snapshot().editorHtml,'normal reopen retains PNG exactly');assert.deepEqual(await fs.readFile(source.path),disk);
            const deniedAudio=await client.send({v:1,id:'wav-not-granted',op:'insert',token,doc:hello.result.doc,baseRevision:imageInsert.result.revision,items:[wavItem({kind:'editor-edge',at:'end'},'not_granted_wav')]});
            assert.equal(deniedAudio.error.code,'UNSUPPORTED_CONTENT');
            client.close();await provider.stopActiveSipNoteSession();consent=false;token=undefined;
            await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowSave:true});assert.equal(token,undefined);
            consent=true;await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowSave:true});
            port=ctl.listener.port;client=await loopbackClient(port);hello=await cliCall(port,token,{v:1,id:'hello-audio',op:'hello'});
            assert.ok(warnings.some(m=>m.includes('bounded inline PNG and PCM WAV audio')));
            const savedAudio=wavItem({kind:'editor-edge',at:'end'},'saved_audio');
            const audioInsert=await cliCall(port,token,{v:1,id:'wav-insert',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[savedAudio]});
            assert.equal(audioInsert.ok,true,JSON.stringify(audioInsert));assert.ok(!(await fs.readFile(companion,'utf8')).includes('saved_audio'));
            request={...request,doc:hello.result.doc,baseRevision:audioInsert.result.revision};
            const audioSave=await cliCall(port,token,{...request,id:'save-audio'});assert.equal(audioSave.result.rich,'saved');
            const audioStored=await fs.readFile(companion,'utf8');
            assertCapturedMedia(require('../lib/spectralwebCore').extractEditorInnerHtml(audioStored),src,require('../lib/sipInlineWav').prepareInlineWav(savedAudio.payload,'saved_audio'),'saved_audio','wav',false);
            assert.equal(await provider.loadInitialEditorHtml(doc),model.snapshot().editorHtml,'normal reopen retains audio exactly');assert.deepEqual(await fs.readFile(source.path),disk);
            const noStage=await client.send({v:1,id:'old-audio-no-stage',op:'asset.begin',token,doc:hello.result.doc,mime:'audio/wav',bytes:60,sha256:'0'.repeat(64)});
            assert.equal(noStage.error.code,'FORBIDDEN');client.close();await provider.stopActiveSipNoteSession();consent=false;token=undefined;
            await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowStage:true,allowSave:true});assert.equal(token,undefined);
            consent=true;await provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowStage:true,allowSave:true});
            port=ctl.listener.port;client=await loopbackClient(port);hello=await cliCall(port,token,{v:1,id:'hello-stage-save',op:'hello'});
            assert.ok(hello.result.grants.includes('asset.stage')&&hello.result.grants.includes('document.save'));
            assert.ok(warnings.some(m=>m.includes('staged WAV up to 1 MiB and 30 seconds')));
            const beforeStage=await fs.readFile(companion),stagedBytes=require('./sip-inline-wav-tests').wav({sampleRate:16000,frames:480000}),definition={mime:'audio/wav',bytes:stagedBytes.length,sha256:hash(stagedBytes)};
            const wavFile=path.join(dir,'long audio.wav');await fs.writeFile(wavFile,stagedBytes);
            const stagedResult=await cliStage(port,token,hello.result.doc,null,wavFile);assert.deepEqual(await fs.readFile(wavFile),stagedBytes);
            const handle=stagedResult.asset.handle;assert.equal(stagedResult.doc,hello.result.doc);assert.equal(stagedResult.mime,definition.mime);
            assert.equal(stagedResult.bytes,definition.bytes);assert.equal(stagedResult.sha256,definition.sha256);assert.ok(stagedResult.expiresInSeconds>0);
            assert.deepEqual(await fs.readFile(companion),beforeStage);assert.deepEqual(await fs.readFile(source.path),disk);
            const stageItem={target:{kind:'editor-edge',at:'end'},payload:{kind:'media',presentation:'audio',alt:'stage',id:'saved_staged',asset:{kind:'staged',handle}}};
            const stageInsert=await cliCall(port,token,{v:1,id:'insert-stage',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[stageItem]});
            assert.equal(stageInsert.ok,true);assert.ok(!(await fs.readFile(companion,'utf8')).includes('saved_staged'));
            request={...request,doc:hello.result.doc,baseRevision:stageInsert.result.revision};
            assert.equal((await cliCall(port,token,{...request,id:'save-stage'})).result.rich,'saved');
            const stageStored=await fs.readFile(companion,'utf8');assert.ok(stageStored.includes('id="saved_staged" src="data:audio/wav;base64,'+stagedBytes.toString('base64')));
            assertCapturedMedia(require('../lib/spectralwebCore').extractEditorInnerHtml(stageStored),src,require('../lib/sipInlineWav').prepareStagedWav({...stageItem.payload,asset:{kind:'inline',mime:'audio/wav',base64:stagedBytes.toString('base64'),sha256:definition.sha256}},'saved_staged'),'saved_staged','wav',false);
            assert.ok(!stageStored.includes(handle));assert.equal(await provider.loadInitialEditorHtml(doc),model.snapshot().editorHtml);assert.deepEqual(await fs.readFile(source.path),disk);
            const third=await cliCall(port,token,{v:1,id:'third',op:'insert',doc:hello.result.doc,baseRevision:stageInsert.result.revision,items:[item('end','recover this','third_note'),svgItem({kind:'editor-edge',at:'end'},'recover_diagram'),styledItem({kind:'editor-edge',at:'end'},'recover_explanation'),pngItem({kind:'editor-edge',at:'end'},'recover_png'),wavItem({kind:'editor-edge',at:'end'},'recover_wav')]});
            await fs.writeFile(companion,'external companion edit');
            const conflict=await client.send({...request,id:'conflict',baseRevision:third.result.revision,token});
            assert.equal(conflict.error.code,'SAVE_PARTIAL');assert.equal(conflict.error.saveState.rich,'not-attempted');
            assert.equal(conflict.error.saveState.recoveryAvailable,true);
            assert.equal(await fs.readFile(companion,'utf8'),'external companion edit');
            const recovery=(await fs.readdir(dir)).filter(n=>n.includes('.recovery-'));
            assert.equal(recovery.length,1);
            assert.ok((await fs.readFile(path.join(dir,recovery[0]),'utf8')).includes('third_note'));
            assert.ok((await fs.readFile(path.join(dir,recovery[0]),'utf8')).includes('recover_diagram'));
            assert.ok((await fs.readFile(path.join(dir,recovery[0]),'utf8')).includes('recover_explanation'));
            assert.ok((await fs.readFile(path.join(dir,recovery[0]),'utf8')).includes('recover_png'));
            assert.ok((await fs.readFile(path.join(dir,recovery[0]),'utf8')).includes('recover_wav'));
            assert.deepEqual(await fs.readFile(source.path),disk);assert.equal(applied,0);assert.equal(saveCalls,0);
            await panel.close();
        }finally{if(client)client.close();if(provider)provider.disposeSipControls();await fs.rm(dir,{recursive:true,force:true});}
    });
    test('actual provider local SIP UI + loopback note insertion + stale ordinary save protection and explicit rich save',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-sip-provider-'));
        let provider,view,client,token,changeListener,consent=false,applied=0,saveCalls=0,version=1,text=src;
        const uri=p=>({scheme:'file',path:p,fsPath:p,toString:()=>p,with:x=>uri(x.path)});
        const source=uri(path.join(dir,'fixture.js')),companion=source.path+'.html',infos=[],warnings=[],listeners=[];
        const doc={uri:source,getText:()=>text,get version(){return version;},isDirty:false,isUntitled:false,positionAt:n=>n,async save(){saveCalls++;return true;}};
        const mock={Uri:{joinPath:(base,...parts)=>uri(path.join(base.path,...parts))},Range:class{},WorkspaceEdit:class{},
            workspace:{onDidChangeTextDocument(fn){changeListener=fn;return {dispose(){}};},fs:{readFile:u=>fs.readFile(u.fsPath),writeFile:(u,b)=>fs.writeFile(u.fsPath,b)},async applyEdit(){applied++;throw Error('SIP must not invoke WorkspaceEdit');}},
            env:{clipboard:{async writeText(t){token=t;}}},window:{
                async showWarningMessage(m){warnings.push(m);return consent&&m.startsWith('Start a local SIP')?'Start and copy token':undefined;},
                showInformationMessage(m){infos.push(m);},showErrorMessage(m){warnings.push(m);},setStatusBarMessage(m){infos.push(m);}}};
        const entry=path.join(__dirname,'../extension.js'),localRequire=Module.createRequire(entry);
        const load=new Function('require','module',await fs.readFile(entry,'utf8')+'\nreturn {SpectralWebEditorProvider,buildSpectralHtmlDocument};');
        const api=load(n=>n==='vscode'?mock:localRequire(n),{exports:{}});
        try{
            await fs.writeFile(source.path,src);
            provider=new api.SpectralWebEditorProvider({extensionUri:uri(path.dirname(entry))});
            provider.getWebviewHtml=(_w,_d,html)=>html;
            let model,beforeReply;
            view={onDidReceiveMessage(fn){this.receive=fn;},async postMessage(message){
                if(message.type==='sipSnapshot'||message.type==='sipInsertNotes'){
                    const reply=model.handle(message);
                    if(beforeReply)await beforeReply(message,reply);
                    await this.receive(reply);
                }
                else listeners.push(message);return true;
            }};
            const panel={active:true,webview:view,onDidDispose(fn){this.close=fn;}};
            await provider.resolveCustomTextEditor(doc,panel);model=actualWebview(view.html,projection);
            await provider.startActiveSipNoteSession();assert.equal(token,undefined,'declined local UI cannot start listener');
            consent=true;await provider.startActiveSipNoteSession();
            assert.equal(typeof token,'string');assert.equal(token.length,43);
            const control=provider.sipControls.get(source.toString());
            assert.ok(control.listener);assert.equal(control.listener.host,'127.0.0.1');
            assert.ok(!infos.some(x=>x.includes(token))&&!warnings.some(x=>x.includes(token)));
            const hello=await cliCall(control.listener.port,token,{v:1,id:'hello',op:'hello'});
            assert.deepEqual(hello.result.positionKinds,['editor-edge','source','index']);assert.deepEqual(hello.result.indexSpaces,['source']);
            const old=model.snapshot();
            const r=await cliCall(control.listener.port,token,{v:1,id:'note',op:'insert',doc:hello.result.doc,baseRevision:hello.result.revision,items:[item('end','hello <script> 🦉','sip_note')]});
            client=await loopbackClient(control.listener.port);
            assert.equal(r.ok,true,JSON.stringify(r));assert.equal(applied,0);assert.equal(saveCalls,0);
            assert.equal(await fs.readFile(source.path,'utf8'),src);
            await assert.rejects(fs.stat(companion),{code:'ENOENT'}); // no implicit save
            const state=provider.stateByDocument.get(source.toString());
            assert.ok(state.editorHtml.includes('sip_note'));
            // A delayed ordinary pre-SIP snapshot must not clobber the acknowledged draft.
            await view.receive({type:'changed',sipEpoch:old.epoch,plainText:old.plainText,editorHtml:old.editorHtml});
            assert.ok(state.editorHtml.includes('sip_note'));
            await view.receive({type:'saveAll',sipEpoch:old.epoch,plainText:old.plainText,editorHtml:old.editorHtml});
            await assert.rejects(fs.stat(companion),{code:'ENOENT'});
            const current=model.snapshot();
            await view.receive({type:'saveAll',sipEpoch:current.epoch,plainText:current.plainText,editorHtml:current.editorHtml});
            assert.equal(await fs.readFile(source.path,'utf8'),src);assert.equal(applied,0);assert.equal(saveCalls,0);
            const html=await fs.readFile(companion,'utf8');
            assert.ok(html.includes('sip_note'));
            assert.equal(inspectEditorHtml(html,{sourceText:src,sourceByteHash:hash(src)}).projectionVerified,true);
            await provider.handleStartCmdServer(view,doc,{port:32222,requestId:'legacy-denied'});
            assert.ok(listeners.some(x=>x.requestId==='legacy-denied'&&!x.ok));assert.equal(provider.commandServers.size,0);
            // Source edit during actual webview acknowledgement: stop
            // listener, preserve verified late mixed rich batch in recovery.
            client.close();await provider.stopActiveSipNoteSession();
            await provider.startActiveSipNoteSession({allowSvg:true});
            client=await loopbackClient(control.listener.port);
            const fresh=await client.send({v:1,id:'newhello',token,op:'hello'});
            assert.deepEqual(fresh.result.payloadKinds,['note','svg']);
            assert.deepEqual(fresh.result.grants,['rich.insert']);
            beforeReply=async message=>{
                if(message.type==='sipInsertNotes'){
                    text='newer';version++;await fs.writeFile(source.path,text);
                    changeListener({document:doc});
                }
            };
            await assert.rejects(client.send({v:1,id:'late',op:'insert',token,doc:fresh.result.doc,
                baseRevision:fresh.result.revision,items:[item('end','recover me','late_note'),svgItem({kind:'editor-edge',at:'end'},'late_svg')]}),/closed/);
            assert.equal(control.session,null);
            let recovered;
            for(let attempt=0;attempt<50&&!recovered;attempt++){
                const names=(await fs.readdir(dir)).filter(n=>n.includes('.recovery-'));
                for(const n of names){
                    const bytes=await fs.readFile(path.join(dir,n),'utf8');
                    if(bytes.includes('late_note'))recovered=bytes;
                }
                if(!recovered)await new Promise(resolve=>setTimeout(resolve,10));
            }
            assert.ok(recovered,'correlated late mixed rich draft recovered separately');
            assert.ok(recovered.includes('id="late_svg"'));
            assert.equal(state.editorHtml.includes('late_note'),false);
            assert.equal(await fs.readFile(source.path,'utf8'),'newer');
            assert.equal(await fs.readFile(companion,'utf8'),html);
            await panel.close();
        }finally{if(client)client.close();if(provider)provider.disposeSipControls();await fs.rm(dir,{recursive:true,force:true});}
    });
};
