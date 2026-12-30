const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vscode = require('vscode');
const net = require('node:net');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { sendCommand } = require('../cmd_client');
const { SpectralWebEditorProvider } = require('../extension');
const { extractEditorInnerHtml } = require('../lib/spectralwebCore');

async function until(predicate, description) {
    for (let i = 0; i < 200; i++) {
        if (await predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Timed out: ' + description);
}

exports.run = async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'spectral-host-'));
    const source = vscode.Uri.file(path.join(dir, 'Fixture.java'));
    const companion = source.fsPath + '.html';
    const refreshSource=vscode.Uri.file(path.join(dir,'LiveRefresh.js'));
    const refreshMessages=[];
    const literalSource=vscode.Uri.file(path.join(dir,'LocalLiteral.js'));
    const literalMessages=[];let literalProvider;
    const scopedLiteralSource=vscode.Uri.file(path.join(dir,'LocalScoped.js'));
    const scopedLiteralMessages=[];let scopedLiteralProvider;
    const nativeProposalSource=vscode.Uri.file(path.join(dir,'RemoteProposal.js'));
    const nativeProposalMessages=[];let nativeProposalProvider;
    const kdSource = vscode.Uri.file(path.join(dir,'kdtree.js'));
    const kdCompanion = kdSource.fsPath + '.html';
    const fidelitySource = vscode.Uri.file(path.join(dir,'Fidelity.java'));
    const fidelityBefore = '\r\nclass Fidelity {  \r\n\r\n\r\n\tint a=1;\t\r\n\tint b=2;\r\n}';
    const fidelityAfter = fidelityBefore.replace('a=1','a=3').replace('b=2','b=4');
    const fidelityProjection = require('../lib/spectralwebCore').cleanInvisibleChars(fidelityAfter);
    const fidelityMarkup = fidelityProjection.replace(/\n/g,'<br/>') + '<button class="note-button" data-message="bm90ZQ==">N</button>';
    const initial = 'class Fixture {}';
    const edited = 'class Changed {}';
    const layer = '  <b>class Changed {}</b><img alt="diagram">'
        + '<span id="svg-layout" style="display:flex;flex-wrap:wrap;gap:12px;width:540px">'
        + '<span style="display:block;flex:1 1 230px;min-width:0"><svg xmlns="http://www.w3.org/2000/svg"'
        + ' width="528" height="354" viewBox="0 0 528 354" style="display:block;width:100%;height:auto">'
        + '<g transform="translate(12 8) scale(.75)"><text x="12" y="25">first</text></g></svg></span>'
        + '<span style="display:block;flex:1 1 230px;min-width:0"><svg xmlns="http://www.w3.org/2000/svg"'
        + ' width="528" height="354" viewBox="0 0 528 354" style="display:block;width:100%;height:auto">'
        + '<text x="12" y="25">second</text></svg></span></span>  ';
    const proto = SpectralWebEditorProvider.prototype;
    const render = proto.getWebviewHtml;
    const originalSave = proto.saveDocumentAndRichLayer;
    const originalRecorder = proto.runAudioRecorder;
    const originalLegacyConsent = proto.confirmLegacyPrototype;
    const previousLegacyGate = process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;
    // Fixture-only explicit consent for the deliberately unsafe compatibility regression.
    proto.confirmLegacyPrototype = async () => 'Start unsafe prototype';
    // Same 16 kHz mono mu-law WAV as Audio.saveVoiceRecording, with 0.25 s of silence.
    const voice = Buffer.concat([
        Buffer.from('52494646c70f000057415645666d74201200000007000100803e0000803e000001000800000064617461a10f0000', 'hex'),
        Buffer.alloc(4001, 0xff)
    ]);
    let recordingFile;
    proto.runAudioRecorder = async function (file) {
        recordingFile = file;
        await fs.writeFile(file, voice);
    };
    let failRemoteSave = false;
    proto.saveDocumentAndRichLayer = async function (doc) {
        if (failRemoteSave) throw Error('Intentional test save failure');
        return originalSave.call(this, doc);
    };
    const listener = net.createServer();
    await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
    const port = listener.address().port;
    await new Promise(resolve => listener.close(resolve));
    let reopenedLayer = layer;
    let reopenedText = edited;
    let renders = 0;
    const receipts = [];
    const subscriptions = [];
    // Add only a test driver. Editing, Ctrl+S, persistence and reload all use
    // the production code and actual VS Code message channel.
    proto.getWebviewHtml = function (webview, doc, html, generation) {
        if(doc.uri.toString()===nativeProposalSource.toString()){
            nativeProposalProvider=this;subscriptions.push(webview.onDidReceiveMessage(message=>nativeProposalMessages.push(message)));
            return render.call(this,webview,doc,html,generation);
        }
        if(doc.uri.toString()===scopedLiteralSource.toString()){
            scopedLiteralProvider=this;subscriptions.push(webview.onDidReceiveMessage(message=>scopedLiteralMessages.push(message)));
            return render.call(this,webview,doc,html,generation);
        }
        if(doc.uri.toString()===literalSource.toString()){
            literalProvider=this;subscriptions.push(webview.onDidReceiveMessage(message=>literalMessages.push(message)));
            return render.call(this,webview,doc,html,generation);
        }
        if(doc.uri.toString()===refreshSource.toString()){
            subscriptions.push(webview.onDidReceiveMessage(message=>refreshMessages.push(message)));
            return render.call(this,webview,doc,html,generation);
        }
        const page = render.call(this, webview, doc, html);
        if(doc.uri.toString()===fidelitySource.toString()){
            subscriptions.push(webview.onDidReceiveMessage(message=>{
                if(message.type==='saveAll')receipts.push(message);
            }));
            const nonce=page.match(/<script nonce="([^"]+)"/)[1];
            const script='Spectral.setEditorHtml('+JSON.stringify(fidelityMarkup)+');'
                +'document.dispatchEvent(new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true}));';
            return page.replace('</body>',()=>'<script nonce="'+nonce+'">'+script+'</script></body>');
        }
        if(doc.uri.toString()===kdSource.toString()){
            subscriptions.push(webview.onDidReceiveMessage(message=>{
                if(message.type==='saveAll')receipts.push(message);
            }));
            const nonce=page.match(/<script nonce="([^"]+)"/)[1];
            return page.replace('</body>',()=>'<script nonce="'+nonce+'">document.dispatchEvent(new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true}));</script></body>');
        }
        if (doc.uri.toString() !== source.toString()) return page;
        const first = ++renders === 1;
        subscriptions.push(webview.onDidReceiveMessage(message => {
            if (message.type === 'saveAll') receipts.push(message);
        }));
        const nonce = page.match(/<script nonce="([^"]+)"/)[1];
        const script = (first ? 'Spectral.setEditorHtml(' + JSON.stringify(layer) + ');' : '')
            + 'document.dispatchEvent(new KeyboardEvent("keydown",{key:"s",ctrlKey:true,bubbles:true}));'
            + 'Spectral.startCmdServer(' + port + ').catch(console.error);' ;
        return page.replace('</body>', () => '<script nonce="' + nonce + '">' + script + '</script></body>');
    };
    try {
        // This isolated test process checks default denial, then explicitly
        // enables the old loopback evaluator for compatibility fixtures only.
        delete process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;
        assert.equal(proto.unsafeLegacyHostEnabled(), false);
        process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY = '1';
        assert.equal(proto.unsafeLegacyHostEnabled(), true);
        await fs.writeFile(source.fsPath, initial);
        const open = () => vscode.commands.executeCommand('vscode.openWith', source, 'spectralweb.richEditor');
        const close = () => vscode.commands.executeCommand('workbench.action.closeActiveEditor');
        await open();
        const nativeCommands = new Set(await vscode.commands.getCommands(true));
        for (const item of require('../package.json').contributes.commands)
            assert.ok(nativeCommands.has(item.command), 'Missing contributed command: ' + item.command);
        console.log('PASS: Workbench and all Spectral commands registered in actual native host.');
        await until(() => receipts.length > 0, 'registered webview sends Ctrl+S');
        assert.match(vscode.window.tabGroups.activeTabGroup.activeTab.input.viewType, /spectralweb\.richEditor$/);
        await until(async () => {
            try { return (await fs.readFile(companion, 'utf8')).includes(layer) && (await fs.readFile(source.fsPath, 'utf8')) === edited; }
            catch (err) { if (err.code !== 'ENOENT') throw err; return false; }
        }, 'source and companion saved to disk');
        const raw = command => sendCommand({ port, command, timeoutMs: 10000 });
        const remote = async command => {
            const reply = await raw(command);
            assert.ok(reply.startsWith('Result: '), reply);
            return reply.slice(8);
        };
        await until(async () => {
            try { return (await remote('getDocumentInfo()')).includes('Fixture.java'); }
            catch { return false; }
        }, 'real TCP command server is ready');
        const tclsh = process.env.TCLSH || (process.platform === 'win32'
            ? 'C:/Program Files/Git/mingw64/bin/tclsh.exe' : 'tclsh');
        try {
            const tclReply = await promisify(execFile)(tclsh, [
                path.resolve(__dirname, '../cmd_client.tcl'), String(port), '-c', 'getDocumentInfo()'
            ], { timeout: 10000, windowsHide: true });
            assert.match(tclReply.stdout, /^Result: .*Fixture\.java/);
        } catch (error) {
            if (error.code !== 'ENOENT') throw error;
            console.log('Tcl client check skipped: set TCLSH to a Tcl interpreter.');
        }
        await fs.writeFile(path.join(dir, 'fragment.html'), '<section id="ai-section">Remote <b>HTML</b></section>');
        await fs.writeFile(path.join(dir, 'content.txt'), '\r\nLiteral <&> \u03bb\r\nsecond line');
        const inserted = JSON.parse(await remote('insertHtml("end", "fragment.html")'));
        assert.ok(inserted.ids.includes('ai-section'));
        await remote('insertTextFromFile("end", "content.txt", [12,34,56])');
        assert.match(await remote('getHtmlElement("ai-section")'), /Remote <b>HTML<\/b>/);
        assert.ok(JSON.parse(await remote('listHtmlElements()')).some(element => element.id === 'ai-section'));
        const beforeFailure = await remote('getHtml()');
        assert.match(await raw('insertHtml("end", "missing.html")'), /^Error:/);
        assert.equal(await remote('getHtml()'), beforeFailure);
        failRemoteSave = true;
        assert.match(await raw('save()'), /^Error: Intentional test save failure/);
        assert.equal(await fs.readFile(source.fsPath, 'utf8'), edited);
        failRemoteSave = false;
        const beforeAudio = await remote('getText()');
        await vscode.commands.executeCommand('spectralweb.insertAudioRecording');
        await until(async () => (await remote('getHtml()')).includes('data:audio/wav;base64,' + voice.toString('base64')),
            'command palette recording arrives in the active webview');
        assert.equal(await remote('getText()'), beforeAudio);
        await assert.rejects(fs.stat(path.dirname(recordingFile)), { code: 'ENOENT' });
        if (process.env.SPECTRAL_SVG_LAYOUT_FIXTURE) {
            const sample = extractEditorInnerHtml(await fs.readFile(process.env.SPECTRAL_SVG_LAYOUT_FIXTURE, 'utf8'));
            assert.ok(sample && sample.includes('<svg'), 'SVG layout fixture contains the rich editor');
            await remote('setEditorHTML(getHtml() + ' + JSON.stringify(sample) + ')');
        }
        const measure = `(() => {
            const editor = document.getElementById('editor');
            const origin = editor.getBoundingClientRect();
            return Array.from(editor.querySelectorAll('svg')).map(svg => {
                const rect = svg.getBoundingClientRect();
                return {
                    id: svg.id, style: svg.getAttribute('style'), width: svg.getAttribute('width'),
                    height: svg.getAttribute('height'), viewBox: svg.getAttribute('viewBox'),
                    transforms: Array.from(svg.querySelectorAll('[transform]')).map(node => node.getAttribute('transform')),
                    parentStyle: svg.parentElement.getAttribute('style'),
                    parentDisplay: getComputedStyle(svg.parentElement.parentElement).display,
                    viewport: [rect.width, rect.height, rect.x - origin.x + editor.scrollLeft,
                        rect.y - origin.y + editor.scrollTop]
                };
            });
        })()`;
        const geometryBefore = JSON.parse(await remote(measure));
        assert.ok(geometryBefore.length >= 2 && geometryBefore.every(svg => svg.viewport[0] > 0 && svg.viewport[1] > 0));
        const saved = JSON.parse(await remote('save()'));
        assert.equal(saved.sourceUri, source.toString());
        assert.equal(saved.companionUri, vscode.Uri.file(companion).toString());
        reopenedLayer = await remote('getHtml()');
        reopenedText = await remote('getText()');
        assert.match(reopenedLayer, /background-color: rgb\(12, 34, 56\)/);
        assert.match(reopenedText, /Literal <&> \u03bb\nsecond line/);
        // A successful TCP save reply guarantees files are already written.
        assert.equal((await fs.readFile(source.fsPath, 'utf8')).replace(/\r\n/g, '\n'), reopenedText);
        assert.ok((await fs.readFile(companion, 'utf8')).includes(reopenedLayer));
        const receiptCount = receipts.length;
        await close();
        await open();
        await until(() => receipts.length > receiptCount, 'reopened webview sends current rich layer');
        assert.equal(renders, 2);
        assert.equal(receipts.at(-1).editorHtml, reopenedLayer);
        assert.equal(receipts.at(-1).plainText, reopenedText);
        await until(async () => {
            try { return (await remote('getDocumentInfo()')).includes('Fixture.java'); }
            catch { return false; }
        }, 'reopened TCP command server is ready');
        await until(async () => (await remote('document.querySelector("#editor audio").duration > 0')) === 'true',
            'VS Code decodes the embedded recording after reopening');
        const geometryAfter = JSON.parse(await remote(measure));
        assert.equal(geometryAfter.length, geometryBefore.length);
        geometryBefore.forEach((before, index) => {
            const after = geometryAfter[index];
            const { viewport: beforeViewport, ...beforeAttributes } = before;
            const { viewport: afterViewport, ...afterAttributes } = after;
            assert.deepEqual(afterAttributes, beforeAttributes, 'SVG dimensions and layout attributes survived disk round trip');
            beforeViewport.forEach((value, axis) => {
                assert.ok(Math.abs(value - afterViewport[axis]) < 1.1,
                    'SVG ' + (before.id || index) + ' viewport changed: ' + beforeViewport + ' → ' + afterViewport);
            });
        });
        console.log('PASS: ' + geometryBefore.length + ' SVGs retain their rendered sizes, positions, transforms, and layout after reopening.');
        await close();
        console.log('PASS: registered custom editor, saved source and companion, reopened matching rich markup.');
        console.log('PASS: real TCP file insertion, inspection, errors, acknowledged save and reopen.');
        // Actual ordinary source tab and native VS Code save command, not a
        // rich-webview save message. Keep the previously saved enrichments.
        const previousCompanion = await fs.readFile(companion);
        const textEditor = await vscode.window.showTextDocument(source, { preview: false });
        const textDocument = textEditor.document;
        const updatedSource = 'class PlainTabEdit {}';
        assert.ok(await textEditor.edit(edit => edit.replace(
            new vscode.Range(textDocument.positionAt(0), textDocument.positionAt(textDocument.getText().length)),
            updatedSource)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        await until(async () => (await fs.readFile(source.fsPath, 'utf8')) === updatedSource,
            'ordinary source tab saved newer source');
        await vscode.commands.executeCommand('workbench.action.files.save');
        assert.deepEqual(await fs.readFile(companion), previousCompanion,
            'ordinary source saves must not replace the enriched companion');
        await close();
        const staleReceiptCount = receipts.length;
        await open();
        await until(() => receipts.length > staleReceiptCount, 'rich view reopens current source');
        assert.equal(receipts.at(-1).plainText, updatedSource);
        assert.equal(receipts.at(-1).editorHtml, updatedSource);
        const recoveryFiles = (await fs.readdir(dir)).filter(name => name.includes('.recovery-'));
        const recoveryBytes = await Promise.all(recoveryFiles.map(name => fs.readFile(path.join(dir, name))));
        assert.ok(recoveryBytes.some(bytes => bytes.equals(previousCompanion)),
            'original rich companion can be recovered exactly after reopening');
        await close();
        console.log('PASS: ordinary source tab save leaves rich companion intact; reopen preserves archived enrichments.');
        // Seed an enriched multi-line source through the live rich editor,
        // then edit one unrelated line through the ordinary VS Code text tab.
        await open();
        await until(async () => {try{return (await remote('getDocumentInfo()')).includes('Fixture.java');}catch{return false;}}, 'rich fixture ready');
        const mergeBefore='head\nmarked\ntail';
        const mergeMarkup='head<br/><b>marked</b><button class="note-button" data-message="bm90ZQ==">N</button><br/>tail';
        await remote('setEditorHTML('+JSON.stringify(mergeMarkup)+')');
        await remote('save()');
        assert.equal((await fs.readFile(source.fsPath,'utf8')).replace(/\r\n/g,'\n'),mergeBefore);
        const beforeMerge=await fs.readFile(companion);
        await close();
        const mergeTextEditor=await vscode.window.showTextDocument(source,{preview:false});
        const mergeDoc=mergeTextEditor.document;
        const mergeAfter='new head\nmarked\ntail';
        assert.ok(await mergeTextEditor.edit(edit=>edit.replace(
            new vscode.Range(mergeDoc.positionAt(0),mergeDoc.positionAt(mergeDoc.getText().length)),mergeAfter)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        await until(async()=> (await fs.readFile(source.fsPath,'utf8')).replace(/\r\n/g,'\n')===mergeAfter,'ordinary change saved');
        assert.deepEqual(await fs.readFile(companion),beforeMerge);
        await close();
        const mergeReceipts=receipts.length;
        await vscode.commands.executeCommand('spectralweb.openRichEditor',source);
        await until(()=>receipts.length>mergeReceipts,'reconciled rich DOM save message');
        assert.equal(receipts.at(-1).plainText,mergeAfter);
        assert.match(receipts.at(-1).editorHtml,/<b>marked<\/b>/);
        assert.match(receipts.at(-1).editorHtml,/bm90ZQ==/);
        assert.equal((await fs.readFile(source.fsPath,'utf8')).replace(/\r\n/g,'\n'),mergeAfter);
        await close();
        console.log('PASS: Open Rich Editor after ordinary edit reconciles unchanged marked code and note; actual webview source projection matches.');
        const kdOriginal=await fs.readFile(path.resolve(__dirname,'../../../kdtree.js'));
        const kdRich=await fs.readFile(path.resolve(__dirname,'../../../kdtree.js.html'));
        await fs.writeFile(kdSource.fsPath,kdOriginal);
        await fs.writeFile(kdCompanion,kdRich);
        const kdText=await vscode.window.showTextDocument(kdSource,{preview:false});
        const kdDoc=kdText.document;
        const kdUpdated=kdDoc.getText().replace('   this.left = null;','   // native regression\r\n   this.left = null;');
        assert.ok(await kdText.edit(edit=>edit.replace(
            new vscode.Range(kdDoc.positionAt(0),kdDoc.positionAt(kdDoc.getText().length)),kdUpdated)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        const kdSaved=await fs.readFile(kdSource.fsPath);
        assert.deepEqual(await fs.readFile(kdCompanion),kdRich);
        await close();
        const kdReceiptCount=receipts.length;
        await vscode.commands.executeCommand('spectralweb.openRichEditor',kdSource);
        await until(()=>receipts.length>kdReceiptCount,'actual kdtree rich webview save');
        const kdReceipt=receipts.at(-1);
        assert.equal(kdReceipt.plainText,require('../lib/spectralwebCore').cleanInvisibleChars(kdSaved.toString('utf8')));
        assert.equal((kdReceipt.editorHtml.match(/class="note-button"/g)||[]).length,24);
        assert.equal((kdReceipt.editorHtml.match(/<svg\b/g)||[]).length,21);
        assert.deepEqual(await fs.readFile(kdSource.fsPath),kdSaved);
        await close();
        console.log('PASS: real kdtree native plain save and Open Rich Editor preserves source, diagrams and notes.');
        // Native changed-line reopen: stable L4 identity survives even
        // when its syntax decoration is unresolved; review file is written.
        const kdtreeAfterInsert=await fs.readFile(kdCompanion);
        const kdChangeText=await vscode.window.showTextDocument(kdSource,{preview:false});
        const kdChangeDoc=kdChangeText.document;
        const kdChanged=kdChangeDoc.getText().replace('this.left = null;','this.left = undefined;');
        assert.ok(await kdChangeText.edit(edit=>edit.replace(
            new vscode.Range(kdChangeDoc.positionAt(0),kdChangeDoc.positionAt(kdChangeDoc.getText().length)),kdChanged)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        const kdChangedBytes=await fs.readFile(kdSource.fsPath);
        assert.deepEqual(await fs.readFile(kdCompanion),kdtreeAfterInsert);
        await close();
        const kdPreviousReviews=(await fs.readdir(dir)).filter(name=>name.includes('.spectral-review-'));
        const kdChangeReceipts=receipts.length;
        await vscode.commands.executeCommand('spectralweb.openRichEditor',kdSource);
        await until(()=>receipts.length>kdChangeReceipts,'changed kdtree rich view');
        const changedReceipt=receipts.at(-1);
        assert.equal(changedReceipt.plainText,require('../lib/spectralwebCore').cleanInvisibleChars(kdChangedBytes.toString('utf8')));
        assert.match(changedReceipt.editorHtml,/<span[^>]*id="L4"[^>]*>/);
        const newReviews=(await fs.readdir(dir)).filter(name=>name.includes('.spectral-review-')&&!kdPreviousReviews.includes(name));
        assert.equal(newReviews.length,1);
        assert.match(await fs.readFile(path.join(dir,newReviews[0]),'utf8'),/L4/);
        assert.deepEqual(await fs.readFile(kdSource.fsPath),kdChangedBytes);
        await close();
        console.log('PASS: native kdtree changed-line identity and reconciliation review artifact.');
        await fs.writeFile(fidelitySource.fsPath,fidelityBefore);
        const fidelityReceiptCount=receipts.length;
        await vscode.commands.executeCommand('spectralweb.openRichEditor',fidelitySource);
        await until(()=>receipts.length>fidelityReceiptCount,'actual rich source editing save message');
        assert.equal(receipts.at(-1).plainText,fidelityProjection);
        await until(async()=> {
            try { return (await fs.readFile(fidelitySource.fsPath)).equals(Buffer.from(fidelityAfter)) &&
                (await fs.readFile(fidelitySource.fsPath+'.html','utf8')).includes('bm90ZQ=='); }
            catch(error) { if(error.code==='ENOENT')return false;throw error; }
        }, 'exact CRLF, tabs and blank lines preserved after rich source edits and companion saved');
        await close();
        console.log('PASS: actual rich source edits preserve unrelated CRLF/whitespace and note.');
        // Keep an actual rich custom editor open in one group while
        // changing the native plain source editor in the next group.
        const refreshBefore='first();\nrepeat();\nrepeat();\nlet n=1;\nlast();',refreshAfter=refreshBefore.replace('1','2');
        const refreshHtml='first();<br/><span id="repeat-first" class="spectral-line">repeat();<button class="note-button" data-message="bm90ZQ==">N</button></span><br/>repeat();<br/>let n=1;<br/>last();';
        await fs.writeFile(refreshSource.fsPath,refreshBefore);
        const refreshLayer=Buffer.from(require('../extension').buildSpectralHtmlDocument({sourceFileName:'LiveRefresh.js',sourceUri:refreshSource.toString(),plainText:refreshBefore,editorHtml:refreshHtml}));
        await fs.writeFile(refreshSource.fsPath+'.html',refreshLayer);
        await vscode.commands.executeCommand('spectralweb.openRichEditor',refreshSource);
        await until(()=>refreshMessages.some(m=>m.type==='richViewReady'),'actual live refresh readiness handshake');
        const nativePlain=await vscode.window.showTextDocument(refreshSource,{preview:false,viewColumn:vscode.ViewColumn.Beside});
        assert.ok(await nativePlain.edit(e=>e.replace(new vscode.Range(nativePlain.document.positionAt(0),nativePlain.document.positionAt(nativePlain.document.getText().length)),refreshAfter)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        await until(()=>refreshMessages.some(m=>m.type==='richRefreshApplyResult'&&m.ok),'actual open rich editor live refresh reply');
        const refreshReply=refreshMessages.find(m=>m.type==='richRefreshApplyResult'&&m.ok);
        assert.equal(refreshReply.snapshot.plainText,refreshAfter);
        assert.match(refreshReply.snapshot.editorHtml,/bm90ZQ==/);
        assert.deepEqual(await fs.readFile(refreshSource.fsPath+'.html'),refreshLayer);
        assert.equal((await fs.readFile(refreshSource.fsPath,'utf8')).replace(/\r\n/g,'\n'),refreshAfter);
        // The native edit event proves append identity, even though textual
        // matching alone sees a new duplicate of the previously annotated line.
        const append='\nrepeat();\nnew();',afterAppend=refreshAfter+append;
        assert.ok(await nativePlain.edit(e=>e.insert(nativePlain.document.positionAt(nativePlain.document.getText().length),append)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        await until(()=>refreshMessages.filter(m=>m.type==='richRefreshApplyResult'&&m.ok).length===2,'native duplicate-line append proof and rich refresh');
        const appendReply=refreshMessages.filter(m=>m.type==='richRefreshApplyResult'&&m.ok).at(-1);
        assert.ok(refreshMessages.some(m=>m.type==='richRefreshProbeResult'&&m.ok));
        assert.equal(appendReply.snapshot.plainText,afterAppend);
        assert.match(appendReply.snapshot.editorHtml,/id="repeat-first"/);
        assert.match(appendReply.snapshot.editorHtml,/bm90ZQ==/);
        const insideAt=afterAppend.indexOf('repeat();'),interiorInserted='repeat();\n';
        const afterInterior=afterAppend.slice(0,insideAt)+interiorInserted+afterAppend.slice(insideAt);
        const probeCount=refreshMessages.filter(m=>m.type==='richRefreshProbeResult'&&m.ok).length;
        await until(async()=> (await fs.readFile(refreshSource.fsPath,'utf8')).replace(/\r\n/g,'\n')===afterAppend,'append source saved');
        assert.ok(await nativePlain.edit(e=>e.insert(nativePlain.document.positionAt(nativePlain.document.getText().indexOf('repeat();')),interiorInserted)));
        await vscode.commands.executeCommand('workbench.action.files.save');
        await until(()=>refreshMessages.filter(m=>m.type==='richRefreshApplyResult'&&m.ok).length===3,'native interior duplicate-line origin proof');
        const interiorReply=refreshMessages.filter(m=>m.type==='richRefreshApplyResult'&&m.ok).at(-1);
        assert.equal(interiorReply.snapshot.plainText,afterInterior);
        assert.ok(refreshMessages.filter(m=>m.type==='richRefreshProbeResult'&&m.ok).length>probeCount);
        assert.match(interiorReply.snapshot.editorHtml,/first\(\);<br[^>]*>repeat\(\);<br[^>]*><span[^>]*id="repeat-first"/);
        assert.match(interiorReply.snapshot.editorHtml,/bm90ZQ==/);
        assert.equal((await fs.readFile(refreshSource.fsPath,'utf8')).replace(/\r\n/g,'\n'),afterInterior);
        assert.deepEqual(await fs.readFile(refreshSource.fsPath+'.html'),refreshLayer);
        // Now explicitly invoke the native local command while the clean rich
        // preview is already current. No further swap or file write is needed.
        const swaps=refreshMessages.filter(m=>m.type==='richRefreshApplyResult'&&m.ok).length;
        await vscode.commands.executeCommand('spectralweb.refreshRichView');
        assert.equal(refreshMessages.filter(m=>m.type==='richRefreshApplyResult'&&m.ok).length,swaps);
        assert.deepEqual(await fs.readFile(refreshSource.fsPath+'.html'),refreshLayer);
        await close();
        await vscode.commands.executeCommand('workbench.action.focusPreviousGroup');
        await close();
        console.log('PASS: actual native plain save refreshes open rich editor, keeps note and leaves canonical HTML unchanged; manual command is non-destructive.');
        await require('./merge-review-native-host')();
        await require('./diff-review-native-host')();
        await require('./fidelity-review-native-host')();
        await require('./fidelity-merge-native-host')();
        await require('./fidelity-merge-choice-native-host')();
        await require('./paired-review-native-host')();
        await require('./historical-diff-native-host')();
        await require('./historical-merge-native-host')();
        await require('./working-diff-native-host')();
        await require('./source-proposal-native-host')();
        await require('./literal-source-plan-native-host')();
        // Actual native document + rich webview CAS, fixture-only picker and
        // modal answers. No fake native buffer or renderer; no save.
        const localBefore='ab',localNote=require('../lib/sipNativeNote').nativeNoteMarkup('local-prior','Retain me'),
            localHtml=require('../extension').buildSpectralHtmlDocument({sourceFileName:'LocalLiteral.js',sourceUri:literalSource.toString(),plainText:localBefore,editorHtml:'a'+localNote+'b'}),
            localItems=path.join(dir,'LocalLiteral.items.json');
        await fs.writeFile(literalSource.fsPath,localBefore);await fs.writeFile(literalSource.fsPath+'.html',localHtml);
        await fs.writeFile(localItems,JSON.stringify(['before-rich','after-rich'].map((affinity,i)=>({target:{kind:'index',index:'1.1',space:'source',affinity},payload:{kind:'source',text:i?'Y':'X',eol:'verbatim'}}))));
        let localResult,localWarning;
        try{
            await vscode.commands.executeCommand('spectralweb.openRichEditor',literalSource);
            await until(()=>literalProvider?.stateByDocument.get(literalSource.toString())?.refreshReady,'actual local literal opening acknowledgement');
            const localApi={workspace:vscode.workspace,Position:vscode.Position,EndOfLine:vscode.EndOfLine,ViewColumn:vscode.ViewColumn,
                window:{showOpenDialog:async()=>[vscode.Uri.file(localItems)],showTextDocument:(...args)=>vscode.window.showTextDocument(...args),
                    showWarningMessage:async(message,options,button)=>{if(options?.modal){assert.match(options.detail,/before-rich/);assert.match(options.detail,/after-rich/);return button;}localWarning=message;},showInformationMessage:()=>{}}};
            localResult=await require('../lib/vscodeLiteralSourceAdoption').runLocalLiteralAdoption(localApi,literalProvider,u=>vscode.Uri.file(u.fsPath+'.html'));
            assert.equal(localResult?.status,'verified-unsaved-editors',localWarning);
            const native=literalProvider.sipControls.get(literalSource.toString()).document;
            assert.equal(native.getText(),'aXYb');assert.equal(native.isDirty,true);
            assert.ok(literalMessages.some(m=>m.type==='richRefreshProbeResult'&&m.ok));
            const accept=literalMessages.find(m=>m.type==='richRefreshApplyResult'&&m.ok);assert.equal(accept.snapshot.plainText,'aXYb');
            assert.equal(accept.snapshot.editorHtml,'aX'+localNote+'Yb');
            assert.equal(await fs.readFile(literalSource.fsPath,'utf8'),localBefore);assert.equal(await fs.readFile(literalSource.fsPath+'.html','utf8'),localHtml);
            await vscode.window.showTextDocument(native,{preview:false});await vscode.commands.executeCommand('undo');
            await until(()=>native.getText()===localBefore,'actual native literal undo');
            assert.equal(await fs.readFile(literalSource.fsPath,'utf8'),localBefore);assert.equal(await fs.readFile(literalSource.fsPath+'.html','utf8'),localHtml);
            await close();await vscode.commands.executeCommand('workbench.action.focusPreviousGroup');await close();
            console.log('PASS: actual local literal source insertion through native undoable TextEditor and real rich webview, kept originals.');
        }finally{if(localResult?.recoveryDirectory)await fs.rm(localResult.recoveryDirectory,{recursive:true,force:true,maxRetries:5});}
        // A normal saved native companion may retain a legacy normalized
        // renderer, notably the shipped annotated kdtree. Exercise the actual
        // explicit compatibility picker, real native undo and live webview.
        const scopedOriginal=await fs.readFile(path.resolve(__dirname,'../../../kdtree.js')),
            scopedMarkup=extractEditorInnerHtml(await fs.readFile(path.resolve(__dirname,'../../../kdtree.js.html'),'utf8')),
            scopedText=scopedOriginal.toString('utf8'),scopedHtml=require('../extension').buildSpectralHtmlDocument({sourceFileName:'LocalScoped.js',sourceUri:scopedLiteralSource.toString(),plainText:scopedText,editorHtml:scopedMarkup}),
            scopedItems=path.join(dir,'LocalScoped.items.json');
        await fs.writeFile(scopedLiteralSource.fsPath,scopedOriginal);await fs.writeFile(scopedLiteralSource.fsPath+'.html',scopedHtml);
        await fs.writeFile(scopedItems,JSON.stringify(['4.3','5.3'].map((index,i)=>({target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text:i?'/*B*/ ':'/*A*/ ',eol:'verbatim'}}))));
        let scopedResult,scopedWarning,scopePicked=false;
        try{
            await vscode.commands.executeCommand('spectralweb.openRichEditor',scopedLiteralSource);
            await until(()=>scopedLiteralProvider?.stateByDocument.get(scopedLiteralSource.toString())?.refreshReady,'actual scoped literal opening acknowledgement');
            const scopedApi={workspace:vscode.workspace,Position:vscode.Position,EndOfLine:vscode.EndOfLine,ViewColumn:vscode.ViewColumn,
                window:{showOpenDialog:async()=>[vscode.Uri.file(scopedItems)],showQuickPick:async offers=>{assert.match(offers[0].label,/legacy/);scopePicked=true;return offers[0];},
                    showTextDocument:(...args)=>vscode.window.showTextDocument(...args),showWarningMessage:async(message,options,button)=>{if(options?.modal){assert.match(options.detail,/unique-normalized-origin/);assert.match(options.detail,/L4.*L5/);return button;}scopedWarning=message;},showInformationMessage:()=>{}}};
            scopedResult=await require('../lib/vscodeLiteralSourceAdoption').runLocalLiteralAdoption(scopedApi,scopedLiteralProvider,u=>vscode.Uri.file(u.fsPath+'.html'));
            assert.equal(scopedResult?.status,'verified-unsaved-editors',scopedWarning);assert.equal(scopePicked,true);
            const doc=scopedLiteralProvider.sipControls.get(scopedLiteralSource.toString()).document;
            const lines=scopedText.split('\r\n');lines[3]=lines[3].slice(0,3)+'/*A*/ '+lines[3].slice(3);lines[4]=lines[4].slice(0,3)+'/*B*/ '+lines[4].slice(3);
            assert.equal(doc.getText(),lines.join('\r\n'));assert.equal(doc.isDirty,true);
            assert.ok(scopedLiteralMessages.some(m=>m.type==='richRefreshProbeResult'&&m.ok));
            const receipt=scopedLiteralMessages.find(m=>m.type==='richRefreshApplyResult'&&m.ok);assert.equal((receipt.snapshot.editorHtml.match(/class="note-button"/g)||[]).length,24);assert.equal((receipt.snapshot.editorHtml.match(/<svg\b/g)||[]).length,21);
            assert.deepEqual(await fs.readFile(scopedLiteralSource.fsPath),scopedOriginal);assert.equal(await fs.readFile(scopedLiteralSource.fsPath+'.html','utf8'),scopedHtml);
            await vscode.window.showTextDocument(doc,{preview:false});await vscode.commands.executeCommand('undo');await until(()=>doc.getText()===scopedText,'actual scoped literal native undo');
            assert.deepEqual(await fs.readFile(scopedLiteralSource.fsPath),scopedOriginal);assert.equal(await fs.readFile(scopedLiteralSource.fsPath+'.html','utf8'),scopedHtml);
            await close();await vscode.commands.executeCommand('workbench.action.focusPreviousGroup');await close();
            console.log('PASS: actual native unique legacy kdtree source adoption preserves 24 notes and 21 SVGs, originals and explicit undo.');
        }finally{if(scopedResult?.recoveryDirectory)await fs.rm(scopedResult.recoveryDirectory,{recursive:true,force:true,maxRetries:5});}
        await require('./sip-source-proposal-native-host')({source:nativeProposalSource,providerFor:()=>nativeProposalProvider,messages:nativeProposalMessages,until,close});


        await require('./literal-source-export-native-host')();
        await require('./literal-impact-audit-native-host')();
        await require('./single-note-native-host')();
        await require('./single-note-native-host')(true);

    } finally {
        proto.getWebviewHtml = render;
        proto.runAudioRecorder = originalRecorder;
        proto.confirmLegacyPrototype = originalLegacyConsent;
        if (previousLegacyGate === undefined) delete process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY;
        else process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY = previousLegacyGate;
        proto.saveDocumentAndRichLayer = originalSave;
        subscriptions.forEach(sub => sub.dispose());
        if (path.dirname(dir) === path.resolve(os.tmpdir()) && path.basename(dir).startsWith('spectral-host-')) {
            await fs.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 });
        }
    }
    console.log(require('./optionalPrerequisites.cjs').HOST_COMPLETE);
};
