'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto');
const api=require('../media/deferred-editor-actions');
const {apply}=require('../media/rich-refresh');
const code=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8').replace(/\r\n/g,'\n');
const slice=(a,b)=>{const i=code.indexOf(a),j=code.indexOf(b,i);assert.ok(i>=0&&j>i,[a,b]);return code.slice(i,j);};
const pause=()=>new Promise(r=>setImmediate(r));
const unlocked={epoch:0,plainText:'source',editorHtml:'source'};
const mediaData='data:image/png;base64,YWJj',audioData='data:audio/wav;base64,UklGRgAAAABXQVZF';
function fixture(){
    const events=[],statuses=[],inputs=[],readers=[],insertions=[],messages=[],elements=new Map(),prompts=[];
    let generation='before',epoch=0,time=1000;
    const root={contains:n=>n===root||n?.parent===root,focus(){}};
    const first={parent:root,textContent:'first'},second={parent:root,textContent:'second'};
    const range=node=>({startContainer:node,endContainer:node,startOffset:1,endOffset:1,collapsed:true,commonAncestorContainer:node,
        cloneRange(){return {...this};},collapse(){this.startContainer=this.endContainer;this.startOffset=this.endOffset;this.collapsed=true;},
        deleteContents(){events.push('delete');},insertNode(fragment){insertions.push({node:fragment,range:this.startContainer,generation});epoch++;},
        setStartAfter(){},toString(){return '';}});
    let caret=range(first),showBusyCancel=null,permissionResolve,recorders=[];
    const leases=api.create({generation:()=>generation,epoch:()=>epoch,now:()=>time});
    const makeEl=tag=>{
        if(tag==='input'){
            const callbacks={};
            const input={tag,style:{},files:[],addEventListener(type,fn){callbacks[type]=fn;},click(){},remove(){this.removed=true;},
                fire(type,files=[]){this.files=files;callbacks[type]?.();}};
            inputs.push(input);return input;
        }
        return {tag,style:{},attributes:{},setAttribute(k,v){this.attributes[k]=v;},load(){}};
    };
    const elt=id=>{if(!elements.has(id))elements.set(id,{hidden:true,disabled:false,textContent:''});return elements.get(id);};
    const context=vm.createContext({
        SpectralDeferredActions:api,richDeferredActions:leases,deferredPickers:new Map(),editor:root,savedEditorRange:caret,
        getInsertionRange:()=>caret.cloneRange(),getEditorSelectionRange:()=>caret,rangeFromIndex:()=>caret.cloneRange(),saveEditorRange(){},
        saveSnapshot:()=>events.push('snapshot'),giveNewSpectralMediaId:node=>{node.id='new-media';},scheduleSend:()=>events.push('schedule'),
        sendChangeNow:()=>events.push('send-change'),setStatus:m=>statuses.push(m),hydrateEditorControls(){},hydrateEmbeddedVideoSources(){},
        insertNodeAtRange:(node,r)=>{insertions.push({node,range:r.startContainer,generation});epoch++;},
        parseSvgText:text=>({tag:'svg',text,setAttribute(){}}),getSelectedTextInsideEditor:()=>'',normalizeVideoDataUrl:s=>s,
        dataUrlToBlob:()=>new Blob(['video'],{type:'video/webm'}),URL:{createObjectURL:()=> 'blob:fixture',revokeObjectURL(){}},
        document:{body:{appendChild(){}},getElementById:elt,createRange:()=>range(first),createElement:makeEl,
            createDocumentFragment(){return {childNodes:[],lastChild:null,hasChildNodes(){return this.childNodes.length>0;},append(n){this.childNodes.push(n);this.lastChild=n;},appendChild(n){this.append(n);}};},
            createTextNode:s=>({text:s})},
        FileReader:class{constructor(){readers.push(this);}readAsDataURL(f){this.file=f;}readAsText(f){this.file=f;}complete(result){this.result=result;this.onload?.();}fail(){this.onerror?.();}abort(){this.onabort?.();}},
        getSelection:()=>({removeAllRanges(){},addRange(){}}),window:{setTimeout:(f,ms)=>{prompts.push(f);return prompts.length;},clearTimeout(){}},
        crypto,Blob, pendingAudioRecording:null,pendingBrowserRecording:null,recoveredRecordings:[],audioChunks:[],videoChunks:[],videoStream:null,videoMediaRecorder:null,mediaRecorder:null,videoRecordingStartedAt:0,
        vscode:{postMessage:m=>messages.push(m)},showRecordingPopup:(m,c)=>{showBusyCancel=c;},hideRecordingPopup(){},
        stopVideoStreamTracks(){},explainMediaAccessError:(e,l)=>l+': '+e.message,
        navigator:{mediaDevices:{getUserMedia:()=>new Promise(r=>{permissionResolve=r;})}},
        MediaRecorder:class{constructor(stream){this.stream=stream;this.state='inactive';this.mimeType='audio/webm';recorders.push(this);}start(){this.state='recording';}stop(){this.state='inactive';this.onstop?.();}},
        stopRecording(){},getPlainTextForIndexing:()=> 'source',CSS:{supports:()=>true},
        richRefreshComposing:false,lineNumbersShown:false,textPopup:null,jsCommandPopup:null,imageViewerPopup:null,recordingPopup:null,diffNotesPopup:null,findReplaceDialog:null,searchResultsPopup:null,
        pendingImageMap:null,svgPicker:null,uuidPickMode:false,cursorInsertMode:false,diffNotesPickState:null,cursors:[],
        pendingSvgFileReads:new Map(),pendingFileContentReads:new Map(),pendingPlantUmlRenders:new Map(),pendingDocumentSaves:new Map(),getComputedStyle:()=>({display:'none'})
    });
    vm.runInContext(slice('    function captureDeferredEditorAction(', '    function handleEditorPaste('),context);
    vm.runInContext(slice('    function insertMediaFileAtSavedRange() {','    async function insertSvg('),context);
    vm.runInContext(slice('    function importFiles() {','    function inlineImportedPresentation('),context);
    vm.runInContext(slice('    function insertDownloadLinkAtSavedRange() {','    function firstHalfBoldWords('),context);
    vm.runInContext(slice('    function updateRecordingRecoveryStrip() {','    function stopRecording() {'),context);
    vm.runInContext(slice('    function richRefreshBusy() {','    function handleRichRefreshApply('),context);
    return {context,leases,inputs,readers,insertions,events,statuses,messages,first,second,root,run:js=>vm.runInContext(js,context),recorders,
        setCaret:n=>{caret=range(n);context.savedEditorRange=caret;},setEpoch:()=>epoch++,setGeneration:()=>{generation='after';},expire:()=>{time+=300001;},
        setPermission:stream=>permissionResolve(stream),cancelPermission:()=>showBusyCancel?.(),get generation(){return generation;},get epoch(){return epoch;}};
}
module.exports=test=>{
    test('deferred action leases are one-shot, bounded, generation/epoch/expiry and target-bound',()=>{
        let gen='A',epoch=0,t=1;const l=api.create({generation:()=>gen,epoch:()=>epoch,now:()=>t,maxPending:2,maxMs:10});
        const a=l.begin('read');assert.ok(l.busy());assert.equal(l.claim(a,()=>true),true);assert.equal(l.claim(a),false);assert.equal(l.busy(),false);
        const b=l.begin('read');gen='B';assert.equal(l.claim(b),false);assert.equal(l.busy(),false);
        const c=l.begin('read');epoch++;assert.equal(l.claim(c),false);
        const d=l.begin('read',5);t+=6;assert.equal(l.busy(),false);assert.equal(l.claim(d),false);
        const e=l.begin('read');assert.equal(l.claim(e,()=>false),false);const f=l.begin('read');assert.equal(l.claim(f,()=>{epoch++;return true;}),false);
        const g=l.begin('read'),h=l.begin('read');assert.throws(()=>l.begin('read'),/too many/);l.cancel(g);l.cancel(h);assert.equal(l.count,0);assert.equal(l.claim({}),false);
    });
    test('actual rich media picker holds refresh through delayed FileReader and inserts at original captured caret',()=>{
        const f=fixture();assert.equal(f.run('insertMediaFileAtSavedRange()'),true);assert.ok(f.run('richRefreshBusy()'));
        const original=f.inputs[0];original.fire('change',[{type:'image/png',name:'diagram.png'}]);assert.ok(f.run('richRefreshBusy()'));
        const reply=apply({generation:'before',nextGeneration:'after',expected:unlocked,candidate:'source',expectedProjection:'source',deadline:Date.now()+5000},
            {generation:()=>f.generation,busy:()=>Boolean(f.run('richRefreshBusy()')),snapshot:()=>unlocked,prepare(){throw Error('busy must refuse before preparation');}});
        assert.equal(reply.ok,false);assert.equal(reply.reason,'editor-changed-or-busy');
        f.setCaret(f.second);f.readers[0].complete(mediaData);
        assert.equal(f.insertions.length,1);assert.equal(f.insertions[0].range,f.first);assert.equal(f.insertions[0].node.src,mediaData);assert.equal(f.run('richRefreshBusy()'),false);
    });
    test('actual delayed media FileReader refuses old generation, changed epoch, expiry, cancellation, error or abort',()=>{
        for(const stale of ['generation','epoch','expire','error','abort']){
            const f=fixture();f.run('insertMediaFileAtSavedRange()');f.inputs[0].fire('change',[{type:'image/png',name:'diagram.png'}]);
            assert.ok(f.run('richRefreshBusy()'));
            if(stale==='generation')f.setGeneration();if(stale==='epoch')f.setEpoch();if(stale==='expire')f.expire();
            if(stale==='error')f.readers[0].fail();else if(stale==='abort')f.readers[0].abort();else f.readers[0].complete(mediaData);
            assert.equal(f.insertions.length,0,stale);assert.equal(f.run('richRefreshBusy()'),false,stale);
            assert.match(f.statuses.at(-1),/not inserted|Could not read/);
        }
        const f=fixture();f.run('insertMediaFileAtSavedRange()');const old=f.inputs[0];
        assert.equal(f.run('insertMediaFileAtSavedRange()'),false);old.fire('cancel');assert.equal(f.run('richRefreshBusy()'),false);
        f.run('insertMediaFileAtSavedRange()');old.fire('change',[{type:'image/png',name:'old.png'}]);assert.equal(f.readers.length,0);
        f.inputs[1].fire('change',[{type:'image/png',name:'new.png'}]);f.readers[0].complete(mediaData);assert.equal(f.insertions.length,1);
    });
    test('actual expired picker cannot claim a later picker; old FileReader cannot attach after refresh',()=>{
        const f=fixture();f.run('insertMediaFileAtSavedRange()');const expired=f.inputs[0];f.expire();assert.equal(f.run('richRefreshBusy()'),false);
        f.run('insertMediaFileAtSavedRange()');expired.fire('change',[{type:'image/png',name:'expired.png'}]);assert.equal(f.readers.length,0);
        const fresh=f.inputs[1];fresh.fire('change',[{type:'image/png',name:'fresh.png'}]);f.setGeneration();f.setCaret(f.second);f.readers[0].complete(mediaData);assert.equal(f.insertions.length,0);
    });
    test('actual source-bearing import has one-shot captured range and refuses stale after asynchronous file.text',async()=>{
        for(const stale of [false,true]){
            const f=fixture();let finish;const text=new Promise(r=>{finish=r;});
            f.run('importFiles()');assert.ok(f.run('richRefreshBusy()'));
            f.inputs[0].fire('change',[{name:'file.txt',text:()=>text}]);assert.ok(f.run('richRefreshBusy()'));
            f.setCaret(f.second);if(stale)f.setGeneration();
            finish('new source');await pause();
            if(stale){assert.equal(f.insertions.length,0);assert.ok(!f.events.includes('delete'));}
            else{assert.equal(f.insertions.length,1);assert.equal(f.insertions[0].range,f.first);assert.equal(f.insertions[0].node.childNodes[0].text,'new source');}
            assert.equal(f.run('richRefreshBusy()'),false);
        }
    });
    test('download attachment retains original label/target and refuses a detached epoch',()=>{
        const f=fixture();f.run('insertDownloadLinkAtSavedRange()');f.inputs[0].fire('change',[{type:'application/pdf',name:'proof.pdf'}]);
        f.setCaret(f.second);f.readers[0].complete('data:application/pdf;base64,YQ==');
        assert.equal(f.insertions.length,1);assert.equal(f.insertions[0].range,f.first);assert.equal(f.insertions[0].node.download,'proof.pdf');
        const stale=fixture();stale.run('insertDownloadLinkAtSavedRange()');stale.inputs[0].fire('change',[{name:'proof.pdf'}]);stale.setEpoch();stale.readers[0].complete('data:application/pdf;base64,YQ==');
        assert.equal(stale.insertions.length,0);
    });
    test('actual deferred indexed SVG, HTML and source text file reads never recompute a changed target',async()=>{
        for(const [command,mode] of [['insertSvg("1.0","file.svg")','svg'],['insertSvgFile("1.0","file.svg")','svg'],['insertHtml("1.0","file.html")','html'],['insertTextFromFile("1.0","file.txt")','text']]){
            for(const stale of [false,true]){
                const f=fixture();let finish;
                const io=new Promise(r=>{finish=r;});
                f.context.readSvgFileFromHost=()=>io;f.context.readFileContent=()=>io;
                f.context.contentRange=()=>f.context.getInsertionRange();
                f.context.contentHtmlFragment=value=>({value});
                f.context.insertContentFragment=(index,fragment,range)=>{
                    f.insertions.push({index,fragment,range:range.startContainer});return {index,insertedNodes:1};
                };
                vm.runInContext(slice('    async function insertSvg(','    function readSvgFileFromHost('),f.context);
                vm.runInContext(slice('    async function insertHtml(index, filename)','    function setHtmlElement('),f.context);
                const pending=f.run(command).catch(error=>error);
                assert.ok(f.run('richRefreshBusy()'));f.setCaret(f.second);if(stale)f.setGeneration();
                finish(mode==='svg'?'<svg/>':mode==='html'?'<b>x</b>':'literal source');await pending;
                if(stale)assert.equal(f.insertions.length,0,command);
                else{assert.equal(f.insertions.length,1,command);assert.equal(f.insertions[0].range,f.first);}
                assert.equal(f.run('richRefreshBusy()'),false);
            }
        }
    });
    test('actual SVG clipboard FileReader, multicursor image and delayed clipboard read refuse stale targets',async()=>{
        const f=fixture();
        vm.runInContext(slice('    function handleEditorPaste(','    function exportHtmlCopy('),f.context);
        f.context.evt={clipboardData:{files:[{type:'image/svg+xml',name:'s.svg'}]},preventDefault(){}};
        f.run('handleEditorPaste(evt)');assert.ok(f.run('richRefreshBusy()'));
        f.setGeneration();f.readers[0].complete('data:image/svg+xml;base64,PHN2Zy8+');assert.equal(f.insertions.length,0);
        const multi=fixture();multi.context.cursors.push({id:'a'});
        multi.context.pasteHtmlAtCursors=html=>multi.insertions.push({html});
        multi.context.escapeHtmlAttribute=s=>s;
        vm.runInContext(slice('    function handleEditorPaste(','    function exportHtmlCopy('),multi.context);
        multi.context.evt={clipboardData:{files:[{type:'image/png',name:'p.png'}],getData:()=>''},preventDefault(){}};
        multi.run('handleEditorPaste(evt)');assert.ok(multi.run('richRefreshBusy()'));
        multi.setEpoch();multi.readers[0].complete(mediaData);assert.equal(multi.insertions.length,0);
        for(const stale of [false,true]){
            const f=fixture();f.context.cursors.push({id:'a'});f.context.pasteHtmlAtCursors=x=>f.insertions.push({html:x});
            let finish;f.context.readClipboardHtmlOrImageOrTextAsHtml=()=>new Promise(r=>{finish=r;});
            vm.runInContext(slice('    async function pasteClipboardHtmlAtCursors() {','    async function pasteSegmentsAcrossLines'),f.context);
            const pending=f.run('pasteClipboardHtmlAtCursors()');assert.ok(f.run('richRefreshBusy()'));
            if(stale)f.setGeneration();finish('<b>pasted</b>');await pending;
            assert.equal(f.insertions.length,stale?0:1);assert.equal(f.leases.busy(),false);
            assert.equal(f.run('richRefreshBusy()'),true,'active multi-cursors still independently block refresh');
        }
    });
    test('actual linewise clipboard paste refuses to flatten a rich editor before any asynchronous read',async()=>{
        const f=fixture();let reads=0;f.root.querySelector=()=>({tagName:'SPAN'});f.context.readClipboardTextLikeContent=async()=>{reads++;return 'example';};
        vm.runInContext(slice('    async function pasteSegmentsAcrossLines(','    async function readClipboardHtmlOrImageOrTextAsHtml'),f.context);
        await f.run('pasteSegmentsAcrossLines("start")');assert.equal(reads,0);assert.match(f.statuses.at(-1),/preserve rich/);
    });
    test('actual native audio recording holds refresh and captures the original caret; stale result preserved and explicitly reinsertable',()=>{
        let f=fixture();f.run('insertAudioRecording()');assert.ok(f.run('richRefreshBusy()'));const rid=f.messages[0].requestId;
        f.setCaret(f.second);f.context.msg={requestId:rid,dataUrl:audioData};f.run('finishAudioRecording(msg)');
        assert.equal(f.insertions.length,1);assert.equal(f.insertions[0].range,f.first);assert.equal(f.run('richRefreshBusy()'),false);
        f=fixture();f.run('insertAudioRecording()');const staleId=f.messages[0].requestId;f.setGeneration();f.setCaret(f.second);
        f.context.msg={requestId:staleId,dataUrl:audioData};f.run('finishAudioRecording(msg)');
        assert.equal(f.insertions.length,0);assert.equal(f.messages.at(-1).type,'recordingRecovery');assert.equal(f.messages.at(-1).dataUrl,audioData);
        assert.equal(f.run('recoveredRecordings.length'),1);assert.equal(f.run('richRefreshBusy()'),false);
        f.context.reply={requestId:f.messages.at(-1).requestId,ok:true,fileName:'retained.wav'};f.run('handleRecordingRecoveryResult(reply)');
        assert.equal(f.run('recoveredRecordings[0].recoveryName'),'retained.wav');f.run('insertRecoveredRecording()');
        assert.equal(f.insertions.length,1);assert.equal(f.insertions[0].range,f.second);assert.equal(f.run('recoveredRecordings.length'),0);
    });
    test('oversized retained recording stays in memory rather than crossing the host recovery channel',()=>{
        const f=fixture();
        f.context.large={kind:'audio',dataUrl:'x'.repeat(Math.ceil(32*1024*1024/3)*4+129)};
        f.run('retainRecoveredRecording(large,"Origin changed.")');
        assert.equal(f.messages.length,0);assert.equal(f.run('recoveredRecordings.length'),1);
        assert.match(f.run('recoveredRecordings[0].recoveryError'),/32 MiB/);
    });
    test('browser recording permission is busy before stream exists and cancelled/stale permission stops tracks',async()=>{
        for(const mode of ['cancel','generation']){
            const f=fixture();let stopped=0;f.run('startRecording()');assert.ok(f.run('richRefreshBusy()'));
            if(mode==='cancel')f.cancelPermission();else f.setGeneration();
            f.setPermission({getTracks:()=>[{stop(){stopped++;}}]});
            await pause();assert.equal(stopped,1);assert.equal(f.recorders.length,0);assert.equal(f.run('richRefreshBusy()'),false);
        }
    });
    test('browser recording stays busy through final FileReader and preserves completed stale result',async()=>{
        const f=fixture();f.run('startRecording()');f.setPermission({getTracks:()=>[{stop(){}}]});await pause();
        assert.equal(f.recorders.length,1);const rec=f.recorders[0];rec.ondataavailable({data:new Blob(['old audio'],{type:'audio/webm'})});rec.stop();
        assert.ok(f.run('richRefreshBusy()'));assert.equal(f.readers.length,1);f.setEpoch();f.readers[0].complete('data:audio/webm;base64,GkXfo2FiYw==');
        assert.equal(f.insertions.length,0);assert.equal(f.run('recoveredRecordings.length'),1);assert.equal(f.messages.at(-1).type,'recordingRecovery');
        assert.equal(f.run('richRefreshBusy()'),false);
    });
    test('actual PlantUML plugin captures origin before prompt/render, refuses stale callback and releases lease',async()=>{
        const plugin=fs.readFileSync(path.join(__dirname,'../plugins/plugin_plantuml.js'),'utf8');
        let renderDone,command,cancelled=0,completed=0,valid=true;
        const token={};const Spectral={registerCommand(_name,f){command=f;},beginDeferredSvgInsertion:()=>token,renderPlantUmlSvg:()=>new Promise(r=>{renderDone=r;}),
            completeDeferredSvgInsertion:(t,s)=>{assert.equal(t,token);assert.equal(s,'<svg/>');if(!valid)throw Error('target changed');completed++;},
            cancelDeferredSvgInsertion:t=>{assert.equal(t,token);cancelled++;},setStatus(){}};
        vm.runInNewContext(plugin,{window:{Spectral},Spectral});
        const promise=command('fixture.puml');await pause();valid=false;renderDone('<svg/>');await assert.rejects(promise,/target changed/);
        assert.equal(completed,0);assert.equal(cancelled,1);
        valid=true;const good=command('fixture.puml');await pause();renderDone('<svg/>');assert.equal(await good,'<svg/>');assert.equal(completed,1);assert.equal(cancelled,2);
    });
};
