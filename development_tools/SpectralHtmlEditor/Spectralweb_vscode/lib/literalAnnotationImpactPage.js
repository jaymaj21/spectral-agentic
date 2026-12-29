'use strict';
const {captureContextRisk}=require('./noteContextReview');
// Read-only impact rows from exact ordered preserved inventory, not a
// semantic judgement or raw rich payload renderer. No external resources.
function renderLiteralAnnotationImpact(impact,{esc,literal}){
    if(!impact?.proof?.richInventoryPreserved||!impact?.proof?.completeCompanionRoundTrip||!impact?.summary||
        !Array.isArray(impact.records)||impact.records.length>180||
        impact.records.length+impact.omitted!==impact.summary.annotations)
        throw Error('Verified bounded annotation impact evidence required.');
    const count=impact.summary,rows=impact.records;
    const summary=[['Ordered rich records preserved',impact.proof.inventoryRecords],['Annotation context records',count.annotations],
        ['Context changed',count.contextChanged],['Mapping uncertain',count.mappingUncertain],
        ['Shift only',count.shiftOnly],['Local context unchanged',count.unchangedLocal],['Source unchanged',count.sourceUnchanged],
        ['Context rows displayed',rows.length],['Context rows omitted',impact.omitted]];
    const sumRows=summary.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join('');
    const kinds=Object.entries(impact.byKind).sort((a,b)=>a[0].localeCompare(b[0])).map(([k,v])=>esc(k)+': '+esc(v)).join(' · ');
    const statusLabels={'context-changed':'Context changed','mapping-uncertain':'Mapping uncertain','shift-only':'Shift only','local-unchanged':'Local context unchanged','source-unchanged':'Source unchanged'};
    const totals={'context-changed':count.contextChanged,'mapping-uncertain':count.mappingUncertain,'shift-only':count.shiftOnly,'local-unchanged':count.unchangedLocal,'source-unchanged':count.sourceUnchanged};
    const displayed=Object.fromEntries(Object.keys(totals).map(k=>[k,0]));for(const r of rows){if(!Object.hasOwn(displayed,r.status))throw Error('Unknown context status.');displayed[r.status]++;}
    if(Object.keys(totals).some(k=>!Number.isSafeInteger(totals[k])||totals[k]<displayed[k])||Object.values(totals).reduce((a,b)=>a+b,0)!==count.annotations)
        throw Error('Invalid complete annotation status accounting.');
    const accounting='<table><thead><tr><th scope="col">Context status</th><th scope="col">Total</th><th scope="col">Shown</th><th scope="col">Omitted</th></tr></thead><tbody>'+
        Object.keys(totals).map(k=>'<tr><th scope="row">'+esc(statusLabels[k])+'</th><td>'+totals[k]+'</td><td>'+displayed[k]+'</td><td>'+(totals[k]-displayed[k])+'</td></tr>').join('')+'</tbody></table>';
    function showContext(c){
        if(!c)return '<p>Exact bounded raw neighborhood unavailable; inspect mapping manually.</p>';
        const range=a=>a.map(esc).join('–');
        return '<dl><dt>Raw source lines</dt><dd>'+esc(c.firstLine)+'–'+esc(c.lastLine)+'</dd><dt>Start boundary UTF-16 range</dt><dd>'+range(c.sourceStartRange)+'</dd><dt>End boundary UTF-16 range</dt><dd>'+range(c.sourceEndRange)+'</dd><dt>Mapping</dt><dd>'+(c.mappingUnique?'unique boundary':'uncertain boundary')+'</dd>'+
            '<dt>Neighborhood SHA-256</dt><dd class="hash">'+esc(c.sha256)+'</dd></dl>'+
            '<pre>'+esc(literal(c.preview))+'</pre>'+(c.previewTruncated?'<p>Context display clipped; hash covers the bounded full neighborhood.</p>':'');
    }
    function declaration(v){
        if(!v)return 'No capture-context declaration.';
        if(v.declared!==true)return 'Malformed or unverified capture-context declaration.';
        const parts=['Source: '+(v.sourceText??'unverified'),'Identity/payload: '+(v.identityAndPayload??'unverified')];
        if(v.sourceTextObservation)parts.push('Observation: '+v.sourceTextObservation);
        if(v.localAnchor)parts.push('Local neighborhood: '+(v.localAnchor.sourceNeighborhood??'unverified')+', binding: '+(v.localAnchor.binding??'unverified')+(v.localAnchor.positionShifted?' (position shifted)':''));
        if(v.canonicalPayloadVerified!==undefined)parts.push('Canonical media payload: '+(v.canonicalPayloadVerified?'verified':'unverified'));
        return parts.join(' · ');
    }
    const grouped=rows.map(r=>{
        const status=statusLabels[r.status];if(!status)throw Error('Unknown context status.');
        const beforeCapture=r.noteContextBefore??r.mediaContextBefore,afterCapture=r.noteContextAfter??r.mediaContextAfter;
        const noteLike=r.kind==='note'||['svg','img','audio'].includes(r.kind);
        const preview=r.notePreview??r.styledExplanation?.text??r.mediaContextAfter?.labelPreview;
        const captureRisk=captureContextRisk({kind:r.kind,noteContext:r.noteContextAfter,mediaContext:r.mediaContextAfter});
        const warning=r.status==='context-changed'||r.status==='mapping-uncertain'||(r.flags?.mappingUncertain===true)||captureRisk;
        const group=r.status==='context-changed'?'changed':r.status==='mapping-uncertain'||r.flags?.mappingUncertain?'uncertain':captureRisk?'capture':r.status==='shift-only'?'shift':'local';
        const content='<article class="impact-row" data-status="'+esc(r.status)+'"><h3>Record '+esc(r.ordinal)+' · '+esc(r.kind)+'</h3>'+
            '<p class="'+(warning?'notice':'impact-neutral')+'"><strong>'+esc(status)+'</strong> · Original rich payload unchanged'+(r.flags?.mappingUncertain?' · mapping uncertainty':'')+(captureRisk?' · capture evidence needs inspection':'')+'</p>'+
            '<dl><dt>Record ID</dt><dd>'+esc(r.id===null?'(anonymous)':literal(r.id))+'</dd><dt>Payload SHA-256 ('+esc(r.payloadScope)+')</dt><dd class="hash">'+esc(r.payloadSha256)+'</dd>'+
            '<dt>Raw context changed</dt><dd>'+esc(r.flags?.rawChanged===null?'unverified':r.flags?.rawChanged?'yes':'no')+'</dd></dl>'+
            (preview===null||preview===undefined?'':'<h4>Bounded explanation preview (literal text)</h4><pre>'+esc(literal(preview))+'</pre>')+
            (noteLike?'<p><strong>Capture evidence before:</strong> '+esc(literal(declaration(beforeCapture)))+'<br><strong>After:</strong> '+esc(literal(declaration(afterCapture)))+'</p>':'')+
            '<div class="impact-context"><section><h4>Original raw neighborhood</h4>'+showContext(r.before)+'</section><section><h4>Proposed raw neighborhood</h4>'+showContext(r.after)+'</section></div></article>';
        return {group,content};
    });
    const groups=[
        ['changed','Context changed — inspect first',true],['uncertain','Uncertain source mapping — inspect',true],
        ['capture','Capture evidence needs inspection',true],['shift','Shift-only records',false],['local','Local or unchanged source context',false]
    ];
    const clips=groups.map(([id,label,open])=>{
        const list=grouped.filter(x=>x.group===id);if(!list.length)return '';
        return '<details class="impact-group"'+(open?' open':'')+'><summary>'+esc(label)+' · '+list.length+' displayed</summary>'+
            list.map(x=>x.content).join('')+'</details>';
    }).join('');
    function captured(label,x){
        if(!x?.before||!x.after)return '';
        const metrics=[['No declaration','noDeclaration'],['Needs inspection','needsInspection'],['Source drift','sourceDrift'],['Local neighborhood drift','localDrift'],['Identity/payload drift','identityPayloadDrift']];
        return '<section><h3>'+esc(label)+'</h3><table><thead><tr><th scope="col">Evidence</th><th scope="col">Original</th><th scope="col">Proposed</th></tr></thead><tbody>'+
            metrics.map(([k,key])=>'<tr><th scope="row">'+esc(k)+'</th><td>'+esc(x.before[key])+'</td><td>'+esc(x.after[key])+'</td></tr>').join('')+'</tbody></table></section>';
    }
    return '<section class="proof" id="literal-impact"><h2>Explanation impact · all existing rich payloads retained</h2>'+
        '<p class="notice"><strong>Preservation is not correctness.</strong> Context-changed or uncertain records may require human review; neither a shift nor an unchanged local neighborhood certifies that the explanation is correct. Capture declarations are advisory. No annotation has been edited, executed or reattached by this proposal.</p>'+
        '<dl>'+sumRows+'<dt>Complete context evidence SHA-256</dt><dd class="hash">'+esc(impact.evidenceSha256)+'</dd>'+
        '<dt>Complete candidate companion SHA-256</dt><dd class="hash">'+esc(impact.companionSha256)+'</dd></dl><p>'+kinds+'</p>'+
        '<p>Rows grouped by highest applicable context/capture risk; low-priority groups are collapsed and can be opened with keyboard or pointer. The separate --impact-audit mode returns every ordered evidence row as inert JSON. Rows include formatting records, prioritized by capture risk and context change. The counts above cover all annotations, including omitted rows. Native source proposal offsets above exclude an encoding BOM; these raw source context offsets refer to exact source-file UTF-16 text including any BOM. Before/after snippets are inert bounded display hints, not full hashed context.</p>'+
        accounting+'<div class="impact-evidence">'+captured('Notes',impact.noteContextSummary)+captured('SVG diagrams',impact.mediaContextSummary)+captured('Raster images / audio',impact.rasterAudioContextSummary)+'</div>'+
        (impact.omitted>0?'<p class="notice">'+esc(impact.omitted)+' context rows omitted by display budget; totals and complete evidence digest still include them.</p>':'')+'</section>'+clips;
}
const IMPACT_CSS='.impact-context,.impact-evidence{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:1rem}.impact-context section{min-width:0;border:1px solid #b9c9df;border-radius:6px;padding:.8rem}#literal-impact table{width:100%;border-collapse:collapse}#literal-impact th,#literal-impact td{padding:.35rem;border-bottom:1px solid #b9c9df;text-align:left}.impact-row h4{margin:.5rem 0}.impact-row .notice,.impact-row .impact-neutral{padding:.6rem}.impact-neutral{background:#f0f3f7;border-left:4px solid #65758c}.impact-group{margin:1rem 0}.impact-group>summary{cursor:pointer;font-weight:650;background:white;border:1px solid #b9c9df;border-radius:6px;padding:.8rem}.impact-group>summary:focus-visible{outline:3px solid #236a9b;outline-offset:2px}';
module.exports={renderLiteralAnnotationImpact,IMPACT_CSS};
