'use strict';

// Host-only, bounded read-only index of the complete classified changes.
// The browser receives only one page of existing semantic item views and
// safe, independently verified preview descriptors, never input HTML.
const {extractEditorInnerHtml}=require('./spectralwebCore');
const {previewSvgThumbnail}=require('./mergeSvgThumbnail');
const {previewPngThumbnail}=require('./reviewPngThumbnail');
const {createAudioReviewBudget}=require('./reviewAudioPreview');
const {createEmbeddedPayloadBudget}=require('./reviewEmbeddedPayload');
const FILTERS=Object.freeze(['all','media','modified','addedremoved','anchor','structure','serialization']);
const CONTEXT_FILTERS=Object.freeze(['all','review','shift']);
const PAGE_SIZE=20,MAX_QUERY=160,MAX_RESPONSE=2*1024*1024;
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.prototype.hasOwnProperty.call(x,y));
const isRequestId=x=>Number.isSafeInteger(x)&&x>0&&x<=0x7fffffff;
const beforeOrdinal=c=>c.before?.ordinal??c.after?.ordinal??0;
function sortedDiffChanges(changes){
    return [...changes].sort((a,b)=>Number(b.category==='annotation'&&b.kind!=='formatting')-Number(a.category==='annotation'&&a.kind!=='formatting')||
        Number(b.type==='modified')-Number(a.type==='modified')||beforeOrdinal(a)-beforeOrdinal(b));
}
function validatePageQuery(value){
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    const {requestId,filter,query,page}=value;
    return isRequestId(requestId)&&FILTERS.includes(filter)&&typeof query==='string'&&query.length<=MAX_QUERY&&
        Number.isSafeInteger(page)&&page>=0&&page<=0x7fffffff;
}
function matchesChange(c,filter,q){
    const media=c.category==='annotation'&&c.kind!=='formatting';
    return (filter==='all'||filter==='media'&&media||filter==='modified'&&c.type==='modified'||filter==='addedremoved'&&['added','removed'].includes(c.type)||
        filter==='anchor'&&(c.anchorChanged||c.contextChanged||c.orderChanged)||filter==='structure'&&!media||filter==='serialization'&&c.type==='serialization-only')&&
        (!q||[c.type,c.kind,c.before?.id,c.after?.id,c.before?.notePreview,c.after?.notePreview,
            c.before?.typedLink?.label,c.after?.typedLink?.label,c.before?.typedLink?.target?.url??c.before?.typedLink?.target?.id,c.after?.typedLink?.target?.url??c.after?.typedLink?.target?.id,
            c.before?.styledExplanation?.text,c.after?.styledExplanation?.text,
            c.before?.styledExplanation?JSON.stringify(c.before.styledExplanation.style):'',
            c.after?.styledExplanation?JSON.stringify(c.after.styledExplanation.style):'',c.method].join(' ').toLowerCase().includes(q));
}
function pagePreviews(rows,inventory,fragments){
    let svgCount=0,svgBytes=0,svgNodes=0,rasterCount=0,rasterBytes=0,rasterPixels=0;
    const audio=createAudioReviewBudget({maxPlaybackChars:384*1024}),embedded=createEmbeddedPayloadBudget({maxBytes:3*1024*1024,maxCount:16});
    function sideItem(view,side){
        if(!view||!['svg','img','audio','attachment','video'].includes(view.kind))return view;
        const inv=inventory[side],item=inv.inventory[view.ordinal-1],fragment=fragments[side];
        const base={...view},key=view.kind==='svg'?'thumbnail':view.kind==='audio'?'audioPreview':view.kind==='img'?'rasterThumbnail':'embeddedPayload';
        if(!fragment||!inv.projectionVerified||!item||item.ordinal!==view.ordinal||item.kind!==view.kind||item.rawHash!==view.rawHash){
            base[key]={state:'unavailable'};return base;
        }
        if(view.kind==='svg'){
            if(svgCount>=8||svgBytes>=128*1024||svgNodes>=768){base[key]={state:'budget'};return base;}
            const thumb=previewSvgThumbnail(fragment,item,'page-'+side+'-'+item.ordinal);
            if(thumb.state==='static'){
                const n=Buffer.byteLength(JSON.stringify(thumb),'utf8');
                if(svgBytes+n>128*1024||svgNodes+thumb.nodes>768){base[key]={state:'budget'};return base;}
                svgCount++;svgBytes+=n;svgNodes+=thumb.nodes;
            }
            base[key]=thumb;
        }else if(view.kind==='audio')base[key]=audio.preview(fragment,item);
        else if(['attachment','video'].includes(view.kind))base[key]=embedded.preview(fragment,item);
        else{
            if(rasterCount>=2||rasterBytes>=384*1024||rasterPixels>=1500000){base[key]={state:'budget'};return base;}
            const preview=previewPngThumbnail(fragment,item);
            if(preview.state==='raster'){
                if(rasterBytes+preview.encodedBytes>384*1024||rasterPixels+preview.width*preview.height>1500000){base[key]={state:'budget'};return base;}
                rasterCount++;rasterBytes+=preview.encodedBytes;rasterPixels+=preview.width*preview.height;
            }
            base[key]=preview;
        }
        return base;
    }
    return rows.map(c=>({...c,before:sideItem(c.before,'left'),after:sideItem(c.after,'right')}));
}
function createDiffChangePager({changes,inputId,inventory,leftHtml,rightHtml}){
    const ordered=sortedDiffChanges(changes),fragments={left:extractEditorInnerHtml(leftHtml),right:extractEditorInnerHtml(rightHtml)};
    let issued=null,lastRequest=0;
    function request(req){
        if(!validatePageQuery(req)||req.requestId<=lastRequest)throw Error('Invalid or stale rich-change page request.');
        // A newer query retires previously issued navigation even if
        // the requested page is unavailable or exceeds the budget.
        lastRequest=req.requestId;issued=null;
        const {requestId,filter,query,page}=req,q=query.toLowerCase();
        const selected=ordered.filter(c=>matchesChange(c,filter,q)),matched=selected.length,pages=Math.ceil(matched/PAGE_SIZE);
        if(page>=Math.max(1,pages))throw Error('Requested page is outside the matching results.');
        const start=page*PAGE_SIZE,rows=pagePreviews(selected.slice(start,start+PAGE_SIZE),inventory,fragments);
        const response={inputId,requestId,filter,query,page,pageSize:PAGE_SIZE,total:ordered.length,matched,pages,rows};
        if(Buffer.byteLength(JSON.stringify(response),'utf8')>MAX_RESPONSE)throw Error('This page exceeds the safe response budget. Narrow the search or filter.');
        // Host-side authorization maps only exact rows from the issued
        // page, never trusts a path or coordinate sent by the browser.
        const offsets={left:new Map(),right:new Map()};
        for(const c of rows){
            for(const [side,row] of [['left',c.before],['right',c.after]]){
                const a=row?.anchor,original=row&&inventory[side].inventory[row.ordinal-1],range=a?.sourceStartRange;
                if(!row||!original||original.ordinal!==row.ordinal||original.rawHash!==row.rawHash||
                    !a?.sourceMappingUnique||!a.sourceStartLocation||range?.length!==2||range[0]!==range[1]||
                    !Number.isSafeInteger(range[0])||range[0]<0||range[0]>inventory[side].authority.length)continue;
                // Repeated ordinal is ambiguous for navigation; refuse.
                offsets[side].set(row.ordinal,offsets[side].has(row.ordinal)?null:range[0]);
            }
        }
        issued={requestId,offsets};
        return response;
    }
    function navigation(side,target){
        if(!issued||!['left','right'].includes(side)||target?.kind!=='paged-annotation'||target.requestId!==issued.requestId||
            !Number.isSafeInteger(target.ordinal)||target.ordinal<=0)throw Error('Unknown or retired rich-change page.');
        const offset=issued.offsets[side].get(target.ordinal);
        if(!Number.isSafeInteger(offset))throw Error('No verified exact source anchor for this page record.');
        return offset;
    }
    function retire(){issued=null;}
    return {metadata:{format:'spectral-rich-change-paging-v1',total:ordered.length,pageSize:PAGE_SIZE,maxQuery:MAX_QUERY},request,navigation,retire};
}
function validateContextPageQuery(value){
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    const {requestId,filter,query,page}=value;
    return isRequestId(requestId)&&CONTEXT_FILTERS.includes(filter)&&typeof query==='string'&&query.length<=MAX_QUERY&&
        Number.isSafeInteger(page)&&page>=0&&page<=0x7fffffff;
}
function matchesContext(r,filter,q){
    return (filter==='all'||filter==='review'&&(r.status==='context-changed'||r.flags.uncertain)||filter==='shift'&&r.flags.shifted)&&
        (!q||[r.kind,r.leftId,r.rightId,r.status,r.method,r.before?.preview,r.after?.preview].join(' ').toLowerCase().includes(q));
}
function verifiedContextOffset(inv,ordinal,payloadHash){
    const r=inv.inventory[ordinal-1],a=r?.anchor,range=a?.sourceStartRange;
    if(!r||r.ordinal!==ordinal||r.rawHash!==payloadHash||!a?.sourceMappingUnique||!a.sourceStartLocation||
        range?.length!==2||range[0]!==range[1]||!Number.isSafeInteger(range[0])||range[0]<0||range[0]>inv.authority.length)return null;
    return range[0];
}
function createDiffContextPager({records,inputId,inventory}){
    // contextDifferences provides the full deterministic priority order,
    // already used for its original initial bounded display and digest.
    const ordered=[...records];let issued=null,lastRequest=0;
    function request(req){
        if(!validateContextPageQuery(req)||req.requestId<=lastRequest)throw Error('Invalid or stale context page request.');
        lastRequest=req.requestId;issued=null;
        const {requestId,filter,query,page}=req,q=query.toLowerCase();
        const selected=ordered.filter(r=>matchesContext(r,filter,q)),matched=selected.length,pages=Math.ceil(matched/PAGE_SIZE);
        if(page>=Math.max(1,pages))throw Error('Requested page is outside the matching context results.');
        const offsets={left:new Map(),right:new Map()};
        const rows=selected.slice(page*PAGE_SIZE,(page+1)*PAGE_SIZE).map(r=>{
            const l=verifiedContextOffset(inventory.left,r.leftOrdinal,r.leftPayloadSha256);
            const z=verifiedContextOffset(inventory.right,r.rightOrdinal,r.rightPayloadSha256);
            if(l!==null)offsets.left.set(r.leftOrdinal,offsets.left.has(r.leftOrdinal)?null:l);
            if(z!==null)offsets.right.set(r.rightOrdinal,offsets.right.has(r.rightOrdinal)?null:z);
            return {...r,leftNavigable:l!==null,rightNavigable:z!==null};
        });
        const response={inputId,requestId,filter,query,page,pageSize:PAGE_SIZE,total:ordered.length,matched,pages,rows};
        if(Buffer.byteLength(JSON.stringify(response),'utf8')>MAX_RESPONSE)throw Error('This context page exceeds the safe response budget. Narrow search or filter.');
        issued={requestId,offsets};
        return response;
    }
    function navigation(side,target){
        if(!issued||!['left','right'].includes(side)||target?.kind!=='paged-context'||target.requestId!==issued.requestId||
            !Number.isSafeInteger(target.ordinal)||target.ordinal<=0)throw Error('Unknown or retired context page.');
        const offset=issued.offsets[side].get(target.ordinal);
        if(!Number.isSafeInteger(offset))throw Error('No verified exact source anchor for this context record.');
        return offset;
    }
    function retire(){issued=null;}
    return {metadata:{format:'spectral-context-paging-v1',total:ordered.length,pageSize:PAGE_SIZE,maxQuery:MAX_QUERY},request,navigation,retire};
}

