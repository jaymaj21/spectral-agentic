'use strict';
(() => {
    const data=JSON.parse(document.getElementById('review-data').textContent);
    const root=document.getElementById('review'),bridge=data.session?acquireVsCodeApi():null;
    let handlePageMessage=()=>{},handleContextPageMessage=()=>{},handleRenderedLaneMessage=()=>{};
    const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined&&text!==null)n.textContent=String(text);if(cls)n.className=cls;return n;};
    const append=(p,...xs)=>{p.append(...xs);return p;};
    const section=title=>{const s=el('section');s.append(el('h2',title));root.append(s);return s;};
    const details=(p,title,text)=>{const d=el('details');append(d,el('summary',title),el('pre',text));p.append(d);return d;};
    const labels=data.workingComparison?{left:'Git baseline / committed',right:'Saved working copy / disk'}:{left:'Left / earlier',right:'Right / later'};
    const status=section('Comparison summary'),g=data.diagnostics;
    append(status,el('p',data.notice,'muted'),el('p','Input comparison SHA-256 '+data.inputId,'hash'),
        el('p',data.source.status==='changed'?'Compiler-visible source changed ('+data.source.count+' raw hunks)':data.source.status==='unchanged'?'Compiler-visible source unchanged':'Source changed or diff unavailable: inspect exact inputs','badge'),
        el('p',data.rich?'Rich records: '+Object.entries(data.rich.summary).map(([k,v])=>k+'='+v).join(' · '):'Rich comparison unavailable.'),
        el('p','Rich summary flags for anchor, context and order can overlap.','muted'),
        el('p',g.companionBytesChanged?'Full companion bytes differ':'Full companion bytes unchanged'),
        el('p',g.outer.status==='different-shell'?'Outer companion shell differs, outside the editor div; inspect originals.':g.outer.status==='same-shell'?'Verified common outer shell (source metadata and save timestamp excluded).':'Outer companion shell unverified.'),
        g.outer.savedAtChanged?el('p','Declared save timestamp differs (not authorship evidence).','muted'):el('span'),
        g.classificationVerified?el('p','Both source projections and bounded inventories verified; correspondence remains diagnostic.','muted'):el('p','Rich source projection, identity or metadata evidence is incomplete. Treat findings as provisional.','warn'));
    if(g.unclassifiedMarkupChange)status.append(el('p','Unclassified editor markup changed despite unchanged source. Do not treat as identical.','warn'));
    for(const side of ['left','right']){
        const d=g[side];
        if(d.metadataMatchesFile===false)status.append(el('p',labels[side]+': declared metadata disagrees with authoritative saved source.','warn'));
        for(const w of d.warnings.slice(0,30))status.append(el('p',labels[side]+': '+w,'warn'));
        if(d.warnings.length>30)status.append(el('p','Additional '+(d.warnings.length-30)+' warnings not displayed.','warn'));
    }
    if(data.history){
        const history=section('Pinned Git history');
        append(history,el('p','Committed blobs only. No current checkout source is used.','badge'),el('p','History evidence SHA-256 '+data.history.evidenceSha256,'hash'));
        if(data.history.pathMapping)history.append(el('p','Paths selected independently; no automatic rename detection.','badge'));
        const safe=x=>JSON.stringify(x).replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
        for(const side of ['left','right']){
            const h=data.history[side];
            append(history,el('h3',labels[side]),el('p','Requested '+safe(h.requested)+' · commit '+h.commit,'hash'),
                el('p','Source '+safe(h.source.path)+' · blob '+h.source.blob,'hash'),
                el('p','Companion '+safe(h.companion.path)+' · blob '+h.companion.blob,'hash'));
        }
    }
    if(data.workingComparison){
        const w=data.workingComparison,sectionGit=section('Committed baseline and saved working copy');
        if(w.pathMapping){
            const safe=x=>JSON.stringify(x).replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
            append(sectionGit,el('p','Paths selected independently; no automatic rename detection.','badge'),
                el('p','Baseline source '+safe(w.baseline.source.path)+'; companion '+safe(w.baseline.companion.path),'hash'),
                el('p','Saved source '+safe(w.working.source.path)+'; companion '+safe(w.working.companion.path),'hash'));
        }
        append(sectionGit,el('p','Committed baseline '+w.baseline.commit+' · exact saved working files only (not staged or unsaved)','badge'),
            el('p','Baseline source blob '+w.baseline.source.blob,'hash'),el('p','Baseline companion blob '+w.baseline.companion.blob,'hash'),
            el('p','Saved source SHA-256 '+w.working.source.sha256,'hash'),el('p','Saved companion SHA-256 '+w.working.companion.sha256,'hash'),
            el('p','Mixed comparison evidence SHA-256 '+w.bindingSha256,'hash'));
    }
    const live=el('p',bridge?(data.workingComparison?'Pinned baseline; saved working files invalidate the review when changed.':data.history?'Pinned captured blobs; ref movements and checkout edits do not change this review.':'Saved snapshots; recheck if the originals change.'):(data.offline===true?'Offline captured snapshot; no live extension host.':'Offline illustrative snapshot; no live extension host.'),'muted');
    live.setAttribute('role','status');live.setAttribute('aria-live','polite');status.append(live);
    if(bridge){
        const check=el('button',data.workingComparison?'Recheck saved working files':data.history?'Recheck captured blobs':'Recheck original files');check.type='button';
        const request=()=>bridge.postMessage({type:'checkDiffInputs',session:data.session,revision:data.revision});
        check.addEventListener('click',request);status.append(check);
        let auditPending=false,auditLive=null,auditButtons=[];
        if(data.fidelityReviewAvailable===true){
            const richLayout=el('button','Open rich layout comparison (experimental)');richLayout.type='button';
            richLayout.addEventListener('click',()=>bridge.postMessage({type:'openFidelityDiff',session:data.session,revision:data.revision}));
            status.append(richLayout);
        }
        if(g.classificationVerified){
            const bar=el('div',null,'bar');
            auditLive=el('p','Complete annotation checklist includes added, removed, matched and ambiguous records, not just displayed rows. Separate from source changes.','muted');
            auditLive.setAttribute('role','status');auditLive.setAttribute('aria-live','polite');
            for(const [text,type] of [['Save complete annotation audit','saveDiffAnnotationAudit'],['Check review declarations','checkDiffAnnotationDeclarations']]){
                const b=el('button',text);b.type='button';auditButtons.push(b);
                b.addEventListener('click',()=>{
                    if(auditPending)return;
                    auditPending=true;auditButtons.forEach(x=>x.disabled=true);
                    auditLive.textContent='Recomputing complete exact comparison…';
                    bridge.postMessage({type,session:data.session,revision:data.revision});
                });bar.append(b);
            }
            append(status,bar,auditLive);
        }
        globalThis.addEventListener('message',event=>{
            const m=event.data;
            if(!m||m.session!==data.session||m.revision!==data.revision)return;
            if(m.type==='diffInputsChecked')live.textContent=m.message;
            handlePageMessage(m);handleContextPageMessage(m);handleRenderedLaneMessage(m);
            if(auditPending&&auditLive&&['diffAuditResult','diffAuditError','diffAuditReset'].includes(m.type)){
                auditPending=false;auditButtons.forEach(x=>x.disabled=false);auditLive.textContent=String(m.message??'');
            }
        });
        request();
    }
    function navButton(p,side,target,text){
        if(!bridge)return;
        const b=el('button',text);b.type='button';
        b.addEventListener('click',()=>bridge.postMessage({type:'openDiffSource',session:data.session,revision:data.revision,side,target}));
        p.append(b);
    }
    let serial=0;
    function showThumbnail(parent,row){
        const t=row?.thumbnail;
        if(t?.state!=='static'){parent.append(el('p',t?.state==='budget'?'Diagram preview omitted by safe display budget.':'Static diagram unavailable; original payload remains intact.','muted'));return;}
        try{
            if(t.sourceHash!==row.rawHash)throw Error('digest mismatch');
            const tree=JSON.parse(JSON.stringify(t.tree)),id='diff-thumbnail-'+(++serial);
            const attr=tree.attrs.find(a=>a[0]==='id');if(!attr)throw Error('identity');attr[1]=id;
            const node=SIPStaticSvg.createStaticSvgNode(document,tree,id),box=el('div',null,'diagram-thumbnail');
            box.append(node);append(parent,box,el('p','Safe static preview'+(t.approximate?' (layout/typography may differ)':'')+'; original bytes unchanged.','muted'));
        }catch{parent.append(el('p','Diagram could not be safely rendered.','warn'));}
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
    function pairedAudioRow(side,record,pageRequest){
        if(record?.kind!=='audio')return null;
        return pageRequest!==null?record:data.branches[side].richItems.find(x=>x.ordinal===record.ordinal&&x.rawHash===record.rawHash);
    }
    function showAudioComparison(parent,left,right){
        if(left?.audioPreview?.state!=='waveform'||right?.audioPreview?.state!=='waveform')return;
        try{
            const c=SpectralReviewAudio.compare(left.audioPreview,left.rawHash,right.audioPreview,right.rawHash),box=el('div',null,'audio-comparison');
            append(box,el('h4','Before / after audio evidence'),...SpectralReviewAudio.describe(c).map(t=>el('p',t,'muted')));parent.append(box);
        }catch{parent.append(el('p','Audio comparison evidence failed closed. Original audio remains unchanged.','warn'));}
    }
    function passiveRow(side,record,pageRequest){
        if(!['attachment','video'].includes(record?.kind))return null;
        return pageRequest!==null?record:data.branches[side].richItems.find(x=>x.ordinal===record.ordinal&&x.rawHash===record.rawHash);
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
    function showEmbeddedComparison(parent,left,right){
        if(left?.embeddedPayload?.state!=='embedded-bytes'||right?.embeddedPayload?.state!=='embedded-bytes'||left.kind!==right.kind)return;
        try{
            const c=SpectralReviewPayload.compare(left.embeddedPayload,left.rawHash,right.embeddedPayload,right.rawHash,left.kind);
            append(parent,el('h4','Before / after embedded payload'),...c.map(t=>el('p',t,'muted')));
        }catch{parent.append(el('p','Embedded comparison evidence failed closed.','warn'));}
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
    function card(side,row,{overview=false,pageRequest=null}={}){
        const p=el('div',null,'choice');p.append(el('h3',labels[side]));
        if(!row){p.append(el('p','No corresponding record in this comparison.','muted'));return p;}
        const loc=row.sourceLocation??row.anchor?.sourceStartLocation;
        const point=loc?'source '+loc.line+'.'+loc.column:'projected '+(row.anchor?.line??row.line)+'.'+(row.anchor?.column??row.column);
        append(p,el('h3',row.kind+' '+(row.id??'#'+row.ordinal)),el('p',point+' · '+(row.rawHashScope??'payload')+' SHA-256 '+row.rawHash,'hash'));
        if((row.sourceLocation||row.anchor?.sourceMappingUnique)&&loc&&Number.isSafeInteger(row.sourceOffset??row.anchor?.sourceStartRange?.[0]))navButton(p,side,pageRequest===null?{kind:'annotation',ordinal:row.ordinal}:{kind:'paged-annotation',requestId:pageRequest,ordinal:row.ordinal},'Inspect source anchor');
        if(row.styledExplanation){
            const explanation=row.styledExplanation;
            append(p,el('p','Verified canonical styled explanation (SVG-backed)','muted'),
                el('pre',explanation.text),el('p','Style: '+JSON.stringify(explanation.style),'muted'));
        }
        if(row.typedLink?.format==='spectral-passive-typed-link-v1'&&row.typedLink.passive===true){
            const link=row.typedLink;
            append(p,el('p','Passive reference link · review only, never opened','muted'),el('pre',link.label),
                el('pre',link.target?.kind==='https'?link.target.url:'Editor ID: '+link.target?.id));
        }
        if(row.noteContext){
            const c=row.noteContext,matched=c.sourceText==='matches-declaration'&&c.identityAndPayload==='matches-declaration';
            p.append(el('p',c.declared?'Captured note context (advisory): source text '+c.sourceText+'; identity/payload '+c.identityAndPayload+'. Not proof of correctness or authorship.':'Malformed note context declaration; inspect original.',''+(matched?'muted':'warn')));
            SpectralNoteContextReview.appendLocalEvidence(p,c);
        }
        SpectralNoteContextReview.appendMediaEvidence(p,row.mediaContext);
        if(row.notePreview!==null&&row.notePreview!==undefined)p.append(el('pre',row.notePreview));
        else if(['svg','img','audio'].includes(row.kind)){
            const found=overview||pageRequest!==null?row:data.branches[side].richItems.find(x=>x.ordinal===row.ordinal&&x.rawHash===row.rawHash);
            if(row.kind==='svg')showThumbnail(p,found);else if(row.kind==='img')showRaster(p,found);else showAudio(p,found);
        }else if(['attachment','video'].includes(row.kind))showEmbeddedPayload(p,overview?row:passiveRow(side,row,pageRequest));
        else p.append(el('p','Record inventory only; no original active content loaded.','muted'));
        if(row.attributeSummary&&!overview)details(p,'Bounded attribute evidence',JSON.stringify(row.attributeSummary,null,2));
        return p;
    }
    // Install the same bounded, explicitly requested page interaction
    // in independent rich-change and context lanes. Each instance owns
    // its own request sequence and ignores messages from the other lane.
    function installCompletePager({section,rows,filter,search,count,paging,kind,label,hintText,refresh,makeRow}){
        search.maxLength=paging.maxQuery;
        const bar=el('div',null,'bar'),hint=el('p',hintText,'muted');
        const submit=el('button','Search all '+paging.total+' '+label),prev=el('button','Previous '+kind+' page'),next=el('button','Next '+kind+' page'),back=el('button','Back to initial '+label);
        // Preserve the original rich-page control labels.
        if(kind==='change'){prev.textContent='Previous page';next.textContent='Next page';back.textContent='Back to initial changes';}
        for(const b of [submit,prev,next,back])b.type='button';
        prev.disabled=true;next.disabled=true;back.disabled=true;
        const pageStatus=el('p','Complete search not started.','muted'),results=el('div');
        pageStatus.setAttribute('role','status');pageStatus.setAttribute('aria-live','polite');
        bar.append(submit,prev,next,back);
        if(typeof section.insertBefore==='function'){
            const before=rows[0]?.row??null;
            for(const x of [hint,bar,pageStatus,results])section.insertBefore(x,before);
        }else append(section,hint,bar,pageStatus,results);
        let sequence=0,pending=null,current=null;
        const updateButtons=()=>{
            submit.disabled=!!pending;back.disabled=!pending&&!current;
            prev.disabled=!!pending||!current||current.page===0;
            next.disabled=!!pending||!current||current.page+1>=current.pages;
        };
        const resetPage=()=>{
            pending=null;current=null;results.replaceChildren();
            pageStatus.textContent='Complete search not started for these filters.';updateButtons();
        };
        const changed=()=>{resetPage();refresh();};
        const requestPage=page=>{
            if(pending)return;
            if(sequence>=0x7fffffff){pageStatus.textContent='Reopen the comparison to continue searching.';return;}
            const query=String(search.value??'');
            if(query.length>paging.maxQuery){pageStatus.textContent='Search is too long.';return;}
            pending={requestId:++sequence,filter:filter.value,query,page};
            current=null;results.replaceChildren();pageStatus.textContent='Searching all '+label+'…';
            count.textContent='Complete search in progress.';rows.forEach(x=>{x.row.hidden=true;});updateButtons();
            bridge.postMessage({type:kind==='change'?'requestDiffChangePage':'requestDiffContextPage',session:data.session,revision:data.revision,...pending});
        };
        submit.addEventListener('click',()=>requestPage(0));
        prev.addEventListener('click',()=>{if(current&&current.page>0)requestPage(current.page-1);});
        next.addEventListener('click',()=>{if(current&&current.page+1<current.pages)requestPage(current.page+1);});
        back.addEventListener('click',changed);
        search.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault?.();requestPage(0);}});
        const message=m=>{
            if(!pending)return;
            if(m.type===(kind==='change'?'diffChangePageError':'diffContextPageError')&&m.requestId===pending.requestId){
                pending=null;current=null;results.replaceChildren();pageStatus.textContent=String(m.message??'Page unavailable.');
                refresh();updateButtons();return;
            }
            if(m.type!==(kind==='change'?'diffChangePage':'diffContextPage'))return;
            const p=m.page;
            if(!p||p.inputId!==data.inputId||p.requestId!==pending.requestId||p.filter!==pending.filter||p.query!==pending.query||p.page!==pending.page||
                p.pageSize!==paging.pageSize||p.total!==paging.total||!Number.isSafeInteger(p.matched)||p.matched<0||p.matched>p.total||
                p.pages!==Math.ceil(p.matched/p.pageSize)||p.page>=Math.max(1,p.pages)||!Array.isArray(p.rows)||
                p.rows.length!==Math.min(p.pageSize,Math.max(0,p.matched-p.page*p.pageSize)))return;
            pending=null;current=p;rows.forEach(x=>{x.row.hidden=true;});
            try{results.replaceChildren(...p.rows.map(r=>makeRow(r,p.requestId)));}
            catch{current=null;results.replaceChildren();pageStatus.textContent='Page could not be rendered safely.';refresh();updateButtons();return;}
            const range=p.matched?(p.page*p.pageSize+1)+'–'+(p.page*p.pageSize+p.rows.length):'0';
            const scope=kind==='change'?'classified changes':'matched context records';
            pageStatus.textContent=range+' of '+p.matched+' matching '+label+' (all '+p.total+' '+scope+' searched).';
            count.textContent=p.matched?'Complete search · page '+(p.page+1)+' of '+p.pages:'No matching '+scope+'.';
            updateButtons();
        };
        return {resetPage,message};
    }
    if(bridge&&data.renderedLanePaging===true&&typeof SpectralRenderedSourceLane!=='undefined'){
        const pane=section('Source-aligned rich document preview');
        const lane=SpectralRenderedSourceLane.install(document,pane,{bridge,session:data.session,revision:data.revision,branches:data.branches,
            labels,scopes:['left','right'],mode:'diff',staticSvg:SIPStaticSvg,raster:SpectralReviewRaster});
        handleRenderedLaneMessage=lane.message;
    }
    const inputs=section('Side-by-side source snapshots'),sourcePair=el('div',null,'diff-pair');
    for(const side of ['left','right']){
        const b=data.branches[side],p=el('div',null,'choice');
        append(p,el('h3',labels[side]),el('p',b.sourceName,'hash'),el('p','Source SHA-256 '+b.sourceSha256,'hash'),
            el('p',b.companionName,'hash'),el('p','Companion SHA-256 '+b.companionSha256,'hash'),
            el('p',b.sourceBytes+' source bytes · '+b.annotationCount+' annotation records · '+b.diagramThumbnails+' safe SVG previews'),
            el('pre',b.sourcePreview));
        navButton(p,side,null,data.workingComparison?(side==='left'?'Open committed baseline source':'Open saved working source'):'Open '+side+(data.history?' committed source':' source'));
        if(b.sourceTruncated)p.append(el('p',data.history?'Source preview abbreviated; inspect captured committed source.':'Source preview abbreviated; inspect original file.','warn'));
        SpectralNoteContextReview.render(p,b.noteContextReview,{label:labels[side]+' captured note context',
            navigate:(parent,row)=>navButton(parent,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor')});
        SpectralNoteContextReview.render(p,b.mediaContextReview,{scope:'svg',label:labels[side]+' captured SVG/styled context',
            navigate:(parent,row)=>navButton(parent,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor')});
        SpectralNoteContextReview.render(p,b.rasterAudioContextReview,{scope:'media',label:labels[side]+' captured image/audio context',
            navigate:(parent,row)=>navButton(parent,side,{kind:'annotation',ordinal:row.ordinal},'Inspect source anchor')});
        const inventory=el('details');inventory.append(el('summary','Notes/media in editor order ('+b.richItems.length+' displayed)'));
        for(const row of b.richItems)inventory.append(card(side,row,{overview:true}));
        if(b.richItemsOmitted)inventory.append(el('p',b.richItemsOmitted+' notes/media omitted by bounded display.','muted'));
        p.append(inventory);sourcePair.append(p);
    }
    inputs.append(sourcePair);
    const src=section('Source-only differences');
    if(data.source.status==='unavailable')src.append(el('p',data.source.reason,'warn'));
    for(const [index,h] of (data.source.hunks??[]).entries()){
        const row=el('div',null,'decision'),pair=el('div',null,'diff-pair');
        append(row,el('h3','Left offsets '+h.start+'–'+h.end+' → right '+h.targetStart+'–'+h.targetEnd));
        for(const side of ['left','right']){
            const v=side==='left'?h.before:h.after,c=side==='left'?h.beforeContext:h.afterContext,p=el('div',null,'choice');
            append(p,el('h3',side==='left'?'− Left':'＋ Right'),el('pre',v.preview||'(empty)',side==='left'?'source-remove':'source-add'),
                el('p',v.length+' UTF-16 units · SHA-256 ('+v.hashEncoding+') '+v.sha256+(v.truncated?' (abbreviated)':''),'hash'),
                el('p','Raw line '+c.line+', UTF-16 column '+c.column,'muted'));
            if(v.scalarBoundaryWarning)p.append(el('p','Range splits a Unicode scalar; hash is exact UTF-16LE code units, inspect surrounding source.','warn'));
            navButton(p,side,{kind:'source-hunk',index},'Open '+side+' hunk');
            details(p,'Surrounding raw lines '+c.firstLine+'–'+c.lastLine+(c.truncated?' (abbreviated)':''),c.preview);pair.append(p);
        }
        row.append(pair);src.append(row);
    }
    if(data.source.status==='unchanged')src.append(el('p','No raw source edits.'));
    if(data.source.omitted)src.append(el('p',data.source.omitted+' additional hunks omitted by display budget.','warn'));
    const rich=section('Rich-layer changes');
    if(!data.rich)rich.append(el('p','No verified rich comparison available. Inspect source and original companions.','warn'));
    else{
        const selector=el('select');selector.setAttribute('aria-label','Filter rich differences');
        for(const [v,t] of [['all','All changes'],['media','Notes, links and media'],['modified','Modified payloads'],['addedremoved','Added / removed'],['anchor','Anchor / order / context'],['structure','Formatting / structure / opaque'],['serialization','Serialization only']]){
            const o=el('option',t);o.value=v;selector.append(o);
        }
        selector.value='all';
        const search=el('input');search.type='search';search.setAttribute('aria-label','Search rich differences');search.placeholder='Search ID, type, note or styled explanation text';
        const label=el('label');append(label,document.createTextNode('Filter: '),selector);
        const count=el('p',null,'muted');count.setAttribute('role','status');
        append(rich,label,search,count);const rows=[];
        function changeRow(c,pageRequest=null){
            const row=el('div',null,'decision'),pair=el('div',null,'diff-pair'),a=c.before??c.after;
            append(row,el('h3',c.type+' · '+c.kind+' '+(a?.id??'#'+a?.ordinal)),
                el('p','Correspondence: '+(c.method??'unpaired addition/removal')+
                    (c.anchorChanged?' · anchor changed':'')+(c.contextChanged?' · context changed':'')+(c.orderChanged?' · order changed':''),'muted'),
                append(pair,card('left',c.before,{pageRequest}),card('right',c.after,{pageRequest})));
            if(c.before?.styledExplanation&&c.after?.styledExplanation){
                const b=c.before.styledExplanation,a=c.after.styledExplanation;
                const changedStyles=Object.keys(b.style).filter(k=>b.style[k]!==a.style[k]);
                row.append(el('p','Styled explanation: literal text '+(b.text===a.text?'unchanged':'changed')+
                    ' · '+(changedStyles.length?'style changed: '+changedStyles.join(', '):'style unchanged'),'muted'));
            }
            if(c.before?.kind==='audio'&&c.after?.kind==='audio')showAudioComparison(row,pairedAudioRow('left',c.before,pageRequest),pairedAudioRow('right',c.after,pageRequest));
            if(['attachment','video'].includes(c.before?.kind)&&c.before.kind===c.after?.kind)showEmbeddedComparison(row,passiveRow('left',c.before,pageRequest),passiveRow('right',c.after,pageRequest));
            for(const x of c.attributeChanges??[])details(row,'Attribute '+x.name,JSON.stringify({before:x.before,after:x.after},null,2));
            return row;
        }
        for(const c of data.rich.changes){const row=changeRow(c);rich.append(row);rows.push({row,c});}
        const refresh=()=>{
            let n=0;const q=(search.value??'').toLowerCase();
            for(const {row,c} of rows){
                const v=selector.value,media=c.category==='annotation'&&c.kind!=='formatting';
                const show=(v==='all'||v==='media'&&media||v==='modified'&&c.type==='modified'||v==='addedremoved'&&['added','removed'].includes(c.type)||
                    v==='anchor'&&(c.anchorChanged||c.contextChanged||c.orderChanged)||v==='structure'&&!media||v==='serialization'&&c.type==='serialization-only')&&
                    (!q||[c.type,c.kind,c.before?.id,c.after?.id,c.before?.notePreview,c.after?.notePreview,c.before?.typedLink?.label,c.after?.typedLink?.label,c.before?.typedLink?.target?.url??c.before?.typedLink?.target?.id,c.after?.typedLink?.target?.url??c.after?.typedLink?.target?.id,c.before?.styledExplanation?.text,c.after?.styledExplanation?.text,c.before?.styledExplanation?JSON.stringify(c.before.styledExplanation.style):'',c.after?.styledExplanation?JSON.stringify(c.after.styledExplanation.style):'',c.method].join(' ').toLowerCase().includes(q));
                row.hidden=!show;if(show)n++;
            }
            count.textContent=n+' of '+rows.length+' displayed changes match. '+data.rich.omitted+' lower-priority changes omitted; summary covers all classified records.';
        };
        const paging=bridge&&data.richPaging?.format==='spectral-rich-change-paging-v1'?data.richPaging:null;
        let resetPage=()=>{};
        const changed=()=>{resetPage();refresh();};
        selector.addEventListener('change',changed);search.addEventListener('input',changed);refresh();
        if(paging){
            const controller=installCompletePager({section:rich,rows,filter:selector,search,count,paging,kind:'change',label:'changes',
                hintText:'Initial search covers the displayed slice only. Search all '+paging.total+' classified changes using bounded note/style previews and IDs (not full attachment payload).',
                refresh,makeRow:changeRow});
            resetPage=controller.resetPage;handlePageMessage=controller.message;
        }
        const ambiguous=section('Ambiguous rich identities');
        append(ambiguous,el('p','Candidates are shown in separate branch lists, not paired by guesswork. No merge or reattachment is performed.','muted'));
        for(const group of data.rich.ambiguous){
            const p=el('div',null,'decision'),pair=el('div',null,'diff-pair');p.append(el('h3',group.kind+' · '+group.reason));
            for(const side of ['left','right']){
                const xs=side==='left'?group.before:group.after,total=side==='left'?group.beforeCount:group.afterCount,col=el('div',null,'choice');
                col.append(el('h3',labels[side]+' · '+total+' candidates'));
                for(const x of xs)col.append(card(side,x));
                if(total>xs.length)col.append(el('p',(total-xs.length)+' additional candidates not displayed.','muted'));
                pair.append(col);
            }
            p.append(pair);ambiguous.append(p);
        }
        if(!data.rich.ambiguous.length)ambiguous.append(el('p','No unpaired ambiguity groups in this result.'));
        if(data.rich.ambiguousOmitted)ambiguous.append(el('p',data.rich.ambiguousOmitted+' more ambiguity groups omitted.','warn'));
    }
    const cx=section('Matched annotation source context'),cr=data.rawContext;
    append(cx,el('p',cr.notice,'muted'),el('p','Context evidence SHA-256 '+cr.evidenceSha256,'hash'),
        el('p',Object.entries(cr.summary).map(([k,v])=>k+'='+v).join(' · ')));
    if(!cr.reliable)cx.append(el('p','Raw context unavailable or projection evidence incomplete; do not infer unchanged context.','warn'));
    const filter=el('select');filter.setAttribute('aria-label','Filter context comparisons');
    for(const [v,t] of [['review','Changed or uncertain context'],['shift','Shifted positions'],['all','All displayed matches']]){
        const o=el('option',t);o.value=v;filter.append(o);
    }
    filter.value=cr.summary.changedContext+cr.summary.uncertain?'review':'all';
    const cl=el('label');append(cl,document.createTextNode('Show: '),filter);cx.append(cl);
    const contextPaging=bridge&&data.contextPaging?.format==='spectral-context-paging-v1'?data.contextPaging:null;
    const contextSearch=contextPaging?el('input'):null;
    if(contextSearch){contextSearch.type='search';contextSearch.setAttribute('aria-label','Search context comparisons');contextSearch.placeholder='Search ID, status, method or bounded source context';cx.append(contextSearch);}
    const ccount=el('p',null,'muted'),crows=[];ccount.setAttribute('role','status');cx.append(ccount);
    function contextRow(r,pageRequest=null){
        const row=el('div',null,'decision'),pair=el('div',null,'diff-pair');
        append(row,el('h3',r.kind+' '+(r.leftId??'#'+r.leftOrdinal)+' → '+(r.rightId??'#'+r.rightOrdinal)+' · '+r.status),
            el('p','Correspondence: '+r.method+(r.flags.candidateCorrespondence?' (candidate only)':'')+
                (r.flags.payloadUnchanged?' · payload unchanged':' · payload changed')+(r.flags.uncertain?' · mapping uncertain':''),'muted'));
        for(const [key,side] of [['before','left'],['after','right']]){
            const c=r[key],p=el('div',null,'choice');p.append(el('h3',labels[side]));
            if(c)append(p,el('p','Raw source lines '+c.firstLine+'–'+c.lastLine+(c.previewTruncated?' (abbreviated)':''),'muted'),el('pre',c.preview),el('p','SHA-256 '+c.sha256,'hash'));
            else p.append(el('p','Bounded raw context unavailable.','warn'));
            if(pageRequest!==null){
                const isLeft=side==='left',available=isLeft?r.leftNavigable:r.rightNavigable;
                if(available)navButton(p,side,{kind:'paged-context',requestId:pageRequest,ordinal:isLeft?r.leftOrdinal:r.rightOrdinal},'Inspect source anchor');
                else p.append(el('p','Exact source anchor unavailable.','muted'));
            }
            pair.append(p);
        }
        row.append(pair);return row;
    }
    for(const r of cr.records){const row=contextRow(r);cx.append(row);crows.push({row,r});}
    const update=()=>{
        let n=0;const q=String(contextSearch?.value??'').toLowerCase();for(const {row,r} of crows){
            const show=(filter.value==='all'||filter.value==='review'&&(r.status==='context-changed'||r.flags.uncertain)||filter.value==='shift'&&r.flags.shifted)&&
                (!q||[r.kind,r.leftId,r.rightId,r.status,r.method,r.before?.preview,r.after?.preview].join(' ').toLowerCase().includes(q));
            row.hidden=!show;if(show)n++;
        }
        ccount.textContent=n+' of '+crows.length+' displayed context records match; '+cr.omitted+' omitted. Evidence digest and counts cover all matched annotation records.';
    };
    let resetContext=()=>{};
    const contextChanged=()=>{resetContext();update();};
    filter.addEventListener('change',contextChanged);contextSearch?.addEventListener('input',contextChanged);update();
    if(contextPaging){
        const controller=installCompletePager({section:cx,rows:crows,filter,search:contextSearch,count:ccount,paging:contextPaging,kind:'context',label:'context records',
            hintText:'Initial filter covers displayed context only. Search all '+contextPaging.total+' matched annotation context records using IDs, status, method and bounded raw source previews.',
            refresh:update,makeRow:contextRow});
        resetContext=controller.resetPage;handleContextPageMessage=controller.message;
    }
})();
