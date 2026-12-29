'use strict';
// Pure, bounded source-coordinate and serialized editor anchor planning.
// No DOM mutation, general HTML injection or fallback to legacy indexes.
const {projectSource,projectionOrigins}=require('./sourceProjection');
const {createEditorBoundaryIndex}=require('./semanticRichDiff');
const {nativeNoteMarkup}=require('./sipNativeNote');
const MAX_SOURCE_UNITS=500000;
class SourceAnchorError extends Error {
    constructor(code,message){super(message);this.code=code;}
}
const invalid=message=>{throw new SourceAnchorError('BAD_TARGET',message);};
const unmappable=message=>{throw new SourceAnchorError('UNMAPPABLE_TARGET',message);};
function lowerBound(n,predicate){
    let a=0,b=n;
    while(a<b){const m=(a+b)>>>1;if(predicate(m))b=m;else a=m+1;}
    return a;
}
function exactCoordinates(source){
    if(typeof source!=='string'||source.length>MAX_SOURCE_UNITS)unmappable('Authoritative source exceeds coordinate analysis budget.');
    const scalarOffsets=[0],byteOffsets=[0],scalarAt=new Int32Array(source.length+1).fill(-1);
    const starts=[0],ends=[];
    let pos=0,bytes=0;scalarAt[0]=0;
    for(const ch of source){
        const code=ch.codePointAt(0);
        if(code>=0xd800&&code<=0xdfff)unmappable('Authoritative source has an invalid Unicode scalar.');
        pos+=ch.length;bytes+=Buffer.byteLength(ch,'utf8');
        scalarOffsets.push(pos);byteOffsets.push(bytes);scalarAt[pos]=scalarOffsets.length-1;
    }
    for(let i=0;i<source.length;i++){
        if(source[i]==='\r'||source[i]==='\n'){
            ends.push(i);
            if(source[i]==='\r'&&source[i+1]==='\n')i++;
            starts.push(i+1);
        }
    }
    ends.push(source.length);
    function fromLine(line,column){
        if(!Number.isSafeInteger(line)||line<1||line>starts.length)invalid('Source line is out of range.');
        const first=scalarAt[starts[line-1]],last=scalarAt[ends[line-1]];
        if(column==='end')return ends[line-1];
        if(!Number.isSafeInteger(column)||column<0||column>last-first)invalid('Source scalar offset is out of range.');
        return scalarOffsets[first+column];
    }
    function fromByte(offset){
        if(!Number.isSafeInteger(offset)||offset<0||offset>bytes)invalid('Source byte offset is out of range.');
        const i=lowerBound(byteOffsets.length,j=>byteOffsets[j]>=offset);
        if(byteOffsets[i]!==offset)invalid('Source byte offset splits a Unicode scalar.');
        return scalarOffsets[i];
    }
    function describe(at){
        if(!Number.isSafeInteger(at)||at<0||at>source.length||scalarAt[at]<0)invalid('Source offset splits a Unicode scalar.');
        if(source[at-1]==='\r'&&source[at]==='\n')invalid('Source offset splits a CRLF separator.');
        const line=lowerBound(starts.length,i=>starts[i]>at)-1;
        if(at>ends[line])invalid('Source offset is within a line separator.');
        return {utf16Offset:at,byteOffset:byteOffsets[scalarAt[at]],line:line+1,column:scalarAt[at]-scalarAt[starts[line]]};
    }
    function resolve(target){
        if(!target||!['before-rich','after-rich'].includes(target.affinity))invalid('Source target requires explicit rich affinity.');
        let at;
        if(target.kind==='index'){
            if(target.space!=='source'||typeof target.index!=='string'||target.index.length>32)
                invalid('Only exact source index space is supported by this resolver.');
            if(target.index==='end')at=source.length;
            else{
                const m=/^([1-9][0-9]*)\.([0-9]+|end)(?![\s\S])/.exec(target.index);
                if(!m)invalid('Invalid compact source index.');
                at=fromLine(Number(m[1]),m[2]==='end'?'end':Number(m[2]));
            }
        }else if(target.kind==='source'){
            if(!Number.isSafeInteger(target.column))invalid('Source column must be an integer.');
            at=fromLine(target.line,target.column);
        }else if(target.kind==='source-byte')at=fromByte(target.offset);
        else invalid('Unsupported exact source target kind.');
        return {...describe(at),affinity:target.affinity};
    }
    return {resolve,describe,fromLine,fromByte,lineCount:starts.length};
}
// Legacy projection is many-to-one. Only a zero-width origin gap
// proves a *unique* raw boundary in each direction. Never clamp across
// discarded indentation, trailing spaces, collapsed blank lines or CRLF.
function rawToProjected(origins,rawLength,offset){
    const i=lowerBound(origins.length,j=>origins[j].start>=offset);
    const lo=i?origins[i-1].end:0,hi=i<origins.length?origins[i].start:rawLength;
    if(lo!==offset||hi!==offset)unmappable('Source boundary is hidden or ambiguous under the renderer projection.');
    return i;
}
function projectedToRaw(origins,rawLength,offset){
    if(offset<0||offset>origins.length)unmappable('Projection boundary is outside editor text.');
    const lo=offset?origins[offset-1].end:0,hi=offset<origins.length?origins[offset].start:rawLength;
    if(lo!==hi)unmappable('Editor projection hides multiple possible boundaries.');
    return lo;
}
function createSourceAnchorPlanner(source,fragment){
    const coordinates=exactCoordinates(source);
    let editor;
    try{editor=createEditorBoundaryIndex(fragment);}catch(_){unmappable('Editor HTML projection cannot be certified.');}
    if(editor.raw.length>MAX_SOURCE_UNITS)unmappable('Editor source projection exceeds analysis budget.');
    const normalized=projectSource(source);
    if(projectSource(editor.raw)!==normalized)unmappable('Editor projection does not match authoritative source.');
    const sourceOrigins=projectionOrigins(source);
    // A stronger proof is possible when every raw projected editor unit
    // matches the authoritative source after EOL-only normalization.
    // Even whitespace erased by the *legacy normalized* projection is
    // then addressable, because it is actually represented in the DOM.
    const exactRaw=editor.raw===source.replace(/\r\n|\r/g,'\n');
    const editorOrigins=exactRaw?null:projectionOrigins(editor.raw);
    const crlfEnds=[];
    if(exactRaw)for(let at=source.indexOf('\r\n');at>=0;at=source.indexOf('\r\n',at+2))crlfEnds.push(at+2);
    function resolve(target){
        const exact=coordinates.resolve(target);
        let projectionOffset=null,editorOffset,mappingMode;
        if(exactRaw){
            editorOffset=exact.utf16Offset-lowerBound(crlfEnds.length,i=>crlfEnds[i]>exact.utf16Offset);
            mappingMode='exact-raw-eol';
            // No invented unique normalized coordinate in hidden gaps.
            try{projectionOffset=rawToProjected(sourceOrigins,source.length,exact.utf16Offset);}catch(_){}
        }else{
            projectionOffset=rawToProjected(sourceOrigins,source.length,exact.utf16Offset);
            editorOffset=projectedToRaw(editorOrigins,editor.raw.length,projectionOffset);
            mappingMode='unique-normalized-origin';
        }
        let boundary;
        try{boundary=editor.resolve(editorOffset,exact.affinity);}catch(_){unmappable('No unique safe editor insertion boundary.');}
        return {...exact,mappingMode,projectionOffset,editorProjectionOffset:editorOffset,...boundary};
    }
    return {resolve,raw:editor.raw,projection:normalized,hasId:id=>editor.ids.has(id)};
}
// Offline receipt oracle for a later live adapter. Each note has a
// stable assigned ID, the complete raw fragment remains untouched
// outside insertion offsets, and the raw (not merely normalized)
// compiler projection is independently recomputed after insertion.
function previewSourceNoteBatch(source,fragment,items){
    if(!Array.isArray(items)||items.length<1||items.length>128)invalid('Expected a bounded note batch.');
    const planner=createSourceAnchorPlanner(source,fragment),ids=new Set();
    const plans=items.map((item,ordinal)=>{
        if(item?.payload?.kind!=='note'||typeof item.payload.text!=='string'||!item.payload.text.length||
            typeof item.payload.id!=='string'||ids.has(item.payload.id)||
            item.payload.text.length>131072||Array.from(item.payload.text).length>65536||
            Array.from(item.payload.text).some(c=>c==='\0'||c.codePointAt(0)>=0xd800&&c.codePointAt(0)<=0xdfff)||
            (item.payload.label!==undefined&&item.payload.label!=='N'))invalid('Preview requires unique assigned native note IDs.');
        ids.add(item.payload.id);
        let markup;
        try{markup=nativeNoteMarkup(item.payload.id,item.payload.text);}catch(_){invalid('Invalid note ID.');}
        return {ordinal,anchor:planner.resolve(item.target),markup,id:item.payload.id};
    });
    // Check every existing ID, including inside omitted media, without
    // interpreting it as a selector. The actual webview must separately
    // check IDs outside the editor div, e.g. toolbar controls.
    for(const id of ids)if(planner.hasId(id)||id==='editor')invalid('Note ID collides with existing content.');
    const sorted=[...plans].sort((a,b)=>a.anchor.rawHtmlOffset-b.anchor.rawHtmlOffset||a.ordinal-b.ordinal);
    let cursor=0,out='';
    for(const p of sorted){
        const at=p.anchor.rawHtmlOffset;
        if(at<cursor||at>fragment.length)unmappable('Insertion plan has an invalid raw boundary.');
        out+=fragment.slice(cursor,at)+p.markup;cursor=at;
    }
    out+=fragment.slice(cursor);
    let after;
    try{after=createEditorBoundaryIndex(out);}catch(_){unmappable('Inserted markup projection is not certified.');}
    if(after.raw!==planner.raw||projectSource(after.raw)!==projectSource(source))unmappable('Preview changes compiler projection.');
    return {editorHtml:out,plans,sourceUnchanged:true,rawProjectionUnchanged:true};
}
module.exports={SourceAnchorError,exactCoordinates,rawToProjected,projectedToRaw,createSourceAnchorPlanner,previewSourceNoteBatch};
