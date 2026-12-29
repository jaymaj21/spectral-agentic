'use strict';

// Read-only approximation for the visual merge reviewer. Original
// SVG bytes remain authoritative and are never rendered or changed.
// Only explicit safe syntax is normalized; the existing closed typed
// SVG validator is still the final security boundary, in host and UI.
const {createHash}=require('node:crypto');
const {prepareStaticSvg,validatePreparedTree}=require('./sipStaticSvg');
const {stripMediaContextSuffix}=require('./mediaContextEvidence');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const LAYOUT=new Set([
    'display:block;width:100%;max-width:100%;height:auto;vertical-align:top',
    'display:block;width:100%;height:auto',
    'display:block;width:100%;max-width:100%;height:auto'
]);
const validId=/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/;
const MAX_BYTES=65536,MAX_NODES=256;
function normalizePreview(raw){
    if(typeof raw!=='string'||Buffer.byteLength(raw,'utf8')>MAX_BYTES)throw Error('Diagram preview byte budget.');
    // Tokenize *all* start tags, copying literal text & end tags;
    // no HTML parser, no partial regex stripping of unknown content.
    // A strict second parser rejects unknown tags, unbalanced trees,
    // entities, events, references, URL/CSS and invalid numbers.
    let i=0,out='',approximate=false;
    while(i<raw.length){
        if(raw[i]!=='<'){
            let j=raw.indexOf('<',i);if(j<0)j=raw.length;
            out+=raw.slice(i,j);i=j;continue;
        }
        const close=/^<\/[A-Za-z][A-Za-z0-9]*\s*>/.exec(raw.slice(i));
        if(close){out+=close[0];i+=close[0].length;continue;}
        const start=/^<([A-Za-z][A-Za-z0-9]*)/.exec(raw.slice(i));
        if(!start)throw Error('Unsupported diagram syntax.');
        const tag=start[1],attrs=[],used=new Set(),converted=new Map();
        let p=i+start[0].length,ending;
        while(p<raw.length){
            const end=/^\s*(\/?)>/.exec(raw.slice(p));
            if(end){p+=end[0].length;ending=end[1]?'/>' : '>';break;}
            const a=/^\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/.exec(raw.slice(p));
            if(!a||used.has(a[1])||used.size>=40)throw Error('Invalid or duplicate diagram attributes.');
            used.add(a[1]);p+=a[0].length;
            const [name,value]=[a[1],a[2]??a[3]];
            // IDs are not used by thumbnails. All references, including
            // fragment refs to these IDs, are rejected by the validator.
            if(name==='id'&&validId.test(value)&&!/[\r\n]/.test(value)){approximate=true;continue;}
            if(tag==='svg'&&((name==='data-spectral-inline-svg'&&value==='1')||
                (name==='role'&&value==='img')||(name==='contenteditable'&&value==='false')||
                (name==='aria-label'&&value.length<=2048)||(name==='style'&&LAYOUT.has(value)))){
                approximate=true;continue;
            }
            if((tag==='text'||tag==='tspan')&&name==='style'){
                // Exact typography pattern used by shipped walkthroughs,
                // mapped to closed presentation attributes with a
                // generic font and normal/bold weight. Never process
                // arbitrary CSS, URLs, variables or escape sequences.
                const font=/^font:([1-9][0-9]{2}) ([1-9][0-9]{0,2})px (Consolas,monospace|Segoe UI,Arial,sans-serif);fill:(#[0-9a-fA-F]{6});white-space:pre$/.exec(value);
                if(!font||font[0]!==value||Number(font[1])>900||Number(font[2])>256)throw Error('Unsupported diagram typography.');
                converted.set('font-weight',Number(font[1])>=600?'bold':'normal');
                converted.set('font-size',font[2]);
                converted.set('font-family',font[3]==='Consolas,monospace'?'monospace':'sans-serif');
                converted.set('fill',font[4]);converted.set('white-space','pre');approximate=true;continue;
            }
            // Copy original quoted token; second parser checks all retained attrs.
            attrs.push(a[0]);
        }
        if(!ending)throw Error('Unclosed diagram start tag.');
        for(const [k,v] of converted){
            if(used.has(k))throw Error('Conflicting typography and presentation attribute.');
            attrs.push(' '+k+'="'+v+'"');
        }
        out+='<'+tag+attrs.join('')+ending;i=p;
    }
    return {markup:out,approximate};
}
function countNodes(tree){return 1+tree.children.reduce((n,c)=>n+(typeof c==='string'?0:countNodes(c)),0);}
function previewSvgThumbnail(fragment,item,id){
    try{
        if(item.kind!=='svg'||item.rawHashScope!=='subtree'||!item.editorRange||item.editorRange.unit!=='utf16-code-unit')
            throw Error('Not a verified atomic diagram.');
        const {start,end}=item.editorRange;
        if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<=start||end>fragment.length)
            throw Error('Invalid diagram range.');
        const raw=fragment.slice(start,end);
        if(hash(raw)!==item.subtreeHash||item.subtreeHash!==item.rawHash)throw Error('Diagram bytes differ from inventory.');
        const stripped=stripMediaContextSuffix(raw);
        const prepared=normalizePreview(stripped?.markup??raw);
        if(stripped)prepared.approximate=true;
        const p=prepareStaticSvg({kind:'svg',svg:prepared.markup,alt:'Spectral diagram preview '+item.ordinal},id);
        const nodes=countNodes(p.tree);
        if(nodes>MAX_NODES)throw Error('Diagram preview node budget.');
        validatePreparedTree(p.tree,p.id);
        return {state:'static',id:p.id,tree:p.tree,sourceHash:item.subtreeHash,nodes,approximate:prepared.approximate};
    }catch{return {state:'unavailable'};}
}
module.exports={previewSvgThumbnail,normalizePreview};
