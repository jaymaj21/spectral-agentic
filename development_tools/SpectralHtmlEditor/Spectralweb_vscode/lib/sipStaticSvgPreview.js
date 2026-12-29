'use strict';
// Whole-batch oracle for source-neutral static rich insertion.
// No DOM or file writes.
const {createSourceAnchorPlanner}=require('./sipSourceAnchors');
const {createEditorBoundaryIndex}=require('./semanticRichDiff');
const {prepareStaticSvg}=require('./sipStaticSvg');
const {prepareMediaItem}=require('./sipInlineMedia');
const {MAX_BATCH_SECONDS}=require('../media/sipInlineWav');
const {MAX_BATCH_PIXELS}=require('../media/sipInlinePng');
const {prepareStyledText}=require('./sipStyledText');
const {nativeNoteMarkup}=require('./sipNativeNote');
const {capturedMediaMarkup}=require('./mediaContextEvidence');
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
function previewStaticRichBatch(source,fragment,items){
    if(!Array.isArray(items)||items.length<1||items.length>128)fail('BAD_TARGET','Expected a bounded rich batch.');
    const planner=createSourceAnchorPlanner(source,fragment),ids=new Set();
    let total=0,totalPixels=0,totalSeconds=0;
    const plans=items.map((item,ordinal)=>{
        const p=item?.payload,id=p?.id,t=item?.target;
        if(typeof id!=='string'||ids.has(id)||planner.hasId(id)||id==='editor')fail('BAD_TARGET','Expected a unique assigned rich ID.');
        ids.add(id);
        let markup,tree,descriptor;
        if(p.kind==='svg')({markup,tree}=prepareStaticSvg(p,id));
        else if(p.kind==='styled-text')({markup,tree}=prepareStyledText(p,id));
        else if(p.kind==='media'){
            const prepared=prepareMediaItem(item,id);({markup,descriptor}=prepared);totalPixels+=prepared.pixels||0;totalSeconds+=prepared.seconds||0;
            if(totalSeconds>MAX_BATCH_SECONDS)fail('LIMIT','Total inline WAV duration budget exceeded.');
            if(totalPixels>MAX_BATCH_PIXELS)fail('LIMIT','Total inline PNG pixel budget exceeded.');
            if(item.mediaContext!==undefined||item.mediaAnchorContext!==undefined)fail('BAD_TARGET','Inline image/audio context declarations are not supported.');
        }else if(p.kind==='note'){
            if(typeof p.text!=='string'||!p.text.length||Array.from(p.text).length>65536||
                Array.from(p.text).some(c=>c==='\0'||c.codePointAt(0)>=0xd800&&c.codePointAt(0)<=0xdfff)||
                p.label!==undefined&&p.label!=='N')fail('UNSAFE_CONTENT','Invalid native note.');
            try{markup=nativeNoteMarkup(id,p.text,item.noteContext,item.noteAnchorContext);}catch(_){fail('BAD_TARGET','Invalid note identity.');}
        }else fail('UNSUPPORTED_CONTENT','Only static SVG, styled text, inline PNG, PCM WAV and native note preview supported.');
        if(p.kind==='svg'||p.kind==='styled-text')try{markup=capturedMediaMarkup(markup,item.mediaContext,item.mediaAnchorContext);}catch(_){fail('BAD_TARGET','Invalid media context declaration.');}
        total+=Buffer.byteLength(markup,'utf8');
        if(total>2*1024*1024)fail('LIMIT','Rich insertion markup budget exceeded.');
        const anchor=t?.kind==='editor-edge'&&['start','end'].includes(t.at)?
            {kind:'edge',at:t.at,rawHtmlOffset:t.at==='start'?0:fragment.length}:planner.resolve(t);
        return {ordinal,id,kind:p.kind,anchor,markup,...(tree?{tree}:{}),...(descriptor?{descriptor}:{})};
    });
    const sorted=[...plans].sort((a,b)=>a.anchor.rawHtmlOffset-b.anchor.rawHtmlOffset||a.ordinal-b.ordinal);
    let cursor=0,out='';
    for(const p of sorted){
        const at=p.anchor.rawHtmlOffset;
        if(at<cursor||at>fragment.length)fail('UNMAPPABLE_TARGET','Invalid raw placement.');
        out+=fragment.slice(cursor,at)+p.markup;cursor=at;
    }
    out+=fragment.slice(cursor);
    let after;
    try{after=createEditorBoundaryIndex(out);}catch(_){fail('UNMAPPABLE_TARGET','Final rich projection cannot be certified.');}
    if(after.raw!==planner.raw||[...ids].some(id=>!after.ids.has(id)))fail('SOURCE_CONFLICT','Rich preview changed source projection or lost identity.');
    return {editorHtml:out,plans,sourceUnchanged:true,rawProjectionUnchanged:true};
}
module.exports={previewStaticRichBatch};
