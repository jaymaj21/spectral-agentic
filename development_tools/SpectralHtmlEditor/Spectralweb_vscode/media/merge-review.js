'use strict';
(() => {
    const data=JSON.parse(document.getElementById('review-data').textContent);
    const root=document.getElementById('review');
    const bridge=data.webview?acquireVsCodeApi():null;
    let submitting=false;const choiceControls=[];
    const renderedLaneHandlers=[];
    const el=(tag,text,cls)=>{
        const n=document.createElement(tag);
        if(text!==undefined&&text!==null)n.textContent=String(text);
        if(cls)n.className=cls;
        return n;
    };
    const append=(parent,...children)=>{parent.append(...children);return parent;};
    const section=(title)=>{const s=el('section');append(s,el('h2',title));root.append(s);return s;};
    const details=(parent,title,text)=>{const d=el('details');append(d,el('summary',title),el('pre',text));parent.append(d);return d;};
    const copy=x=>JSON.parse(JSON.stringify(x));
    const download=(value,name)=>{
        const blob=new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'});
        const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download=name;a.hidden=true;
        document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
    };
    if(data.identityOnly){
        const sectionNode=section('Native path identity · explicit choice');
        if(data.status==='blocked'){
            append(sectionNode,el('p','Identity review blocked: '+(data.reason??'unverified identity'),'warn'),el('p','No files changed.'));
            return;
        }
        const identity=data.relocation.identity,template=data.relocation.choicesTemplate;
        append(sectionNode,el('p','Only the native title, editor name, filename and local file URI identity may be selected. Original source and rich editor content are unchanged. Unknown outer shell bytes block the transformation.'),
            el('p','Pinned history binding SHA-256 '+data.history.bindingSha256,'hash'),el('p','Identity choice SHA-256 '+identity.identityBindingSha256,'hash'));
        let selected=null;
        const button=el('button',bridge?'Apply identity and review':'Download relocation choices.json');button.type='button';button.disabled=true;
        for(const side of ['base','left','right']){
            const input=identity.inputs[side],card=el('article'),label=el('label'),radio=el('input');radio.type='radio';radio.name='identity';radio.value=side;
            radio.addEventListener('change',()=>{if(submitting)return;selected=side;button.disabled=false;});
            append(label,radio,document.createTextNode(' '+side+' · '+input.name));append(card,label,el('p','Repository source '+input.sourcePath,'hash'),
                el('p','Local URI digest '+input.uriSha256,'hash'),el('p','Original companion digest '+input.companionSha256,'hash'),
                el('p','Source digest '+input.sourceSha256+' · '+input.inventoryCount+' inventory record(s)','hash'));
            sectionNode.append(card);
        }
        const info=el('p',null,'muted');info.setAttribute('role','status');
        button.addEventListener('click',()=>{if(selected===null||submitting)return;
            if(bridge){submitting=true;button.disabled=true;bridge.postMessage({type:'chooseRelocationIdentity',session:data.webview.session,revision:data.webview.revision,choose:selected});}
            else download({...template,identity:{...template.identity,choose:selected}},'relocation-choices.json');
        });
        if(bridge){
            globalThis.addEventListener('message',event=>{const m=event.data;if(!m||m.session!==data.webview.session||m.revision!==data.webview.revision)return;
                if(m.type==='mergeReviewError'){submitting=false;button.disabled=selected===null;info.textContent=m.message;}
                if(m.type==='mergeReviewChecked')info.textContent=m.message;
            });
            bridge.postMessage({type:'checkInputs',session:data.webview.session,revision:data.webview.revision});
        }
        append(sectionNode,button,info,el('p',bridge?'Apply an explicit branch identity to unlock the inert source and rich preview. No files are written.':'Rerun the same pinned relocation review command with --choices relocation-choices.json --page. Selection does not modify files or authorize export.','muted'));
        return;
    }
    let choices=data.choicesTemplate?copy(data.choicesTemplate):null,dirty=false,sourceDirty=false,mixedOrderDirty=false,fidelityOpened=data.webview?.fidelityOpenForRevision===true,fidelityButton=null,indexDirtyNotified=false;
    const mixedAtomicFields=[];
    let richSection,contextSection,outputProvenanceSection,deletionProofSection,additionProofSection,orderedProofSection,approvalCheck,approveButton,previewSection,notice,downloadChoices,prepareExportButton,auditSaveButton,auditCheckButton,auditNotice,auditPending=false;
    const status=section('Review state');
    const names={'needs-source-choices':'1 · Choose source conflicts','needs-rich-choices':'2 · Choose rich conflicts','verified-combined-preview':'3 · Verified preview','blocked':'Blocked · inspect the reason'};
    append(status,el('div',names[data.status]??data.status,'badge'),el('p',data.reason,'warn'),
        el('p','Original review ID: '+data.reviewId,'hash'),el('p',data.independentEdits+' independent source edits retained by the source plan.'));
    details(status,data.relocation?'Verified normalized six input fingerprints':'Original six input fingerprints',JSON.stringify(data.inputs,null,2));
    if(data.relocation){
        const n=data.relocation.normalization,sectionNode=section('Explicitly selected native identity');
        append(sectionNode,el('p','Chosen identity: '+data.relocation.choicesTemplate.identity.choose+' · '+n.targetName,'badge'),
            el('p','Exact inverse proof for each original companion; source and editor content retained. Changing identity requires a fresh review. No export or write is authorized.','muted'),
            el('p','Selected URI digest '+n.targetUriSha256,'hash'));
        details(sectionNode,'Original-path and normalized input proofs',JSON.stringify(n.proof,null,2));
        if(bridge){const reset=el('button','Choose another identity');reset.type='button';
            reset.addEventListener('click',()=>{if(submitting)return;submitting=true;reset.disabled=true;bridge.postMessage({type:'resetRelocationIdentity',session:data.webview.session,revision:data.webview.revision});});
            sectionNode.append(reset);
        }
    }
    if(data.history){
        const history=section('Pinned Git merge history');
        append(history,el('p','Explicit common ancestor verified against both pinned branches. Current checkout is not used.','badge'),
            el('p','Pinned history binding SHA-256 '+data.history.bindingSha256,'hash'));
        if(data.history.pathMapping==='explicitly-selected-three-pairs')history.append(el('p','All three source/companion pairs selected explicitly; no automatic rename detection.','badge'));
        const safe=x=>JSON.stringify(x).replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
        for(const side of ['base','left','right']){
            const h=data.history[side];
            append(history,el('h3',side),el('p','Requested '+safe(h.requested)+' · commit '+h.commit,'hash'),
                el('p','Source '+safe(h.source.path)+' · blob '+h.source.blob,'hash'),
                el('p','Companion '+safe(h.companion.path)+' · blob '+h.companion.blob,'hash'));
        }
    }

    if(data.indexConflict){
        const index=section('Selected unmerged Git index stages');
        append(index,el('p','Stage 1 is the actual index base (possibly synthesized), stage 2 ours, and stage 3 theirs. No ancestor commit or working-tree authority is assumed.','badge'),
            el('p','Selected stage binding SHA-256 '+data.indexConflict.bindingSha256,'hash'));
        for(const side of ['base','left','right']){
            const row=data.indexConflict[side];
            const safe=x=>JSON.stringify(x).replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
            append(index,el('h3',side+' · stage '+row.stage),el('p','Source '+safe(row.source.path)+' · blob '+row.source.blob,'hash'),
                el('p','Companion '+safe(row.companion.path)+' · blob '+row.companion.blob,'hash'));
        }
    }

    let thumbnailSerial=0;
    function showThumbnail(parent,row){
        const t=row?.thumbnail;
        if(t?.state!=='static'){
            parent.append(el('p',t?.state==='budget'?'Diagram preview omitted by safe display budget.':'Diagram preview unavailable for this SVG structure. Original payload remains intact.','muted'));
            return;
        }
        try{
            if(t.sourceHash!==row.rawHash)throw Error('Preview digest mismatch');
            const tree=copy(t.tree),id='review-thumbnail-'+(++thumbnailSerial);
            const attr=tree.attrs.find(a=>a[0]==='id');if(!attr)throw Error('Missing preview identity');attr[1]=id;
            // Native DOM allocation only after the same closed typed
            // validator has rechecked every tag, attribute and literal.
            const node=SIPStaticSvg.createStaticSvgNode(document,tree,id),frame=el('div',null,'diagram-thumbnail');
            frame.append(node);
            append(parent,frame,el('p','Safe static diagram preview'+(t.approximate?' (layout/typography may differ)':'')+'; original bytes unchanged.','muted'));
        }catch{
            parent.append(el('p','Diagram could not be safely rendered; inspect original payload separately.','warn'));
        }
    }
    function showAudio(parent,row){
        const p=row?.audioPreview;
        if(p?.state!=='waveform'){
            parent.append(el('p',p?.state==='budget'?'Audio preview omitted by safe display budget.':'Audio preview unavailable (only verified embedded PCM WAV supported); original intact.','muted'));return;
        }
        try{
            const node=SpectralReviewAudio.createNode(document,p,row.rawHash);
            append(parent,node,el('p',(p.encoding==='ulaw8-java'?'Verified native voice WAV → decoded PCM envelope · ':'Verified PCM envelope · ')+(p.frames/p.sampleRate).toFixed(2)+' s · '+p.sampleRate+' Hz · '+p.channels+' channel(s)'+
                (p.pcmBase64===null?' · playback omitted by safe display budget. Original unchanged.':' · bounded local playback; original unchanged.'),'muted'),
                el('p','Original audio SHA-256 '+p.audioHash,'hash'),...(p.encoding==='ulaw8-java'?[el('p','Decoded PCM SHA-256 '+p.pcmHash,'hash')]:[]));
        }catch{parent.append(el('p','Audio preview failed closed.','warn'));}
    }
    function showAudioPairComparison(parent,left,right,label){
        if(left?.audioPreview?.state!=='waveform'||right?.audioPreview?.state!=='waveform')return;
        try{
            const c=SpectralReviewAudio.compare(left.audioPreview,left.rawHash,right.audioPreview,right.rawHash),box=el('div',null,'audio-comparison');
            append(box,el('h4',label+' audio evidence'),...SpectralReviewAudio.describe(c).map(t=>el('p',t,'muted')));parent.append(box);
        }catch{parent.append(el('p','Audio comparison evidence failed closed; originals unchanged.','warn'));}
    }
    function compareBranchAudio(parent,records,force=false){
        let shown=false;
        for(const [a,b,label] of [['base','left','Ancestor / left'],['base','right','Ancestor / right'],['left','right','Left / right']])
            if(records[a]?.audioPreview?.state==='waveform'&&records[b]?.audioPreview?.state==='waveform'&&records[a].rawHash!==records[b].rawHash){showAudioPairComparison(parent,records[a],records[b],label);shown=true;}
        if(force&&!shown&&records.left&&records.right)showAudioPairComparison(parent,records.left,records.right,'Left / right');
    }
    function showEmbeddedPayload(parent,row){
        const p=row?.embeddedPayload;
        if(p?.state!=='embedded-bytes'){
            parent.append(el('p',p?.state==='budget'?'Embedded byte evidence omitted by safe budget. Original untouched.':'Embedded byte evidence unavailable; no external URL or file opened.','muted'));return;
        }
        try{
            SpectralReviewPayload.verify(p,row.rawHash,row.kind);
            append(parent,...SpectralReviewPayload.describe(p).map(t=>el('p',t,'muted')));
        }catch{parent.append(el('p','Embedded byte evidence failed closed; original untouched.','warn'));}
    }
    function compareEmbeddedBranches(parent,records){
        for(const [a,b,label] of [['base','left','Ancestor / left'],['base','right','Ancestor / right'],['left','right','Left / right']]){
            const x=records[a],y=records[b];
            if(x?.embeddedPayload?.state!=='embedded-bytes'||y?.embeddedPayload?.state!=='embedded-bytes'||x.kind!==y.kind||x.rawHash===y.rawHash)continue;
            try{append(parent,el('h4',label+' embedded payload'),...SpectralReviewPayload.compare(x.embeddedPayload,x.rawHash,y.embeddedPayload,y.rawHash,x.kind).map(t=>el('p',t,'muted')));}
            catch{parent.append(el('p','Embedded comparison evidence failed closed.','warn'));}
        }
    }
    function showRaster(parent,row){
        const t=row?.rasterThumbnail;
        if(t?.state!=='raster'){
            parent.append(el('p',t?.state==='budget'?'PNG preview omitted by safe display budget.':'Image preview unavailable (only bounded re-encoded embedded PNG supported); original intact.','muted'));return;
        }
        try{
            const node=SpectralReviewRaster.createNode(document,t,row.rawHash),frame=el('div',null,'raster-thumbnail');
            frame.append(node);append(parent,frame,el('p','Safe re-encoded PNG '+t.width+' × '+t.height+'; color metadata omitted, original unchanged.','muted'));
        }catch{parent.append(el('p','Raster preview failed closed.','warn'));}
    }
    // Exact host-recognized evidence only; all supplied literal text and
    // style values are displayed as plain DOM text, never CSS or HTML.
    function showStyledExplanation(parent,record,ancestor=null){
        const link=record?.typedLink;
        if(link?.format==='spectral-passive-typed-link-v1'&&link.passive===true){
            append(parent,el('p','Passive reference link · review only, never opened','muted'),el('pre',link.label),
                el('pre',link.target?.kind==='https'?link.target.url:'Editor ID: '+link.target?.id));
            const before=ancestor?.typedLink;
            if(before)parent.append(el('p','Compared with ancestor: label '+(before.label===link.label?'unchanged':'changed')+
                '; target '+(JSON.stringify(before.target)===JSON.stringify(link.target)?'unchanged':'changed'),'muted'));
            return true;
        }
        const explanation=record?.styledExplanation;
        if(!explanation||explanation.representation!=='sip-styled-text-v1')return false;
        append(parent,el('p','Verified canonical styled explanation (SVG-backed)','muted'),
            el('pre',explanation.text),el('p','Style: '+JSON.stringify(explanation.style),'muted'));
        const base=ancestor?.styledExplanation;
        if(base?.representation==='sip-styled-text-v1'){
            const changed=Object.keys(base.style).filter(k=>base.style[k]!==explanation.style[k]);
            parent.append(el('p','Compared with ancestor: literal text '+(base.text===explanation.text?'unchanged':'changed')+
                ' · '+(changed.length?'style changed: '+changed.join(', '):'style unchanged'),'muted'));
        }
        return true;
    }
    function showNoteContext(parent,context,label='Captured note context'){
        if(!context)return;
        const matched=context.sourceText==='matches-declaration'&&context.identityAndPayload==='matches-declaration';
        parent.append(el('p',context.declared?label+' (advisory): source text '+context.sourceText+'; identity/payload '+context.identityAndPayload+'. Not proof of correctness or authorship.':'Malformed note context declaration; inspect original.',matched?'muted':'warn'));
        SpectralNoteContextReview.appendLocalEvidence(parent,context);
    }
    function navButton(p,side,target,text){
        if(!bridge||!side||data.webview.navigationAvailable===false)return;
        const b=el('button',text);b.type='button';
        b.addEventListener('click',()=>{if(!submitting)bridge.postMessage({type:'openMergeSource',session:data.webview.session,revision:data.webview.revision,side,target});});
        p.append(b);
    }
    function overviewCard(b,title,side=null){
        const card=el('div',null,'choice');
        append(card,el('h3',title),el('p',b.sourceName,'hash'),el('p','Source SHA-256 '+b.sourceSha256,'hash'),
            el('p',b.companionName,'hash'),el('p','Companion SHA-256 '+b.companionSha256,'hash'),
            el('p',b.projectionVerified?'Source projection verified':'Source projection unverified — inspect before merging',b.projectionVerified?'muted':'warn'),
            el('p',b.sourceBytes+' source bytes · '+b.annotationCount+' annotation records · '+b.diagramThumbnails+' safe diagram previews · '+(b.rasterThumbnails??0)+' PNG previews · '+(b.audioPreviews??0)+' audio waveforms'),
            el('pre',b.sourcePreview));
        navButton(card,side,null,data.history?'Open committed source':'Open original source');
        if(b.sourceTruncated)card.append(el('p','Abbreviated source; inspect the exact source to see the rest.','warn'));
        SpectralNoteContextReview.render(card,b.noteContextReview,{label:title+' captured note context',
            navigate:(parent,row)=>navButton(parent,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor')});
        SpectralNoteContextReview.render(card,b.mediaContextReview,{scope:'svg',label:title+' captured SVG/styled context',
            navigate:(parent,row)=>navButton(parent,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor')});
        SpectralNoteContextReview.render(card,b.rasterAudioContextReview,{scope:'media',label:title+' captured image/audio context',
            navigate:(parent,row)=>navButton(parent,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor')});
        const d=el('details');d.append(el('summary','Notes and media in editor order ('+b.richItems.length+' shown)'));
        const search=el('input');search.type='search';search.setAttribute('aria-label','Search '+title+' annotations');
        search.placeholder='Search ID, type, note or styled explanation text';
        const count=el('p',null,'muted');count.setAttribute('role','status');
        append(d,search,count);const rows=[];
        for(const row of b.richItems){
            const item=el('div',null,'decision');
            const loc=row.sourceLocation?'source '+row.sourceLocation.line+'.'+row.sourceLocation.column:'projected '+row.line+'.'+row.column;
            append(item,el('h3',row.kind+' '+(row.id??'#'+row.ordinal)+' · '+loc),el('p','Payload SHA-256 '+row.rawHash,'hash'));
            if(row.sourceLocation&&Number.isSafeInteger(row.sourceOffset))navButton(item,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor');
            showStyledExplanation(item,row);
            showNoteContext(item,row.noteContext);
            SpectralNoteContextReview.appendMediaEvidence(item,row.mediaContext);
            if(row.notePreview!==null)item.append(el('pre',row.notePreview));
            else if(row.kind==='svg')showThumbnail(item,row);
            else if(row.kind==='img')showRaster(item,row);
            else if(row.kind==='audio')showAudio(item,row);
            else if(['attachment','video'].includes(row.kind))showEmbeddedPayload(item,row);
            else item.append(el('p','Media/other annotation inventory only; original active content is not rendered.','muted'));
            d.append(item);rows.push({item,row});
        }
        const refresh=()=>{
            const q=(search.value??'').toLowerCase();let shown=0;
            for(const {item,row} of rows){
                const matches=!q||[row.id,row.kind,row.notePreview,row.typedLink?.label,row.typedLink?.target?.url??row.typedLink?.target?.id,row.styledExplanation?.text,
                    row.styledExplanation?JSON.stringify(row.styledExplanation.style):''].join(' ').toLowerCase().includes(q);
                item.hidden=!matches;if(matches)shown++;
            }
            count.textContent=shown+' of '+rows.length+' displayed annotations match search. '+(b.richItemsOmitted?b.richItemsOmitted+' additional annotations omitted by display budget.':'');
        };
        search.addEventListener('input',refresh);refresh();
        card.append(d);return card;
    }
    if(data.webview){
        if(data.webview?.renderedLanePaging===true&&typeof SpectralRenderedSourceLane!=='undefined'){
            const pane=section('Source-aligned original rich documents');
            const ctrl=SpectralRenderedSourceLane.install(document,pane,{bridge,session:data.webview.session,revision:data.webview.revision,
                branches:data.webview.branches,labels:{base:'Ancestor',left:'Left branch',right:'Right branch'},scopes:['base','left','right'],
                mode:'merge',openLabel:'Open original source-aligned previews',staticSvg:SIPStaticSvg,raster:SpectralReviewRaster});
            renderedLaneHandlers.push(ctrl.message);
        }
        const panel=section('Input source and rich-layer overview'),cards=el('div',null,'cards');
        for(const side of ['base','left','right'])cards.append(overviewCard(data.webview.branches[side],({base:'Ancestor',left:'Left branch',right:'Right branch'}[side]),side));
        panel.append(cards);
        const diff=section('Source-only changes from the ancestor');
        append(diff,el('p','Exact raw UTF-16 edit ranges; diagrams and notes are excluded from this comparison.','muted'));
        for(const side of ['left','right']){
            const d=data.webview.sourceDiffs[side],fold=el('details');
            append(fold,el('summary',({left:'Ancestor → Left',right:'Ancestor → Right'}[side])+' · '+(d.status==='unavailable'?'unavailable':d.count+' changes')));
            if(d.status==='unavailable')fold.append(el('p',d.reason,'warn'));
            for(const [index,h] of (d.hunks??[]).entries()){
                const pair=el('div',null,'source-pair'),before=el('div',null,'choice'),after=el('div',null,'choice');
                append(before,el('h3','− Old text'),el('pre',h.before.preview,'source-remove'),el('p','SHA-256 ('+h.before.hashEncoding+') '+h.before.sha256+(h.before.truncated?' (abbreviated)':''),'hash'));
                append(after,el('h3','+ New text'),el('pre',h.after.preview,'source-add'),el('p','SHA-256 ('+h.after.hashEncoding+') '+h.after.sha256+(h.after.truncated?' (abbreviated)':''),'hash'));
                if(h.before.scalarBoundaryWarning)before.append(el('p','Range splits a Unicode scalar; exact UTF-16LE hash.','warn'));
                if(h.after.scalarBoundaryWarning)after.append(el('p','Range splits a Unicode scalar; exact UTF-16LE hash.','warn'));
                navButton(before,'base',{kind:'branch-hunk',branch:side,index},'Open ancestor hunk');
                navButton(after,side,{kind:'branch-hunk',branch:side,index},'Open '+side+' hunk');
                details(before,'Raw surrounding lines '+h.beforeContext.firstLine+'–'+h.beforeContext.lastLine+(h.beforeContext.truncated?' (abbreviated)':''),h.beforeContext.preview);
                details(after,'Raw surrounding lines '+h.afterContext.firstLine+'–'+h.afterContext.lastLine+(h.afterContext.truncated?' (abbreviated)':''),h.afterContext.preview);
                append(pair,before,after);append(fold,el('p','Ancestor offsets '+h.start+'–'+h.end,'muted'),pair);
            }
            if(d.omitted)fold.append(el('p',d.omitted+' changes omitted from bounded preview.','warn'));
            diff.append(fold);
        }
    }
    const updates=()=>{
        if(fidelityButton)fidelityButton.disabled=dirty||submitting;
        if(dirty&&bridge&&(fidelityOpened||(data.webview.indexExportOnly===true&&!indexDirtyNotified))){
            fidelityOpened=false;indexDirtyNotified=true;
            bridge.postMessage({type:'retireFidelityMerge',session:data.webview.session,revision:data.webview.revision});
        }
        if(!notice)return;
        const missing=choices?.source.choices.filter(x=>!x.choose).length??0;
        const richMissing=choices?.rich?.choices.filter(x=>!x.choose).length??0;
        notice.textContent=submitting?(data.history?'Verifying choices and exact captured committed blobs…':'Verifying choices and exact saved inputs…'):sourceDirty?(bridge?'Source choice changed. Apply choices to recompute rich conflicts.':'Source choice changed. Download choices and regenerate review before choosing rich records.'):
            mixedOrderDirty?(bridge?'Order changed; previous ordinary choices were cleared. Apply order choices to reveal fresh ordinary conflicts.':'Order changed; previous ordinary choices were cleared. Download choices and regenerate review.'):dirty?(bridge?'Choices changed. Apply choices to verify the new result.':'Choices changed. Download choices and rerun the same command to verify the result.'):
            missing?missing+' source choice(s) pending.':richMissing?richMissing+' rich choice(s) pending.':
            data.complete?'Exact preview verified; inspect both layers.':'Recompute after selecting conflicts.';
        if(bridge&&downloadChoices){downloadChoices.disabled=submitting;for(const control of choiceControls)control.disabled=submitting||!choices;}
        if(approveButton)approveButton.disabled=dirty||submitting||!approvalCheck.checked;
        if(prepareExportButton)prepareExportButton.disabled=dirty||submitting;
        if(auditSaveButton)auditSaveButton.disabled=dirty||submitting;
        if(auditCheckButton)auditCheckButton.disabled=dirty||submitting;
        if(auditNotice&&dirty)auditNotice.textContent='Choices changed; apply them before checking annotations again.';
        if(approvalCheck)approvalCheck.disabled=dirty||submitting;
        if(previewSection)previewSection.hidden=dirty;
        if(outputProvenanceSection)outputProvenanceSection.hidden=dirty;
        if(deletionProofSection)deletionProofSection.hidden=dirty;
        if(additionProofSection)additionProofSection.hidden=dirty;
        if(orderedProofSection)orderedProofSection.hidden=dirty;
        if(richSection&&sourceDirty)richSection.hidden=true;
        for(const f of mixedAtomicFields)f.hidden=mixedOrderDirty;
        if(contextSection&&sourceDirty)contextSection.hidden=true;
    };
    function group(parent,g,layer,index){
        if(layer==='rich'&&g.type==='ordered-distinct-additions'){
            const field=el('fieldset'),row=el('div',null,'cards');
            append(field,el('legend','Independent new annotations · explicit order'),
                el('p','Both branches add distinct stable annotations at the same proven ancestor gap. Choose which records to keep and their order; neither branch order is inferred.','muted'));
            for(const side of ['left','right']){
                const card=el('div',null,'choice');append(card,el('h3',side==='left'?'Left branch':'Right branch'));
                for(const a of g.alternatives[side].records){
                    append(card,el('p',a.id+' · '+a.kind,'badge'));
                    if(!showStyledExplanation(card,a,null))card.append(el('pre',a.notePreview??JSON.stringify(a.attributeSummary??{},null,2)));
                    card.append(el('p','SHA-256 '+a.subtreeHash,'hash'));
                    if(bridge&&['svg','img','audio','attachment','video'].includes(a.kind)){
                        const r=data.webview.branches[side].richItems.find(x=>x.ordinal===a.ordinal&&x.rawHash===a.rawHash);
                        if(a.kind==='svg')showThumbnail(card,r);else if(a.kind==='img')showRaster(card,r);else if(a.kind==='audio')showAudio(card,r);else showEmbeddedPayload(card,r);
                    }
                }
                row.append(card);
            }
            field.append(row);
            const labels={base:'Omit both (ancestor)',left:'Keep left only',right:'Keep right only','left-then-right':'Keep both: left then right','right-then-left':'Keep both: right then left'};
            for(const side of ['base','left','right','left-then-right','right-then-left']){
                const label=el('label'),input=el('input');input.type='radio';input.name=layer+'-'+index;input.value=side;input.disabled=!choices;
                input.checked=choices?.rich?.choices.find(x=>x.id===g.id)?.choose===side;choiceControls.push(input);
                append(label,input,document.createTextNode(' '+labels[side]));field.append(label);
                input.addEventListener('change',()=>{if(submitting)return;const c=choices?.rich?.choices.find(x=>x.id===g.id);if(!c||c.choose===side)return;
                    c.choose=side;dirty=true;
                    if(data.mixedStage&&data.mixedStage!=='order'&&choices.rich.choices.some(x=>/^mixed-atomic-[0-9a-f]{64}$/.test(x.id))){
                        choices.rich.choices=choices.rich.choices.filter(x=>!/^mixed-atomic-[0-9a-f]{64}$/.test(x.id));mixedOrderDirty=true;
                    }
                    if(approvalCheck)approvalCheck.checked=false;updates();});
            }
            parent.append(field);return;
        }
        const field=el('fieldset'),legend=el('legend',layer==='source'?'Conflict '+(index+1)+' · ancestor offsets '+g.start+'–'+g.end:'Annotation '+g.recordId);
        field.append(legend);
        if(layer==='rich'&&g.mixedAtomic===true)mixedAtomicFields.push(field);
        if(layer==='rich'&&g.anonymousExactSlot===true)field.append(el('p','Exact legacy note payload slot. All other editor bytes and source are verified unchanged; no stable ID was assigned.','badge'));
        const row=el('div',null,'cards'),audioRows={},payloadRows={};
        for(const side of ['base','left','right']){
            const a=g.alternatives[side],card=el('div',null,'choice'),label=el('label');
            const input=el('input');input.type='radio';input.name=layer+'-'+index;input.value=side;
            input.checked=(layer==='source'?choices?.source:choices?.rich)?.choices.find(x=>x.id===g.id)?.choose===side;
            input.disabled=!choices;choiceControls.push(input);
            append(label,input,document.createTextNode(' '+({base:'Ancestor',left:'Left branch',right:'Right branch'}[side]),side));
            const preview=layer==='source'?a.preview:a.deleted?'Annotation deleted in this branch.':a.notAdded?'No annotation in the ancestor.':(a.notePreview??JSON.stringify(a.attributeSummary??{},null,2));
            card.append(label);
            if(layer!=='rich'||a.deleted||a.notAdded||!showStyledExplanation(card,a,side==='base'?null:g.alternatives.base))
                card.append(el('pre',preview??'(no text preview)'));
            append(card,el('p',layer==='source'?(a.truncated?'Truncated; inspect exact original source.':'Exact conflict-region text.'):a.deleted?'Selecting this branch explicitly removes the ancestor annotation. Source bytes remain unchanged.':a.notAdded?'Selecting the ancestor explicitly omits both competing new payloads.':'Annotation preview; inspect original payload and context.','muted'),
                el('p',a.deleted||a.notAdded?'No retained payload.':'SHA-256 '+(a.sha256??a.subtreeHash),'hash'));
            if(bridge&&layer==='rich'&&['svg','img','audio','attachment','video'].includes(a.kind)){
                const row=data.webview.branches[side].richItems.find(x=>x.ordinal===a.ordinal&&x.rawHash===a.rawHash);
                if(a.kind==='svg')showThumbnail(card,row);else if(a.kind==='img')showRaster(card,row);else if(a.kind==='audio'){showAudio(card,row);audioRows[side]=row;}
                else {showEmbeddedPayload(card,row);payloadRows[side]=row;}
            }
            input.addEventListener('change',()=>{
                if(submitting)return;
                const list=(layer==='source'?choices.source:choices.rich)?.choices;
                const c=list?.find(x=>x.id===g.id);if(!c)return;
                c.choose=side;dirty=true;
                if(layer==='source'){sourceDirty=true;choices.rich=null;}
                if(approvalCheck)approvalCheck.checked=false;updates();
            });
            row.append(card);
        }
        field.append(row);if(layer==='rich'){compareBranchAudio(field,audioRows,true);compareEmbeddedBranches(field,payloadRows);}parent.append(field);
    }
    const sourceSection=section('Source conflicts');
    if(!data.sourceGroups.length)sourceSection.append(el('p','No overlapping source conflicts.'));
    data.sourceGroups.forEach((g,i)=>group(sourceSection,g,'source',i));
    if(data.sourceCandidate!==null)details(sourceSection,'Exact source candidate for the displayed review (not new choices)',data.sourceCandidate);
    richSection=section('Rich annotation conflicts');
    if(data.mixedStage)richSection.append(el('p',data.mixedStage==='order'?'Mixed conflict review · Stage 1: choose order at every independent gap, then apply choices to reveal unrelated stable payload/delete choices.':data.mixedStage==='atomic'?'Mixed conflict review · Stage 2: choose unrelated stable payload/delete alternatives. Changing any order choice clears stage 2 and requires recomputation.':'Both mixed stages verified. Changing an order choice clears the ordinary choices and invalidates this preview.','badge'));
    if(data.mixedStageBindingSha256)richSection.append(el('p','Ordinary choice stage SHA-256 '+data.mixedStageBindingSha256,'hash'));
    if(!data.richGroups.length)richSection.append(el('p',data.status==='needs-source-choices'?'Resolve source choices first.':'No supported competing rich payloads in this stage.'));
    data.richGroups.forEach((g,i)=>group(richSection,g,'rich',i));
    if(data.explicitDeletionDecisions?.length){
        const verified=el('div');verified.className='badge';
        append(verified,el('p','Verified explicit delete/retain choices (not part of retained-annotation checklist).'));
        for(const d of data.explicitDeletionDecisions)append(verified,el('p',d.recordId+' · '+d.outcome+' · '+d.chosenSide+' branch'));
        richSection.append(verified);
        // Any changed choice invalidates the proof section with the
        // other verified output, until a fresh recomputation.
        deletionProofSection=verified;
    }
    if(data.explicitAdditionDecisions?.length){
        const verified=el('div');verified.className='badge';
        append(verified,el('p','Verified explicit competing-new-annotation choices.'));
        for(const d of data.explicitAdditionDecisions)append(verified,el('p',d.recordId+' · '+d.outcome+' · '+d.chosenSide+' branch'));
        richSection.append(verified);additionProofSection=verified;
    }
    if(data.explicitOrderedAdditionDecision||data.explicitOrderedAdditionDecisions?.length){
        const ds=data.explicitOrderedAdditionDecisions??[data.explicitOrderedAdditionDecision],verified=el('div');verified.className='badge';
        for(const [i,d] of ds.entries())append(verified,el('p',(ds.length>1?'Group '+(i+1)+' · ':'')+'Verified explicit new annotation order: '+d.chosenOrder),
            el('p','Retained sequence: '+(d.selectedOrder.join(' → ')||'(none)')),el('p','Omitted: '+(d.omittedIds.join(', ')||'(none)')));
        richSection.append(verified);orderedProofSection=verified;
    }
    for(const d of data.unsupported)richSection.append(el('p','Unsupported: '+d.type+' — '+d.reason,'warn'));
    for(const d of data.ambiguities)richSection.append(el('p','Ambiguous identity: '+(d.reason??d.kind),'warn'));
    if(data.outputAnnotationProvenance){
        outputProvenanceSection=section('Annotations in the verified output');
        const p=data.outputAnnotationProvenance,s=p.summary;
        append(outputProvenanceSection,el('p',p.notice,'muted'),
            el('p',s.annotations+' output annotations · '+s.contextReview+' context review · '+s.uncertain+' uncertain · '+s.alternativeContextRisk+' additional compatible-context flags · '+s.shiftOnly+' shifted','badge'),
            el('p','Exact output provenance SHA-256 '+p.evidenceSha256,'hash'));
        SpectralNoteContextReview.render(outputProvenanceSection,p.noteContextReview,{label:'Selected output captured note context'});
        SpectralNoteContextReview.render(outputProvenanceSection,p.mediaContextReview,{scope:'svg',label:'Selected output captured SVG/styled context'});
        SpectralNoteContextReview.render(outputProvenanceSection,p.rasterAudioContextReview,{scope:'media',label:'Selected output captured image/audio context'});
        if(bridge&&data.complete&&!data.relocation&&data.webview.auditAvailable!==false){
            auditSaveButton=el('button','Save complete annotation audit');auditSaveButton.type='button';
            auditCheckButton=el('button','Check review declarations');auditCheckButton.type='button';
            auditNotice=el('p','Save all '+s.annotations+' evidence records, including rows beyond this view. Checking a declaration is separate from export approval.','muted');
            auditNotice.setAttribute('role','status');auditNotice.setAttribute('aria-live','polite');
            const bar=el('div',null,'bar');
            for(const [button,type] of [[auditSaveButton,'saveAnnotationAudit'],[auditCheckButton,'checkAnnotationDeclarations']]){
                button.addEventListener('click',()=>{
                    if(dirty||submitting)return;
                    auditPending=true;submitting=true;updates();
                    auditNotice.textContent='Recomputing complete exact annotation evidence…';
                    bridge.postMessage({type,session:data.webview.session,revision:data.webview.revision});
                });bar.append(button);
            }
            append(outputProvenanceSection,bar,auditNotice);
        }

        const filter=el('select');filter.setAttribute('aria-label','Filter output annotations');
        for(const [value,label] of [['review','Needs context or capture review'],['capture','Captured note or SVG/styled flags'],['media','Notes, links and media'],['all','All displayed records']]){
            const option=el('option',label);option.value=value;filter.append(option);
        }
        filter.value=s.contextReview+s.uncertain+s.alternativeContextRisk+(p.noteContextReview?.summary.needsInspection??0)+(p.mediaContextReview?.summary.needsInspection??0)+(p.rasterAudioContextReview?.summary.needsInspection??0)?'review':'media';
        const label=el('label');append(label,document.createTextNode('Show: '),filter);
        const visible=el('p',null,'muted');visible.setAttribute('role','status');visible.setAttribute('aria-live','polite');
        const search=el('input');search.type='search';search.setAttribute('aria-label','Search output annotations');search.placeholder='Search ID, type, note or styled explanation text';
        append(outputProvenanceSection,label,search,visible);
        const rows=[];
        const sideName={base:'Ancestor',left:'Left branch',right:'Right branch'};
        const ruleName={'explicit-rich-choice':'Explicit selected payload','carrier-retained':'Retained carrier record',
            'donor-replacement':'Verified replacement from donor','donor-insertion':'Verified insertion from donor'};
        const statusName={'context-review':'Review changed placement or context',uncertain:'Context uncertain','shift-only':'Offset shift only',
            'local-unchanged':'Checked local context unchanged','source-unchanged':'Branch source unchanged'};
        for(const record of p.records){
            const row=el('div',null,'decision'),o=record.origin;
            const displayStatus=record.alternativeContextRisk?
                'Review compatible source context (selected branch: '+statusName[record.status]+')':statusName[record.status];
            append(row,el('h3',record.kind+' '+(record.id??'#'+record.outputOrdinal)+' · '+displayStatus),
                el('p',ruleName[o.rule]+' · '+sideName[o.side]+' original record #'+o.ordinal+' → output #'+record.outputOrdinal),
                el('p','Output projected line '+record.outputAnchor.line+', column '+record.outputAnchor.column+' · '+record.payloadScope+' SHA-256 '+record.payloadSha256,'hash'));
            showStyledExplanation(row,record);
            showNoteContext(row,record.noteContext);
            SpectralNoteContextReview.appendMediaEvidence(row,record.mediaContext);
            if(record.notePreview!==null)row.append(el('pre',record.notePreview));
            if(bridge&&['attachment','video'].includes(record.kind)){
                const found=data.webview.output?.richItems.find(x=>x.ordinal===record.outputOrdinal&&x.rawHash===record.payloadSha256);
                showEmbeddedPayload(row,found);
            }
            if(record.placementChanged)row.append(el('p','Placement differs from the rebased original donor. Inspect the final location.','warn'));
            if(record.alternativeContextRisk)row.append(el('p','Another compatible version has changed or uncertain context.','warn'));
            for(const [key,title] of [['before','Original source neighborhood'],['after','Rebased origin neighborhood']]){
                const c=o[key];
                if(c)details(row,title+' · lines '+c.firstLine+'–'+c.lastLine+(c.previewTruncated?' (abbreviated)':''),c.preview);
                else row.append(el('p',title+': bounded evidence unavailable.','warn'));
            }
            const eq=record.compatible.map(c=>sideName[c.side]+': '+c.count+' exact compatible record(s), #'+c.ordinals.join(', #')+
                (c.omittedOrdinals?' … '+c.omittedOrdinals+' more':'')+'; '+c.changedContext+' context changed, '+c.uncertainContext+' uncertain').join('\n');
            details(row,'Compatible exact records at output anchor ('+record.compatibleCount+')',eq||'None at exact output anchor.');
            outputProvenanceSection.append(row);rows.push({row,record});
        }
        const refresh=()=>{
            let n=0;const q=(search.value??'').toLowerCase();
            for(const {row,record} of rows){
                const matches=!q||[record.id,record.kind,record.notePreview,record.typedLink?.label,record.typedLink?.target?.url??record.typedLink?.target?.id,record.styledExplanation?.text,
                    record.styledExplanation?JSON.stringify(record.styledExplanation.style):'',record.origin?.side].join(' ').toLowerCase().includes(q);
                const show=matches&&(filter.value==='all'||(filter.value==='media'&&record.kind!=='formatting')||
                    (filter.value==='capture'&&(SpectralNoteContextReview.risk(record.noteContext)||SpectralNoteContextReview.risk(record.mediaContext)))||
                    (filter.value==='review'&&(record.status==='context-review'||record.status==='uncertain'||record.alternativeContextRisk||SpectralNoteContextReview.risk(record.noteContext)||SpectralNoteContextReview.risk(record.mediaContext))));
                row.hidden=!show;if(show)n++;
            }
            visible.textContent=n+' of '+p.records.length+' listed records match filter and search. '+(p.omitted?p.omitted+' additional records omitted by display budget. ':'')+
                'Summary and fingerprint cover every output annotation; no filter certifies correctness.';
        };
        filter.addEventListener('change',refresh);search.addEventListener('input',refresh);refresh();
    }
    if(data.annotationContext){
        contextSection=section('Explanation context after source choices');
        const evidence=data.annotationContext;
        append(contextSection,el('p',evidence.notice,'muted'),el('p','Chosen source SHA-256 '+evidence.candidateSourceSha256,'hash'));
        const labels={'context-changed':'Review nearby code change','mapping-uncertain':'Anchor or context evidence uncertain',
            'shift-only':'Position shifted; checked neighbourhood unchanged','local-unchanged':'Checked local context unchanged','source-unchanged':'Branch source unchanged'};
        for(const side of ['base','left','right']){
            const b=evidence.branches[side],s=b.summary,d=el('details');
            append(d,el('summary',({base:'Ancestor',left:'Left branch',right:'Right branch'}[side])+': '+s.contextChanged+' changed context, '+s.mappingUncertain+' uncertain, '+s.shiftOnly+' shifted, '+s.unchangedLocal+' local unchanged, '+s.sourceUnchanged+' source unchanged'),
                el('p','Original branch source SHA-256 '+b.originalSourceSha256,'hash'),el('p','Context evidence SHA-256 '+b.evidenceSha256,'hash'));
            if(b.noteContextSummary){
                append(d,el('p','Original branch capture: '+SpectralNoteContextReview.summaryText(b.noteContextSummary.before),'muted'),
                    el('p','Chosen source capture: '+SpectralNoteContextReview.summaryText(b.noteContextSummary.after),'muted'),
                    el('p',SpectralNoteContextReview.detailText(b.noteContextSummary.after),'muted'));
                if(b.noteContextSummary.after.localDeclarationPresent)d.append(el('p',SpectralNoteContextReview.localDetailText(b.noteContextSummary.after),'muted'));
            }
            if(b.mediaContextSummary?.after.svgAnnotations){
                append(d,el('p','Original branch SVG/styled capture: '+SpectralNoteContextReview.summaryText(b.mediaContextSummary.before),'muted'),
                    el('p','Chosen source SVG/styled capture: '+SpectralNoteContextReview.summaryText(b.mediaContextSummary.after),'muted'),
                    el('p',SpectralNoteContextReview.detailText(b.mediaContextSummary.after),'muted'));
            }
            if(b.rasterAudioContextSummary?.after.mediaAnnotations){
                append(d,el('p','Original branch image/audio capture: '+SpectralNoteContextReview.summaryText(b.rasterAudioContextSummary.before),'muted'),
                    el('p','Chosen source image/audio capture: '+SpectralNoteContextReview.summaryText(b.rasterAudioContextSummary.after),'muted'),
                    el('p',SpectralNoteContextReview.detailText(b.rasterAudioContextSummary.after),'muted'));
            }
            for(const record of b.records){
                const item=el('div',null,'decision');
                append(item,el('h3',record.kind+' '+(record.id??'#'+record.ordinal)+' · '+labels[record.status]),
                    el('p','Preserved branch '+(record.payloadScope==='own-tags'?'own tags':'payload')+' SHA-256 '+record.payloadSha256,'hash'));
                showStyledExplanation(item,record);
                showNoteContext(item,record.noteContextBefore,'Original branch note context');
                showNoteContext(item,record.noteContextAfter,'Chosen source note context');
                SpectralNoteContextReview.appendMediaEvidence(item,record.mediaContextBefore,'Original branch media capture');
                SpectralNoteContextReview.appendMediaEvidence(item,record.mediaContextAfter,'Chosen source media capture');
                if(record.notePreview!==undefined)append(item,el('p','Original note preview (bounded; not a review attestation)','muted'),el('pre',record.notePreview));
                if(record.flags.mappingUncertain)append(item,el('p','Nonunique source boundary or oversized context; inspect the original.','warn'));
                for(const [key,title] of [['before','Original branch'],['after','Chosen source']]){
                    const c=record[key];
                    if(c)details(item,title+' · lines '+c.firstLine+'–'+c.lastLine+(c.previewTruncated?' (abbreviated)':''),c.preview);
                    else item.append(el('p',title+': bounded raw context unavailable.','warn'));
                }
                d.append(item);
            }
            if(b.omitted)d.append(el('p',b.omitted+' lower-priority records omitted from bounded display; summary and digest cover all.','muted'));
            contextSection.append(d);
        }
    }
    const context=section('Rich changes and context to inspect');
    append(context,el('p','These are decisions on the original inputs. A preserved attachment does not prove its explanation is still correct.','muted'));
    const decisionTotal=data.richDecisionsTotal??data.richDecisions.length;
    const list=el('details'),sum=el('summary',decisionTotal+' classified rich decisions');
    list.append(sum);
    // Native host pre-bounds the delivered decision list; offline CLI
    // keeps every decision. Choices and source/provenance proofs are
    // unaffected by this display-only subset.
    const decisions=bridge?data.richDecisions.slice(0,80):data.richDecisions;
    for(const d of decisions){
        const a=d.base??d.left?.item??d.right?.item??{},item=el('div',null,'decision');
        append(item,el('h3',d.type+' · '+(a.kind??'record')+' '+(a.id??'')),el('p',d.reason,'muted'));
        if(bridge){
            const cards=el('div',null,'cards'),audioRows={},payloadRows={};
            for(const side of ['base','left','right']){
                const record=side==='base'?d.base:d[side]?.item,card=el('div',null,'choice');
                card.append(el('h3',({base:'Ancestor',left:'Left',right:'Right'}[side])));
                if(record){
                    append(card,el('p',record.kind+' '+(record.id??'#'+record.ordinal)),el('p','SHA-256 '+record.rawHash,'hash'));
                    if(record.anchor?.sourceMappingUnique)navButton(card,side,{kind:'annotation',ordinal:record.ordinal},'Inspect source anchor');
                    showStyledExplanation(card,record,side==='base'?null:d.base);
                    showNoteContext(card,record.noteContext);
                    SpectralNoteContextReview.appendMediaEvidence(card,record.mediaContext);
                    if(record.notePreview!==undefined)card.append(el('pre',record.notePreview));
                    if(['svg','img','audio','attachment','video'].includes(record.kind)){
                        const row=data.webview.branches[side].richItems.find(x=>x.ordinal===record.ordinal&&x.rawHash===record.rawHash);
                        if(record.kind==='svg')showThumbnail(card,row);else if(record.kind==='img')showRaster(card,row);else if(record.kind==='audio'){showAudio(card,row);audioRows[side]=row;}else {showEmbeddedPayload(card,row);payloadRows[side]=row;}
                    }
                }else card.append(el('p',side==='base'?'No ancestor record':d[side]?.kind??'Absent','muted'));
                cards.append(card);
            }
            item.append(cards);compareBranchAudio(item,audioRows);compareEmbeddedBranches(item,payloadRows);
        }else for(const side of ['base','left','right']){
            const record=side==='base'?d.base:d[side]?.item;
            if(record?.styledExplanation){
                const sub=el('div',null,'choice');
                sub.append(el('h3',({base:'Ancestor',left:'Left branch',right:'Right branch'}[side])));
                showStyledExplanation(sub,record,side==='base'?null:d.base);item.append(sub);
            }else if(side!=='base'&&record?.notePreview!==undefined)append(item,el('p',side+': '+record.notePreview));
        }
        list.append(item);
    }
    if(decisions.length<decisionTotal)list.append(el('p',(decisionTotal-decisions.length)+' lower-priority records omitted from this bounded visual list.','muted'));
    context.append(list);
    if(data.complete){
        previewSection=section('Verified exact output');
        append(previewSection,el('p','Source: '+data.complete.sourceBytes+' bytes · '+data.complete.sourceSha256,'hash'),
            el('p','Companion: '+data.complete.companionBytes+' bytes · '+data.complete.companionSha256,'hash'));
        if(data.webview?.output)previewSection.append(overviewCard(data.webview.output,'Verified merged source and rich overview'));
        if(data.webview?.output&&data.webview.renderedLanePaging===true&&typeof SpectralRenderedSourceLane!=='undefined'){
            const pane=el('section');previewSection.append(pane);
            const ctrl=SpectralRenderedSourceLane.install(document,pane,{bridge,session:data.webview.session,revision:data.webview.revision,
                branches:{merged:data.webview.output},labels:{merged:'Verified merged rich document (not saved)'},scopes:['merged'],
                mode:'merge',openLabel:'Open merged source-aligned preview',staticSvg:SIPStaticSvg,raster:SpectralReviewRaster,canRequest:()=>!dirty&&!submitting,canRender:()=>!dirty});
            renderedLaneHandlers.push(ctrl.message);
        }
        details(previewSection,'Open exact compiler-visible source',data.complete.source);
        details(previewSection,'Open exact companion as inert HTML text',data.complete.companion);
        append(previewSection,el('p','Input scripts and active markup are preserved as text, not executed or sanitized. Review context before opening an exported companion.','warn'));
    }
    const actions=section('Next action'),bar=el('div',null,'bar');
    notice=el('p');notice.setAttribute('role','status');notice.setAttribute('aria-live','polite');

    if(choices){
        downloadChoices=el('button',bridge?'Apply choices to preview':data.relocation?'Download relocation choices.json':data.indexConflict?'Download index choices.json':data.history?'Download historical choices.json':'Download choices.json');downloadChoices.type='button';
        downloadChoices.addEventListener('click',()=>{
            if(bridge){
                if(submitting)return;submitting=true;updates();
                bridge.postMessage({type:'applyChoices',session:data.webview.session,revision:data.webview.revision,choices});
            }else if(data.relocation)download({...data.relocation.choicesTemplate,combined:choices},'relocation-choices.json');
            else if(data.indexConflict)download({format:'spectral-git-index-merge-choices-v1',indexBindingSha256:data.indexConflict.bindingSha256,choices},'index-conflict-choices.json');
            else if(data.history)download({format:'spectral-git-merge-choices-v1',historyBindingSha256:data.history.bindingSha256,choices},'historical-choices.json');
            else download(choices,'choices.json');
        });bar.append(downloadChoices);
    }
    if(data.approvalTemplate&&data.complete&&!data.webview?.previewOnly){
        const label=el('label');approvalCheck=el('input');approvalCheck.type='checkbox';
        append(label,approvalCheck,document.createTextNode(' I reviewed both exact outputs and the new destination.'));
        const dest=data.approvalTemplate;
        append(actions,el('p','New directory: '+dest.directory,'hash'),el('p',dest.sourceName+' + '+dest.companionName),label);
        if(data.indexConflict)append(actions,el('p','Index binding SHA-256 '+dest.indexBindingSha256,'hash'),el('p','New outside-repository folder only; native confirmation follows. No Git application.','muted'));
        if(data.history)append(actions,el('p','Pinned history binding SHA-256 '+dest.historyBindingSha256,'hash'),el('p','New outside-repository folder only; native confirmation follows.','muted'));
        if(dest.explicitDeletionEvidenceSha256)append(actions,el('p','Explicit deletion choice proof SHA-256 '+dest.explicitDeletionEvidenceSha256,'hash'));
        if(dest.explicitAdditionEvidenceSha256)append(actions,el('p','Explicit competing-addition choice proof SHA-256 '+dest.explicitAdditionEvidenceSha256,'hash'));
        if(dest.explicitOrderedAdditionEvidenceSha256)append(actions,el('p','Explicit ordered-addition proof SHA-256 '+dest.explicitOrderedAdditionEvidenceSha256,'hash'));
        if(data.relocation)append(actions,el('p','Identity binding SHA-256 '+dest.identityBindingSha256,'hash'),el('p','Normalized identity proof SHA-256 '+dest.normalizationSha256,'hash'),
            el('p','Historical URI is kept as metadata only; it is not an export path.','muted'));
        approveButton=el('button',bridge?'Export verified pair':'Download approval.json');approveButton.type='button';approveButton.disabled=true;
        approvalCheck.addEventListener('change',updates);
        approveButton.addEventListener('click',()=>{
            if(dirty||submitting||!approvalCheck.checked)return;
            if(bridge){submitting=true;updates();bridge.postMessage({type:'confirmExport',session:data.webview.session,revision:data.webview.revision,approved:true});}
            else download({...dest,approved:true},'approval.json');
        });
        bar.append(approveButton);
    }
    if(bridge){
        if(data.webview.exported){
            const o=data.webview.exported;
            append(actions,el('p','Exported new verified pair: '+o.directory,'badge'),el('p',o.sourceName+' + '+o.companionName+' + '+o.receiptName));
        }
        if(data.complete&&!data.webview.previewOnly){
            prepareExportButton=el('button',data.approvalTemplate?'Choose another export folder':'Prepare export to new folder');prepareExportButton.type='button';
            prepareExportButton.addEventListener('click',()=>{
                if(dirty||submitting)return;submitting=true;updates();
                bridge.postMessage({type:'prepareExport',session:data.webview.session,revision:data.webview.revision});
            });bar.append(prepareExportButton);
        }
        if(data.webview.fidelityMergeAvailable===true){
            fidelityButton=el('button','Open rich merge layout (experimental)');fidelityButton.type='button';
            fidelityButton.addEventListener('click',()=>{
                if(dirty||submitting)return;
                fidelityOpened=true;
                bridge.postMessage({type:'openFidelityMerge',session:data.webview.session,revision:data.webview.revision});
            });bar.append(fidelityButton);
        }
        const check=el('button',data.indexConflict?'Recheck selected index stages':data.history?'Recheck captured blobs':'Recheck original files');check.type='button';
        const requestCheck=()=>bridge.postMessage({type:'checkInputs',session:data.webview.session,revision:data.webview.revision});
        check.addEventListener('click',requestCheck);bar.append(check);
        globalThis.addEventListener('message',event=>{
            const m=event.data;
            if(!m||m.session!==data.webview.session||m.revision!==data.webview.revision)return;
            for(const handle of renderedLaneHandlers)handle(m);
            if(m.type==='mergeReviewAuditResult'&&auditPending&&auditNotice){
                auditPending=false;submitting=false;updates();auditNotice.textContent=String(m.message??'');
            }
            if(m.type==='mergeReviewError'||m.type==='mergeReviewReset'){
                if(auditPending&&auditNotice){auditPending=false;auditNotice.textContent=String(m.message??'');}
                submitting=false;updates();notice.textContent=m.message;
            }
            if(m.type==='mergeReviewChecked'&&!submitting){updates();notice.textContent=m.message+' '+notice.textContent;}
        });
        append(actions,bar,notice,el('p',data.relocation?(data.webview.relocationExportOnly?'Choices bind original history and the explicit native identity. Only a new isolated pair after separate native approval; no audit or original writes.':'Choices are bound to original pinned history and the explicitly selected identity. Preview-only; no audit, export or original writes.'):data.indexConflict?(data.webview.indexExportOnly?'Choices bind the six exact selected stages. Export only to a new outside-repository folder after explicit native confirmation. No checkout, adoption or original writes.':'Choices are verified against the six selected unmerged index blobs and live stage identity. Preview only; no checkout, export, adoption or original writes.'):data.webview.previewOnly?'Choices are verified against the six pinned committed blobs. Historical preview only; no checkout or output is written. The optional audit is a separate new JSON file.':data.history?'Historical choices are verified against all six pinned committed blobs. Export requires a new folder outside the repository and explicit native confirmation. Git checkout and history are never modified.':'Choices are resolved in the extension host against the original six snapshots. Export requires preparing a new folder and explicit native confirmation; original inputs are never written.','muted'));
        updates();requestCheck();
    }else{
        append(actions,bar,notice,el('p',data.relocation?'Downloaded relocation JSON binds the original pinned history and explicitly selected identity. Rerun spectral-git-relocated-merge-review.cjs on the same paths with --choices relocation-choices.json --page. No checkout, output or original file is written.':data.indexConflict?'Downloaded JSON binds the exact six selected index stages. Rerun spectral-git-index-review.cjs with the same source path and --choices index-conflict-choices.json --page. Nothing is applied or written.':data.history?'Downloaded JSON binds the exact pinned commit/blob history. Rerun spectral-git-merge-review.cjs with the same resolved commit IDs and --choices historical-choices.json --page. No checkout or original file is written.':'Downloaded JSON is a proposed local choice or approval. Run the CLI again on the same original six files; it recomputes and verifies everything. No original file is written here.','muted'));
        updates();
    }
})();