// Shared synchronous, typed host dispatcher for saved-file, historical
// and mixed working-copy panels. Caller first verifies session/revision;
// check() binds authority before and after computation. No filesystem
// paths or write commands enter the page protocol.
function handleTypedPageRequest(m,{pager,check,send,isBusy,setBusy},kind){
    const isContext=kind==='context',requestType=isContext?'requestDiffContextPage':'requestDiffChangePage',
        resultType=isContext?'diffContextPage':'diffChangePage',errorType=isContext?'diffContextPageError':'diffChangePageError',
        validate=isContext?validateContextPageQuery:validatePageQuery;
    if(m?.type!==requestType)return false;
    if(!pager||!exact(m,['type','session','revision','requestId','filter','query','page'])||!validate(m))return true;
    if(isBusy()){send(errorType,{requestId:m.requestId,message:'Another review action is pending; try again.'});return true;}
    setBusy(true);
    try{
        if(check()){
            const page=pager.request(m);
            if(check())send(resultType,{page});
        }
    }catch(e){send(errorType,{requestId:m.requestId,message:String(e?.message??'Page unavailable.')});}
    finally{setBusy(false);}
    return true;
}
const handleDiffPageRequest=(m,options)=>handleTypedPageRequest(m,options,'change');
const handleContextPageRequest=(m,options)=>handleTypedPageRequest(m,options,'context');
module.exports={FILTERS,PAGE_SIZE,MAX_QUERY,MAX_RESPONSE,validatePageQuery,sortedDiffChanges,matchesChange,createDiffChangePager,handleDiffPageRequest,createDiffContextPager,handleContextPageRequest,validateContextPageQuery,matchesContext};
