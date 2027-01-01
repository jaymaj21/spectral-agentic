// Exercise the production HTML, styles, scripts and plugins without installing an extension host.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const root = path.resolve(__dirname, '..');
const {preflightBrowser,reportLauncherError}=require('./optionalPrerequisites.cjs');
const mock = { Uri: { joinPath: (base, ...parts) => ({ fsPath: path.join(base.fsPath, ...parts) }) } };
const load = new Function('require', 'module', fs.readFileSync(path.join(root, 'extension.js'), 'utf8')
    + '\nreturn { SpectralWebEditorProvider, buildSpectralHtmlDocument, extractEditorInnerHtml };');
const { SpectralWebEditorProvider, buildSpectralHtmlDocument, extractEditorInnerHtml } =
    load(name => name === 'vscode' ? mock : require('node:module').createRequire(path.join(root,'extension.js'))(name), {});
const provider = new SpectralWebEditorProvider({ extensionUri: { fsPath: root } });
const webview = { cspSource: 'file:', asWebviewUri: uri => pathToFileURL(uri.fsPath).href };
const doc = { uri: { path: '/fixture.java' } };
const fixture = 'one two three four five<button class="note-button" data-message="bm90ZQ==">N</button>';
async function run() {
    const chrome=preflightBrowser();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spectral-parity-'));
    try {
        const companion = buildSpectralHtmlDocument({ sourceFileName: 'fixture.java', sourceUri: 'file:///fixture.java',
            plainText: 'one two three four five', editorHtml: fixture });
        const diagram = await provider.renderPlantUmlSourceToSvg('@startuml\nAlice -> Bob: hello\n@enduml');
        if (!diagram.includes('hello')) throw Error('PlantUML did not render the test diagram.');
        let html = provider.getWebviewHtml(webview, doc, extractEditorInnerHtml(companion));
        const nonce = html.match(/<script nonce="([^"]+)"/)[1];
        const styledLiteral='  A  & <b> Japanese 日本語 🦉  \n\nSecond line.';
        const styled=require('../lib/sipStyledText').prepareStyledText({kind:'styled-text',text:styledLiteral,
            style:{bold:true,italic:true,underline:true,monospace:true,foreground:'#004488',background:'#FFEEDD'}},'sip_styled');

        const pngBytes=require('./review-png-thumbnail-tests').png();
        const png=require('../lib/sipInlinePng').prepareInlinePng({kind:'media',presentation:'image',id:'sip_png',alt:'Raster & "quote" 🦉',
            asset:{kind:'inline',mime:'image/png',base64:pngBytes.toString('base64'),sha256:require('crypto').createHash('sha256').update(pngBytes).digest('hex')}},'sip_png');
        const wav=require('../lib/sipInlineWav').prepareInlineWav(require('./sip-inline-wav-tests').payload(require('./sip-inline-wav-tests').wav({sampleRate:16000,frames:1600}),'sip_wav','Audio & "quote" 🦉'),'sip_wav');
        const stagedWav=require('../lib/sipInlineWav').prepareStagedWav(require('./sip-inline-wav-tests').payload(require('./sip-inline-wav-tests').wav({sampleRate:16000,frames:200000}),'sip_staged_wav','Long PCM'),'sip_staged_wav');
        const lineSource='alpha;beta;',lineTarget='alpha;\r\ninserted;\r\nbeta;';
        const lineRebase=require('../lib/literalSourceRebase'),lineRebased=lineRebase.reversibleLiteralRebase(
            lineRebase.inspectFragment('<span style="color:#123456">alpha;beta;</span>',lineSource),lineTarget).value.fragment;
        const script = code => '<script nonce="' + nonce + '">' + code + '</script>';
        html = html.replace('<body>', '<body>' + script(
            'window.testErrors=[];window.addEventListener("error",e=>testErrors.push(e.message));'
            + 'window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'
            + 'window.testDiagram=' + JSON.stringify(diagram).replace(/</g, '\\u003c') + ';'
            + 'window.testStyledExplanation=' + JSON.stringify(styled).replace(/</g, '\\u003c') + ';'
            + 'window.testInlinePng=' + JSON.stringify(png).replace(/</g, '\\u003c') + ';'
            + 'window.testInlineWav=' + JSON.stringify(wav).replace(/</g, '\\u003c') + ';'
            + 'window.testStagedWav=' + JSON.stringify(stagedWav).replace(/</g, '\\u003c') + ';'
            + 'window.testLiteralLineRebase=' + JSON.stringify({markup:lineRebased,source:lineTarget.replace(/\r\n/g,'\n')}).replace(/</g,'\\u003c') + ';'
            + 'window.testStyledLiteral=' + JSON.stringify(styledLiteral).replace(/</g, '\\u003c') + ';'));
        const tests = fs.readFileSync(path.join(__dirname, 'webview-cases.js'), 'utf8');
        html = html.replace('</body>', () => script(tests) + '</body>');
        async function exercise(name, contents) {
            const file = path.join(tmp, name + '.html');
            fs.writeFileSync(file, contents);
            const { stdout } = await promisify(execFile)(chrome, ['--headless=new', '--disable-gpu',
            '--disable-background-networking', '--disable-extensions', '--no-first-run',
            '--user-data-dir=' + path.join(tmp, 'profile'), '--virtual-time-budget=5000',
            '--dump-dom', pathToFileURL(file).href], { timeout: 45000, maxBuffer: 4 * 1024 * 1024 });
            const result = stdout.match(/<output id="test-result">([^<]*)<\/output>/);
            if (!result?.[1]?.startsWith('PASS:')) throw new Error(result?.[1] || name + ' did not finish');
            console.log(result[1]);
        }
        await exercise('webview', html);
        // Independently revalidate host PCM descriptors in the actual browser;
        // the authored review renderer makes a fixed local player, never
        // uses the original audio markup or requests a network media URL.
        const audioHash=x=>require('crypto').createHash('sha256').update(x,'utf8').digest('hex');
        const audioPreview=(raw,id)=>require('../lib/reviewAudioPreview').previewWav(raw,{kind:'audio',id,rawHashScope:'subtree',
            rawHash:audioHash(raw),subtreeHash:audioHash(raw),editorRange:{start:0,end:raw.length,unit:'utf16-code-unit'}});
        const shortReview=audioPreview(wav.markup,'sip_wav'),longReview=audioPreview(stagedWav.markup,'sip_staged_wav');
        const legacyReview=audioPreview(require('./review-audio-preview-tests').voiceMarkup(),'recorded');
        const verifyAudioReview=async function(short,long,legacy){
            const output=document.createElement('output');output.id='test-result';document.body.append(output);
            try{
                const a=SpectralReviewAudio.createNode(document,short,short.sourceHash),b=SpectralReviewAudio.createNode(document,long,long.sourceHash);
                const recorded=SpectralReviewAudio.createNode(document,legacy,legacy.sourceHash);
                document.body.append(a,b,recorded);
                const player=a.querySelector('audio'),voice=recorded.querySelector('audio');
                if(legacy.encoding!=='ulaw8-java'||!voice||voice.getAttribute('src')!=='data:audio/wav;base64,'+legacy.pcmBase64||
                    voice.autoplay||voice.getAttribute('preload')!=='none')throw Error('decoded native voice contract');
                if(!player||player.getAttribute('preload')!=='none'||!player.controls||player.autoplay||
                    player.getAttribute('src')!=='data:audio/wav;base64,'+short.pcmBase64||a.querySelectorAll('rect').length!==short.peaks.length||
                    b.querySelector('audio')||b.querySelectorAll('rect').length!==long.peaks.length)throw Error('review preview contract');
                let refused=false;try{SpectralReviewAudio.createNode(document,{...short,peaks:short.peaks.map(()=>32768)},short.sourceHash);}catch{refused=true;}
                if(!refused)throw Error('forged waveform accepted');
                const same=SpectralReviewAudio.compare(short,short.sourceHash,short,short.sourceHash),different=SpectralReviewAudio.compare(short,short.sourceHash,legacy,legacy.sourceHash);
                if(!same.decodedEqual||same.sampleDelta.differentSamples!==0||different.sameTimeline||different.sampleDelta)throw Error('pairwise comparison contract');
                let aPaused=0,bPaused=0;const ap=player.pause.bind(player),bp=voice.pause.bind(voice);
                player.pause=()=>{aPaused++;ap();};voice.pause=()=>{bPaused++;bp();};
                player.dispatchEvent(new Event('play'));voice.dispatchEvent(new Event('play'));
                if(aPaused!==1)throw Error('single active player did not pause previous');
                recorded.remove();await new Promise(r=>setTimeout(r,0));if(bPaused!==1)throw Error('removed active player did not pause');
                output.textContent='PASS: actual browser safe PCM/voice waveform, exact comparison, pause previous/removed player, tamper refusal';
            }catch(error){output.textContent='FAIL: '+error.message;}
        };
        const audioReviewJs=fs.readFileSync(path.join(root,'media','sipInlineWav.js'),'utf8').replace(/\r\n?/g,'\n')+'\n'+
            fs.readFileSync(path.join(root,'media','review-audio.js'),'utf8').replace(/\r\n?/g,'\n')+'\n('+verifyAudioReview.toString()+')('+
            JSON.stringify(shortReview)+','+JSON.stringify(longReview)+','+JSON.stringify(legacyReview)+');';
        const audioReviewCsp="default-src 'none'; script-src 'sha256-"+require('crypto').createHash('sha256').update(audioReviewJs,'utf8').digest('base64')+"'; media-src data:";
        await exercise('review-audio-preview','<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="'+audioReviewCsp+'"></head><body><script>'+audioReviewJs+'</script></body></html>');

        const { reconcileRichLayer } = require('../lib/reconcileRichLayer');
        const newSource = 'head\nmarked\nnew tail';
        const merged = reconcileRichLayer('head<br/><b>marked</b><button class="note-button" data-message="bm90ZQ==">N</button><br/>tail',
            'head\nmarked\ntail', newSource);
        if (!merged.html || merged.unresolved) throw Error('Expected verified host merge');
        let mergePage = provider.getWebviewHtml(webview, {...doc,getText:()=>newSource}, merged.html);
        const mergeNonce = mergePage.match(/<script nonce="([^"]+)"/)[1];
        const mergeScript = code => '<script nonce="'+mergeNonce+'">'+code+'</script>';
        mergePage=mergePage.replace('<body>','<body>'+mergeScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        const verifyMerge = function () {
            const output=document.createElement('output');output.id='test-result';document.body.append(output);
            document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true}));
            const save=messages.find(m=>m.type==='saveAll');
            output.textContent=save?.plainText==='head\nmarked\nnew tail'&&
                save.editorHtml.includes('bm90ZQ==')&&save.editorHtml.includes('<b>marked</b>')&&
                !messages.some(m=>m.type==='initialProjectionMismatch')
                ?'PASS: reconciled HTML passes actual webview projection and keeps note'
                :'FAIL: actual rich DOM projection or annotation mismatch';
        };
        await exercise('reconciled-webview',mergePage.replace('</body>',()=>mergeScript('('+verifyMerge.toString()+')();')+'</body>'));

        // Actual DOM compare-and-swap, not just a host-side parser or model.
        const liveSource='head\nmarked\ntail',liveMarkup='head<br/><b>marked</b><button class="note-button" data-message="bm90ZQ==">N</button><br/>tail';
        let livePage=provider.getWebviewHtml(webview,{...doc,getText:()=>liveSource},liveMarkup,'test-generation');
        const liveNonce=livePage.match(/<script nonce="([^"]+)"/)[1];
        const liveScript=code=>'<script nonce="'+liveNonce+'">'+code+'</script>';
        livePage=livePage.replace('<body>','<body>'+liveScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        const verifyLive = function(candidate, expectedProjection) {
            const result=document.createElement('output');result.id='test-result';document.body.append(result);
            const ready=messages.find(m=>m.type==='richViewReady');
            const root=document.getElementById('editor');
            const request={type:'richRefreshApply',requestId:'refresh',generation:'test-generation',nextGeneration:'after',expected:ready?.snapshot,candidate,expectedProjection,deadline:Date.now()+10000};
            const send=m=>window.dispatchEvent(new MessageEvent('message',{data:m}));
            const initial=root.innerHTML;
            // Visibility/focus and local shortcut must replay only the exact
            // opening snapshot; after acknowledgement no more large replays.
            window.dispatchEvent(new Event('focus'));
            const openings=messages.filter(m=>m.type==='richViewReady');
            if(openings.length<2 || JSON.stringify(openings.at(-1).snapshot)!==JSON.stringify(ready.snapshot)){
                result.textContent='FAIL: immutable opening snapshot replay';return;
            }
            send({type:'richViewReadyAccepted',generation:'test-generation'});
            const count=messages.filter(m=>m.type==='richViewReady').length;
            document.dispatchEvent(new KeyboardEvent('keydown',{key:'r',ctrlKey:true,altKey:true,shiftKey:true,bubbles:true,cancelable:true}));
            if(!messages.some(m=>m.type==='refreshRichView'&&m.generation==='test-generation') ||
                messages.filter(m=>m.type==='richViewReady').length!==count || root.innerHTML!==initial){
                result.textContent='FAIL: local refresh shortcut or readiness acknowledgement';return;
            }
            send({...request,type:'richRefreshProbe',requestId:'probe'});
            const probe=messages.find(m=>m.type==='richRefreshProbeResult');
            if(!probe?.ok||probe.plainText!==expectedProjection||probe.generation!=='test-generation'||root.innerHTML!==initial){
                result.textContent='FAIL: detached probe mutated live DOM or could not verify';return;
            }
            send(request);
            const first=messages.find(m=>m.type==='richRefreshApplyResult');
            if(!first?.ok||first.snapshot.plainText!==expectedProjection||first.snapshot.generation||
                root.querySelectorAll('button.note-button').length!==1||root.querySelector('b')?.textContent!=='marked'){
                result.textContent='FAIL: live rich refresh '+JSON.stringify(first);return;
            }
            const before=root.innerHTML;send({...request,requestId:'stale'});
            if(messages.find(m=>m.requestId==='stale')?.ok||root.innerHTML!==before){result.textContent='FAIL: old generation was accepted';return;}
            root.querySelector('button.note-button').click();
            const popupRequest={...request,requestId:'busy',generation:'after',nextGeneration:'later',expected:first.snapshot};
            send({...popupRequest,type:'richRefreshProbe',requestId:'busy-probe'});
            send(popupRequest);
            if(messages.find(m=>m.requestId==='busy-probe')?.ok||messages.find(m=>m.requestId==='busy')?.ok||root.innerHTML!==before){result.textContent='FAIL: open note popup was replaced';return;}
            result.textContent='PASS: detached probe is read-only; live refresh retains annotation; stale generation and open note editor refuse';
        };
        await exercise('live-rich-refresh',livePage.replace('</body>',()=>liveScript('('+verifyLive.toString()+')('+JSON.stringify(merged.html).replace(/</g,'\\u003c')+','+JSON.stringify(newSource)+');')+'</body>'));

        // A local literal source adoption uses exact before/after-rich cuts
        // and detached candidate serialization, not arbitrary HTML insertion.
        const aNote=require('../lib/sipNativeNote').nativeNoteMarkup('literal-prior-a','First'),bNote=require('../lib/sipNativeNote').nativeNoteMarkup('literal-prior-b','Second');
        const literalOriginal='ab',literalFragment='a'+aNote+bNote+'b',literalItems=[
            {target:{kind:'index',index:'1.1',space:'source',affinity:'before-rich'},payload:{kind:'source',text:'X<&',eol:'verbatim'}},
            {target:{kind:'index',index:'1.1',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'Y',eol:'verbatim'}}];
        const literalProof=require('../lib/literalAnchorTransport').makeProof(literalOriginal,literalFragment,literalItems);
        let literalPage=provider.getWebviewHtml(webview,{...doc,getText:()=>literalOriginal},literalFragment,'literal-generation');
        const literalNonce=literalPage.match(/<script nonce="([^"]+)"/)[1],literalScript=code=>'<script nonce="'+literalNonce+'">'+code+'</script>';
        literalPage=literalPage.replace('<body>','<body>'+literalScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        const verifyLiteral=function(candidate,projection){
            const out=document.createElement('output');out.id='test-result';document.body.append(out);const root=document.getElementById('editor');
            const opening=messages.find(m=>m.type==='richViewReady')?.snapshot,original=root.innerHTML;
            const request={type:'richRefreshProbe',requestId:'literal-probe',generation:'literal-generation',nextGeneration:'literal-after',expected:opening,candidate,expectedProjection:projection,deadline:Date.now()+10000};
            const send=m=>window.dispatchEvent(new MessageEvent('message',{data:m}));send(request);
            const probe=messages.find(m=>m.requestId==='literal-probe');
            if(!probe?.ok||probe.preparedHtml!==candidate||probe.plainText!==projection||root.innerHTML!==original){out.textContent='FAIL: literal detached serialization';return;}
            send({...request,type:'richRefreshApply',requestId:'literal-cas',candidate:probe.preparedHtml});
            const receipt=messages.find(m=>m.requestId==='literal-cas');
            if(!receipt?.ok||receipt.snapshot.editorHtml!==candidate||receipt.snapshot.plainText!==projection||root.innerHTML!==candidate||
                [...root.querySelectorAll('.note-button')].map(n=>n.id).join(',')!=='literal-prior-a,literal-prior-b'){
                out.textContent='FAIL: literal source and ordered note CAS';return;}
            out.textContent='PASS: real detached browser literal text and ordered same-boundary rich notes; verified atomic preview.';
        };
        await exercise('local-literal-adoption',literalPage.replace('</body>',()=>literalScript('('+verifyLiteral.toString()+')('+JSON.stringify(literalProof.proposal.editorHtml).replace(/</g,'\\u003c')+','+JSON.stringify(literalProof.proposal.sourceText).replace(/</g,'\\u003c')+');')+'</body>'));

        // Explicit exact source-scope mode transports the raw serialized
        // named-line and source-only formatting envelopes without moving notes.
        const scopeFragment='<span class="spectral-source-line" id="L1">a<b>'+aNote+bNote+'b</b></span>';
        const scopeProof=require('../lib/literalAnchorTransport').makeProof(literalOriginal,scopeFragment,literalItems,{allowScopeExpansion:true});
        if(scopeProof.scopeExpansions.length!==2)throw Error('Expected exact source scope expansion');
        let scopePage=provider.getWebviewHtml(webview,{...doc,getText:()=>literalOriginal},scopeFragment,'literal-generation');
        const scopeNonce=scopePage.match(/<script nonce="([^"]+)"/)[1],scopeScript=code=>'<script nonce="'+scopeNonce+'">'+code+'</script>';
        scopePage=scopePage.replace('<body>','<body>'+scopeScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        await exercise('local-literal-scope',scopePage.replace('</body>',()=>scopeScript('('+verifyLiteral.toString()+')('+JSON.stringify(scopeProof.proposal.editorHtml).replace(/</g,'\\u003c')+','+JSON.stringify(scopeProof.proposal.sourceText).replace(/</g,'\\u003c')+');')+'</body>'));

        // Actual DOM range and deferred FileReader with local picker stub.
        // No operating-system file dialog or real media permission needed.
        const verifyDeferredMedia=function(candidate,projection){
            const result=document.createElement('output');result.id='test-result';document.body.append(result);
            const root=document.getElementById('editor'),ready=messages.find(m=>m.type==='richViewReady');
            let picker,reader;
            HTMLInputElement.prototype.click=function(){if(this.type==='file')picker=this;};
            window.FileReader=class{constructor(){reader=this;}readAsDataURL(){}};
            const select=(node,offset)=>{const r=document.createRange();r.setStart(node,offset);r.collapse(true);const sel=getSelection();sel.removeAllRanges();sel.addRange(r);};
            const pick=()=>{
                document.getElementById('insert-media-file').click();
                if(!picker)throw Error('No file input created');
                Object.defineProperty(picker,'files',{configurable:true,value:[{type:'image/png',name:'fixture.png'}]});
                picker.dispatchEvent(new Event('change'));
            };
            try{
                select(root.firstChild,2);pick();
                window.dispatchEvent(new MessageEvent('message',{data:{type:'richRefreshApply',requestId:'async-busy',generation:'test-generation',nextGeneration:'later',expected:ready.snapshot,candidate,expectedProjection:projection,deadline:Date.now()+10000}}));
                const reply=messages.find(m=>m.requestId==='async-busy');
                if(reply?.ok||reply?.reason!=='editor-changed-or-busy')throw Error('Open FileReader did not block refresh');
                select(root.lastChild,root.lastChild.textContent.length);
                reader.result='data:image/png;base64,iVBORw0KGgo=';reader.onload();
                const img=root.querySelector('img');
                if(!img||img.previousSibling?.textContent!=='he')throw Error('Media did not insert at original captured caret');
                select(root.lastChild,0);pick();root.appendChild(document.createTextNode('new source'));
                reader.result='data:image/png;base64,iVBORw0KGgo=';reader.onload();
                if(root.querySelectorAll('img').length!==1||!document.getElementById('status').textContent.includes('not inserted'))throw Error('Stale callback inserted media');
                result.textContent='PASS: actual DOM media FileReader blocks live refresh, preserves original caret, refuses later DOM changes';
            }catch(error){result.textContent='FAIL: '+error.message;}
        };
        await exercise('deferred-media-refresh',livePage.replace('</body>',()=>liveScript('('+verifyDeferredMedia.toString()+')('+JSON.stringify(merged.html).replace(/</g,'\\u003c')+','+JSON.stringify(newSource)+');')+'</body>'));

        // Real shipped multimedia walkthrough, not a simplified layout.
        const kdSource=fs.readFileSync(path.resolve(__dirname,'../../../kdtree.js'),'utf8');
        const kdLayer=fs.readFileSync(path.resolve(__dirname,'../../../kdtree.js.html'),'utf8');
        const kdMarkup=require('../lib/spectralwebCore').extractEditorInnerHtml(kdLayer);
        const kdCurrent=kdSource.replace('   this.left = null;','   // browser regression\r\n   this.left = null;');
        const kdMerged=reconcileRichLayer(kdMarkup,kdSource,kdCurrent);
        if(!kdMerged.html)throw Error('Real kdtree merge failed: '+kdMerged.reason);
        let kdPage=provider.getWebviewHtml(webview,{...doc,getText:()=>kdCurrent},kdMerged.html);
        const kdNonce=kdPage.match(/<script nonce="([^"]+)"/)[1];
        const kdScript=code=>'<script nonce="'+kdNonce+'">'+code+'</script>';
        kdPage=kdPage.replace('<body>','<body>'+kdScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        const expected=require('../lib/spectralwebCore').cleanInvisibleChars(kdCurrent);
        const verifyKd=function(expected){
            const output=document.createElement('output');output.id='test-result';document.body.append(output);
            document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true}));
            const save=messages.find(m=>m.type==='saveAll');
            const root=document.getElementById('editor');
            output.textContent=save?.plainText===expected&&root.querySelectorAll('svg').length===21&&
                root.querySelectorAll('button.note-button').length===24&&!messages.some(m=>m.type==='initialProjectionMismatch')
                ?'PASS: original kdtree walkthrough retains 21 SVGs, 24 notes and edited source'
                :'FAIL: original kdtree rich DOM or source projection mismatch';
        };
        await exercise('kdtree-reconciled-webview',kdPage.replace('</body>',()=>kdScript('('+verifyKd.toString()+')('+JSON.stringify(expected).replace(/</g,'\\u003c')+');')+'</body>'));

        const kdAppend=kdSource+'\r\n// native plain-editor append';
        const appendPlan=require('../lib/liveRichThreeWay').reconcileLiveSourcePreview(kdMarkup,kdSource,kdAppend,'\r\n',true);
        if(!appendPlan.verifiedNativeAppend)throw Error('Verified kdtree native append fixture did not resolve');
        let appendPage=provider.getWebviewHtml(webview,{...doc,getText:()=>kdAppend},appendPlan.html);
        const appendNonce=appendPage.match(/<script nonce="([^"]+)"/)[1];
        const appendScript=code=>'<script nonce="'+appendNonce+'">'+code+'</script>';
        appendPage=appendPage.replace('<body>','<body>'+appendScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        const verifyAppend=function(expected){
            const output=document.createElement('output');output.id='test-result';document.body.append(output);
            document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true}));
            const save=messages.find(m=>m.type==='saveAll'),root=document.getElementById('editor');
            output.textContent=save?.plainText===expected&&root.querySelectorAll('svg').length===21&&
                root.querySelectorAll('button.note-button').length===24&&['L150','L151','L152'].every(id=>root.querySelectorAll('#'+id).length===1)&&
                !messages.some(m=>m.type==='initialProjectionMismatch')
                ?'PASS: native append keeps all kdtree notes, SVGs, trailing line identities and projection'
                :'FAIL: appended kdtree DOM projection or line identity mismatch';
        };
        await exercise('kdtree-native-append',appendPage.replace('</body>',()=>appendScript('('+verifyAppend.toString()+')('+JSON.stringify(require('../lib/sourceProjection').projectSource(kdAppend)).replace(/</g,'\\u003c')+');')+'</body>'));

        const interiorAt=kdSource.indexOf('            return;'),interiorAdded='            return;\r\n';
        const kdInterior=kdSource.slice(0,interiorAt)+interiorAdded+kdSource.slice(interiorAt);
        const origin=require('../lib/nativeEditOrigins');
        const interiorEvidence=origin.replay(origin.capture(kdSource,1),[{rangeOffset:interiorAt,rangeLength:0,text:interiorAdded}],kdInterior,2);
        const interiorPlan=origin.wholeLinePlan(interiorEvidence,kdSource,kdInterior,2);
        const interiorPreview=require('../lib/liveRichThreeWay').reconcileLiveSourcePreview(kdMarkup,kdSource,kdInterior,'\r\n',false,interiorPlan);
        if(!interiorPreview.verifiedNativeSplice)throw Error('Verified kdtree interior splice fixture did not resolve');
        let interiorPage=provider.getWebviewHtml(webview,{...doc,getText:()=>kdInterior},interiorPreview.html);
        const interiorNonce=interiorPage.match(/<script nonce="([^"]+)"/)[1];
        const interiorScript=code=>'<script nonce="'+interiorNonce+'">'+code+'</script>';
        interiorPage=interiorPage.replace('<body>','<body>'+interiorScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        await exercise('kdtree-native-interior-splice',interiorPage.replace('</body>',()=>interiorScript('('+verifyAppend.toString()+')('+JSON.stringify(require('../lib/sourceProjection').projectSource(kdInterior)).replace(/</g,'\\u003c')+');')+'</body>'));

        const kdRawStarts=[0];for(const m of kdSource.matchAll(/\r\n|\r|\n/g))kdRawStarts.push(m.index+m[0].length);
        const firstCut=kdRawStarts[13],secondCut=kdRawStarts[89];
        const kdMulti=kdSource.slice(0,firstCut)+'}\r\n'+kdSource.slice(firstCut,secondCut)+'            return;\r\n'+kdSource.slice(secondCut);
        const multiEvidence=origin.replay(origin.capture(kdSource,1),[{rangeOffset:secondCut,rangeLength:0,text:'            return;\r\n'},{rangeOffset:firstCut,rangeLength:0,text:'}\r\n'}],kdMulti,2);
        const multiPlan=origin.wholeLinePlan(multiEvidence,kdSource,kdMulti,2);
        const multiPreview=require('../lib/liveRichThreeWay').reconcileLiveSourcePreview(kdMarkup,kdSource,kdMulti,'\r\n',false,multiPlan);
        if(!multiPreview.verifiedNativeSplice)throw Error('Verified kdtree multi-cut splice fixture did not resolve');
        let multiPage=provider.getWebviewHtml(webview,{...doc,getText:()=>kdMulti},multiPreview.html);
        const multiNonce=multiPage.match(/<script nonce="([^"]+)"/)[1];
        const multiScript=code=>'<script nonce="'+multiNonce+'">'+code+'</script>';
        multiPage=multiPage.replace('<body>','<body>'+multiScript('window.messages=[];window.acquireVsCodeApi=()=>({postMessage:m=>messages.push(m)});'));
        await exercise('kdtree-native-multisection-splice',multiPage.replace('</body>',()=>multiScript('('+verifyAppend.toString()+')('+JSON.stringify(require('../lib/sourceProjection').projectSource(kdMulti)).replace(/</g,'\\u003c')+');')+'</body>'));

        const linkedCompanion = buildSpectralHtmlDocument({
            sourceFileName: 'links.java', sourceUri: 'file:///links.java', plainText: 'jump',
            editorHtml: '<p><a href="#svg-dest" data-select-id="svg-dest">jump</a></p>'
                + '<svg xmlns="http://www.w3.org/2000/svg"><text>'
                + '<tspan id="svg-dest" data-spectral-link-target="svg-dest">SVG</tspan>'
                + '<tspan data-spectral-link-target="svg-dest"> target</tspan></text></svg>'
                + '<button class="note-button" data-message="bm90ZQ==">N</button>'
        });
        const verifyCompanionLinks = function () {
            const result = document.createElement('output');
            result.id = 'test-result';
            document.body.append(result);
            document.querySelector('#editor a').click();
            if (getSelection().toString() !== 'SVG target') {
                result.textContent = 'FAIL: exported HTML did not select the whole SVG target';
                return;
            }
            let utterance, cancelled = 0;
            Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
                speak: value => { utterance = value; }, cancel: () => { cancelled++; }
            } });
            window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
            document.querySelector('#editor .note-button').click();
            if (getComputedStyle(document.getElementById('popupTextarea')).fontFamily !== getComputedStyle(document.getElementById('editor')).fontFamily) {
                result.textContent = 'FAIL: exported note popup does not use the editor font';
                return;
            }
            const button = document.getElementById('popupTextarea-read-aloud');
            button.click();
            if (utterance?.text !== 'note' || button.getAttribute('aria-pressed') !== 'true') {
                result.textContent = 'FAIL: exported note read-aloud failed';
                return;
            }
            closeTextPopup();
            result.textContent = cancelled === 2 && button.getAttribute('aria-pressed') === 'false'
                ? 'PASS: exported HTML follows a multipart SVG target and reads notes aloud'
                : 'FAIL: exported note speech did not stop';
        };
        await exercise('linked-companion', linkedCompanion.replace('</body>', () =>
            '<script>document.addEventListener("DOMContentLoaded", ' + verifyCompanionLinks.toString() + ');</script></body>'));
        const standalonePath = process.env.SPECTRAL_STANDALONE_HTML || path.join(root, '..', 'spectralMultiCursor.html');
        if (!process.env.SPECTRAL_STANDALONE_HTML && !fs.existsSync(standalonePath)) {
            console.log('SKIP: standalone editor fixture is unavailable');
            return;
        }
        const source = fs.readFileSync(standalonePath, 'utf8')
            .replace(/<script src="https:\/\/sdk\.amazonaws\.com[^"]*"><\/script>/, '');
        const runStandalone = async function (saved, svgFixture) {
            const output = document.createElement('output');
            output.id = 'test-result';
            document.body.append(output);
            try {
                const editor = document.querySelector('#editor');
                const defaultStyle = getComputedStyle(editor);
                if (defaultStyle.backgroundColor !== 'rgb(227, 227, 227)'
                    || !defaultStyle.fontFamily.startsWith('Consolas') || defaultStyle.fontSize !== '16px'
                    || document.querySelector('#editorBgColor').value !== '#e3e3e3') {
                    throw Error('Standalone editor defaults did not match light gray and Normal Consolas');
                }
                const chrome = [document.body, ...document.querySelectorAll('#top_toolbars .toolbar'),
                    document.querySelector('#statusText'), document.querySelector('#hlButton7')];
                if (chrome.some(node => getComputedStyle(node).backgroundColor !== 'rgb(227, 227, 227)')) {
                    throw Error('Standalone editor chrome did not use the editor background');
                }
                const data = new DataTransfer();
                data.items.add(new File([saved], 'fixture.java.html', { type: 'text/html' }));
                const input = document.querySelector('#fileLoader');
                input.files = data.files;
                input.dispatchEvent(new Event('change'));
                for (let i = 0; !document.querySelector('#editor .note-button') && i < 100; i++)
                    await new Promise(done => setTimeout(done, 10));
                document.querySelector('#editor .note-button').click();
                if (document.querySelector('#popupTextarea').value !== 'note') throw Error('Note did not reopen');
                const defaultFont = getComputedStyle(editor).fontFamily;
                for (const target of ['#popupTextarea', '#diffNotesBody', '#cmdHelpBody', '#searchResults1listing']) {
                    if (getComputedStyle(document.querySelector(target)).fontFamily !== defaultFont) {
                        throw Error('Standalone output popup did not use the default editor font: ' + target + ' [' + getComputedStyle(document.querySelector(target)).fontFamily + '] versus [' + defaultFont + ']');
                    }
                }
                const spoken = [];
                let cancelled = 0;
                Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
                    speak: utterance => spoken.push(utterance), cancel: () => { cancelled++; }
                } });
                window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
                const readButton = document.querySelector('#popupTextarea-read-aloud');
                readButton.click();
                if (spoken.at(-1).text !== 'note' || readButton.getAttribute('aria-pressed') !== 'true') throw Error('Standalone note read-aloud failed');
                readButton.click();
                if (cancelled !== 2 || readButton.getAttribute('aria-pressed') !== 'false') throw Error('Standalone note speech did not stop');
                document.querySelector('#popupTextarea').value = 'Unsaved edit';
                readButton.click();
                if (spoken.at(-1).text !== 'Unsaved edit') throw Error('Standalone did not read current popup text');
                spoken.at(-1).onerror();
                if (readButton.getAttribute('aria-pressed') !== 'false') throw Error('Standalone speech error did not reset the control');
                readButton.click();
                document.querySelector('#popupTextCloseButton').click();
                if (cancelled !== 5 || readButton.getAttribute('aria-pressed') !== 'false') throw Error('Standalone did not stop speech on popup close');
                showTextPopup('Read-only text');
                readButton.click();
                if (spoken.at(-1).text !== 'Read-only text') throw Error('Standalone read-only popup speech failed');
                closeTextPopup();
                const selection = window.getSelection();
                selection.collapse(editor, 0);
                evaluateJsCommand('placeCursorAtEnd()');
                if (!selection.isCollapsed || selection.anchorNode !== editor
                    || selection.anchorOffset !== editor.childNodes.length) {
                    throw Error('Standalone placeCursorAtEnd did not move the insertion caret');
                }
                const darkToggle = document.querySelector('#toggle-dark-mode');
                const root = document.documentElement;
                const originalMarkup = editor.innerHTML;
                const originalColor = document.querySelector('#editorBgColor').value;
                darkToggle.click();
                if (darkToggle.getAttribute('aria-pressed') !== 'true' || getComputedStyle(root).filter !== 'invert(1)') {
                    throw Error('Standalone dark mode did not invert the page');
                }
                evaluateJsCommand('darken(false)');
                if (darkToggle.getAttribute('aria-pressed') !== 'false' || getComputedStyle(root).filter !== 'none'
                    || editor.innerHTML !== originalMarkup || document.querySelector('#editorBgColor').value !== originalColor) {
                    throw Error('Standalone dark mode changed the stored document or failed to reset the view');
                }
                document.querySelector('#browse-fonts').click();
                const fontPicker = document.querySelector('#font-picker');
                const fontSearch = fontPicker.querySelector('input');
                if (!fontPicker.open || !fontPicker.querySelector('.font-sample')) throw Error('Standalone font previews missing');
                fontSearch.value = 'Spectral Typed Font';
                fontPicker.querySelector('.use-font').click();
                if (fontPicker.open || document.querySelector('#fontChooser').value !== 'Spectral Typed Font') {
                    throw Error('Standalone font picker did not accept a typed family');
                }
                const slash = String.fromCharCode(92);
                const inside = 'a' + slash + "'b" + slash.repeat(2);
                for (const fromRight of [false, true]) {
                    editor.textContent = "'" + inside + "'";
                    editor.focus();
                    selection.collapse(editor.firstChild, fromRight ? editor.textContent.length : 0);
                    editor.dispatchEvent(new KeyboardEvent('keydown', {
                        key: 'm', ctrlKey: true, altKey: true, bubbles: true, cancelable: true
                    }));
                    if (selection.toString() !== inside || editor.querySelectorAll('.highlight').length !== 2) {
                        throw Error('Standalone quote matching failed');
                    }
                }
                editor.innerHTML = '{<b>{</b>done} <i>{</i>here}}';
                editor.focus();
                selection.collapse(editor.querySelector('i').nextSibling, 4);
                for (const expected of [8, 0]) {
                    editor.dispatchEvent(new KeyboardEvent('keydown', {
                        key: 'b', ctrlKey: true, altKey: true, bubbles: true, cancelable: true
                    }));
                    const before = document.createRange();
                    before.selectNodeContents(editor);
                    before.setEnd(selection.anchorNode, selection.anchorOffset);
                    if (!selection.isCollapsed || before.toString().length !== expected) {
                        throw Error('Standalone outer-brace navigation failed');
                    }
                }
                if (editor.querySelectorAll('.highlight').length !== 2) {
                    throw Error('Standalone outer-brace highlights missing');
                }
                editor.innerHTML = '<h3>Definitions</h3><p>For <strong>$v_p$</strong> and $k = '
                    + String.raw`\frac{2\pi}{\lambda}$</p>`
                    + '<ul><li>Phase velocity<div>$$v_p = <span>'
                    + String.raw`\frac{\omega}{k}</span>$$</div></li></ul>`
                    + '<table><tbody><tr><td>Formula</td><td>$v_<em>g</em> = '
                    + String.raw`\frac{d\omega}{dk}$</td></tr></tbody></table>`
                    + '<p>Prices $5 and $10. Ordinary 50% &amp; $x$.</p>'
                    + '<p>Use <code>$foo_bar$</code> literally.</p><pre><code>$$literal$$</code></pre>'
                    + '<math><semantics><mi>x</mi><annotation encoding="application/x-tex">x^2</annotation></semantics></math>';
                const sourceMarkup = editor.innerHTML;
                const gemini = exportGeminiToLatex();
                for (const fragment of [
                    '\\paragraph*{Definitions}', '\\textbf{$v_p$}', '$k = \\frac{2\\pi}{\\lambda}$',
                    '\\[\nv_p = \\frac{\\omega}{k}\n\\]', 'Formula & $v_g = \\frac{d\\omega}{dk}$',
                    'Prices \\$5 and \\$10. Ordinary 50\\% \\& $x$.', '\\texttt{\\$foo\\_bar\\$}',
                    '\\begin{verbatim}\n$$literal$$\n\\end{verbatim}', '$x^2$'
                ]) {
                    if (!gemini.includes(fragment)) throw Error('Missing Gemini export fragment: ' + fragment + '\n' + gemini);
                }
                if (editor.innerHTML !== sourceMarkup || !exportEditorToLatex().includes('\\$v\\_p\\$')) {
                    throw Error('Gemini export changed the editor or regular LaTeX conversion');
                }
                let copied;
                Object.defineProperty(navigator, 'clipboard', {
                    configurable: true, value: { writeText: async text => { copied = text; } }
                });
                window.alert = () => {};
                if (await geminitolatex() !== gemini || copied !== gemini) throw Error('Gemini command did not copy LaTeX');
                editor.focus();
                const closeBrace = () => editor.dispatchEvent(new KeyboardEvent('keydown',
                    { key: '}', bubbles: true, cancelable: true }));
                editor.textContent = 'abc';
                selection.collapse(editor.firstChild, 2);
                if (!closeBrace() || !selection.isCollapsed) throw Error('Closing brace blocked in text');
                editor.textContent = 'x\n        ';
                selection.collapse(editor.firstChild, editor.textContent.length);
                if (!closeBrace() || selection.toString() !== '    ') throw Error('Closing brace dedent failed');
                editor.innerHTML = '<p>code target</p><svg xmlns="http://www.w3.org/2000/svg">'
                    + '<text>pre <tspan fill="red">link</tspan> label post</text><text><tspan>SVG</tspan> target</text></svg><p>jump</p>';
                function selectLinkText(start, startOffset, end, endOffset) {
                    const range = document.createRange();
                    range.setStart(start, startOffset);
                    range.setEnd(end, endOffset);
                    selection.removeAllRanges();
                    selection.addRange(range);
                    saveEditorRange();
                }
                const code = editor.firstElementChild.firstChild;
                selectLinkText(code, 0, code, code.length);
                target();
                const labels = editor.querySelectorAll('svg text');
                selectLinkText(labels[0].querySelector('tspan').firstChild, 0, labels[0].lastChild, 6);
                link();
                const svgLinks = labels[0].querySelectorAll('a[data-select-id]');
                if (svgLinks.length !== 2 || svgLinks[0].namespaceURI !== 'http://www.w3.org/2000/svg'
                    || labels[0].textContent !== 'pre link label post') throw Error('Standalone SVG link wrapping failed');
                svgLinks[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
                if (selection.toString() !== 'code target') throw Error('Standalone SVG link navigation failed');
                const labelMarkup = labels[0].outerHTML;
                labels[0].closest('svg').setAttribute('contenteditable', 'false');
                svgLinks[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }));
                const dialog = document.querySelector('#input-popup-modal');
                const fields = [...dialog.querySelectorAll('input')];
                if (fields.map(field => field.value).join('') !== 'pre link label post') throw Error('Standalone embedded SVG editor did not open styled text segments');
                fields.find(field => field.value === 'link').value = 'edited';
                dialog.querySelector('button[type="submit"]').click();
                if (labels[0].textContent !== 'pre edited label post' || !labels[0].querySelector('tspan[fill="red"]')
                    || !labels[0].querySelector('a[data-select-id]')) throw Error('Standalone SVG label edit lost text styling or hyperlinks');
                const editedMarkup = labels[0].outerHTML;
                svgLinks[0].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }));
                const cancelDialog = document.querySelector('#input-popup-modal');
                cancelDialog.querySelector('input').value = 'cancelled';
                cancelDialog.querySelector('button[type="button"]').click();
                if (labels[0].outerHTML !== editedMarkup || labelMarkup === editedMarkup) throw Error('Standalone SVG edit cancellation failed');
                selectLinkText(labels[1].querySelector('tspan').firstChild, 0, labels[1].lastChild, 7);
                target();
                const jump = editor.lastElementChild.firstChild;
                selectLinkText(jump, 0, jump, jump.length);
                link();
                editor.innerHTML = editor.innerHTML;
                hydrateEditorControls(editor);
                editor.querySelector('p:last-child a').click();
                if (selection.toString() !== 'SVG target') throw Error('Standalone SVG target failed after reopening');
                editor.innerHTML = '  let x<svg xmlns="http://www.w3.org/2000/svg"><text>LABEL</text></svg>'
                    + '<button class="note-button" data-message="bm90ZQ==">N</button> = 1;  <br><br><br>tail';
                const copySelection = () => {
                    const data = new DataTransfer();
                    editor.dispatchEvent(new ClipboardEvent('copy',{clipboardData:data,bubbles:true,cancelable:true}));
                    return data;
                };
                selection.selectAllChildren(editor);
                const sourceOnlyCopy = copySelection();
                if (sourceOnlyCopy.getData('text/plain') !== '  let x = 1;  \n\n\ntail' ||
                    !sourceOnlyCopy.getData('text/html').includes('LABEL') || !sourceOnlyCopy.getData('text/html').includes('bm90ZQ=='))
                    throw Error('Standalone copy did not preserve separate rich and source-only text');
                const copyLabel = editor.querySelector('svg text').firstChild;
                selection.setBaseAndExtent(copyLabel, 2, editor.lastChild, 4);
                const partialCopy=copySelection();
                if (partialCopy.getData('text/plain') !== ' = 1;  \n\n\ntail' || partialCopy.getData('text/html').includes('LABEL') ||
                    partialCopy.getData('text/html').includes('<svg') || !partialCopy.getData('text/html').includes('bm90ZQ==')) throw Error('Standalone partial SVG leaked into a clipboard flavour');
                selection.selectAllChildren(editor.querySelector('svg text'));
                const labelOnlyCopy=copySelection();
                if (labelOnlyCopy.getData('text/plain') !== '' || labelOnlyCopy.getData('text/html') !== '') throw Error('Standalone partial rich-only selection became source');
                editor.innerHTML='\tlet x=1;  <br>\t\tend';selection.selectAllChildren(editor);
                const tabsCopy=copySelection(),tabTemplate=document.createElement('template');tabTemplate.innerHTML=tabsCopy.getData('text/html');
                if(tabsCopy.getData('text/plain')!=='\tlet x=1;  \n\t\tend'||tabTemplate.content.firstChild.textContent!=='\tlet x=1;  '||
                    tabTemplate.content.lastChild.textContent!=='\t\tend'||!tabTemplate.content.firstChild.getAttribute('style')?.includes('white-space: pre-wrap'))throw Error('Standalone rich indentation changed in clipboard');
                // Whole-document copy uses the same two flavors, restores the original backward selection.
                {
                    const execOriginal=document.execCommand;let wholeData;
                    document.execCommand=function(command){if(command!=='copy')return execOriginal.call(document,command);wholeData=new DataTransfer();editor.dispatchEvent(new ClipboardEvent('copy',{clipboardData:wholeData,bubbles:true,cancelable:true}));return true;};
                    try{
                        const originalNode=editor.firstChild;selection.setBaseAndExtent(originalNode,3,originalNode,1);
                        if(!copyEditorToClipboard()||wholeData.getData('text/plain')!=='\tlet x=1;  \n\t\tend'||!wholeData.getData('text/html').includes('white-space: pre-wrap')||
                            selection.anchorNode!==originalNode||selection.anchorOffset!==3||selection.focusNode!==originalNode||selection.focusOffset!==1)throw Error('Whole Spectral copy lost exact source or selection');
                    }finally{document.execCommand=execOriginal;}
                    const note=document.createElement('button');note.className='note-button';note.setAttribute('data-message','bm90ZQ==');note.textContent='temporary';
                    hydrateEditorControls(note,true);
                    if(note.textContent!=='N'||note.getAttribute('data-message')!=='bm90ZQ=='||typeof note.onclick!=='function')throw Error('Self hydration of newly pasted note failed');
                }
                const tabOriginal=editor.innerHTML;
                if(sanitizeHtml()!=='refused'||editor.innerHTML!==tabOriginal)throw Error('Standalone Normalize HTML rewrote literal source tabs');
                editor.innerHTML='alpha\nbeta<svg xmlns="http://www.w3.org/2000/svg"><text>Safe diagram</text></svg>tail';
                const normalizationSvg=editor.querySelector('svg');
                if(sanitizeHtml()!=='normalized'||!editor.innerHTML.startsWith('alpha<br>beta')||editor.querySelector('svg')!==normalizationSvg||
                    sanitizeHtml()!=='unchanged')throw Error('Standalone local source/evidence-preserving normalization failed');
                editor.innerHTML='<span class="spectral-attachment"><span>attachment A</span></span><span class="spectral-attachment">attachment B</span><div><span>source</span><span style="color:red">a</span><span style="color:red">b</span></div>';
                const attachedBefore=Array.from(editor.querySelectorAll('.spectral-attachment')),attachedRaw=attachedBefore.map(n=>n.outerHTML);
                const cleanupStats=normalizeEditorDom(editor,{quiet:true});
                if(cleanupStats.unwrappedPlainSpans!==1||cleanupStats.mergedSpans!==1||
                    !attachedBefore.every((n,i)=>editor.querySelectorAll('.spectral-attachment')[i]===n&&n.outerHTML===attachedRaw[i]))
                    throw Error('Standalone automatic span cleanup changed protected attachment identity');


                // Exercise standalone actual DOM selection and deferred native file-picking callbacks.
                {
                    const clickOriginal=HTMLInputElement.prototype.click,readerOriginal=window.FileReader;
                    let mediaPicker,mediaReader;
                    HTMLInputElement.prototype.click=function(){if(this.type==='file')mediaPicker=this;else clickOriginal.call(this);};
                    window.FileReader=class{constructor(){mediaReader=this;}readAsText(){}readAsDataURL(){}};
                    const pickMedia=file=>{Object.defineProperty(mediaPicker,'files',{configurable:true,value:[file]});mediaPicker.dispatchEvent(new Event('change'));};
                    const completeMedia=value=>{mediaReader.result=value;mediaReader.onload();};
                    try{
                        editor.innerHTML='source text';selection.setBaseAndExtent(editor.firstChild,0,editor.firstChild,6);saveEditorRange();
                        if(!insertDownloadLinkAtSavedRange())throw Error('Standalone attachment picker not opened');
                        pickMedia({name:'proof.pdf',type:'application/pdf'});
                        selection.collapse(editor.firstChild,1);saveEditorRange();
                        completeMedia('data:application/pdf;base64,YQ==');
                        const attached=editor.querySelector('a.spectral-attachment');
                        if(!attached||attached.textContent!=='source'||attached.download!=='proof.pdf'||standaloneExactProjection(editor)!=='source text')throw Error('Standalone source-neutral attachment lost original selection or code');
                        editor.innerHTML='same bytes';selection.collapse(editor.firstChild,4);saveEditorRange();
                        if(!insertSvg())throw Error('Standalone SVG picker not opened');pickMedia({name:'stale.svg',type:'image/svg+xml'});
                        editor.firstChild.data='different';editor.firstChild.data='same bytes';
                        completeMedia('<svg xmlns="http://www.w3.org/2000/svg"><text>stale</text></svg>');
                        if(editor.innerHTML!=='same bytes')throw Error('Standalone stale SVG after reverted DOM mutation changed source');
                        selection.collapse(editor.firstChild,4);saveEditorRange();
                        if(!insertSvg())throw Error('Standalone second SVG picker not opened');pickMedia({name:'safe.svg',type:'image/svg+xml'});
                        completeMedia('<svg xmlns="http://www.w3.org/2000/svg"><text>safe</text></svg>');
                        if(!editor.querySelector('svg')||standaloneExactProjection(editor)!=='same bytes')throw Error('Standalone exact SVG insertion failed source projection');
                    }finally{HTMLInputElement.prototype.click=clickOriginal;window.FileReader=readerOriginal;}
                }

                // Actual DOM guarded recording with local permission/recorder stubs only (no hardware).
                {
                    const mediaDescriptor=Object.getOwnPropertyDescriptor(navigator,'mediaDevices'),recorderOriginal=window.MediaRecorder,readerOriginal=window.FileReader,confirmOriginal=window.confirm;
                    let recorder,reader,stopped=0;
                    const stream={getTracks:()=>[{stop(){stopped++;}}],getAudioTracks:()=>[{}]};
                    Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:()=>Promise.resolve(stream)}});
                    window.MediaRecorder=class{constructor(){recorder=this;this.state='inactive';this.mimeType='audio/webm';}start(){this.state='recording';}stop(){this.state='inactive';this.onstop();}};
                    window.FileReader=class{constructor(){reader=this;}readAsDataURL(){}};
                    window.confirm=()=>true;
                    try{
                        editor.innerHTML='audio source';selection.collapse(editor.firstChild,5);saveEditorRange();
                        if(!startRecording())throw Error('Standalone guarded audio could not start');await Promise.resolve();await Promise.resolve();
                        selection.collapse(editor.firstChild,1);saveEditorRange();
                        recorder.ondataavailable({data:new Blob(['local test'])});stopRecording();
                        if(stopped!==1||!reader)throw Error('Standalone microphone tracks not stopped before read');
                        reader.result='data:audio/webm;base64,YQ==';reader.onload();
                        if(!editor.querySelector('audio')||standaloneExactProjection(editor)!=='audio source')throw Error('Standalone guarded audio changed source');
                        editor.innerHTML='stale recording';selection.collapse(editor.firstChild,3);saveEditorRange();
                        if(!startRecording())throw Error('Standalone second guarded audio could not start');await Promise.resolve();await Promise.resolve();
                        recorder.ondataavailable({data:new Blob(['retained test'])});
                        editor.firstChild.data='changed';editor.firstChild.data='stale recording';stopRecording();
                        if(stopped!==2||editor.innerHTML!=='stale recording'||!standaloneRecordingRecovery?.blob.size)throw Error('Standalone stale audio not retained safely');
                        if(!discardStandaloneRecordingRecovery())throw Error('Standalone recovery did not clear after explicit confirmation');
                    }finally{
                        if(mediaDescriptor)Object.defineProperty(navigator,'mediaDevices',mediaDescriptor);else delete navigator.mediaDevices;
                        window.MediaRecorder=recorderOriginal;window.FileReader=readerOriginal;window.confirm=confirmOriginal;
                    }
                }

                // Actual DOM multiple-cursor and line-wise clipboard guards, with local clipboard stubs.
                {
                    const desc=Object.getOwnPropertyDescriptor(navigator,'clipboard');let resolveText,readCount=0;
                    const mock={read:async()=>{readCount++;return [];},readText:async()=>'<x>&\t \r\n'};
                    Object.defineProperty(navigator,'clipboard',{configurable:true,value:mock});
                    const makeCursor=(node,offset)=>{const r=document.createRange();r.setStart(node,offset);r.collapse(true);return {range:r,span:null};};
                    try{
                        editor.innerHTML='a<br>b';cursors=[makeCursor(editor.firstChild,1),makeCursor(editor.lastChild,1)];
                        if(!await pasteHtmlAtCursors()||standaloneExactProjection(editor)!=='a<x>&\t \n\nb<x>&\t \n')throw Error('Standalone multi-cursor plain source corrupted');
                        clearCursorSpans();cursors=[];editor.innerHTML='abcd';
                        cursors=[makeCursor(editor.firstChild,1),makeCursor(editor.firstChild,3)];mock.readText=async()=>'<>';
                        if(!await pasteHtmlAtCursors()||standaloneExactProjection(editor)!=='a<>bc<>d')throw Error('Standalone same-node multi-cursor positions changed');
                        clearCursorSpans();cursors=[];editor.innerHTML='same source';cursors=[makeCursor(editor.firstChild,4)];
                        mock.readText=()=>new Promise(resolve=>{resolveText=resolve;});const pending=pasteHtmlAtCursors();await Promise.resolve();await Promise.resolve();
                        editor.firstChild.data='changed';editor.firstChild.data='same source';resolveText('bad');
                        if(await pending||standaloneExactProjection(editor)!=='same source')throw Error('Standalone stale multi-cursor clipboard altered source');
                        clearCursorSpans();cursors=[];editor.innerHTML='  a<br><br>b  ';selection.collapse(editor.firstChild,1);saveEditorRange();mock.readText=async()=>'<A>\n B&';
                        if(!await pasteSegmentsAcrossLines()||standaloneExactProjection(editor)!=='  a <A>\n B&\nb  ')throw Error('Standalone logical line paste corrupted source/empty line');
                        editor.innerHTML='x<svg xmlns="http://www.w3.org/2000/svg"><text>label</text></svg>';selection.collapse(editor.firstChild,1);saveEditorRange();
                        const before=readCount,rich=editor.innerHTML;if(await pasteSegmentsAtLineStarts()||readCount!==before||editor.innerHTML!==rich)throw Error('Standalone line paste would flatten rich editor');
                    }finally{if(desc)Object.defineProperty(navigator,'clipboard',desc);else delete navigator.clipboard;cursors=[];}
                }

                // Local legacy rich editor indexes are bidirectional and
                // non-mutating, independently of compiler-source/SIP space.
                clearCursorSpans();cursors=[];
                {
                    const a=document.createTextNode('same\r'),empty=document.createTextNode(''),b=document.createTextNode('\nsame');
                    editor.replaceChildren(a,empty,b);
                    const before=editor.innerHTML,at=getDOMPositionFromIndex('2.1'),end=getDOMPositionFromIndex('1.end');
                    if(!at||at.container!==b||at.offset!==2||!end||end.container!==a||end.offset!==4||
                       getIndexFromRange({startContainer:b,startOffset:2})!=='2.1'||
                       getIndexFromRange({startContainer:a,startOffset:5})!=='1.4'||
                       editor.childNodes.length!==3||editor.innerHTML!==before||editor.childNodes[1]!==empty)
                        throw Error('Standalone repeated split CRLF local indexes changed live DOM or mapped wrong location');
                    insertText('2.1','!');
                    if(standaloneExactProjection(editor)!=='same\ns!ame')throw Error('Standalone indexed insertion did not use second repeated line');
                    editor.innerHTML='foo<b>bar</b><br><br>x';
                    const formatted=editor.querySelector('b').firstChild,localBefore=editor.innerHTML;
                    if(getIndexFromRange({startContainer:formatted,startOffset:2})!=='1.5'||getIndexFromRange({startContainer:editor.lastChild,startOffset:0})!=='3.0'||
                       getDOMPositionFromIndex('0.0')!==null||getDOMPositionFromIndex('3.0').container!==editor.lastChild)
                        throw Error('Standalone formatted/blank-line inverse index disagreement');
                    selectRangeByIndex('1.1','1.5');
                    if(getSelection().toString()!=='ooba'||editor.innerHTML!==localBefore)throw Error('Standalone indexed selection wrong text or mutated live DOM');
                    editor.innerHTML='ab<span class="line-number">99 </span><svg class="cursor-marker" xmlns="http://www.w3.org/2000/svg"><text class="cursor">label</text></svg>';
                    const richLabel=editor.querySelector('text').firstChild,richBefore=editor.innerHTML;
                    if(getIndexFromRange({startContainer:richLabel,startOffset:2})!=='1.4'||
                       getIndexFromRange({startContainer:editor.querySelector('.line-number').firstChild,startOffset:1})!==null||
                       getDOMPositionFromIndex('1.end').container!==editor||editor.innerHTML!==richBefore)
                        throw Error('Standalone local index confused true transient and authored rich labels');
                }
                // Exact source regex cursor placement and rich marker-name
                // collision preservation in the standalone editor.
                clearCursorSpans();cursors=[];
                editor.innerHTML='fo<b>o</b><svg class="cursor-marker" xmlns="http://www.w3.org/2000/svg"><g class="cursor"><text>foo diagram</text></g></svg> foo<br>😀';
                {
                    const previousHtml=editor.innerHTML;
                    // Actual local Blob worker path for explicit search boxes.
                    editor.innerHTML='alpha beta<br>alpha gamma';
                    const searchListing=document.getElementById('showSearchResults'),previousListing=searchListing.checked;searchListing.checked=false;
                    const workerExpected=standaloneExactProjection(editor);
                    if(await runStandaloneSearchBox('alpha\\s+\\w+',1,false)!==2||
                        standaloneExactProjection(editor)!==workerExpected||editor.querySelectorAll('.highlight1').length!==2)
                        throw Error('Standalone real regex worker did not apply exact verified matches');
                    editor.innerHTML='alpha beta';
                    const pendingRegex=runStandaloneSearchBox('alpha\\s+\\w+',1,false);
                    editor.innerHTML='new document';
                    if(await pendingRegex!==0||editor.innerHTML!=='new document')throw Error('Standalone stale regex worker changed new document');
                    editor.innerHTML='Alpha<br>beta alpha';
                    const popupSource=standaloneExactProjection(editor);
                    if(await runStandalonePopupHighlight('Alpha.*?beta',1,'s')!==2||standaloneExactProjection(editor)!==popupSource)
                        throw Error('Standalone popup explicit dotall worker did not preserve source');
                    editor.innerHTML='alpha beta GAMMA';
                    const batchSource=standaloneExactProjection(editor),batch=await runStandaloneRegexBatch('alpha\n/beta+/ @2\n/gamma/i @3');
                    if(batch.status!=='ok'||batch.completed!==3||batch.matches!==3||standaloneExactProjection(editor)!==batchSource)
                        throw Error('Standalone real worker batch did not preserve exact source or per-pattern flags');
                    searchListing.checked=previousListing;
                    editor.innerHTML='alpha<svg xmlns="http://www.w3.org/2000/svg"><defs><text>alpha</text></defs><text fill="navy">alpha alpha al<tspan>pha</tspan><title>alpha</title></text><desc>alpha</desc></svg>';
                    const svgExpected=standaloneExactProjection(editor),opaque=[...editor.querySelectorAll('defs,title,desc')].map(node=>[node,node.outerHTML]);
                    if(highlightRegexRobust('alpha',0,false)!==4||standaloneExactProjection(editor)!==svgExpected||
                       editor.querySelectorAll('tspan[data-spectral-svg-hl]').length!==4||opaque.some(([node,html])=>node.outerHTML!==html))
                        throw Error('Standalone repeated SVG label or protected metadata smoke failed');
                    editor.innerHTML='if alpha if';
                    const shortBefore=editor.innerHTML,shortNode=editor.firstChild;
                    getSelection().setBaseAndExtent(shortNode,0,shortNode,2);
                    editor.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
                    if(editor.innerHTML!==shortBefore)throw Error('Standalone short double-click unexpectedly changed the DOM');
                    editor.innerHTML=Array(4200).fill('alpha beta').join('<br>');
                    const expected=standaloneExactProjection(editor),firstWord=editor.firstChild;
                    getSelection().setBaseAndExtent(firstWord,0,firstWord,5);
                    editor.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
                    const originalSpans=Array.from(editor.querySelectorAll('.highlight'));
                    if(standaloneExactProjection(editor)!==expected||originalSpans.length!==4200)
                        throw Error('Standalone large persistent double-click exact-source smoke failed');
                    const repeatWord=originalSpans[0].firstChild;
                    getSelection().setBaseAndExtent(repeatWord,0,repeatWord,5);
                    editor.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
                    const repeatSpans=Array.from(editor.querySelectorAll('.highlight'));
                    if(standaloneExactProjection(editor)!==expected||repeatSpans.length!==originalSpans.length||
                        repeatSpans.some((span,i)=>span!==originalSpans[i]))
                        throw Error('Standalone repeated double-click did not reuse exact highlight spans');
                    if(highlightRegexRobust('beta',1,true)!==4200||standaloneExactProjection(editor)!==expected||
                        editor.querySelectorAll('.highlight1').length!==4200)throw Error('Standalone large regex highlight exact-source smoke failed');
                    const results=()=>document.querySelectorAll('#searchResults1listing a');
                    const pager=()=>document.querySelector('#searchResults1 .standalone-result-pager');
                    if(results().length!==200||!editor.querySelector(results()[0].getAttribute('href'))||!pager().textContent.includes('1–200 of 4200'))throw Error('Standalone large listing lost a page or exact anchor');
                    pager().querySelectorAll('button')[1].click();
                    if(results().length!==200||!pager().textContent.includes('201–400'))throw Error('Standalone result next page failed');
                    results()[0].click();
                    if(getSelection().toString()!=='beta')throw Error('Standalone page result selected wrong text');
                    pager().querySelectorAll('button')[2].click();
                    if(results().length!==4200)throw Error('Standalone Show all did not restore all results');
                    pager().querySelectorAll('button')[2].click();
                    if(results().length!==200||!pager().textContent.includes('201–400'))throw Error('Standalone page view did not restore page');
                    if(highlightRegexRobust('(?=alpha)',0,false)!==0||standaloneExactProjection(editor)!==expected)throw Error('Standalone zero-width highlight smoke failed');
                    const oldNext=pager().querySelectorAll('button')[1];
                    editor.innerHTML='new document<button class="note-button" data-message="bm90ZQ==">N</button>';
                    const noteResults=searchnotes('note',{colid:1,showResults:true});
                    if(noteResults.length!==1||pager()||results().length!==1)throw Error('Standalone note-search did not replace old pager');
                    oldNext.click();
                    if(pager()||results().length!==1)throw Error('Stale standalone pager repopulated replaced note results');
                    clearStandaloneHighlightResults(document.getElementById('searchResults1listing'));
                    editor.replaceChildren(document.createTextNode('a '.repeat(16001)));
                    const denseHtml=editor.innerHTML,denseText=editor.firstChild;
                    if(highlightRegexRobust('a',1,true)!==0||editor.innerHTML!==denseHtml||editor.firstChild!==denseText||
                       results().length!==200||!document.getElementById('searchResults1listing').textContent.includes('Temporary preview'))
                        throw Error('Standalone dense explicit search did not produce a bounded nonmutating preview');
                    results()[0].click();if(getSelection().toString()!=='a')throw Error('Standalone dense preview did not select exact match');
                    const oldDenseLink=results()[1];
                    [...pager().querySelectorAll('button')].find(button=>button.textContent==='Last').click();
                    if(results().length!==1||!pager().textContent.includes('16001–16001 of 16001'))throw Error('Standalone dense literal index did not reach final bounded page');
                    results()[0].click();
                    if(getSelection().toString()!=='a'||getSelection().anchorOffset!==32000||editor.innerHTML!==denseHtml)
                        throw Error('Standalone last temporary hit not exactly selected');
                    denseText.data='b'+denseText.data.slice(1);const denseAnchor=getSelection().anchorNode,denseOffset=getSelection().anchorOffset;
                    oldDenseLink.click();if(getSelection().anchorNode!==denseAnchor||getSelection().anchorOffset!==denseOffset)
                        throw Error('Standalone stale dense preview navigated after source edit');
                    clearStandaloneHighlightResults(document.getElementById('searchResults1listing'));
                    document.getElementById('searchResults1').style.display='none';
                    editor.innerHTML=previousHtml;
                }
                const regexCursorBefore=standaloneExactProjection(editor),regexCursorSvg=editor.querySelector('svg').outerHTML;
                if(addCursorsAtRegex('foo',false,true)!==2||standaloneExactProjection(editor)!==regexCursorBefore||editor.querySelector('svg').outerHTML!==regexCursorSvg)throw Error('Standalone source regex cursor projection or rich control drift');
                const regexPrevious=cursors;
                if(addCursorsAtRegex('[',true,true)!==0||cursors!==regexPrevious)throw Error('Standalone invalid regex lost prior cursors');
                if(addCursorsAtRegex('^',true,true)!==1||standaloneExactProjection(editor)!==regexCursorBefore)throw Error('Standalone zero-width source regex did not terminate safely');
                const regexClone=editor.cloneNode(true);stripStandaloneTransientMarkers(regexClone);
                if(regexClone.querySelector('svg')?.outerHTML!==regexCursorSvg||regexClone.querySelectorAll('span.cursor').length)throw Error('Standalone saved SVG marker-name collision');
                showFindReplaceDialog();
                document.getElementById('findPattern').value='foo';
                document.getElementById('useRegex').checked=true;
                document.getElementById('caseSensitive').checked=true;
                document.getElementById('cursorOnlyMode').checked=true;
                await runFindReplace();
                if(cursors.length!==2||document.getElementById('findReplaceDialog').style.display!=='none'||
                    standaloneExactProjection(editor)!==regexCursorBefore||editor.querySelector('svg').outerHTML!==regexCursorSvg)
                    throw Error('Standalone actual interactive worker cursor placement changed source or rich material');
                showFindReplaceDialog();document.getElementById('findPattern').value='[';
                const workerPrevious=cursors;await runFindReplace();
                if(cursors!==workerPrevious||document.getElementById('findReplaceDialog').style.display==='none')
                    throw Error('Standalone invalid worker cursor request did not keep existing cursors');
                hideFindReplaceDialog();
                clearCursorSpans();cursors=[];if(editor.querySelector('svg').outerHTML!==regexCursorSvg)throw Error('Standalone clear removed authored SVG class');

                const replaceOriginal=editor.innerHTML,replaceSource=standaloneExactProjection(editor),replaceUndoLength=undoStack.length;
                showFindReplaceDialog();document.getElementById('findPattern').value='foo';
                document.getElementById('replaceText').value='bar';document.getElementById('cursorOnlyMode').checked=false;
                await runFindReplace();
                if(standaloneExactProjection(editor)!==replaceSource.replace(/foo(?=\n)/,'bar')||
                    editor.querySelector('svg').outerHTML!==regexCursorSvg||undoStack.length!==replaceUndoLength+1||
                    document.getElementById('findReplaceDialog').style.display!=='none')throw Error('Standalone actual source-only Replace All or undo snapshot failed');
                undo();if(editor.innerHTML!==replaceOriginal||standaloneExactProjection(editor)!==replaceSource)throw Error('Standalone source-only Replace All undo did not restore original');
                editor.innerHTML='one foo<br>two foo<svg xmlns="http://www.w3.org/2000/svg"><text>foo</text></svg><br>three foo';
                const subOriginal=editor.innerHTML,subSvg=editor.querySelector('svg').outerHTML,subUndoLength=undoStack.length;
                showSubstitutePopup();document.getElementById('popupTextarea').value='(foo)\n[$1]\n\n2\n2';submitTextPopup();
                for(let tries=0;tries<150&&undoStack.length===subUndoLength;tries++)await new Promise(r=>setTimeout(r,20));
                if(standaloneExactProjection(editor)!=='one foo\ntwo [foo]\nthree foo'||editor.querySelector('svg').outerHTML!==subSvg||
                    undoStack.length!==subUndoLength+1)throw Error('Standalone actual guarded Substitute row range, rich proof or undo failed');
                undo();if(editor.innerHTML!==subOriginal)throw Error('Standalone guarded Substitute undo failed');

                // Save through the actual local download path and reopen through the file chooser.
                editor.setAttribute('style', 'width: 720px; font-family: Consolas; font-size: 20px; white-space: pre;');
                editor.innerHTML = '  lead <div style="display:flex;gap:14px;align-items:flex-start">'
                    + '<span style="display:inline-flex;flex-direction:column;width:200px">'
                    + '<svg class="layout-test" xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120">'
                    + '<style>.layout-fill { fill: red; }</style><g transform="scale(0.5)"><rect class="layout-fill" width="100" height="100"/></g></svg></span>'
                    + '<span style="display:inline-flex;flex-direction:column;width:300px">'
                    + '<svg xmlns="http://www.w3.org/2000/svg" style="width:80%;height:auto" width="300" height="100" viewBox="0 0 300 100">'
                    + '<g transform="translate(10 5)"><text>SVG text</text></g></svg></span></div>  '
                    + svgFixture;
                removeImportedEditorCss();
                const layoutStyles = document.createElement('style');
                layoutStyles.id = IMPORTED_EDITOR_CSS_STYLE_ID;
                layoutStyles.textContent = '#editor .layout-test { width: 75%; height: auto; }';
                document.getElementById('inline-style').after(layoutStyles);
                function measure() {
                    const origin = editor.getBoundingClientRect();
                    return Array.from(editor.querySelectorAll('svg'), svg => {
                        const rect = svg.getBoundingClientRect();
                        return {
                            markup: svg.outerHTML, parentStyle: svg.parentElement.getAttribute('style'),
                            geometry: [rect.width, rect.height, rect.x - origin.x + editor.scrollLeft,
                                rect.y - origin.y + editor.scrollTop]
                        };
                    });
                }
                hydrateEditorControls(editor);
                const before = measure();
                const rootStyle = editor.getAttribute('style');
                const layoutMarkup = editor.innerHTML;
                async function roundTrip() {
                    let savedBlob;
                    // Ephemeral editing markers must not survive saved HTML
                    // or pollute the independently loaded rich document.
                    for (const cls of ['cursor','cursor-marker','line-number']) {
                        const marker=document.createElement('span');
                        marker.className=cls;marker.textContent='transient fixture';
                        editor.appendChild(marker);
                    }
                    const liveBeforeExport=editor.innerHTML;
                    const originalCreateUrl = URL.createObjectURL;
                    const originalClick = HTMLAnchorElement.prototype.click;
                    URL.createObjectURL = blob => { savedBlob = blob; return 'blob:test'; };
                    HTMLAnchorElement.prototype.click = function () {};
                    try { saveInnerHtmlLocally(); }
                    finally { URL.createObjectURL = originalCreateUrl; HTMLAnchorElement.prototype.click = originalClick; }
                    if (!savedBlob) throw Error('Standalone did not save a local HTML blob');
                    if (editor.innerHTML!==liveBeforeExport) throw Error('Standalone export mutated live editor');
                    const savedDoc=new DOMParser().parseFromString(await savedBlob.text(),'text/html');
                    if (savedDoc.querySelector('#editor .cursor,#editor .cursor-marker,#editor .line-number'))
                        throw Error('Standalone persisted transient markers');
                    const html = await savedBlob.text();
                    if (!html.startsWith('<!DOCTYPE html>')) throw Error('Standalone save uses quirks mode');
                    editor.removeAttribute('style');
                    editor.innerHTML = '';
                    removeImportedEditorCss();
                    const files = new DataTransfer();
                    files.items.add(new File([html], 'layout.html', { type: 'text/html' }));
                    input.files = files.files;
                    input.dispatchEvent(new Event('change'));
                    for (let i = 0; fileLoadInProgress && i < 100; i++)
                        await new Promise(done => setTimeout(done, 10));
                    if (editor.getAttribute('style') !== rootStyle || editor.innerHTML !== layoutMarkup
                        || document.getElementById(IMPORTED_EDITOR_CSS_STYLE_ID)?.textContent !== layoutStyles.textContent)
                        throw Error('Standalone save/reopen lost editor markup or changed layout CSS');
                    const after = measure();
                    if (after.length !== before.length || after.some((svg, i) =>
                        svg.markup !== before[i].markup || svg.parentStyle !== before[i].parentStyle ||
                        svg.geometry.some((value, j) => Math.abs(value - before[i].geometry[j]) > 1)))
                        throw Error('Standalone save/reopen changed SVG sizes, positions, or transforms');
                }
                await roundTrip();
                await roundTrip();
                const metadataBeforeRace=editor.innerHTML;
                const originalText=File.prototype.text;
                let finishRead;
                File.prototype.text=function(){return new Promise(resolve=>{finishRead=resolve;});};
                try {
                    const files = new DataTransfer();
                    files.items.add(new File(['older incoming text'], 'race.txt', {type:'text/plain'}));
                    input.files=files.files;input.dispatchEvent(new Event('change'));
                    if(!fileLoadInProgress||!finishRead)throw Error('Standalone did not begin deferred file load');
                    editor.appendChild(document.createTextNode('newer unsaved edit'));
                    const newer=editor.innerHTML;
                    finishRead('older incoming text');
                    for(let i=0;fileLoadInProgress&&i<100;i++)await new Promise(done=>setTimeout(done,10));
                    if(fileLoadInProgress||editor.innerHTML!==newer)throw Error('Standalone file read replaced newer editing state');
                } finally {
                    File.prototype.text=originalText;
                    editor.innerHTML=metadataBeforeRace;
                    hydrateEditorControls(editor);
                }
                // Actual native browser exact UTF-8 source transaction,
                // including BOM/CRLF and a source-neutral note.
                const exactRaw='\ufeff  const owl = "🦉";  \r\nlast;',exactBytes=new TextEncoder().encode(exactRaw);
                const originalConfirm=window.confirm,originalCreateUrl=URL.createObjectURL,originalClick=HTMLAnchorElement.prototype.click;
                try{
                    window.confirm=()=>true;
                    const ok=await selectStandaloneExactSource(new File([exactBytes],'exact.js',{type:'text/plain'}),'open');
                    if(!ok||standaloneExactProjection(editor)!==SpectralStandaloneSourceAuthority.normalizeEol(exactRaw))
                        throw Error('Standalone exact source did not preserve logical source');
                    const note=document.createElement('button');note.className='note-button';note.textContent='N';editor.appendChild(note);
                    // The actual live source proof and a detached fragment
                    // must not deep-clone; necessary companion transaction
                    // copies still run normally in the subsequent checks.
                    const ownClone=Object.getOwnPropertyDescriptor(editor,'cloneNode'),sourceHtml=editor.innerHTML;
                    try{
                        Object.defineProperty(editor,'cloneNode',{configurable:true,value(){throw Error('exact source projection cloned the live editor');}});
                        if(standaloneExactProjection(editor)!==SpectralStandaloneSourceAuthority.normalizeEol(exactRaw)||editor.innerHTML!==sourceHtml)
                            throw Error('Standalone clone-free exact source proof changed rich/source');
                        const detached=document.createDocumentFragment();
                        detached.append(document.createTextNode('left\r'),document.createElement('button'),document.createTextNode('\nright  '));
                        Object.defineProperty(detached,'cloneNode',{configurable:true,value(){throw Error('exact source projection cloned a detached fragment');}});
                        if(standaloneExactProjection(detached)!=='left\nright  '||detached.childNodes.length!==3)
                            throw Error('Standalone clone-free exact fragment proof changed content');
                    }finally{if(ownClone)Object.defineProperty(editor,'cloneNode',ownClone);else delete editor.cloneNode;}
                    const ref=SpectralStandaloneTypedLink.createTypedLinkNode(document,{kind:'link',label:'Read <literal> & 🦉',target:{kind:'https',url:'https://example.invalid/x?a=1&b=2'}},'standalone-ref');
                    editor.appendChild(ref);const refBefore=ref.outerHTML,detail=standalonePassiveReferenceDetail(editor,ref);
                    if(detail?.status!=='verified'||!detail.text.includes('Read <literal> & 🦉')||!detail.text.includes('https://example.invalid/x?a=1&b=2'))throw Error('Canonical standalone reference inspector failed native DOM');
                    const popupBefore=document.getElementById('textPopup').style.display;ref.click();
                    if(document.getElementById('textPopup').style.display!==popupBefore||ref.outerHTML!==refBefore)throw Error('Synthetic standalone reference click opened or altered document');
                    const bad=ref.cloneNode(true);bad.id='bad-ref';bad.setAttribute('onclick','globalThis.__spectralPassiveBad=true');editor.appendChild(bad);globalThis.__spectralPassiveBad=false;bad.click();
                    if(globalThis.__spectralPassiveBad)throw Error('Malformed reserved reference click executed authored handler');
                    bad.remove();delete globalThis.__spectralPassiveBad;
                    const duplicate=ref.cloneNode(true);editor.appendChild(duplicate);
                    if(standalonePassiveReferenceDetail(editor,ref)?.status!=='ambiguous'||standalonePassiveReferenceDetail(editor,duplicate)?.status!=='ambiguous')throw Error('Duplicate copied reference not diagnosed');
                    const duplicateCatalog=SpectralStandaloneTypedLink.localReusableReferences(editor);
                    if(duplicateCatalog.references.some(r=>r.id===ref.id)||duplicateCatalog.unavailable<2)throw Error('Duplicate copies are incorrectly reusable');
                    duplicate.remove();
                    const reuseCatalog=SpectralStandaloneTypedLink.localReusableReferences(editor);
                    const reuseRef=reuseCatalog.references.find(r=>r.id===ref.id);if(!reuseRef||reuseRef.label!=='Read <literal> & 🦉'||reuseRef.target.url!=='https://example.invalid/x?a=1&b=2')throw Error('Actual reference reuse catalogue lost literal descriptor');
                    if(standalonePassiveReferenceDetail(editor,ref)?.status!=='verified'||ref.outerHTML!==refBefore)throw Error('Removing duplicate did not preserve original exact reference');
                    const conflictingRoot=SpectralStandaloneTypedLink.createTypedLinkNode(document,{kind:'link',label:'Root ID',target:{kind:'https',url:'https://example.invalid/'}},'editor');
                    editor.appendChild(conflictingRoot);if(standalonePassiveReferenceDetail(editor,conflictingRoot)?.status!=='ambiguous')throw Error('Root ID collision not refused');conflictingRoot.remove();
                    if(standaloneExactProjection(editor)!==SpectralStandaloneSourceAuthority.normalizeEol(exactRaw))throw Error('Standalone reference leaked into source');
                    document.getElementById('insertPassiveReferenceButton').click();
                    if(document.getElementById('standalonePassiveReferenceDialog').open)throw Error('Synthetic toolbar click opened local passive dialog');
                    const insertionRange=document.createRange();insertionRange.setStart(editor.firstChild,1);insertionRange.setEnd(editor.firstChild,6);
                    const context=captureStandaloneMediaAction('Passive reference native proof',insertionRange);
                    const created=SpectralStandaloneTypedLink.createTypedLinkNode(document,{kind:'link',label:'Guarded reference',target:{kind:'https',url:'https://example.invalid/guarded'}},'standalone-insert-ref');
                    const exactTarget=claimStandaloneMediaAction(context);
                    if(!exactTarget||!insertStandaloneImportedMedia(created,exactTarget,context,{exactRich:true})||standaloneExactProjection(editor)!==SpectralStandaloneSourceAuthority.normalizeEol(exactRaw)||!SpectralStandaloneTypedLink.recognizeTypedLink(created.outerHTML,created.id))throw Error('Native strict passive insertion altered compiler source or canonical node');
                    let blob=null;URL.createObjectURL=b=>{blob=b;return 'blob:test';};HTMLAnchorElement.prototype.click=function(){};
                    verifiedStandaloneSourceDownload();
                    if(!blob||new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await blob.arrayBuffer())!==exactRaw)
                        throw Error('Standalone annotation-only source download did not preserve exact bytes');
                    blob=null;verifiedStandaloneCompanionDownload();
                    if(!blob)throw Error('Exact bound companion download unavailable');
                    const companionText=await blob.text(),parsed=new DOMParser().parseFromString(companionText,'text/html');
                    const metadata=JSON.parse(parsed.querySelector('#spectralweb-metadata').textContent);
                    if(metadata.plainText!==exactRaw||metadata.sourceFileName!=='exact.js'||!parsed.querySelector('#editor .note-button')||parsed.querySelector('#standalone-ref')?.outerHTML!==refBefore||parsed.querySelector('#standalone-insert-ref')?.outerHTML!==created.outerHTML||editor.getAttribute('data-source-file')==='exact.js')
                        throw Error('Standalone exact companion did not preserve source and rich metadata without changing live editor');
                    // True native detached template projection of the
                    // actual previously downloaded pair (no live import).
                    const beforePair=editor.innerHTML,beforeBinding=standaloneSourceBinding,beforeFile=currentFileName;
                    blob=null;verifiedStandalonePairDownload();
                    if(!blob)throw Error('Native standalone verified pair download unavailable');
                    const pairBlob=blob,readPair=SpectralStandaloneSourceAuthority.readBoundPairArchive(new Uint8Array(await pairBlob.arrayBuffer()));
                    if(!await verifyStandalonePairFile(new File([pairBlob],'exact.js.spectral-pair.zip'))||editor.innerHTML!==beforePair||standaloneSourceBinding!==beforeBinding||currentFileName!==beforeFile)
                        throw Error('Native pair verification did not preserve the live editor and binding');
                    const wrong=SpectralStandaloneSourceAuthority.buildBoundPairArchive({...readPair,fragment:'wrong',logicalProjection:readPair.logical});
                    let refused=false;try{await verifyStandalonePairFile(new File([wrong],'wrong.zip'));}catch{refused=true;}
                    if(!refused||editor.innerHTML!==beforePair||standaloneSourceBinding!==beforeBinding)throw Error('Native canonical archive with stale editor projection not refused');
                    globalThis.__spectralDetachedPairExecuted=false;
                    const passiveCheck=SpectralStandaloneSourceAuthority.buildBoundPairArchive({...readPair,
                        fragment:readPair.fragment+'<img src="data:image/png;base64,AA==" onerror="globalThis.__spectralDetachedPairExecuted=true">',
                        logicalProjection:readPair.logical});
                    if(!await verifyStandalonePairFile(new File([passiveCheck],'detached.zip')))throw Error('Detached source-neutral media proof failed');
                    await new Promise(resolve=>setTimeout(resolve,0));
                    if(globalThis.__spectralDetachedPairExecuted||editor.innerHTML!==beforePair||standaloneSourceBinding!==beforeBinding)
                        throw Error('Detached verification activated authored markup or mutated live editor');
                    delete globalThis.__spectralDetachedPairExecuted;
                    const codeNode=[...editor.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.data.includes('owl'));if(!codeNode)throw Error('Exact word after guarded insertion unavailable');codeNode.data=codeNode.data.replace('owl','hawk');blob=null;
                    verifiedStandaloneSourceDownload();
                    const dialog=Array.from(document.querySelectorAll('dialog')).find(n=>n.open&&n.textContent.includes('Review changed source'));
                    const button=Array.from(dialog?.querySelectorAll('button')??[]).find(n=>n.textContent==='Download this verified source');
                    if(!button||blob)throw Error('Changed source was not explicitly gated');
                    button.click();
                    if(!blob||new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await blob.arrayBuffer())!==exactRaw.replace('owl','hawk'))
                        throw Error('Standalone confirmed source download did not preserve exact intended bytes');
                    // Actual native DOM closed pair adoption with an earlier
                    // rich draft, a local note callback and injected rollback.
                    closeTextPopup();editor.setAttribute('class','editor');editor.setAttribute('contenteditable','true');
                    const newRaw='\ufeff alpha\r\nbeta  ',newLogical=SpectralStandaloneSourceAuthority.normalizeEol(newRaw),
                        newId='spectral-note-'+'2'.repeat(32),noteText='Literal <note> 🦉',noteData=Base64.encode(noteText),
                        newArchive=SpectralStandaloneSourceAuthority.buildBoundPairArchive({
                            name:'closed.js',sourceBytes:new TextEncoder().encode(newRaw),
                            opening:'<div id="editor" class="editor" contenteditable="true" data-source-file="closed.js" data-spectral-standalone="true">',
                            fragment:'\ufeff alpha<button class="note-button" data-message="'+noteData+'" id="'+newId+'" onclick="noteButtonClickHandler(event)">N</button><br>beta  ',
                            logicalProjection:newLogical,styles:[document.getElementById('inline-style').textContent]});
                    const oldBinding=standaloneSourceBinding,oldHtml=editor.innerHTML,oldNodes=[...editor.childNodes],realReplace=editor.replaceChildren.bind(editor);
                    let inject=true;editor.replaceChildren=(...args)=>{realReplace(...args);if(inject){inject=false;editor.firstChild.data='wrong';}};
                    let rolledBack=false;
                    try{await openStandaloneVerifiedPair(new File([newArchive],'closed.zip'));}catch(err){rolledBack=String(err.message).includes('original editor restored');}
                    finally{delete editor.replaceChildren;}
                    if(!rolledBack||standaloneSourceBinding!==oldBinding||editor.innerHTML!==oldHtml||oldNodes.some((n,i)=>editor.childNodes[i]!==n))
                        throw Error('Native pair opening did not restore exact prior live nodes on failed adoption');
                    if(!await openStandaloneVerifiedPair(new File([newArchive],'closed.zip')))throw Error('Native closed note pair open failed');
                    const openedNote=editor.querySelector('button.note-button');
                    if(standaloneExactProjection(editor)!==newLogical||currentFileName!=='closed.js'||openedNote?.id!==newId||
                       openedNote.getAttribute('data-message')!==noteData||openedNote.hasAttribute('onclick')||
                       new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(standaloneSourceBinding.model.preview(newLogical).bytes)!==newRaw)
                        throw Error('Native closed pair did not preserve raw source and note identity');
                    openedNote.click();
                    if(document.getElementById('popupTextarea').value!==noteText)throw Error('Native closed note did not use the expected local handler');
                    closeTextPopup();
                    if(recoveryExactSourceDraft?.source?.originalUtf8!==exactRaw||recoveryExactSourceDraft?.source?.candidateUtf8!==exactRaw.replace('owl','hawk'))
                        throw Error('Native pair open did not retain original and edited prior source evidence');
                    blob=null;verifiedStandalonePairDownload();
                    if(!blob||SpectralStandaloneSourceAuthority.readBoundPairArchive(new Uint8Array(await blob.arrayBuffer())).logical!==newLogical)
                        throw Error('Native opened pair did not reexport its exact source');
                    // Canonical typed SVG and AI note evidence round-trip.
                    const svgId='ai-diagram',typedId='ai-note',typedBody=Base64.encode('AI literal context'),
                        svgPrepared=SpectralStandaloneStaticSvg.prepareStaticSvg({kind:'svg',id:svgId,svg:'<svg viewBox="0 0 40 20"><rect width="40" height="20" fill="blue"/></svg>',alt:'Diagram'},svgId),
                        contextDecl='sip-note-context-v1:'+'a'.repeat(64)+':'+'b'.repeat(64),
                        anchorDecl='sip-note-anchor-context-v1:0:'+'c'.repeat(64)+':'+'d'.repeat(64),
                        typedNote='<button type="button" class="note-button" id="'+typedId+'" data-message="'+typedBody+'" data-spectral-note-context="'+contextDecl+'" data-spectral-note-anchor-context="'+anchorDecl+'">N</button>',
                        typedPair={name:'closed-ai.js',sourceBytes:new TextEncoder().encode('alpha\r\nbeta'),
                            opening:'<div id="editor" class="editor" contenteditable="true" data-source-file="closed-ai.js" data-spectral-standalone="true">',
                            fragment:'alpha'+typedNote+'<br>beta'+svgPrepared.markup,logicalProjection:'alpha\nbeta',styles:[document.getElementById('inline-style').textContent]};
                    const typedArchive=SpectralStandaloneSourceAuthority.buildBoundPairArchive(typedPair);
                    const previousBinding=standaloneSourceBinding,previousHtml=editor.innerHTML;
                    let activeSvgRefused=false;
                    const activeSvg=SpectralStandaloneSourceAuthority.buildBoundPairArchive({...typedPair,fragment:typedPair.fragment.replace('<rect','<rect onclick="bad()"')});
                    try{await openStandaloneVerifiedPair(new File([activeSvg],'active.zip'));}catch{activeSvgRefused=true;}
                    if(!activeSvgRefused||standaloneSourceBinding!==previousBinding||editor.innerHTML!==previousHtml)throw Error('Native active SVG pair was not safely refused');
                    if(!await openStandaloneVerifiedPair(new File([typedArchive],'typed.zip')))throw Error('Native static SVG and typed note pair failed');
                    const typed=editor.querySelector('button.note-button'),liveSvg=editor.querySelector('svg');
                    if(typed?.getAttribute('data-spectral-note-context')!==contextDecl||typed?.getAttribute('data-spectral-note-anchor-context')!==anchorDecl||liveSvg?.outerHTML!==svgPrepared.markup||standaloneExactProjection(editor)!=='alpha\nbeta')
                        throw Error('Native typed note evidence, static SVG or exact source changed on pair open');
                    typed.click();
                    if(document.getElementById('popupTextarea').value!=='AI literal context')throw Error('Native typed note local callback failed');
                    closeTextPopup();
                    blob=null;verifiedStandalonePairDownload();
                    if(!blob||SpectralStandaloneSourceAuthority.readBoundPairArchive(new Uint8Array(await blob.arrayBuffer())).fragment!==typedPair.fragment)
                        throw Error('Native typed pair did not round-trip the same canonical material');
                    const directCompanion=SpectralStandaloneSourceAuthority.buildBoundCompanion({...typedPair,raw:'alpha\r\nbeta'});
                    const directSourceFile=new File([typedPair.sourceBytes],typedPair.name),directHtmlFile=new File([directCompanion],typedPair.name+'.html');
                    if(!await openStandaloneVerifiedPair([directHtmlFile,directSourceFile],'documents')||editor.innerHTML!==typedPair.fragment)
                        throw Error('Native conventional direct source and companion open failed');
                    const directBinding=standaloneSourceBinding;let staleDirectRefused=false;
                    try{await openStandaloneVerifiedPair([new File(['changed'],typedPair.name),directHtmlFile],'documents');}catch{staleDirectRefused=true;}
                    if(!staleDirectRefused||standaloneSourceBinding!==directBinding||editor.innerHTML!==typedPair.fragment)
                        throw Error('Native stale direct pair altered live editor');
                    // Real VS Code export shell, with source independently
                    // selected. The native scripts and popup shell must not
                    // be adopted; native notes use the existing local handler.
                    const legacyRaw='one two three four five',
                        nativeFiles=[new File([saved],'fixture.java.html'),new File([legacyRaw],'fixture.java')];
                    if(!await openStandaloneVerifiedPair(nativeFiles,'documents')||standaloneExactProjection(editor)!==legacyRaw||
                       editor.querySelectorAll('button.note-button').length!==1||currentFileName!=='fixture.java')
                        throw Error('Native VS Code pair did not open using the closed portable route');
                    const nativeBinding=standaloneSourceBinding,nativeHtml=editor.innerHTML;
                    let changedNativeShell=false;
                    try{await openStandaloneVerifiedPair([new File([saved.replace('font-size: medium','font-size: small')],'fixture.java.html'),nativeFiles[1]],'documents');}
                    catch{changedNativeShell=true;}
                    if(!changedNativeShell||standaloneSourceBinding!==nativeBinding||editor.innerHTML!==nativeHtml)
                        throw Error('Modified native outer shell was not refused');
                    // HTML-only must remain explicitly distinct from both
                    // independently selected pair paths; test each real writer.
                    if(!await openStandaloneVerifiedPair(nativeFiles[0],'declared')||
                        standaloneSourceBinding.sourceProvenance!=='declared-html'||editor.innerHTML!==nativeHtml||
                        standaloneExactProjection(editor)!==legacyRaw)
                        throw Error('Native declared HTML-only opening failed');
                    if(!await openStandaloneVerifiedPair(directHtmlFile,'declared')||
                        standaloneSourceBinding.sourceProvenance!=='declared-html'||editor.innerHTML!==typedPair.fragment||
                        !document.getElementById('exactSourceStatus').textContent.includes('no independent source file checked'))
                        throw Error('Portable declared HTML-only opening failed');
                    blob=null;verifiedStandalonePairDownload();
                    const declaredArchive=SpectralStandaloneSourceAuthority.readBoundPairArchive(new Uint8Array(await blob.arrayBuffer()));
                    if(declaredArchive.fragment!==typedPair.fragment||declaredArchive.sourceProvenance==='declared-html'||
                        new TextDecoder().decode(declaredArchive.sourceBytes)!=='alpha\r\nbeta')
                        throw Error('HTML-only exact source/companion re-export failed');
                    // Static raster is independently checked with native
                    // deflate streaming before its actual img is built;
                    // fixed PCM audio has manual controls only.
                    const raster={kind:'png',id:'native-png',base64:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGOoYGL+DwAC8AF9m7TGOgAAAABJRU5ErkJggg==',width:1,height:1,alt:'Raster'},
                        pcm={kind:'wav',id:'native-wav',base64:'UklGRoQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YWAAAAD+/wAAAgAEAAYACAAKAAwADgDx//P/9f/3//n/+//9////AQADAAUABwAJAAsADQAPAPL/9P/2//j/+v/8//7/AAACAAQABgAIAAoADAAOAPH/8//1//f/+f/7//3///8=',channels:1,sampleRate:8000,frames:48,alt:'PCM test clip'},
                        mediaFragment=typedPair.fragment+SpectralStandaloneInlinePng.markup(raster)+SpectralStandaloneInlineWav.markup(pcm),
                        mediaZip=SpectralStandaloneSourceAuthority.buildBoundPairArchive({...typedPair,fragment:mediaFragment});
                    if(!await openStandaloneVerifiedPair(new File([mediaZip],'media.zip')))throw Error('Native verified raster and PCM pair failed');
                    const liveRaster=editor.querySelector('img'),liveAudio=editor.querySelector('audio');
                    await liveRaster.decode();
                    if(liveRaster.naturalWidth!==1||liveRaster.naturalHeight!==1||liveRaster.outerHTML!==SpectralStandaloneInlinePng.markup(raster)||
                       liveAudio.outerHTML!==SpectralStandaloneInlineWav.markup(pcm)||!liveAudio.controls||!liveAudio.paused||liveAudio.autoplay||liveAudio.loop||
                       standaloneExactProjection(editor)!=='alpha\nbeta')throw Error('Native raster or manual audio carrier not faithfully adopted');
                    blob=null;verifiedStandalonePairDownload();
                    if(!blob||SpectralStandaloneSourceAuthority.readBoundPairArchive(new Uint8Array(await blob.arrayBuffer())).fragment!==mediaFragment)
                        throw Error('Native media pair did not reexport identical material');
                    const fmtRaw='alpha beta\r\ngamma\r\n',fmtLogical='alpha beta\ngamma\n',
                        fmtStyle='background-color: rgb(255, 255, 0); color: navy;',
                        fmtRoot='font-family: "Courier New", monospace; font-size: medium;',
                        fmtOpening='<div id="editor" class="editor" contenteditable="true" style="font-family: &quot;Courier New&quot;, monospace; font-size: medium;" data-source-file="format.js" data-spectral-standalone="true">',
                        passive=SpectralStandaloneTypedLink.canonicalLink({kind:'link',label:'Inspect highlighted code',target:{kind:'editor-id',id:'fmt-target'}},'fmt-link'),
                        fmtFragment='<div><span id="fmt-target" class="highlight2" style="'+fmtStyle+'">alpha <b>beta</b></span>'+passive.html+'</div><p><i>gamma</i></p>',
                        fmt={name:'format.js',sourceBytes:new TextEncoder().encode(fmtRaw),opening:fmtOpening,fragment:fmtFragment,logicalProjection:fmtLogical,styles:[document.getElementById('inline-style').textContent]};
                    const beforeStyle=editor.innerHTML,beforeStyleBinding=standaloneSourceBinding;
                    let hiddenRefused=false;
                    const hidden=SpectralStandaloneSourceAuthority.buildBoundPairArchive({...fmt,fragment:fmtFragment.replace(fmtStyle,'display: none;')});
                    try{await openStandaloneVerifiedPair(new File([hidden],'hidden.zip'));}catch{hiddenRefused=true;}
                    if(!hiddenRefused||editor.innerHTML!==beforeStyle||standaloneSourceBinding!==beforeStyleBinding)throw Error('Native unsafe inline CSS not refused');
                    if(!await openStandaloneVerifiedPair(new File([SpectralStandaloneSourceAuthority.buildBoundPairArchive(fmt)],'format.zip')))throw Error('Native closed inline and reference open failed');
                    const highlighted=editor.querySelector('#fmt-target'),passiveNode=editor.querySelector('#fmt-link');
                    if(editor.innerHTML!==fmtFragment||editor.getAttribute('style')!==fmtRoot||standaloneExactProjection(editor)!==fmtLogical||
                       !highlighted?.querySelector('b')||highlighted.style.backgroundColor!=='rgb(255, 255, 0)'||passiveNode.hasAttribute('onclick')||
                       standalonePassiveReferenceDetail(editor,passiveNode)?.status!=='verified')throw Error('Native formatting or passive reference identity changed');
                    blob=null;verifiedStandalonePairDownload();
                    const fmtRead=SpectralStandaloneSourceAuthority.readBoundPairArchive(new Uint8Array(await blob.arrayBuffer()));
                    if(fmtRead.fragment!==fmtFragment||fmtRead.opening!==fmtOpening||new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(fmtRead.sourceBytes)!==fmtRaw)
                        throw Error('Native format and reference exact reexport failed');
                }finally{
                    window.confirm=originalConfirm;URL.createObjectURL=originalCreateUrl;HTMLAnchorElement.prototype.click=originalClick;
                }
                output.textContent = 'PASS: standalone companion, note, caret, escaped quote matching, outer-brace navigation, Gemini LaTeX, SVG hyperlinks, and '
                    + before.length + ' SVGs retain their sizes and positions across two saves and reopens';
            } catch (err) { output.textContent = 'FAIL: ' + err.message; }
        };
        const svgFixture = process.env.SPECTRAL_SVG_LAYOUT_FIXTURE
            ? extractEditorInnerHtml(fs.readFileSync(process.env.SPECTRAL_SVG_LAYOUT_FIXTURE, 'utf8')) : '';
        await exercise('standalone', source.replace(/<\/body>(?=\s*<\/html>\s*$)/, () => '<script>(' + runStandalone.toString() + ')('
            + JSON.stringify(companion).replace(/</g, '\\u003c') + ','
            + JSON.stringify(svgFixture).replace(/</g, '\\u003c') + ')</script></body>'));
    } finally {
        // Only remove the unique profile and fixture created above.
        if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('spectral-parity-')) {
            fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
        }
    }
}
run().catch(error => { process.exitCode=reportLauncherError(error,'browser'); });
