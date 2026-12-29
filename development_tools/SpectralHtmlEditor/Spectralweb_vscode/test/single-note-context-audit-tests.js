'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {buildSingleNoteContextAudit,noteContextAuditView,FORMAT}=require('../lib/singleNoteContextAudit');
const {renderSingleNoteContextHtml}=require('../lib/singleNoteContextPage');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('../lib/vscodeReviewInputs');
const {declareNoteContext}=require('../lib/noteContextEvidence'),{declareNoteAnchorContext}=require('../lib/noteAnchorContext'),{nativeNoteMarkup}=require('../lib/sipNativeNote');
const {runPage,unpack}=require('./semantic-review-page-tests');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const wrap=(s,f,metadata=true)=>'<html><body><div id="editor" data-source-file="fixture.js">\n'+f+'\n</div>'+(metadata?'<script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script>':'')+'</body></html>';
const input=(s,html)=>({source:s,html,sourceSha256:sha(s),htmlSha256:sha(html)});
const captured=(id,t,source,original=t)=>nativeNoteMarkup(id,t,declareNoteContext(sha(source),id,original));
const fixture=(s='code;')=>wrap(s,s.replace(/\n/g,'<br>')+captured('old','literal <script> 🦉','earlier')+captured('edited','new',s,'old')+
    nativeNoteMarkup('legacy','manual')+'<svg id="diagram" width="10"><text>diagram</text></svg>');
