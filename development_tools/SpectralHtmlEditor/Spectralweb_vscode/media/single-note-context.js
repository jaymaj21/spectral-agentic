'use strict';
(()=>{
    const data=JSON.parse(document.getElementById('review-data').textContent);
    const root=document.getElementById('review'),webview=data.webview,bridge=webview?acquireVsCodeApi():null;
    const wider=data.format==='spectral-single-captured-explanations-view-v2',explanations=wider||data.format==='spectral-single-captured-explanations-view-v1';
    const mediaLabel=wider?'SVG/styled, image and audio':'SVG/styled';
    const subject=explanations?'explanation':'note',prefix=explanations?'SingleExplanation':'SingleNote';
    const checkType='check'+prefix+'Inputs',openType='open'+prefix+'Source',saveType='save'+prefix+'Audit',statusType=explanations?'singleExplanationStatus':'singleNoteStatus';
    const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n;};
    const s=el('section');
    s.append(el('h2','Exact saved-file inspection'),el('p',data.notice,'muted'),
        el('p','Source SHA-256 '+data.binding.sourceSha256,'hash'),
        el('p','Companion SHA-256 '+data.binding.companionSha256,'hash'),
        el('p','Inspection evidence SHA-256 '+data.binding.evidenceSha256,'hash'),
        el('p',data.binding.recordCount+' complete classified '+(explanations?'note and '+mediaLabel:'note')+' records · '+data.diagnostics.annotationRecords+' total classified annotations'),
        el('p',explanations?'This bounded view displays flagged notes and '+mediaLabel+' annotations in separate queues. The complete JSON contains all classified records in scope, including unknown and matching captures. '+data.diagnostics.excludedAnnotationRecords+' other annotations excluded. No original content is executed.':bridge?'This bounded view displays flagged notes only; the complete JSON includes every note, including unknown and matching captures. No original content is executed.':'This bounded offline view displays flagged notes only. The JSON command without --html contains every note record, including unknown and matching captures. No original content is executed.','muted'));
    let pending=false;const buttons=[];
    const live=el('p',bridge?'Checking saved originals…':'Offline snapshot; no live editor or native save.','muted');
    live.setAttribute('role','status');live.setAttribute('aria-live','polite');
    s.append(live);
    function send(type,extra={},label='Checking saved originals…'){
        if(!bridge||pending)return;
        pending=true;buttons.forEach(x=>x.disabled=true);live.textContent=label;
        bridge.postMessage({type,session:webview.session,revision:webview.revision,...extra});
    }
    function button(parent,text,type,extra,label){
        const b=el('button',text);b.type='button';buttons.push(b);
        b.addEventListener('click',()=>send(type,extra,label));parent.append(b);
    }
    if(bridge){
        s.append(el('p','Source: '+webview.sourceName+' · Companion: '+webview.companionName,'muted'));
        const bar=el('div',null,'bar');
        button(bar,'Recheck original files',checkType);
        button(bar,'Open selected source',openType,{target:null},'Checking source before navigation…');
        button(bar,'Save complete '+subject+' inspection',saveType,{},'Preparing complete exact '+subject+' inspection…');
        s.append(bar);
        globalThis.addEventListener('message',event=>{
            const m=event.data;
            if(!m||m.type!==statusType||m.session!==webview.session||m.revision!==webview.revision||
                !['checked','result','error','reset'].includes(m.kind)||!pending)return;
            pending=false;buttons.forEach(x=>x.disabled=false);live.textContent=String(m.message??'');
        });
    }
    SpectralNoteContextReview.render(s,data.queue,{label:'Current captured note context',scope:'note',
        navigate:bridge?(parent,row)=>button(parent,'Inspect source anchor',openType,{target:{kind:'note',ordinal:row.ordinal}},'Checking source before navigation…'):null});
    if(explanations){
        if((wider?data.mediaQueue.summary.mediaAnnotations:data.mediaQueue.summary.svgAnnotations)===0)s.append(el('p','No classified '+mediaLabel+' annotations in this saved companion.','muted'));
        SpectralNoteContextReview.render(s,data.mediaQueue,{label:wider?'Current captured media context':'Current captured SVG/styled context',scope:wider?'media':'svg',completeLabel:'The complete explanation inspection includes every classified '+mediaLabel+' annotation.',
            navigate:bridge?(parent,row)=>button(parent,'Inspect source anchor',openType,{target:{kind:row.kind,ordinal:row.ordinal}},'Checking source before navigation…'):null});
    }
    if(bridge)send(checkType);
    root.append(s);
})();
