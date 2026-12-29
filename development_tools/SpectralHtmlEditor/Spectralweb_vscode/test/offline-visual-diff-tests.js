'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {parseArgs,generateOfflineVisualDiff}=require('../spectral-visual-diff-page.cjs');
const {buildVisualDiff}=require('../lib/vscodeVisualDiff'),{readLocalReviewSnapshot}=require('../lib/vscodeReviewInputs');
const {renderVisualDiffHtml}=require('../lib/visualDiffPage');
const {unpack,runPage}=require('./semantic-review-page-tests');
const sha=b=>createHash('sha256').update(b).digest('hex');
const cli=path.join(__dirname,'../spectral-visual-diff-page.cjs');
const attack='</script><img src="https://example.invalid/x" onerror="globalThis.PWNED=1"><script>globalThis.PWNED=1</script>';
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,body)=>'<html><body><div id="editor">'+body+'</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s}).replace(/</g,'\\u003c')+'</script></body></html>';
function fixture(fn){
    const dir=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'spectral-offline-diff-')));
    try{
        const o={leftSource:path.join(dir,'left saved.js'),rightSource:path.join(dir,'right saved.js'),left:path.join(dir,'left saved.js.html'),right:path.join(dir,'right saved.js.html'),output:path.join(dir,'visual report.html')};
        fs.writeFileSync(o.leftSource,'x=1;');fs.writeFileSync(o.rightSource,'x=2;');
        fs.writeFileSync(o.left,html('x=1;','x=1;'+note('review-note','old note')));
        fs.writeFileSync(o.right,html('x=2;','x=2;'+note('review-note',attack)));
        const inputs=[o.leftSource,o.left,o.rightSource,o.right],before=inputs.map(x=>fs.readFileSync(x));
        const args=(output=o.output)=>[o.left,o.right,'--left-source',o.leftSource,'--right-source',o.rightSource,'--output',output];
        const run=(a=args())=>spawnSync(process.execPath,[cli,...a],{encoding:'utf8',timeout:30000,maxBuffer:2*1024*1024});
        return fn({dir,o,inputs,before,args,run,unchanged:()=>assert.deepEqual(inputs.map(x=>fs.readFileSync(x)),before)});
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=test=>{
    test('offline visual diff CLI creates exclusive HTML, exact receipt and native comparison identity',()=>fixture(f=>{
        const r=f.run();assert.equal(r.status,0,r.stderr);assert.equal(r.stderr,'');
        const receipt=JSON.parse(r.stdout),bytes=fs.readFileSync(f.o.output),report=unpack(bytes.toString('utf8')).data;
        const native=buildVisualDiff({snapshots:f.inputs.map((name,i)=>readLocalReviewSnapshot(name,i%2?'html':'source'))});
        assert.equal(receipt.sha256,sha(bytes));assert.equal(receipt.bytes,bytes.length);assert.equal(receipt.classificationVerified,true);
        assert.equal(report.inputId,native.inputId);assert.equal(receipt.inputId,native.inputId);assert.deepEqual(report.source,native.source);assert.deepEqual(report.rich,native.rich);
        assert.equal(report.session,null);assert.equal(report.offline,true);assert.equal(report.branches.left.sourceName,'left saved.js');assert.equal(report.branches.right.companionName,'right saved.js.html');
        assert.ok(!JSON.stringify(report).includes(f.dir));assert.equal(report.rawContext.evidenceSha256,native.rawContext.evidenceSha256);
        if(process.platform!=='win32')assert.equal(fs.statSync(f.o.output).mode&0o077,0);f.unchanged();
    }));
    test('offline authored view has closed CSP, literal hostile notes, bounded filters and no host action',()=>fixture(f=>{
        generateOfflineVisualDiff(f.o);const page=fs.readFileSync(f.o.output,'utf8'),{data,raw,js}=unpack(page),u=runPage(page);
        assert.equal((page.match(/<script\b/g)||[]).length,2);assert.ok(!raw.includes('<'));assert.ok(!raw.includes('&'));
        const csp=page.match(/Content-Security-Policy" content="([^"]+)"/)[1],css=page.match(/<style>([\s\S]*?)<\/style>/)[1];
        for(const asset of [js,css])assert.ok(csp.includes('sha256-'+createHash('sha256').update(asset).digest('base64')));
        assert.match(csp,/default-src 'none'/);assert.match(csp,/connect-src 'none'/);assert.match(page,/Offline saved-file snapshot/);
        assert.equal(u.ctx.PWNED,undefined);assert.ok(u.all().some(n=>n.tagName==='pre'&&n.textContent===attack));assert.equal(u.messages.length,0);assert.equal(u.find('button','Recheck original files'),undefined);assert.equal(u.find('button','Save complete annotation audit'),undefined);
        assert.ok(!u.all().some(n=>n.tagName==='a'));assert.ok(!data.richPaging&&!data.contextPaging);
        const search=u.all().find(n=>n.type==='search');assert.ok(search);search.value='unlikely search';search.events.input();f.unchanged();
    }));
    test('offline report never overwrites input, prior report, hardlink or symlink',()=>fixture(f=>{
        generateOfflineVisualDiff(f.o);const prior=fs.readFileSync(f.o.output);
        for(const target of [f.o.output,f.o.left,f.o.right]){const r=f.run(f.args(target));assert.equal(r.status,2);assert.match(r.stderr,/already exists/);assert.equal(r.stdout,'');}
        if(process.platform!=='win32'){const h=path.join(f.dir,'hard.html'),s=path.join(f.dir,'symlink.html');fs.linkSync(f.o.left,h);fs.symlinkSync(f.o.left,s);
            for(const output of [h,s])assert.throws(()=>generateOfflineVisualDiff({...f.o,output}),/already exists/);}
        assert.deepEqual(fs.readFileSync(f.o.output),prior);f.unchanged();
    }));
    test('offline report refuses invalid paths, cross-role alias, unsafe names and malformed args',()=>fixture(f=>{
        for(const a of [[f.o.left,f.o.right],f.args().concat('--output',f.o.output),f.args().concat('--json'),f.args().concat(f.o.left)]){const r=f.run(a);assert.equal(r.status,2);assert.equal(r.stdout,'');}
        assert.deepEqual(parseArgs(['--help']),{help:true});
        for(const output of [path.join(f.dir,'wrong.json'),path.join(f.dir,'CON.html'),'//server/share/report.html',path.join(f.dir,'missing','report.html')])assert.throws(()=>generateOfflineVisualDiff({...f.o,output}));
        for(const leftSource of [f.dir,'//server/share/x.js'])assert.throws(()=>generateOfflineVisualDiff({...f.o,leftSource}));
        assert.throws(()=>generateOfflineVisualDiff({...f.o,left:f.o.leftSource}),/cross-role aliases/);
        if(process.platform!=='win32'){const h=path.join(f.dir,'input-alias.html'),link=path.join(f.dir,'dir-alias');fs.symlinkSync(f.o.left,h);fs.symlinkSync(f.dir,link);
            assert.throws(()=>generateOfflineVisualDiff({...f.o,left:h}),/not a regular file/);assert.throws(()=>generateOfflineVisualDiff({...f.o,output:path.join(link,'other.html')}),/parent directory/);}
        assert.ok(!fs.existsSync(f.o.output));f.unchanged();
    }));
    test('offline report refuses invalid UTF8 and oversize; stale metadata labelled provisional',()=>fixture(f=>{
        const bad=path.join(f.dir,'bad.js'),big=path.join(f.dir,'big.js');fs.writeFileSync(bad,Buffer.from([255,254]));fs.writeFileSync(big,'');fs.truncateSync(big,2*1024*1024+1);
        assert.throws(()=>generateOfflineVisualDiff({...f.o,leftSource:bad}));assert.throws(()=>generateOfflineVisualDiff({...f.o,leftSource:big}),/budget/);assert.ok(!fs.existsSync(f.o.output));
        fs.writeFileSync(f.o.leftSource,'x=4;');const receipt=generateOfflineVisualDiff(f.o);assert.equal(receipt.classificationVerified,false);
        const page=fs.readFileSync(f.o.output,'utf8'),d=unpack(page).data,u=runPage(page);assert.equal(d.branches.left.sourcePreview,'x=4;');assert.equal(d.diagnostics.left.metadataMatchesFile,false);assert.ok(u.all().some(n=>String(n.textContent).includes('declared metadata disagrees')));
    }));
    test('offline review preserves BOM, CRLF, spaces and literal unusual labels',()=>fixture(f=>{
        const raw='\uFEFF  x=1;  \r\nlast;  \r\n\r\n',left=process.platform==='win32'?f.o.leftSource:path.join(f.dir,'left\n<label>.js'),h=left+'.html';
        fs.writeFileSync(left,raw);fs.writeFileSync(h,html(raw,'x=1;<br>last;'));const receipt=generateOfflineVisualDiff({...f.o,leftSource:left,left:h});
        const page=fs.readFileSync(f.o.output,'utf8'),d=unpack(page).data;assert.equal(receipt.classificationVerified,true);assert.equal(d.branches.left.sourcePreview,raw);assert.equal(d.branches.left.sourceSha256,sha(Buffer.from(raw)));assert.equal(d.branches.left.sourceName,path.basename(left));assert.ok(!page.includes('<label>'));assert.deepEqual(fs.readFileSync(left),Buffer.from(raw));
    }));
    test('offline renderer refuses live session or paging authority',()=>fixture(f=>{
        const report=buildVisualDiff({snapshots:f.inputs.map((name,i)=>readLocalReviewSnapshot(name,i%2?'html':'source'))});
        assert.throws(()=>renderVisualDiffHtml({...report,offline:true,session:'not-offline'}),/cannot carry a host session/);assert.throws(()=>renderVisualDiffHtml({...report,offline:true,richPaging:{total:5}}),/paging authority/);f.unchanged();
    }));
    test('late input mutation or competing output creation refuses a successful receipt',()=>fixture(f=>{
        const io=Object.create(fs);io.writeFileSync=(fd,bytes)=>{fs.writeFileSync(fd,bytes);fs.writeFileSync(f.o.rightSource,'late edit;');};
        assert.throws(()=>generateOfflineVisualDiff(f.o,io),/Report was not verified.*input changed/);assert.equal(fs.readFileSync(f.o.rightSource,'utf8'),'late edit;');
        assert.ok(fs.existsSync(f.o.output));const prior=fs.readFileSync(f.o.output);
        const other=path.join(f.dir,'raced.html'),io2=Object.create(fs);io2.openSync=(name,flags,mode)=>{if(name===other)fs.writeFileSync(other,'foreign');return fs.openSync(name,flags,mode);};
        assert.throws(()=>generateOfflineVisualDiff({...f.o,output:other},io2),/already exists/);assert.equal(fs.readFileSync(other,'utf8'),'foreign');assert.deepEqual(fs.readFileSync(f.o.output),prior);
    }));
};
