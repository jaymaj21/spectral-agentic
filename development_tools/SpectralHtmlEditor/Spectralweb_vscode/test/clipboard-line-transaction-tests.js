'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const web=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8').replace(/\r\n/g,'\n');
const stand=fs.readFileSync(path.join(__dirname,'../../spectralMultiCursor.html'),'utf8').replace(/\r\n/g,'\n');
const exact=s=>s.slice(s.indexOf('// BEGIN SHARED SOURCE CLIPBOARD'),s.indexOf('// END SHARED SOURCE CLIPBOARD'));
function slice(s,a,b){a=s.indexOf(a);b=s.indexOf(b,a);assert.ok(a>=0&&b>a);return s.slice(a,b);}
const plain='\tcode  ',html='\tcode<button class="note-button" data-message="note">N</button>  ';
class Item {constructor(data){this.data=data;}}
function fixture(code){
    const events=[],statuses=[],written=[];
    const root={nodeType:1,innerHTML:html,isConnected:true,isContentEditable:true,
        matches:()=>false,contains(n){for(let c=n;c;c=c.parentNode)if(c===this)return true;return false;}};
    const node={nodeType:3,parentNode:root,textContent:plain},note={nodeType:1,parentNode:root,matches:s=>s.includes('.note-button')},
        label={nodeType:3,parentNode:note,textContent:'LABEL'};
    const end={nodeType:3,parentNode:root,textContent:'tail'};
    const caret={startContainer:node,endContainer:node,startOffset:1,endOffset:1,collapsed:true,commonAncestorContainer:root,
        getClientRects:()=>[{top:10}],cloneRange(){return {...this};}};
    const range={startContainer:node,endContainer:end,startOffset:0,endOffset:4,collapsed:false,commonAncestorContainer:root,
        deleteContents(){events.push('delete');root.innerHTML='';}};
    let mutation=()=>{},reject=false,currentCaret=caret,currentRoot=root,fakeRead=async()=>html,copyValue={html,plainText:plain};
    const nav={clipboard:{write:async items=>{
        events.push('rich-copy');written.push({text:await items[0].data['text/plain'].text(),html:await items[0].data['text/html'].text()});
        await mutation();if(reject)throw Error('clipboard denied');
    },writeText:async v=>{events.push('plain-copy');written.push({text:v});await mutation();if(reject)throw Error('clipboard denied');}}};
    const ctx=vm.createContext({Node:{TEXT_NODE:3,ELEMENT_NODE:1},NodeFilter:{SHOW_TEXT:4},Blob,ClipboardItem:Item,navigator:nav,
        window:{ClipboardItem:Item,getSelection:()=>({removeAllRanges(){},addRange(){}})},editor:root,savedEditorRange:caret,
        setStatus:m=>statuses.push(m),rangeForLineBlockFromCaret:()=>range,getEditorSelectionRange:()=>currentCaret,
        saveSnapshot:()=>events.push('snapshot'),save:()=>events.push('snapshot'),hydrateEditorControls:()=>events.push('hydrate'),
        scheduleSend:()=>events.push('schedule'),readClipboardHtmlOrImageOrTextAsHtml:()=>fakeRead(),readClipboardHtmlOrTextAsHtml:()=>fakeRead(),
        getPlainTextForIndexing:()=>plain+'\nnext',plainOffsetForRangeStart:()=>1,getTextPositionForPlainOffset:()=>({node,offset:1}),
        getCurrentLineEndIndex:()=> '1.end',insertHtmlAtIndex:(index,value,options)=>{assert.equal(options?.sourceLine,true);events.push('snapshot','paste');written.push({inserted:value,index});return true;},
        createFragmentFromHtml:value=>({lastChild:{},html:value}),refreshInsertedSpectralNotes(){},identifyInsertedSpectralMedia(){},
        extendRangeEndToTrailingLineControls(){},document:{getElementById:()=>currentRoot}});
    vm.runInContext(exact(code),ctx);
    // The production rich/source serialization helper has separate actual
    // handler/DOM model tests. Isolate the async writer/deleter here.
    ctx.prepareSourceClipboardCopy=()=>copyValue;
    if(code===web){
        ctx.richDeferredActions=require('../media/deferred-editor-actions').create({generation:()=> 'test',epoch:()=>0});
        vm.runInContext(slice(code,'function claimDeferredToken','    function deferredCursorCurrent'),ctx);
        vm.runInContext(slice(code,'async function yankLinesFromCaret','    function rangeForLineBlockFromCaret'),ctx);
        vm.runInContext(slice(code,'async function copyRangeToClipboard','    function markRangeForLineOperation'),ctx);
        ctx.document.createRange=()=>({setStart(){},collapse(){},insertNode(f){events.push('paste');written.push({inserted:f.html});},setStartAfter(){},cloneRange(){return caret;}});
    }else{
        const visited=[];
        ctx.document.createTreeWalker=()=>{let i=-1;const nodes=[node,label,end];return {currentNode:null,nextNode(){this.currentNode=nodes[++i];return this.currentNode??null;}};};
        ctx.document.createRange=()=>({selectNodeContents(n){visited.push(n);},getClientRects:()=>[{top:10}],setStartBefore(n){assert.equal(n,node);},
            setEndAfter(n){assert.equal(n,end);},startContainer:range.startContainer,endContainer:range.endContainer,
            startOffset:range.startOffset,endOffset:range.endOffset,collapsed:false,commonAncestorContainer:root,deleteContents:()=>range.deleteContents()});
        vm.runInContext(slice(code,'async function dd(n = 1)','function getNextNodeAfterSubtree'),ctx);
        vm.runInContext(slice(code,'async function py(capturedHtml)','async function readClipboardHtmlOrTextAsHtml'),ctx);
        ctx.visited=visited;
    }
    return {root,node,note,label,end,range,caret,events,statuses,written,ctx,run:name=>vm.runInContext(name,ctx),
        setMutation:f=>mutation=f,setReject:v=>reject=v,setCaret:r=>{currentCaret=r;ctx.savedEditorRange=r;},setRoot:r=>currentRoot=r,
        setRead:f=>fakeRead=f,setCopy:v=>copyValue=v};
}
module.exports=test=>{
    test('actual web line deletion writes both MIME before snapshot/delete; plain-only fallback or clipboard rejection never deletes',async()=>{
        let f=fixture(web);assert.equal(await f.run('deleteYankLinesFromCaret(1)'),true);
        assert.deepEqual(f.written,[{text:plain,html}]);assert.deepEqual(f.events,['rich-copy','snapshot','delete','hydrate','schedule']);
        f=fixture(web);f.ctx.window.ClipboardItem=undefined;assert.equal(await f.run('deleteYankLinesFromCaret(1)'),false);
        assert.deepEqual(f.events,[]);assert.match(f.statuses.at(-1),/Rich clipboard unavailable/);
        const yanked=await f.run('yankLinesFromCaret(1)');assert.equal(yanked.richWritten,false);assert.deepEqual(f.events,['plain-copy']);assert.match(f.statuses.at(-1),/source text only/);
        f=fixture(web);f.setReject(true);assert.equal(await f.run('deleteYankLinesFromCaret(1)'),false);assert.deepEqual(f.events,['rich-copy']);assert.match(f.statuses.at(-1),/Clipboard copy failed/);
        f=fixture(web);f.range.startContainer=f.label;assert.equal(await f.run('deleteYankLinesFromCaret(1)'),false);assert.deepEqual(f.events,[]);assert.equal(f.root.innerHTML,html);
    });
    test('actual web async deletion refuses changed source, changed caret, detached range, read-only editor and changed offsets after clipboard write',async()=>{
        for(const change of [f=>{f.root.innerHTML='new source';},f=>{f.range.startOffset=1;},f=>{f.node.parentNode=null;},f=>{f.root.isContentEditable=false;},f=>{f.setCaret({...f.caret,startOffset:2,endOffset:2});}]){
            const f=fixture(web);f.setMutation(()=>change(f));assert.equal(await f.run('deleteYankLinesFromCaret(1)'),false);
            assert.deepEqual(f.events,['rich-copy']);assert.match(f.statuses.at(-1),/deletion refused/);
        }
    });
    test('actual web yank-paste never pastes failed or changed yank, uses exact captured rich payload instead of re-reading clipboard',async()=>{
        let f=fixture(web);f.setReject(true);f.setRead(()=>{throw Error('must not read stale clipboard');});assert.equal(await f.run('yankPasteCurrentLine(1)'),false);assert.deepEqual(f.events,['rich-copy']);
        f=fixture(web);f.setMutation(()=>{f.root.innerHTML='changed';});assert.equal(await f.run('yankPasteCurrentLine(1)'),false);assert.deepEqual(f.events,['rich-copy']);assert.match(f.statuses.at(-1),/paste refused/);
        f=fixture(web);f.setRead(()=>{throw Error('must use captured content');});assert.equal(await f.run('yankPasteCurrentLine(1)'),true);
        assert.deepEqual(f.events,['rich-copy','snapshot','paste','hydrate','schedule']);assert.equal(f.written.at(-1).inserted,html);
        f=fixture(web);f.setRead(async()=>{f.root.innerHTML='changed during read';return html;});assert.equal(await f.run('pasteClipboardAfterCurrentLine()'),false);assert.deepEqual(f.events,[]);assert.match(f.statuses.at(-1),/paste refused/);
    });
    test('actual standalone dd excludes annotation label text from visual lines, writes rich/plain then snapshot/delete and refuses async changes',async()=>{
        let f=fixture(stand);assert.equal(await f.run('dd(1)'),true);assert.deepEqual(f.events,['rich-copy','snapshot','delete','hydrate']);assert.deepEqual(f.written,[{text:plain,html}]);assert.ok(!f.ctx.visited.includes(f.label));
        for(const change of [f=>{f.root.innerHTML='new source';},f=>{f.setRoot({...f.root});},f=>{f.setCaret({...f.caret,startOffset:2,endOffset:2});},f=>{f.root.isContentEditable=false;}]){
            f=fixture(stand);f.setMutation(()=>change(f));assert.equal(await f.run('dd(1)'),false);assert.deepEqual(f.events,['rich-copy']);assert.match(f.statuses.at(-1),/deletion refused/);
        }
        f=fixture(stand);f.setReject(true);assert.equal(await f.run('dd(1)'),false);assert.deepEqual(f.events,['rich-copy']);assert.equal(f.root.innerHTML,html);
        f=fixture(stand);f.ctx.window.ClipboardItem=undefined;assert.equal(await f.run('dd(1)'),false);assert.deepEqual(f.events,[]);
    });
    test('actual standalone yp refuses failed yank and changed caret, pastes only captured HTML, and py guards async clipboard read',async()=>{
        let f=fixture(stand);f.setReject(true);f.setRead(()=>{throw Error('no stale read');});assert.equal(await f.run('yp(1)'),false);assert.deepEqual(f.events,['rich-copy']);
        f=fixture(stand);f.setMutation(()=>{f.root.innerHTML='changed';});assert.equal(await f.run('yp(1)'),false);assert.deepEqual(f.events,['rich-copy']);
        f=fixture(stand);f.setRead(()=>{throw Error('no read after successful yank');});assert.equal(await f.run('yp(1)'),true);assert.deepEqual(f.events,['rich-copy','snapshot','paste']);assert.equal(f.written.at(-1).inserted,'<br>'+html);
        f=fixture(stand);f.setRead(async()=>{f.root.innerHTML='new source';return html;});assert.equal(await f.run('py()'),false);assert.deepEqual(f.events,[]);assert.match(f.statuses.at(-1),/paste refused/);
    });
};