module.exports=test=>{
    test('single-file note audit binds exact two originals and every note ordinal, no invented comparison or human decisions',()=>{
        const s='code;',a=buildSingleNoteContextAudit(input(s,fixture(s)));
        assert.equal(a.format,FORMAT);assert.equal(a.binding.recordCount,3);assert.equal(a.diagnostics.annotationRecords,4);
        assert.equal(a.summary.noDeclaration,1);assert.equal(a.summary.sourceDrift,1);assert.equal(a.summary.identityPayloadDrift,1);
        assert.equal(a.binding.inspectionId,sha(JSON.stringify([FORMAT,a.inputFingerprints])));
        const {evidenceSha256,...binding}=a.binding,records=a.allRecords.map(x=>x.evidence);
        assert.equal(evidenceSha256,sha(JSON.stringify({binding,metadata:a.metadata,diagnostics:a.diagnostics,summary:a.summary,records})));
        assert.ok(a.allRecords.every(x=>x.recordId===sha(JSON.stringify([FORMAT,evidenceSha256,x.evidence.ordinal,x.evidence]))));
        assert.equal(a.reviewTemplate,undefined);assert.equal(a.allRecords.find(x=>x.evidence.id==='legacy').evidence.noteContext,null);
        const changed=buildSingleNoteContextAudit(input(s,fixture(s)+' '));assert.notEqual(changed.binding.evidenceSha256,a.binding.evidenceSha256);
    });
    test('single-file current audit refuses invalid or stale source projection, duplicate ID, wrong file hashes and malformed markup',()=>{
        const s='code;',h=fixture(s);
        for(const x of [input('wrong',h),input(s,h.replace('code;','other;')),input(s,h.replace('"id-never"','x').replace('id="edited"','id="old"')),
            input(s,h.replace('</button>','</div>')),{...input(s,h),sourceSha256:sha('different')},input(s,wrap('different',s))])
            assert.throws(()=>buildSingleNoteContextAudit(x));
        const none=buildSingleNoteContextAudit(input(s,wrap(s,s,false)));
        assert.equal(none.binding.recordCount,0);assert.equal(none.metadata.declaredSourceMatches,null);assert.equal(none.summary.notes,0);
    });
    test('single-file audit refuses a partial or forged view and excessive complete note count',()=>{
        const s='x;',a=buildSingleNoteContextAudit(input(s,fixture(s)));
        assert.throws(()=>noteContextAuditView({...a,allRecords:a.allRecords.slice(1)}));
        const altered=JSON.parse(JSON.stringify(a));altered.allRecords[0].evidence.notePreview='forged';
        assert.throws(()=>renderSingleNoteContextHtml(altered),/evidence/);
        const count=10001,markup=s+Array.from({length:count},(_,i)=>nativeNoteMarkup('n'+i,'n')).join('');
        assert.throws(()=>buildSingleNoteContextAudit(input(s,wrap(s,markup))),/record limit/);
    });
    test('bounded single-file standalone page omits no counts and rare payload flags remain visible; hostile content inert',()=>{
        const s='code;',g=declareNoteContext(sha(s),'edited','old'),a=declareNoteAnchorContext(g,s,s.length);
        const many=Array.from({length:205},(_,i)=>captured('n'+i,'why '+i,'earlier')).join('');
        const notes=many+nativeNoteMarkup('edited','literal </script><img onerror="globalThis.PWNED=1"> 🦉',g,a)+nativeNoteMarkup('legacy','manual');
        const audit=buildSingleNoteContextAudit(input(s,wrap(s,s+notes))),view=noteContextAuditView(audit);
        assert.equal(audit.allRecords.length,207);assert.equal(view.queue.summary.notes,207);assert.equal(view.queue.summary.needsInspection,206);
        assert.equal(view.queue.rows.length,120);assert.equal(view.queue.omitted,86);assert.ok(view.queue.rows.some(x=>x.id==='edited'));
        const page=renderSingleNoteContextHtml(audit),{raw,data,js}=unpack(page),u=runPage(page);
        assert.equal(data.allRecords,undefined);assert.ok(!raw.includes('<'));assert.equal(u.ctx.PWNED,undefined);
        assert.ok(page.includes("script-src 'sha256-"+createHash('sha256').update(js).digest('base64')+"'"));
        const ctl=u.all().find(x=>x['aria-label']==='Filter Current captured note context');ctl.value='payload';ctl.change();
        assert.ok(u.all().some(x=>x.tagName==='p'&&x.textContent.startsWith('1 of 1 displayed match filter')));
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent.includes('literal </script>')));
        assert.equal(u.all().filter(x=>x.tagName==='img').length,0);
    });
    test('actual local two-file CLI emits complete JSON or bounded HTML, keeps originals exact and rejects unsafe or malformed files',()=>{
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-single-note-'));
        try{
            const s=path.join(dir,'source file.js'),h=path.join(dir,'companion file.html'),text='code;',html=fixture(text),cli=path.join(__dirname,'../spectral-note-context-audit.cjs');
            fs.writeFileSync(s,text);fs.writeFileSync(h,html);
            const run=(args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:8*1024*1024});
            const json=run([h,'--source',s]);assert.equal(json.status,0,json.stderr);
            const doc=JSON.parse(json.stdout);assert.equal(doc.binding.recordCount,3);assert.equal(doc.binding.sourceSha256,sha(text));
            const visual=run([h,'--source',s,'--html']);assert.equal(visual.status,0,visual.stderr);assert.equal(unpack(visual.stdout).data.binding.evidenceSha256,doc.binding.evidenceSha256);
            assert.equal(fs.readFileSync(s,'utf8'),text);assert.equal(fs.readFileSync(h,'utf8'),html);
            assert.deepEqual(fs.readdirSync(dir).sort(),['companion file.html','source file.js']);
            for(const args of [[h],[h,'--source',s,'--destination','other'],[h,'--source',h],[h,'--source',s,'--html','--html']])assert.equal(run(args).status,2);
            if(process.platform!=='win32'){const link=path.join(dir,'link.js');fs.symlinkSync(s,link);assert.equal(run([h,'--source',link]).status,2);}
            fs.writeFileSync(s,Buffer.from([0xc0,0xff]));const bad=run([h,'--source',s]);assert.equal(bad.status,2);assert.equal(bad.stdout,'');
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
    test('shared actual snapshot reader detects local revision change and refuses UNC and symlink paths',()=>{
        const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-note-snapshot-'));
        try{
            const f=path.join(dir,'source.js');fs.writeFileSync(f,'\uFEFFx;');const snap=readLocalReviewSnapshot(f,'source');
            assert.equal(snap.text,'\uFEFFx;');assert.equal(snap.sha256,sha('\uFEFFx;'));verifyLocalSnapshots([snap]);
            fs.writeFileSync(f,'\uFEFFy;');assert.throws(()=>verifyLocalSnapshots([snap]),/changed/);
            assert.throws(()=>readLocalReviewSnapshot('\\\\server\\source.js','source'),/non-UNC/);
            if(process.platform!=='win32'){const link=path.join(dir,'link');fs.symlinkSync(f,link);assert.throws(()=>readLocalReviewSnapshot(link,'source'));}
        }finally{fs.rmSync(dir,{recursive:true,force:true});}
    });
};
