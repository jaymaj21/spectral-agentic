'use strict';
// Shared local-only rendering for both review surfaces. Never interpret
// note content or declaration strings as markup, commands, CSS or URLs.
globalThis.SpectralNoteContextReview=(()=>{
    const DIFF='differs-from-declaration',MATCH='matches-declaration';
    const el=(tag,text,cls)=>{
        const n=document.createElement(tag);
        if(text!==undefined&&text!==null)n.textContent=String(text);
        if(cls)n.className=cls;return n;
    };
    const localRisk=a=>Boolean(a&&(a.declared!==true||a.binding!==MATCH||a.sourceNeighborhood!==MATCH||a.positionShifted===true));
    const risk=c=>Boolean(c&&(c.declared!==true||c.sourceText!==MATCH||c.identityAndPayload!==MATCH||c.canonicalPayloadVerified===false||localRisk(c.localAnchor)));
    const language=x=>x===MATCH?'matches declaration':x===DIFF?'differs from declaration':'unverified';
    function summaryText(s){
        return (s.mediaAnnotations!==undefined?s.mediaAnnotations+' media annotations ('+s.svgAnnotations+' SVG/styled, '+s.imageAnnotations+' image, '+s.audioAnnotations+' audio)':s.svgAnnotations===undefined?s.notes+' notes':s.svgAnnotations+' SVG/styled annotations')+' · '+s.noDeclaration+' without declaration (unknown) · '+s.bothMatch+ ' whole-source and payload checks match · '+s.needsInspection+' with advisory inspection flags';
    }
    function detailText(s){
        return s.sourceDrift+' source-text drift · '+s.identityPayloadDrift+(s.svgAnnotations===undefined?' note':' media')+' identity/payload drift · '+s.malformed+' malformed declarations · '+s.unverifiedEither+' have unverified check(s) ('+
            s.sourceUnverified+' source, '+s.identityPayloadUnverified+' identity/payload). '+(s.canonicalUnverified===undefined?'':s.canonicalUnverified+' captured media payloads not canonical-verified. ')+'Flags overlap.';
    }
    function localDetailText(s){
        return s.localDeclarationPresent+' local captures · '+s.localMatch+' local neighbourhood matches · '+s.localDrift+' local drift · '+s.localUnverified+' local unverified ('+s.localMalformed+' malformed, '+s.localBindingDrift+' declaration binding drift) · '+
            s.localPositionShifted+' position shifted · '+s.sourceDriftLocalMatch+' whole-source drift with local match. Local scope is limited to nearby raw lines; not semantic validity.';
    }
    function appendLocalEvidence(parent,c){
        if(c?.sourceTextObservation==='leading-utf8-bom-ambiguous')
            parent.append(el('p','Leading UTF-8 BOM ambiguity: the capture matches the text only after removing the file BOM; exact file bytes remain unchanged. Source check unverified.','warn'));
        const a=c?.localAnchor;
        if(a){
            parent.append(el('p',a.declared===true?'Captured local neighbourhood (advisory): '+language(a.sourceNeighborhood)+'; declaration binding '+language(a.binding)+
                (a.positionShifted===true?'; UTF-16 offset shifted '+a.capturedUtf16Offset+' → '+a.currentUtf16Offset:'')+'. Only nearby raw lines, not a proof of correctness.':'Malformed local capture declaration; inspect original.',localRisk(a)?'warn':'muted'));
        }
    }
    function appendMediaEvidence(parent,c,label=null){
        if(!c)return;
        label??=c.kind==='png'?'Captured PNG context':c.kind==='wav'?'Captured WAV context':'Captured SVG/styled context';
        parent.append(el('p',c.declared===true?label+' (advisory): source text '+language(c.sourceText)+'; media identity/payload '+language(c.identityAndPayload)+
            '; '+(c.canonicalPayloadVerified?'current canonical payload verified':'current canonical payload unverified')+'. Not proof of correctness or authorship.':'Malformed media capture declaration; inspect original.',risk(c)?'warn':'muted'));
        appendLocalEvidence(parent,c);
    }
    const filters={
        all:{count:'needsInspection',label:'All flagged notes',test:()=>true},
        source:{count:'sourceDrift',label:'Source-text drift',test:c=>c.declared===true&&c.sourceText===DIFF},
        payload:{count:'identityPayloadDrift',label:'Note identity/payload drift',test:c=>c.declared===true&&c.identityAndPayload===DIFF},
        malformed:{count:'malformed',label:'Malformed declaration',test:c=>c.declared!==true},
        unverified:{count:'unverifiedEither',label:'Unverified whole-capture check(s)',test:c=>c.declared!==true||![MATCH,DIFF].includes(c.sourceText)||![MATCH,DIFF].includes(c.identityAndPayload)},
        canonical:{count:'canonicalUnverified',label:'Canonical media payload unverified',test:c=>c.canonicalPayloadVerified!==true},
        localDrift:{count:'localDrift',label:'Local neighbourhood drift',test:c=>c.localAnchor?.binding===MATCH&&c.localAnchor.sourceNeighborhood===DIFF},
        localBinding:{count:'localBindingDrift',label:'Local declaration binding drift',test:c=>c.localAnchor?.declared===true&&c.localAnchor.binding===DIFF},
        localMalformed:{count:'localMalformed',label:'Malformed local declaration',test:c=>Boolean(c.localAnchor&&c.localAnchor.declared!==true)},
        localUnverified:{count:'localUnverified',label:'Local capture unverified',test:c=>Boolean(c.localAnchor&&(c.localAnchor.declared!==true||c.localAnchor.binding!==MATCH||![MATCH,DIFF].includes(c.localAnchor.sourceNeighborhood)))},
        localShift:{count:'localPositionShifted',label:'Captured position shifted',test:c=>c.localAnchor?.binding===MATCH&&c.localAnchor.positionShifted===true},
        distant:{count:'sourceDriftLocalMatch',label:'Whole-source drift, local match',test:c=>c.sourceText===DIFF&&c.localAnchor?.binding===MATCH&&c.localAnchor.sourceNeighborhood===MATCH},
        bom:{count:'bomAmbiguous',label:'Leading BOM ambiguity',test:c=>c.sourceTextObservation==='leading-utf8-bom-ambiguous'}
    };
    function render(parent,queue,{label='Captured note context',navigate=null,scope='annotation',completeLabel=null}={}){
        if(!queue)return;
        const wider=scope==='media',media=wider||scope==='svg',q=queue.summary,displayed=queue.displayedSummary;
        if(media&&queue.completeInventory&&(wider?q.mediaAnnotations:q.svgAnnotations)===0)return;
        const noun=wider?'media annotations':media?'SVG/styled annotations':'notes',capture=row=>media?row.mediaContext:row.noteContext,preview=row=>media?row.mediaPreview:row.notePreview;
        const d=el('details',null,media?'captured-media-context':'captured-note-context');
        if(q.needsInspection)d.open=true;
        d.append(el('summary',label+' · '+q.needsInspection+' flagged'),el('p',summaryText(q),'badge'),el('p',detailText(q),'muted'),
            el('p','Advisory comparison with captured text, not a verdict on an explanation, author identity or approval. '+(wider?'A media annotation':media?'An SVG/styled annotation':'A note')+' without a declaration has unknown context, not a proven error.','muted'));
        if(q.localDeclarationPresent)d.append(el('p',localDetailText(q),'muted'));
        else if(media&&q.declarationPresent)d.append(el('p','No indexed local-neighbourhood declaration in these '+(wider?'media':'SVG/styled')+' captures; whole-document and canonical payload observations remain separate.','muted'));
        if(q.bomAmbiguous)d.append(el('p',q.bomAmbiguous+(wider?' media annotation(s)':media?' SVG/styled annotation(s)':' note(s)')+' have leading UTF-8 BOM ambiguity, not definite source drift.','warn'));
        if(!queue.completeInventory)d.append(el('p','Incomplete or unavailable inventory: these are observed counts only, not a whole-document assessment.','warn'));
        if(!queue.sourceProjectionVerified)d.append(el('p','Source projection is unverified; current text cannot validate capture declarations.','warn'));
        if(!queue.rows.length){parent.append(d);return;}
        const selector=el('select');selector.setAttribute('aria-label','Filter '+label);
        for(const [key,f] of Object.entries(filters)){
            if(key!=='all'&&q[f.count]===undefined||media&&!q.localDeclarationPresent&&(key.startsWith('local')||key==='distant'))continue;
            const o=el('option',(media?f.label.replaceAll('note','annotation').replaceAll('Note','Media'):f.label)+' ('+q[f.count]+')');o.value=key;selector.append(o);
        }
        selector.value='all';
        const search=el('input');search.type='search';search.setAttribute('aria-label','Search '+label);search.placeholder=wider?'Search displayed media IDs or labels':media?'Search displayed SVG/card IDs or text':'Search displayed note IDs or text';
        const count=el('p',null,'muted');count.setAttribute('role','status');count.setAttribute('aria-live','polite');
        const l=el('label');l.append(document.createTextNode('Show: '),selector);d.append(l,search,count);
        const rows=[];
        for(const row of queue.rows){
            const c=capture(row),item=el('div',null,'decision');
            const loc=row.sourceLocation?'source '+row.sourceLocation.line+'.'+row.sourceLocation.column:
                row.line===null?'source position unavailable':'projected '+row.line+'.'+row.column;
            item.append(el('h3',(wider?(row.kind==='img'?'Image ':row.kind==='audio'?'Audio ':'SVG / styled card '):media?'SVG / styled card ':'Note ')+(row.id??'#'+row.ordinal)+' · '+loc));
            if(media)appendMediaEvidence(item,c,wider?'Captured media context':undefined);
            else {
                item.append(el('p',c.declared===true?'Source text '+language(c.sourceText)+'; note identity/payload '+language(c.identityAndPayload)+'.':'Malformed declaration; inspect the original note.','warn'));
                appendLocalEvidence(item,c);
            }
            item.append(el('p','Payload SHA-256 '+row.rawHash,'hash'),el('pre',preview(row)??(media?'(media label preview unavailable)':'(note preview unavailable)')));
            if(typeof navigate==='function'&&row.sourceLocation&&Number.isSafeInteger(row.sourceOffset))navigate(item,row);
            rows.push({item,row});d.append(item);
        }
        const refresh=()=>{
            const f=filters[selector.value]??filters.all,term=(search.value??'').toLowerCase();let shown=0;
            for(const {item,row} of rows){
                const matched=f.test(capture(row))&&(!term||[row.id,row.ordinal,preview(row)].join(' ').toLowerCase().includes(term));
                item.hidden=!matched;if(matched)shown++;
            }
            count.textContent=shown+' of '+displayed[f.count]+' displayed match filter and search. '+
                (q[f.count]-displayed[f.count])+ ' additional matching flagged '+noun+' omitted by display budget. '+
                (completeLabel??(scope==='note'?'The complete note inspection includes every classified note.':'When available, the complete annotation audit includes every classified annotation.'));
        };
        selector.addEventListener('change',refresh);search.addEventListener('input',refresh);refresh();
        parent.append(d);
    }
    return {render,risk,summaryText,detailText,localDetailText,appendLocalEvidence,appendMediaEvidence};
})();
