'use strict';
// Exercise extracted safe client kit against a real local typed fixture.
// No real source/editor contents, external access, evaluator or actual Save.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawn,spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
if(process.argv.length!==4){console.error('Usage: node audit-client-kit.cjs FULL_VERIFIED_RELEASE EXTRACTED_CLIENT_KIT');process.exit(2);}
const release=path.resolve(process.argv[2]),kit=path.resolve(process.argv[3]);
const real=path.join(release,'development_tools/SpectralHtmlEditor/Spectralweb_vscode'),web=path.join(kit,'development_tools/SpectralHtmlEditor/Spectralweb_vscode'),tcl=path.join(kit,'development_tools/JMWrap');
const {createNoteSession}=require(path.join(real,'lib/sipSession')),{startSipLoopback}=require(path.join(real,'lib/sipLoopback')),{wav}=require(path.join(real,'test/sip-inline-wav-tests')),{png}=require(path.join(real,'test/review-png-thumbnail-tests'));
const sha=s=>createHash('sha256').update(s).digest('hex');
function cli(exe,script,port,token,req,expectedExit=0){return new Promise((resolve,reject)=>{const child=spawn(exe,[script,String(port),'--json','-','--timeout-ms','5000'],{env:{...process.env,SPECTRAL_SESSION_TOKEN:token},windowsHide:true});let out='',err='';child.stdout.setEncoding('utf8');child.stderr.setEncoding('utf8');child.stdout.on('data',d=>out+=d);child.stderr.on('data',d=>err+=d);const timer=setTimeout(()=>{child.kill();reject(Error('client timeout'));},10000);child.once('error',e=>{clearTimeout(timer);reject(e);});child.stdin.end(JSON.stringify(req));child.once('close',code=>{clearTimeout(timer);try{assert.equal(code,expectedExit,err);assert.equal(err,'');assert.ok(!out.includes(token));resolve(JSON.parse(out));}catch(e){reject(e);}});});}
const offline=(script,args)=>{const r=spawnSync(process.execPath,[path.join(web,script),...args],{encoding:'utf8',maxBuffer:4*1024*1024,timeout:10000});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout);};
(async()=>{
    const checkEnv={...process.env};delete checkEnv.SPECTRAL_SESSION_TOKEN;
    const expected={ok:true,mode:'offline-template-check',sent:false,authorizationChecked:false,documentChecked:false};
    const template={v:1,id:'offline-note',op:'insert',doc:'example_doc',baseRevision:'example_revision',items:[{target:{kind:'index',index:'2.3',space:'source',affinity:'after-rich'},payload:{kind:'note',id:'offline_note',text:'Literal Unicode 🦉'}}]};
    for(const [exe,script] of [[process.execPath,path.join(web,'sip_client.cjs')],[process.env.TCLSH||'tclsh',path.join(tcl,'sip_client.tcl')]]){
        const valid=spawnSync(exe,[script,'--check-json','-'],{env:checkEnv,input:JSON.stringify(template),encoding:'utf8',timeout:10000,windowsHide:true});
        assert.equal(valid.status,0,valid.stderr);assert.equal(valid.stderr,'');assert.deepEqual(JSON.parse(valid.stdout),expected);assert.ok(!valid.stdout.includes('offline_note'));
        const invalid=spawnSync(exe,[script,'--check-json','-'],{env:checkEnv,input:JSON.stringify({...template,token:'A'.repeat(43)}),encoding:'utf8',timeout:10000,windowsHide:true});
        assert.equal(invalid.status,3,invalid.stderr);assert.equal(invalid.stdout,'');assert.ok(invalid.stderr.trim()&&!invalid.stderr.includes('A'.repeat(43)));
    }
    console.log('PASS extracted Node/Tcl offline template check, no port/credential, fixed local-only status and token-field refusal.');
    let rev='r0',calls=0;const session=await createNoteSession({getState:async()=>({documentIdentity:'fixture',name:'example.js',sourceHash:sha('abc'),revision:rev}),insertNotes:async({expectedRevision,items})=>{assert.equal(expectedRevision,rev);calls++;rev='r'+calls;return {revision:rev,insertedIds:items.map(x=>x.payload.id)};}});const listener=await startSipLoopback(session);
    try{const h=await cli(process.execPath,path.join(web,'sip_client.cjs'),listener.port,session.token,{v:1,id:'h',op:'hello'});assert.deepEqual(h.result.grants,['rich.insert']);const req={v:1,id:'i',op:'insert',doc:h.result.doc,baseRevision:h.result.revision,items:[{target:{kind:'editor-edge',at:'end'},payload:{kind:'note',id:'example1',text:'Literal Unicode 🦉'}}]};const r=await cli(process.execPath,path.join(web,'sip_client.cjs'),listener.port,session.token,req);assert.equal(r.result.sourceChanged,false);const replay=await cli(process.env.TCLSH||'tclsh',path.join(tcl,'sip_client.tcl'),listener.port,session.token,req);assert.deepEqual(replay,r);assert.equal(calls,1);}finally{await listener.stop();}
    // Prove the extracted AI-facing client kit respects the separate
    // passive reference grant and rejects notes/Save. This fixture only
    // records inert canonical data, never opens a URL or writes a file.
    if(fs.existsSync(path.join(real,'lib/sipLink.js'))){
        const {canonicalLink}=require(path.join(real,'lib/sipLink'));
        const sourceHash=sha('abc');let revision='l0',insertions=0,last=null;
        const adapter={getState:async()=>({documentIdentity:'link-fixture',name:'example.js',sourceHash,revision}),
            insertNotes:async()=>{throw Error('Unexpected note mutation');},
            insertPassiveLinks:async({expectedRevision,items})=>{
                assert.equal(expectedRevision,revision);assert.equal(items.length,1);assert.equal(items[0].target.kind,'index');
                assert.equal(items[0].target.index,'1.1');last=canonicalLink(items[0].payload,items[0].payload.id);
                insertions++;revision='l'+insertions;return {revision,insertedIds:[last.id]};
            }};
        const ls=await createNoteSession(adapter,{positionKinds:['index'],indexSpaces:['source'],allowPassiveLinksOnly:true}),ll=await startSipLoopback(ls);
        try{
            const nodeClient=path.join(web,'sip_client.cjs'),tclClient=path.join(tcl,'sip_client.tcl');
            const h=await cli(process.execPath,nodeClient,ll.port,ls.token,{v:1,id:'hello-link',op:'hello'});
            assert.deepEqual(h.result.grants,['rich.insert']);assert.deepEqual(h.result.payloadKinds,['link']);
            const target={kind:'index',index:'1.1',space:'source',affinity:'after-rich'};
            const req={v:1,id:'link',op:'insert',doc:h.result.doc,baseRevision:h.result.revision,items:[{target,payload:{kind:'link',id:'kit-reference',label:'Read diagram 🦉',target:{kind:'editor-id',id:'diagram'}}}]};
            const refuse={...req,id:'bad-note',items:[{target,payload:{kind:'note',id:'note',text:'not allowed'}}]};
            const note=await cli(process.execPath,nodeClient,ll.port,ls.token,refuse,2);assert.equal(note.error.code,'UNSUPPORTED_CONTENT');
            const save=await cli(process.env.TCLSH||'tclsh',tclClient,ll.port,ls.token,{v:1,id:'bad-save',op:'save',doc:h.result.doc,baseRevision:h.result.revision},2);assert.equal(save.error.code,'FORBIDDEN');
            const result=await cli(process.execPath,nodeClient,ll.port,ls.token,req);assert.equal(result.result.sourceChanged,false);assert.equal(result.result.saveRequested,false);
            const replay=await cli(process.env.TCLSH||'tclsh',tclClient,ll.port,ls.token,req);assert.deepEqual(replay,result);assert.equal(insertions,1);
            assert.equal(last.passive,true);assert.deepEqual(last.target,{kind:'editor-id',id:'diagram'});
            console.log('PASS extracted Node/Tcl kit link-only capability, inert indexed receipt, exact replay, notes and Save refused.');
        }finally{await ll.stop();}
    }
    if(fs.existsSync(path.join(real,'lib/sipSourceProposalSession.js'))){
        const {createSourceProposalSession}=require(path.join(real,'lib/sipSourceProposalSession')),{makeProof}=require(path.join(real,'lib/literalAnchorTransport'));
        const src='ab',fragment='ab',st={documentIdentity:'p-fixture',revision:'r0',name:'proposal.js',sourceHash:sha(src)};
        const ps=await createSourceProposalSession({getState:async()=>st,prepareProposal:async({items,itemsSha256})=>{const p=makeProof(src,fragment,items,{documentEol:'\n'});return {...st,itemsSha256,candidateSourceSha256:p.proposal.sourceAfterSha256,editorCandidateSha256:p.proposal.editorAfterSha256,inputBindingSha256:sha(src+fragment),proposedSourceBytesAdded:p.proposal.sourceBytesAdded,mappingMode:p.proposal.mappingMode,documentEol:'lf',mode:'exact'};}}),pl=await startSipLoopback(ps);
        try{const h=await cli(process.execPath,path.join(web,'sip_client.cjs'),pl.port,ps.token,{v:1,id:'h',op:'hello'});assert.deepEqual(h.result.grants,['source.propose']);
            const req={v:1,id:'p',op:'source.propose',doc:h.result.doc,baseRevision:h.result.revision,items:[{target:{kind:'index',index:'1.1',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'X🦉',eol:'verbatim'}}]};
            const prior=await cli(process.execPath,path.join(web,'sip_client.cjs'),pl.port,ps.token,req);assert.equal(prior.result.applied,false);assert.equal(prior.result.status,'pending-local-review');
            const replay=fs.existsSync(path.join(tcl,'spectral_sip_digest.tcl'))?await cli(process.env.TCLSH||'tclsh',path.join(tcl,'sip_client.tcl'),pl.port,ps.token,req):await cli(process.execPath,path.join(web,'sip_client.cjs'),pl.port,ps.token,req);assert.deepEqual(replay,prior);
            const held=await ps.takeForLocalReview();assert.equal(held.status,'requires-local-approval');assert.equal(held.items[0].payload.text,'X🦉');assert.ok(ps.isRevoked());
            console.log('PASS extracted kit proposal client(s) and exact replay on actual typed loopback, local one-shot take without mutation.');
        }finally{await pl.stop();}
    }
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-kit-fixtures-'));try{const image=path.join(dir,'fixture.png'),voice=path.join(dir,'fixture.wav'),source=path.join(dir,'source.js'),companion=source+'.html',items=path.join(dir,'items.json');fs.writeFileSync(image,png());fs.writeFileSync(voice,wav());
        const im=offline('sip_prepare_png.cjs',[image]),au=offline('sip_prepare_wav.cjs',[voice]);assert.ok(JSON.stringify(im).includes('image/png'));assert.ok(JSON.stringify(au).includes('audio/wav'));
        fs.writeFileSync(source,'abc');fs.writeFileSync(companion,'<html><body><div id="editor">abc</div></body></html>');fs.writeFileSync(items,JSON.stringify([{target:{kind:'index',index:'1.1',space:'source',affinity:'after-rich'},payload:{kind:'source',text:'X',eol:'verbatim'}}]));const p=offline('spectral-source-insertion-preview.cjs',['--source',source,'--companion',companion,'--items',items]);assert.equal(p.sourceCandidateFileSha256,sha('aXbc'));assert.equal(p.sourceBeforeFileSha256,sha('abc'));assert.equal(fs.readFileSync(source,'utf8'),'abc');
    }finally{fs.rmSync(dir,{recursive:true,force:true});}console.log('PASS extracted kit actual Node/Tcl typed loopback clients and exact replay; offline PNG/WAV preparation and read-only literal source preview.');
})().catch(e=>{console.error(e);process.exitCode=1;});
