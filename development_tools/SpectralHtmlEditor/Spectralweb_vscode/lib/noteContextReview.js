'use strict';

// Presentation and complete-accounting layer for the advisory declarations.
// All observations derive from parsed note records, never from the text of
// an explanation or a client-supplied review. No changes to the review
// declaration digest/schema: the underlying per-note evidence is already
// part of the existing exact comparison/merge record digest.
const MAX_ROWS=120;
const MATCH='matches-declaration',DIFF='differs-from-declaration';
const isNote=x=>x?.kind==='note'&&(x.category===undefined||x.category==='annotation');
const isSvg=x=>x?.kind==='svg'&&(x.category===undefined||x.category==='annotation');
function captureFlags(c){
    if(c===undefined||c===null)return {noDeclaration:true};
    const malformed=c.declared!==true;
    const sourceDrift=!malformed&&c.sourceText===DIFF;
    const identityPayloadDrift=!malformed&&c.identityAndPayload===DIFF;
    const sourceUnverified=malformed||![MATCH,DIFF].includes(c.sourceText);
    const identityPayloadUnverified=malformed||![MATCH,DIFF].includes(c.identityAndPayload);
    const bothMatch=!malformed&&c.sourceText===MATCH&&c.identityAndPayload===MATCH;
    const bomAmbiguous=c.sourceTextObservation==='leading-utf8-bom-ambiguous';
    const a=c.localAnchor,localDeclarationPresent=Boolean(a);
    const localMalformed=localDeclarationPresent&&a.declared!==true;
    const localBindingDrift=localDeclarationPresent&&!localMalformed&&a.binding===DIFF;
    const localUnverified=localDeclarationPresent&&(localMalformed||a.binding!==MATCH||![MATCH,DIFF].includes(a.sourceNeighborhood));
    const localMatch=localDeclarationPresent&&!localUnverified&&a.sourceNeighborhood===MATCH;
    const localDrift=localDeclarationPresent&&!localUnverified&&a.sourceNeighborhood===DIFF;
    const localPositionShifted=localDeclarationPresent&&!localUnverified&&a.positionShifted===true;
    const sourceDriftLocalMatch=sourceDrift&&localMatch;
    return {noDeclaration:false,malformed,sourceDrift,identityPayloadDrift,sourceUnverified,identityPayloadUnverified,bothMatch,
        bomAmbiguous,localDeclarationPresent,localMalformed,localBindingDrift,localUnverified,localMatch,localDrift,localPositionShifted,sourceDriftLocalMatch,
        needsInspection:!bothMatch||localDeclarationPresent&&(!localMatch||localPositionShifted)};
}
function noteFlags(note){return isNote(note)?captureFlags(note.noteContext):null;}
const isMedia=x=>['svg','img','audio'].includes(x?.kind)&&(x.category===undefined||x.category==='annotation');
function mediaFlags(media){return isSvg(media)?typedMediaFlags(media):null;}
function typedMediaFlags(media){
    if(!isMedia(media))return null;
    const f=captureFlags(media.mediaContext);if(f.noDeclaration)return f;
    const canonicalUnverified=media.mediaContext.canonicalPayloadVerified!==true;
    return {...f,canonicalUnverified,needsInspection:f.needsInspection||canonicalUnverified};
}
function summarizeContexts(records,flags,countName){
    const counts={[countName]:0,noDeclaration:0,declarationPresent:0,validDeclaration:0,malformed:0,bothMatch:0,
        sourceDrift:0,identityPayloadDrift:0,sourceUnverified:0,identityPayloadUnverified:0,unverifiedEither:0,needsInspection:0,
        bomAmbiguous:0,localDeclarationPresent:0,localMalformed:0,localBindingDrift:0,localUnverified:0,localMatch:0,localDrift:0,localPositionShifted:0,sourceDriftLocalMatch:0,...(countName!=='notes'?{canonicalUnverified:0}:{}),...(countName==='mediaAnnotations'?{svgAnnotations:0,imageAnnotations:0,audioAnnotations:0}:{})};
    for(const n of records){
        const f=flags(n);if(!f)continue;
        counts[countName]++;
        if(countName==='mediaAnnotations')counts[n.kind==='svg'?'svgAnnotations':n.kind==='img'?'imageAnnotations':'audioAnnotations']++;
        if(f.noDeclaration){counts.noDeclaration++;continue;}
        counts.declarationPresent++;
        if(!f.malformed)counts.validDeclaration++;
        if(countName!=='notes'&&f.canonicalUnverified)counts.canonicalUnverified++;
        if(f.sourceUnverified||f.identityPayloadUnverified)counts.unverifiedEither++;
        for(const k of ['malformed','bothMatch','sourceDrift','identityPayloadDrift','sourceUnverified','identityPayloadUnverified','needsInspection',
            'bomAmbiguous','localDeclarationPresent','localMalformed','localBindingDrift','localUnverified','localMatch','localDrift','localPositionShifted','sourceDriftLocalMatch'])
            if(f[k])counts[k]++;
    }
    return counts;
}
function summarizeNoteContexts(records){return summarizeContexts(records,noteFlags,'notes');}
function summarizeMediaContexts(records){return summarizeContexts(records,mediaFlags,'svgAnnotations');}
function summarizeAllMediaContexts(records){return summarizeContexts(records,typedMediaFlags,'mediaAnnotations');}
function noteContextRisk(record){return noteFlags(record)?.needsInspection===true;}
function mediaContextRisk(record){return typedMediaFlags(record)?.needsInspection===true;}
function captureContextRisk(record){return noteContextRisk(record)||mediaContextRisk(record);}
// For the bounded review queue, round-robin distinct primary reasons:
// even hundreds of source-only drift records cannot hide a rare edited
// payload or malformed declaration. A note is shown at most once.
function buildCaptureQueue(inventory,{completeInventory=true,sourceProjectionVerified=true}={},media=false){
    const flags=media==='all'?typedMediaFlags:media?mediaFlags:noteFlags,summary=media==='all'?summarizeAllMediaContexts:media?summarizeMediaContexts:summarizeNoteContexts;
    const categories=['malformed','identityPayloadDrift','canonicalUnverified','localMalformed','localBindingDrift','localDrift','localPositionShifted','identityPayloadUnverified','localUnverified','sourceDrift','sourceUnverified'];
    const ordered=categories.map(()=>[]);
    for(const n of inventory){
        const f=flags(n);if(!f?.needsInspection)continue;
        const i=categories.findIndex(k=>f[k]);
        if(i<0)throw Error('Unclassified captured-note evidence.');
        ordered[i].push(n);
    }
    const all=summaryWithScope(inventory,completeInventory,sourceProjectionVerified,summary);
    const picked=[];
    for(let i=0;picked.length<Math.min(MAX_ROWS,all.summary.needsInspection);i++){
        for(const g of ordered){
            if(i<g.length&&picked.length<MAX_ROWS)picked.push(g[i]);
        }
    }
    const rows=picked.map(n=>({ordinal:n.ordinal,id:n.id??null,kind:media?n.kind:'note',rawHash:n.rawHash,
        ...(media?{mediaContext:n.mediaContext,mediaPreview:n.styledExplanation?.text??n.mediaContext?.labelPreview??null}:{notePreview:n.notePreview??null,noteContext:n.noteContext}),
        line:n.anchor?.line??null,column:n.anchor?.column??null,
        sourceLocation:sourceProjectionVerified&&n.anchor?.sourceMappingUnique?n.anchor.sourceStartLocation:null,
        sourceOffset:sourceProjectionVerified&&n.anchor?.sourceMappingUnique?n.anchor.sourceStartRange[0]:null}));
    return {...all,rows,displayedSummary:summary(picked),omitted:all.summary.needsInspection-rows.length};
}
function buildAllMediaContextQueue(inventory,options){return buildCaptureQueue(inventory,options,'all');}
const rasterAudioRecords=records=>records.filter(x=>['img','audio'].includes(x?.kind));
function summarizeRasterAudioContexts(records){return summarizeAllMediaContexts(rasterAudioRecords(records));}
function buildRasterAudioContextQueue(inventory,options){return buildAllMediaContextQueue(rasterAudioRecords(inventory),options);}
function summaryWithScope(records,completeInventory=true,sourceProjectionVerified=true,summary=summarizeNoteContexts){
    return {completeInventory:completeInventory===true,sourceProjectionVerified:sourceProjectionVerified===true,summary:summary(records)};
}
function buildNoteContextQueue(inventory,options){return buildCaptureQueue(inventory,options,false);}
function buildMediaContextQueue(inventory,options){return buildCaptureQueue(inventory,options,true);}
module.exports={MAX_ROWS,noteFlags,mediaFlags,noteContextRisk,mediaContextRisk,captureContextRisk,summarizeNoteContexts,summarizeMediaContexts,buildNoteContextQueue,buildMediaContextQueue,buildAllMediaContextQueue,summarizeAllMediaContexts,typedMediaFlags,summarizeRasterAudioContexts,buildRasterAudioContextQueue,summaryWithScope};
