'use strict';

// Read-only, dependency-free semantic inventory and diff. This parses a
// balanced editor fragment as DATA. It never invokes a DOM, evaluates code,
// fetches resources, or serializes content back into a source file.
const {createHash}=require('node:crypto');
const {extractEditorInnerHtml}=require('./spectralwebCore');
const {recognizeStyledExplanation}=require('./styledExplanationReview');
const {inspectMediaContext}=require('./mediaContextEvidence');
const {recognizeTypedLink,reusableReferenceCatalog}=require('./sipLink');
const {inspectNoteContext,VERSION:NOTE_CONTEXT_VERSION}=require('./noteContextEvidence');
const {inspectNoteAnchorContext}=require('./noteAnchorContext');
const {projectSource,compactProjectionOrigins,editHunks}=require('./sourceProjection');
const VOID=new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const BLOCK=new Set('p div li h1 h2 h3 h4 h5 h6'.split(' '));
const OMIT=new Set('svg img picture audio video canvas object embed iframe button'.split(' '));
const TRANSIENT=new Set(['cursor','cursor-marker','line-number']);
const OMIT_CLASS=new Set(['note-button','image-button-reveal','spectral-attachment']);
const KNOWN=new Set('a abbr address article aside b bdi bdo blockquote br caption cite code col colgroup data dd del details dfn div dl dt em figcaption figure font footer h1 h2 h3 h4 h5 h6 header hr i ins kbd li main mark menu nav ol p pre q s samp section small span strike strong sub summary sup table tbody td th thead tfoot time tr tt u ul var wbr'.split(' '));
const hash=value=>createHash('sha256').update(value,'utf8').digest('hex');
const short=(s,n=240)=>String(s??'').slice(0,n);
const jsonHash=o=>hash(JSON.stringify(o));
const isElement=n=>n.type==='element';

function decodeEntities(text,issues=null) {
    const known={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:'\u00a0',copy:'©',reg:'®',hellip:'…',ndash:'–',mdash:'—',times:'×',le:'≤',ge:'≥'};
    // Unknown named references remain literal and explicitly unverified.
    return text.replace(/&(?:#x[\da-f]+|#\d+|[a-z][\da-z]*);?/gi,raw=>{
        if(!raw.endsWith(';')){issues?.add('unsupported or unescaped entity '+short(raw,32));return raw;}
        const name=raw.slice(1,-1);
        if(name[0]==='#'){
            const num=name[1]?.toLowerCase()==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
            if(!Number.isInteger(num)||num<=0||num>0x10ffff||(num>=0xd800&&num<=0xdfff)||(num>=0x80&&num<=0x9f)){
                issues?.add('unsupported numeric entity');return raw;
            }
            return String.fromCodePoint(num);
        }
        if(Object.hasOwn(known,name))return known[name];
        if(['AMP','LT','GT','QUOT','COPY','REG'].includes(name))return known[name.toLowerCase()];
        issues?.add('unknown named entity '+short(name,32));return raw;
    });
}
function parseAttributes(raw,issues){
    const lead=raw.match(/^<[a-z][\w:-]*/i);
    if(!lead)throw Error('invalid start tag');
    const attrs=Object.create(null);
    let rest=raw.slice(lead[0].length);
    const attr=/^\s+([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+)))?/;
    let count=0;
    while(!/^\s*\/?>$/.test(rest)){
        if(++count>512)throw Error('too many attributes on editor element');
        const m=attr.exec(rest);
        if(!m)throw Error('unsupported attribute syntax');
        const name=m[1].toLowerCase();
        if(Object.hasOwn(attrs,name))throw Error('duplicate HTML attribute '+short(name));
        attrs[name]=decodeEntities(m[2]??m[3]??m[4]??'',issues);
        rest=rest.slice(m[0].length);
    }
    return attrs;
}
const classes=n=>(n.attrs?.class||'').split(/\s+/).filter(Boolean);
const hasClass=(n,list)=>classes(n).some(c=>list.has(c));
const omitted=n=>isElement(n)&&(OMIT.has(n.name)||hasClass(n,OMIT_CLASS));
// Authored rich atoms may legitimately use an editor-marker class. Only
// a marker outside a source-neutral rich atom is a transient editor node.
const transient=n=>isElement(n)&&!omitted(n)&&hasClass(n,TRANSIENT);
// Small linear, quote-aware lexical scanner. This is not browser HTML
// error recovery; malformed input remains explicitly unverified.
function* scanTokens(html){
    for(let i=0;i<html.length;){
        if(html[i]!=='<'){
            let end=html.indexOf('<',i);if(end<0)end=html.length;
            yield {raw:html.slice(i,end),text:true};i=end;continue;
        }
        if(html.startsWith('<!--',i)){
            const end=html.indexOf('-->',i+4);
            if(end<0)throw Error('unterminated editor comment');
            yield {raw:html.slice(i,end+3),comment:true};i=end+3;continue;
        }
        let j=i+1,closing=false;
        if(html[j]==='/'){closing=true;j++;}
        const startName=j;
        if(!/[A-Za-z]/.test(html[j]||''))throw Error('unsupported editor markup at '+i);
        while(j<html.length&&/[\w:-]/.test(html[j]))j++;
        const name=html.slice(startName,j).toLowerCase();
        let quote=null,end=j;
        for(;end<html.length;end++){
            const ch=html[end];
            if(quote){if(ch===quote)quote=null;continue;}
            if(ch==='"'||ch==="'"){quote=ch;continue;}
            if(ch==='<')throw Error('unescaped < in editor tag');
            if(ch==='>')break;
        }
        if(end===html.length||quote)throw Error('unterminated editor tag '+name);
        const raw=html.slice(i,end+1),selfClosing=/\/\s*>$/.test(raw);
        if(closing&&!/^\s*>$/.test(html.slice(j,end+1)))throw Error('unsupported closing tag syntax');
        yield {raw,name,closing,selfClosing};i=end+1;
    }
}
class BoundedIssues extends Set {
    add(issue){if(this.size<200)super.add(issue);else this.truncated=true;return this;}
}
function parseEditorTree(html){
    const root={type:'root',children:[],start:0,end:html.length};
    const stack=[root],issues=new BoundedIssues();
    let offset=0,tokens=0;
    if(html.length>16*1024*1024)throw Error('editor fragment exceeds 16 MiB analysis budget');
    for(const t of scanTokens(html)){
        if(++tokens>300000)throw Error('editor token count exceeds analysis budget');
        const start=offset,end=start+t.raw.length;offset=end;
        const parent=stack.at(-1);
        if(t.text){parent.children.push({type:'text',raw:t.raw,start,end});continue;}
        if(t.comment){parent.children.push({type:'comment',raw:t.raw,start,end});continue;}
        if(t.closing){
            if(stack.length===1||parent.name!==t.name)throw Error('unbalanced markup at '+start);
            parent.close=t.raw;parent.end=end;stack.pop();continue;
        }
        const attrs=parseAttributes(t.raw,issues);
        const node={type:'element',name:t.name,attrs,open:t.raw,close:'',children:[],start,end};
        parent.children.push(node);
        const inForeign=stack.some(n=>n.name==='svg'||n.name==='math');
        if(!inForeign&&!VOID.has(t.name)&&t.selfClosing&&t.name!=='svg'&&t.name!=='math')
            throw Error('non-void HTML self-closing tag '+t.name);
        if(!inForeign){
            if(stack.some(n=>n.name==='p')&&['p','div','section','table','ul','ol','h1','h2','h3','h4','h5','h6'].includes(t.name))
                issues.add('HTML may auto-close a paragraph; browser projection requires verification');
            if((t.name==='a'||t.name==='button')&&stack.some(n=>n.name===t.name))
                issues.add('nested interactive markup may be repaired by a browser');
            if(t.name==='script'||t.name==='style'||t.name==='template')
                issues.add('opaque script/style/template within editor; never executed and projection not certified');
            if(!KNOWN.has(t.name)&&!OMIT.has(t.name)&&t.name!=='math')
                issues.add('unknown visible element '+short(t.name,32));
        }
        if(!VOID.has(t.name)&&!t.selfClosing){
            stack.push(node);
            if(stack.length>128)throw Error('editor nesting exceeds analysis budget');
        }
    }
    if(stack.length!==1)throw Error('unbalanced editor fragment');
    return {root,issues};
}
function projectTree(root,issues){
    let out='';
    function visit(n){
        n.pStart=out.length;
        if(n.type==='text')out+=decodeEntities(n.raw,issues).replace(/\r\n?/g,'\n');
        else if(n.type==='comment'||transient(n)||omitted(n)){}
        else if(isElement(n)&&n.name==='br')out+='\n';
        else{
            for(const ch of n.children||[])visit(ch);
            if(isElement(n)){
                if(BLOCK.has(n.name))out+='\n';
                else if(['td','th'].includes(n.name))out+='\t';
                else if(n.name==='tr'){
                    // Renderer trims final cell tabs, then appends a newline.
                    const before=out.length;
                    out=out.replace(/\t+$/,'');
                    if(out.length!==before){
                        const cap=k=>{
                            if(k.pStart!==undefined){k.pStart=Math.min(k.pStart,out.length);k.pEnd=Math.min(k.pEnd,out.length);}
                            for(const c of k.children||[])cap(c);
                        };
                        for(const c of n.children)cap(c);
                    }
                    out+='\n';
                }
            }
        }
        n.pEnd=out.length;
    }
    visit(root);
    return out;
}
function canonicalAttributes(n){
    return Object.keys(n.attrs).sort().map(k=>[k,k==='class'
        ? [...new Set(n.attrs[k].split(/\s+/).filter(Boolean))].sort().join(' ')
        : n.attrs[k]]);
}
function summarizeAttributes(n){
    const visible=new Set(['id','class','style','title','alt','role','aria-label','width','height','viewbox','fill','stroke','color','data-ln','data-select-id','href','contenteditable']);
    return (n.attrs?Object.keys(n.attrs).sort():[]).map(name=>{
        const value=n.attrs[name],entry={name,hash:hash(value),characters:value.length};
        // Never dump base64 payloads or executable/event attribute content.
        // Selected small presentation values are literal review snippets.
        if(visible.has(name)&&!/^\s*(?:data:|javascript:)/i.test(value)&&value.length<=512)entry.preview=short(value,240);
        return entry;
    });
}
function attributeChanges(left,right){
    const a=new Map((left.attributeSummary||[]).map(x=>[x.name,x])),b=new Map((right.attributeSummary||[]).map(x=>[x.name,x]));
    return [...new Set([...a.keys(),...b.keys()])].sort().filter(k=>a.get(k)?.hash!==b.get(k)?.hash)
        .map(name=>({name,before:a.get(name)||null,after:b.get(name)||null}));
}
function canonicalSubtree(n,insideRich=false){
    if(n.type==='text')return ['text',decodeEntities(n.raw).replace(/\r\n?/g,'\n')];
    if(n.type==='comment')return ['comment',n.raw];
    if(!insideRich&&transient(n))return null;
    const rich=insideRich||omitted(n);
    return [n.name,canonicalAttributes(n),(n.children||[]).map(c=>canonicalSubtree(c,rich)).filter(x=>x!==null)];
}
function classification(n){
    if(n.type==='comment')return {kind:'comment',category:'opaque',atomic:true};
    const c=classes(n);
    if(transient(n)||n.name==='br')return null;
    if(omitted(n)){
        let kind=c.includes('note-button')?'note':c.includes('spectral-attachment')?'attachment':
            c.includes('image-button-reveal')?'image-control':c.includes('spectral-typed-link')&&n.name==='button'?'typed-link':n.name;
        return {kind,category:'annotation',atomic:true};
    }
    if(c.some(x=>['kd-src','spectral-source'].includes(x)))return {kind:'source-container',category:'structure',atomic:false};
    if(c.some(x=>['kd-line','spectral-line','spectral-source-line'].includes(x))||n.attrs['data-spectral-role']==='source-line')
        return {kind:'source-line',category:'structure',atomic:false};
    if(['script','style','template'].includes(n.name)||!KNOWN.has(n.name))
        return {kind:n.name,category:'opaque',atomic:true};
    if(n.name==='a')return {kind:'link',category:'annotation',atomic:false};
    if(n.attrs.style||c.length||['b','strong','i','em','u','mark','font','code','s','strike','sub','sup'].includes(n.name))
        return {kind:'formatting',category:'annotation',atomic:false};
    return {kind:n.name,category:'structure',atomic:false};
}
function notePreview(n,kind){
    if(kind!=='note')return undefined;
    const message=n.attrs['data-message'];
    if(message&&message.length<=16384&&/^[A-Za-z0-9+/]*={0,2}$/.test(message))
        return short(Buffer.from(message,'base64').toString('utf8'),240);
    return short(n.attrs.title||n.attrs['aria-label']||'',240);
}
function lineStarts(text){
    const starts=[0];
    for(let i=0;i<text.length;i++)if(text[i]==='\n')starts.push(i+1);
    return starts;
}
function sourceCoordinateMap(text){
    const starts=[0],bytes=new Int32Array(text.length+1).fill(-1);
    let at=0;bytes[0]=0;
    // One exact UTF-16 scan instead of allocating/encoding a scalar
    // string for Buffer.byteLength on every character and rescanning
    // line endings. Lone surrogate code units have Node UTF-8's 3-byte
    // replacement width; valid pairs keep the forbidden interior -1.
    for(let i=0;i<text.length;){
        const c=text.charCodeAt(i);
        if(c===13){
            at++;bytes[++i]=at;
            if(text.charCodeAt(i)===10){at++;bytes[++i]=at;}
            starts.push(i);continue;
        }
        if(c===10){at++;bytes[++i]=at;starts.push(i);continue;}
        const next=text.charCodeAt(i+1);
        if(c>=0xd800&&c<=0xdbff&&next>=0xdc00&&next<=0xdfff){
            at+=4;i+=2;bytes[i]=at;
        }else{
            at+=c<0x80?1:c<0x800?2:3;bytes[++i]=at;
        }
    }
    return {starts,bytes};
}
function exactSourceLocation(text,coords,offset){
    if(coords.bytes[offset]<0||(text[offset-1]==='\r'&&text[offset]==='\n'))return null;
    const line=Math.max(0,lowerBound(coords.starts,offset+1,x=>x)-1);
    return {line:line+1,column:Array.from(text.slice(coords.starts[line],offset)).length};
}
function lowerBound(list,value,fn){
    let lo=0,hi=list.length;
    while(lo<hi){const m=(lo+hi)>>1;if(fn(list[m])<value)lo=m+1;else hi=m;}
    return lo;
}
function locate(text,starts,offset){
    const line=Math.max(0,lowerBound(starts,offset+1,x=>x)-1);
    const end=line+1<starts.length?starts[line+1]-1:text.length;
    return {line:line+1,column:offset-starts[line],text:text.slice(starts[line],end),previous:line?text.slice(starts[line-1],starts[line]-1):'',next:line+1<starts.length?text.slice(starts[line+1],line+2<starts.length?starts[line+2]-1:text.length):''};
}
function metadataFromHtml(html){
    const matches=[...html.matchAll(/<script\s+id=["']spectralweb-metadata["']\s+type=["']application\/json["']\s*>([\s\S]*?)<\/script>/gi)];
    if(matches.length!==1)return null;
    try{
        const m=JSON.parse(matches[0][1]);
        return m.format==='spectralweb-vscode-html'&&m.version===1&&typeof m.plainText==='string'?m.plainText:null;
    }catch{return null;}
}
function inspectEditorHtmlInternal(html,{sourceText,sourceByteHash,sourceOrigin,reviewFragment}={},capture=null){
    const fragment=reviewFragment??extractEditorInnerHtml(html);
    if(capture)capture.fragment=fragment;
    const metadata=metadataFromHtml(html),warnings=[];
    // A supplied source file is the authority; metadata can be stale. If no
    // source file was supplied, declared metadata is not byte-level evidence.
    const authority=typeof sourceText==='string'?sourceText:metadata;
    const origin=typeof sourceText==='string'?(sourceOrigin||'file'):metadata!==null?'metadata':'projection';
    const base={editorHash:fragment===null?null:hash(fragment),authority,sourceOrigin:origin,
        sourceHash:authority===null?null:(sourceByteHash||hash(authority)),sourceBytesVerified:!!sourceByteHash,metadataMatchesFile:typeof sourceText==='string'&&metadata!==null?metadata===sourceText:null,
        inventory:[],warnings,projection:null,projectionVerified:false,analysisAvailable:false,inventoryConfidence:'unavailable'};
    if(base.metadataMatchesFile===false)warnings.push('declared companion source differs from supplied authoritative source');
    if(fragment===null){warnings.push('No supported editor div found');return base;}
    try{
        const {root,issues}=parseEditorTree(fragment);
        const raw=projectTree(root,issues),projection=projectSource(raw);
        if(capture)Object.assign(capture,{root,issues,rawProjection:raw});
        base.projection=projection;
        base.analysisAvailable=true;
        // Cache only this immutable authoritative input's projection.
        const authorityProjection=authority===null?null:authority===raw?projection:projectSource(authority);
        base.projectionVerified=authority!==null&&authorityProjection===projection&&issues.size===0;
        if(authority===null){base.authority=projection;base.sourceHash=hash(projection);warnings.push('no authoritative source or metadata; comparing renderer projection only');}
        else if(authorityProjection!==projection)warnings.push('editor projection does not match authoritative/declared source');
        warnings.push(...issues);if(issues.truncated)warnings.push('additional parser diagnostics omitted by budget');
        base.inventoryConfidence=issues.size?'partial-opaque':'bounded-balanced';
        if(raw.length>2000000||authority?.length>2000000)throw Error('source projection exceeds 2 million UTF-16 units');
        // Exact typed origin maps avoid allocating millions of objects for
        // large source/companion pairs. The checked projection and range
        // ambiguity rules remain identical to the original inventory.
        const pOrigins=compactProjectionOrigins(raw,projection),
            sOrigins=base.projectionVerified?(authority===raw?pOrigins:compactProjectionOrigins(authority,projection)):null;
        const starts=lineStarts(projection),sourceCoords=sOrigins?sourceCoordinateMap(authority):null;
        // Compare captured document text, not the physical encoding or BOM of a file.
        // Metadata/projection alone is not independent authority for this diagnosis.
        const currentSourceTextSha256=base.projectionVerified&&typeof sourceText==='string'&&
            Buffer.from(sourceText,'utf8').toString('utf8')===sourceText?hash(sourceText):null;
        // File hash includes a leading UTF-8 BOM if present. VS Code may
        // strip it from live document text. An exact alternate match after
        // stripping a single leading BOM is encoding ambiguity, not proof
        // of source drift or correspondence; preserve exact byte evidence.
        const currentSourceTextWithoutLeadingBomSha256=currentSourceTextSha256&&sourceByteHash===currentSourceTextSha256&&
            sourceText.startsWith('\uFEFF')?hash(sourceText.slice(1)):null;
        const currentRawStarts=currentSourceTextSha256?sourceCoords.starts:null;
        const scoreAnchor=(n,parentId)=>{
            const start=lowerBound(pOrigins.starts,n.pStart??0,x=>x);
            const end=lowerBound(pOrigins.starts,(n.pEnd??n.pStart??0),x=>x);
            const a=locate(projection,starts,start),b=locate(projection,starts,end);
            const anchor={projectionStart:start,projectionEnd:end,line:a.line,column:a.column,endLine:b.line,endColumn:b.column,
                lineText:short(a.text),endLineText:short(b.text),textPreview:short(projection.slice(start,end)),
                parentId:parentId||null,projectionUnit:"utf16-code-unit"};
            // Normalized positions are not raw source indices. Expose a
            // range at each boundary where whitespace was omitted.
            if(sOrigins){
                const bounds=i=>[i?sOrigins.ends[i-1]:0,i<sOrigins.length?sOrigins.starts[i]:authority.length];
                anchor.sourceStartRange=bounds(start);anchor.sourceEndRange=bounds(end);
                const sameStart=anchor.sourceStartRange[0]===anchor.sourceStartRange[1],sameEnd=anchor.sourceEndRange[0]===anchor.sourceEndRange[1];
                anchor.sourceUnit='utf16-code-unit';
                if(sameStart)anchor.sourceStartLocation=exactSourceLocation(authority,sourceCoords,anchor.sourceStartRange[0]);
                if(sameEnd)anchor.sourceEndLocation=exactSourceLocation(authority,sourceCoords,anchor.sourceEndRange[0]);
                anchor.sourceMappingUnique=!!(sameStart&&sameEnd&&anchor.sourceStartLocation&&anchor.sourceEndLocation);
                if(base.sourceBytesVerified){
                    const byteRange=r=>r.map(x=>sourceCoords.bytes[x]>=0?sourceCoords.bytes[x]:null);
                    anchor.sourceByteStartRange=byteRange(anchor.sourceStartRange);
                    anchor.sourceByteEndRange=byteRange(anchor.sourceEndRange);
                }
            }
            anchor.key=jsonHash([parentId||null,a.text,a.column,b.text,b.column,projection.slice(start,end)]);
            anchor.contextKey=jsonHash([anchor.key,a.previous,b.next]);
            return anchor;
        };
        // Dense exact formatting repeats the same authored own tags
        // thousands of times. Reuse only immutable evidence of the exact
        // non-atomic own markup, never its children, anchor, context or
        // source identity. Bounded to this one inspection, and give every
        // record independent attribute summary objects.
        const ownEvidenceCache=new Map();let ownEvidenceChars=0;
        function tagEvidence(n,type,own,rawHtml){
            const eligible=!type.atomic&&type.kind==='formatting'&&own.length<=4096;
            const cached=eligible?ownEvidenceCache.get(own):null;
            if(cached&&cached.name===n.name&&cached.open===n.open&&cached.close===n.close)
                return {semanticHash:cached.semanticHash,rawHash:cached.rawHash,attributeSummary:cached.attributeSummary.map(a=>({...a}))};
            const semantic=type.atomic?canonicalSubtree(n):[n.name,canonicalAttributes(n)];
            const evidence={semanticHash:jsonHash(semantic),rawHash:hash(type.atomic?rawHtml:own),attributeSummary:summarizeAttributes(n)};
            if(eligible&&!cached&&ownEvidenceCache.size<1024&&ownEvidenceChars+own.length<=1048576){
                ownEvidenceCache.set(own,{name:n.name,open:n.open,close:n.close,semanticHash:evidence.semanticHash,rawHash:evidence.rawHash,
                    attributeSummary:evidence.attributeSummary.map(a=>({...a}))});
                ownEvidenceChars+=own.length;
            }
            return evidence;
        }
        function walk(n,parentId=null){
            if(n.type==='text'||transient(n))return;
            if(n.pStart===undefined)return; // hidden subtree is represented atomically by parent
            if(n.type==='root'){for(const ch of n.children)walk(ch,parentId);return;}
            const type=classification(n),id=n.attrs?.id||null;
            if(type){
                const rawHtml=fragment.slice(n.start,n.end),atomic=type.atomic;
                const own=n.type==='comment'?n.raw:n.open+n.close;
                const evidence=tagEvidence(n,type,own,rawHtml);
                const styledExplanation=type.kind==='svg'?recognizeStyledExplanation(rawHtml,id):null;
                const typedLink=type.kind==='typed-link'?recognizeTypedLink(rawHtml,id):null;
                const anchor=scoreAnchor(n,parentId);
                const mediaContext=['svg','img','audio'].includes(type.kind)?inspectMediaContext(n.attrs,rawHtml,id,{currentSourceTextSha256,currentSourceTextWithoutLeadingBomSha256,
                    source:sourceText,starts:currentRawStarts,anchor,sourceProjectionVerified:base.projectionVerified&&currentSourceTextSha256!==null}):null;
                let noteContext=null;
                if(type.kind==='note'&&n.name==='button'){
                    noteContext=inspectNoteContext(n.attrs,{currentSourceTextSha256,currentSourceTextWithoutLeadingBomSha256});
                    const localAnchor=inspectNoteAnchorContext(n.attrs,noteContext,{source:sourceText,starts:currentRawStarts,anchor,
                        sourceProjectionVerified:base.projectionVerified&&currentSourceTextSha256!==null});
                    if(localAnchor)noteContext={...(noteContext??{format:NOTE_CONTEXT_VERSION,declared:false,identityAndPayload:'unverified',sourceText:'unverified'}),localAnchor};
                }
                if(base.inventory.length>=50000)throw Error('rich inventory count exceeds analysis budget');
                base.inventory.push({ordinal:base.inventory.length+1,...type,id,anchor,
                    semanticHash:evidence.semanticHash,rawHash:evidence.rawHash,subtreeHash:hash(rawHtml),
                    bytes:Buffer.byteLength(rawHtml),notePreview:notePreview(n,type.kind),
                    rawHashScope:atomic?'subtree':'own-tags',editorRange:{start:n.start,end:n.end,unit:'utf16-code-unit'},
                    attributeSummary:evidence.attributeSummary,...(styledExplanation?{styledExplanation}:{}),...(typedLink?{typedLink:{format:typedLink.format,id:typedLink.id,label:typedLink.label,target:typedLink.target,passive:typedLink.passive}}:{}),...(noteContext?{noteContext}:{}),...(mediaContext?{mediaContext}:{})});
            }
            if(!type?.atomic)for(const ch of n.children||[])walk(ch,id||parentId);
        }
        walk(root);
        const duplicates=new Map();
        for(const a of base.inventory)if(a.id)duplicates.set(a.id,(duplicates.get(a.id)||0)+1);
        for(const [id,count] of duplicates)if(count>1)warnings.push('duplicate editor ID '+short(id,120)+' ('+count+')');
        return base;
    }catch(error){
        warnings.push('unverifiable editor structure: '+error.message);
        base.analysisAvailable=false;base.projectionVerified=false;base.inventoryConfidence='unavailable';base.inventory=[];
        return base;
    }
}
function inspectEditorHtml(html,options){return inspectEditorHtmlInternal(html,options);}
function itemView(a){
    return {ordinal:a.ordinal,id:a.id,kind:a.kind,category:a.category,semanticHash:a.semanticHash,rawHash:a.rawHash,subtreeHash:a.subtreeHash,rawHashScope:a.rawHashScope,editorRange:a.editorRange,
        attributeSummary:a.attributeSummary,bytes:a.bytes,notePreview:a.notePreview,...(a.styledExplanation?{styledExplanation:a.styledExplanation}:{}),...(a.typedLink?{typedLink:a.typedLink}:{}),...(a.noteContext?{noteContext:a.noteContext}:{}),...(a.mediaContext?{mediaContext:a.mediaContext}:{}),anchor:{line:a.anchor.line,column:a.anchor.column,endLine:a.anchor.endLine,
        endColumn:a.anchor.endColumn,lineText:a.anchor.lineText,parentId:a.anchor.parentId,projectionUnit:a.anchor.projectionUnit,
        sourceStartRange:a.anchor.sourceStartRange,sourceEndRange:a.anchor.sourceEndRange,sourceMappingUnique:a.anchor.sourceMappingUnique,
        sourceUnit:a.anchor.sourceUnit,sourceStartLocation:a.anchor.sourceStartLocation,sourceEndLocation:a.anchor.sourceEndLocation,
        sourceByteStartRange:a.anchor.sourceByteStartRange,sourceByteEndRange:a.anchor.sourceByteEndRange}};
}
function compareInventories(left,right,{includeMatches=false}={}){
    const a=new Set(left),b=new Set(right),pairs=[];
    function index(items,key){
        const m=new Map();
        for(const x of items){const k=key(x);if(k===null||k===undefined)continue;if(!m.has(k))m.set(k,[]);m.get(k).push(x);}
        return m;
    }
    const leftIds=index(left,x=>x.id),rightIds=index(right,x=>x.id);
    function unique(key,method,guard=()=>true){
        const l=index(a,key),r=index(b,key);
        for(const [k,L] of l){
            const R=r.get(k);
            // Distinct explicit identities are not equivalent just because
            // payload/context/anchor resembles an older record. Treat
            // the unmatched named records as removal and addition.
            if(L.length===1&&R?.length===1&&!(L[0].id&&R[0].id&&L[0].id!==R[0].id)&&guard(k,L[0],R[0])){
                pairs.push({left:L[0],right:R[0],method});a.delete(L[0]);b.delete(R[0]);
            }
        }
    }
    unique(x=>x.id,'stable-id',k=>leftIds.get(k)?.length===1&&rightIds.get(k)?.length===1);
    // Distinct layout wrappers can share identical own attributes and
    // zero-source-width anchors while containing different unchanged SVGs.
    // An exact unique subtree disambiguates them without selecting by ordinal.
    unique(x=>x.kind+'|'+x.anchor.key+'|'+x.subtreeHash,'exact-subtree-and-anchor');
    unique(x=>x.kind+'|'+x.anchor.key+'|'+x.semanticHash,'exact-content-and-anchor');
    unique(x=>x.kind+'|'+x.anchor.contextKey+'|'+x.semanticHash,'exact-content-and-context');
    unique(x=>x.kind+'|'+x.anchor.key,'unique-anchor');
    unique(x=>x.kind+'|'+x.anchor.contextKey,'unique-context');
    unique(x=>x.kind+'|'+x.subtreeHash,'unique-subtree');
    unique(x=>x.kind+'|'+x.semanticHash,'unique-content');
    // Multiple annotations at one zero-source-width boundary have an
    // important relative order (e.g. diagram then note vs note then diagram).
    // Compare matched order within the same old/new point, not absolute
    // ordinals, which shift when unrelated rich items are inserted.
    const orderGroups=new Map(),reordered=new Set();
    for(const p of pairs){
        const l=p.left.anchor,r=p.right.anchor;
        if(l.projectionStart===l.projectionEnd&&r.projectionStart===r.projectionEnd&&l.key===r.key){
            const key=JSON.stringify([l.parentId,l.projectionStart,r.parentId,r.projectionStart]);
            if(!orderGroups.has(key))orderGroups.set(key,[]);
            orderGroups.get(key).push(p);
        }
    }
    for(const group of orderGroups.values()){
        const oldOrder=[...group].sort((a,b)=>a.left.ordinal-b.left.ordinal);
        // O(n) inversion membership (rather than quadratic pair checks)
        // via max prior and min later right ordinals.
        let max=-1;
        for(const p of oldOrder){if(p.right.ordinal<max)reordered.add(p);max=Math.max(max,p.right.ordinal);}
        let min=Infinity;
        for(let i=oldOrder.length-1;i>=0;i--){const p=oldOrder[i];if(p.right.ordinal>min)reordered.add(p);min=Math.min(min,p.right.ordinal);}
    }
    const changes=[],ambiguous=[],matches=[],summary={unchanged:0,modified:0,anchorChanged:0,contextReview:0,orderChanged:0,serializationOnly:0,added:0,removed:0,ambiguous:0};
    for(const p of pairs){
        const L=p.left,R=p.right;
        const contentChanged=L.semanticHash!==R.semanticHash||L.kind!==R.kind;
        const anchorChanged=L.anchor.key!==R.anchor.key;
        const serializationChanged=L.rawHash!==R.rawHash;
        const contextChanged=L.anchor.contextKey!==R.anchor.contextKey;
        // Source structure changes are separately visible; mere source
        // location shifts never become annotation modifications.
        const contextReview=contextChanged&&R.category==='annotation';
        const orderChanged=reordered.has(p);
        const type=contentChanged?'modified':anchorChanged?'anchor-changed':orderChanged?'order-changed':serializationChanged?'serialization-only':contextReview?'context-changed-review':'unchanged';
        if(includeMatches)matches.push({leftOrdinal:L.ordinal,rightOrdinal:R.ordinal,method:p.method,type,contentChanged,anchorChanged,contextChanged,serializationChanged,orderChanged});
        if(type==='unchanged'){summary.unchanged++;continue;}
        if(type==='modified')summary.modified++;
        if(anchorChanged)summary.anchorChanged++;
        if(contextReview)summary.contextReview++;
        if(orderChanged)summary.orderChanged++;
        if(type==='serialization-only')summary.serializationOnly++;
        changes.push({type,method:p.method,category:R.category,kind:R.kind,contentChanged,anchorChanged,contextChanged,
            serializationChanged,orderChanged,attributeChanges:contentChanged?attributeChanges(L,R):[],before:itemView(L),after:itemView(R)});
    }
    function ambiguousBy(key,reason){
        const l=index(a,key),r=index(b,key);
        for(const [k,L] of l){
            const R=r.get(k);
            if(R?.length&&(L.length>1||R.length>1)){
                ambiguous.push({reason,kind:L[0].kind,before:L.map(itemView),after:R.map(itemView)});
                summary.ambiguous++;for(const x of L)a.delete(x);for(const x of R)b.delete(x);
            }
        }
    }
    ambiguousBy(x=>JSON.stringify([x.kind,x.id??null,x.anchor.key]),'multiple-items-at-same-anchor');
    ambiguousBy(x=>JSON.stringify([x.kind,x.id??null,x.semanticHash]),'multiple-identical-rich-items');
    for(const x of a){summary.removed++;changes.push({type:'removed',category:x.category,kind:x.kind,before:itemView(x)});}
    for(const x of b){summary.added++;changes.push({type:'added',category:x.category,kind:x.kind,after:itemView(x)});}
    return {summary,changes,ambiguous,matched:pairs.length,...(includeMatches?{matches}:{})};
}
function diffSource(left,right){
    const available=left.authority!==null&&right.authority!==null;
    if(!available)return {available:false,changed:null,hunks:[]};
    const L=left.authority,R=right.authority;
    const exact=left.sourceBytesVerified&&right.sourceBytesVerified;
    const changed=left.sourceHash!==right.sourceHash;
    const mode=exact?'supplied-source-file-bytes':left.sourceOrigin==='projection'||right.sourceOrigin==='projection'?'projection-comparison-only':left.sourceOrigin==='metadata'||right.sourceOrigin==='metadata'?'declared-source-text':'supplied-source-text';
    if(!changed)return {available:true,changed:false,mode,leftHash:left.sourceHash,rightHash:right.sourceHash,hunks:[]};
    const edits=editHunks(L,R,512,4000000);
    return {available:true,changed:true,mode,leftHash:left.sourceHash,rightHash:right.sourceHash,hunks:edits===null?null:edits.map(h=>({
        unit:'utf16-code-unit',start:h.start,end:h.end,deletedCharacters:h.end-h.start,insertedCharacters:h.text.length,
        deleted:short(L.slice(h.start,h.end)),inserted:short(h.text),deletedHash:hash(L.slice(h.start,h.end)),insertedHash:hash(h.text)
    }))};
}
function compareInspections(L,R,{includeMatches=false}={}){
    const source=diffSource(L,R);
    const rich=L.analysisAvailable&&R.analysisAvailable
        ? L.editorHash===R.editorHash?{summary:{unchanged:L.inventory.length,modified:0,anchorChanged:0,contextReview:0,orderChanged:0,serializationOnly:0,added:0,removed:0,ambiguous:0},changes:[],ambiguous:[],matched:L.inventory.length,
            ...(includeMatches?{matches:L.inventory.map((a,i)=>({leftOrdinal:a.ordinal,rightOrdinal:R.inventory[i]?.ordinal,method:'identical-fragment',
                type:'unchanged',contentChanged:false,anchorChanged:false,contextChanged:false,serializationChanged:false,orderChanged:false}))}:{})}
          :compareInventories(L.inventory,R.inventory,{includeMatches}):null;
    const view=x=>({editorHash:x.editorHash,sourceOrigin:x.sourceOrigin,sourceHash:x.sourceHash,
        projectionVerified:x.projectionVerified,inventoryConfidence:x.inventoryConfidence,metadataMatchesFile:x.metadataMatchesFile,analysisAvailable:x.analysisAvailable,
        projectionHash:x.projection===null?null:hash(x.projection),
        inventoryCount:x.inventory.length,counts:x.inventory.reduce((m,i)=>(m[i.kind]=(m[i.kind]||0)+1,m),Object.create(null)),warnings:x.warnings});
    const editorMarkupChanged=L.editorHash!==null&&R.editorHash!==null?L.editorHash!==R.editorHash:null;
    const unclassifiedMarkupChange=editorMarkupChanged===true&&source.changed===false&&!!rich&&
        rich.changes.length===0&&rich.ambiguous.length===0;
    return {format:'spectral-semantic-diff-v1',source,rich,left:view(L),right:view(R),
        editorMarkupChanged,unclassifiedMarkupChange,comparable:!!rich,projectionsVerified:L.projectionVerified&&R.projectionVerified};
}
function compareEditorHtml(leftHtml,rightHtml,{leftSource,rightSource,leftSourceHash,rightSourceHash}={}){
    const L=inspectEditorHtml(leftHtml,{sourceText:leftSource,sourceByteHash:leftSourceHash});
    const R=inspectEditorHtml(rightHtml,{sourceText:rightSource,sourceByteHash:rightSourceHash});
    return compareInspections(L,R);
}
// Internal safe literal source-node map for a strictly bounded rebase.
function separatedLiteralRuns(n,raw){
    // Entire projected node must agree, not just a convenient substring.
    // Entity spellings and normalized separators remain immutable barriers.
    // Sticky-free global token scan avoids slicing the remaining node for
    // every character. Bare/unsupported ampersands cannot authorize runs.
    const projection=raw.slice(n.pStart,n.pEnd),runs=[];
    if(decodeEntities(n.raw).replace(/\r\n?/g,'\n')!==projection)return [];
    let htmlAt=0,pAt=0;
    const append=end=>{
        const len=end-htmlAt;
        if(n.raw.slice(htmlAt,end)!==projection.slice(pAt,pAt+len))return false;
        if(len){
            if(runs.length>=150000)throw Error('entity-separated literal run budget exceeded');
            runs.push({start:n.start+htmlAt,end:n.start+end,pStart:n.pStart+pAt,pEnd:n.pStart+pAt+len});
        }
        htmlAt=end;pAt+=len;return true;
    };
    for(const m of n.raw.matchAll(/&(?:#x[\da-f]+|#\d+|[a-z][\da-z]*);|&|\r\n?|[\n\x00-\x08\x0b-\x1f\x7f-\x9f\u00A0\u200B-\u200D\uFEFF]|[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/gi)){
        if(!append(m.index))return [];
        const token=m[0],issues=new BoundedIssues();
        if(token==='&'||(token.length===1&&/[\uD800-\uDFFF]/.test(token)))return [];
        const decoded=decodeEntities(token,issues).replace(/\r\n?/g,'\n');
        if(issues.size||projection.slice(pAt,pAt+decoded.length)!==decoded)return [];
        htmlAt+=token.length;pAt+=decoded.length;
    }
    if(!append(n.raw.length)||pAt!==projection.length)return [];
    return runs;
}
function literalSourceNodes(fragment,{allowLiteralLF=false,allowEntitySeparatedLiteralRuns=false}={}){
    const {root,issues}=parseEditorTree(fragment);
    const raw=projectTree(root,issues);
    if(issues.size)throw Error('editor projection is not certified');
    const nodes=[];
    function visit(n){
        if(n.pStart===undefined)return;
        if(n.type==='text'){
            // No entities, newline normalization or invisible characters.
            // Optional raw LF only, not any synthetic markup break or CRLF.
            if(n.raw.length===n.pEnd-n.pStart&&n.raw===raw.slice(n.pStart,n.pEnd)&&
                !/[&\r\u200B-\u200D\uFEFF\u00A0]/.test(n.raw)&&(allowLiteralLF||!n.raw.includes('\n')))
                nodes.push({start:n.start,end:n.end,pStart:n.pStart,pEnd:n.pEnd});
            else if(allowEntitySeparatedLiteralRuns){
                for(const run of separatedLiteralRuns(n,raw)){
                    if(nodes.length>=150000)throw Error('entity-separated literal run budget exceeded');
                    nodes.push(run);
                }
            }
            return;
        }
        for(const c of n.children||[])visit(c);
    }
    visit(root);
    return {raw,nodes};
}

// Read-only serialized editor anchor proof for SIP. This is deliberately
// distinct from a live DOM Range. A later bridge must verify the same
// cleaned snapshot and independently check exact resulting serialization.
const NOTE_PARENTS=new Set('div p li h1 h2 h3 h4 h5 h6 span b i strong em u mark font code samp kbd var small big s strike del ins sub sup pre blockquote section article aside header footer main figure figcaption address dd dt abbr bdi bdo q cite time data'.split(' '));
const BLOCKED_NOTE_ANCESTORS=new Set('a button table thead tbody tfoot tr td th col colgroup select option textarea script style template object iframe canvas svg math picture audio video'.split(' '));
function literalDecodedBoundary(n,rawProjection,offset){
    // Map a DOM text-node UTF-16 boundary back to the exact serialized
    // text. Entity references and CRLF are atomic; no insertion inside
    // their spelling or an astral scalar. Compare the whole decode.
    let htmlAt=0,decoded='',boundary=null;
    while(htmlAt<n.raw.length){
        if(decoded.length===offset)boundary=htmlAt;
        const at=htmlAt;
        let value;
        if(n.raw[htmlAt]==='&'){
            const m=/^&(?:#x[\da-f]+|#\d+|[a-z][\da-z]*);/i.exec(n.raw.slice(htmlAt));
            if(!m)throw Error('uncertified literal entity boundary');
            const issues=new BoundedIssues();
            value=decodeEntities(m[0],issues);if(issues.size)throw Error('uncertified entity');
            htmlAt+=m[0].length;
        }else if(n.raw[htmlAt]==='\r'){
            htmlAt+=n.raw[htmlAt+1]==='\n'?2:1;value='\n';
        }else{
            const cp=n.raw.codePointAt(htmlAt);
            if(cp>=0xd800&&cp<=0xdfff)throw Error('unpaired Unicode surrogate in editor');
            value=String.fromCodePoint(cp);htmlAt+=value.length;
        }
        if(htmlAt<=at)throw Error('empty text token');
        decoded+=value;
    }
    if(decoded.length===offset)boundary=htmlAt;
    if(decoded!==rawProjection.slice(n.pStart,n.pEnd)||boundary===null)
        throw Error('text position lies within an entity, scalar or normalized separator');
    return {rawHtmlOffset:n.start+boundary,decodedLength:decoded.length,decodedHash:hash(decoded)};
}
// A local reuse picker needs only canonical reference descriptors and
// full-document ID counts, not expensive semantic hashes, note payloads
// or source coordinate maps. Use the exact same inert projection parser.
function catalogReusableReferences(fragment,plainText){
    if(typeof fragment!=='string'||typeof plainText!=='string')throw Error('Reference catalogue snapshot unavailable.');
    const {root,issues}=parseEditorTree(fragment),raw=projectTree(root,issues);
    if(issues.size||raw.length>2000000||projectSource(raw)!==plainText)throw Error('Reference catalogue projection is not verified.');
    const counts=new Map();
    function collect(n){
        if(n.attrs?.id)counts.set(n.attrs.id,(counts.get(n.attrs.id)||0)+1);
        for(const child of n.children||[])collect(child);
    }
    collect(root);
    function* visit(n){
        if(n.type==='text'||transient(n)||n.pStart===undefined)return;
        if(n.type==='root'){for(const c of n.children||[])yield* visit(c);return;}
        const type=classification(n);
        if(type?.kind==='typed-link'){
            yield {id:n.attrs.id,raw:fragment.slice(n.start,n.end)};return;
        }
        if(!type?.atomic)for(const c of n.children||[])yield* visit(c);
    }
    return reusableReferenceCatalog(visit(root),counts,'editor');
}
function createEditorBoundaryIndex(fragment,{compactExactBatch=false}={}){
    if(typeof fragment!=='string')throw Error('editor snapshot must be a string');
    const {root,issues}=parseEditorTree(fragment),raw=projectTree(root,issues);
    if(issues.size||raw.length>2000000)throw Error('editor projection is not certified');
    const ids=new Set(),duplicateIds=new Set();
    function collectIds(n){
        if(n.attrs?.id){
            if(ids.has(n.attrs.id))duplicateIds.add(n.attrs.id);
            ids.add(n.attrs.id); // Existing duplicates are not remapped or used as anchors.
        }
        for(const child of n.children||[])collectIds(child);
    }
    collectIds(root); // include descendants of hidden atomic/media records
    let work=0;
    // Local immutable offline batch only. At each parent certify sorted
    // projection intervals once, then inspect just the children touching
    // the requested coordinate. The legacy/live path retains its exact
    // existing all-child traversal and work limit.
    const compactParents=new WeakSet(),compactPlainText=new WeakMap();
    const charge=n=>{work+=n;if(work>2000000)throw Error('editor boundary analysis work budget exceeded');};
    function childWindow(n,q){
        const list=n.children||[];
        if(!compactExactBatch)return [0,list.length];
        if(!compactParents.has(n)){
            let lastStart=n.pStart,lastEnd=n.pStart;
            charge(list.length);
            for(const c of list){
                if(!Number.isSafeInteger(c.pStart)||!Number.isSafeInteger(c.pEnd)||
                    c.pStart<lastStart||c.pEnd<lastEnd||c.pStart>c.pEnd||
                    c.pStart<n.pStart||c.pEnd>n.pEnd)
                    throw Error('editor child projection intervals are not certified monotone');
                lastStart=c.pStart;lastEnd=c.pEnd;
            }
            compactParents.add(n);
        }
        // Inclusive at both ends: zero-width rich groups, exactly shared
        // sibling cuts and candidate parent boundaries must all survive.
        const first=lowerBound(list,q,x=>x.pEnd),last=lowerBound(list,q+1,x=>x.pStart);
        if(first>last)throw Error('editor projection window is ambiguous');
        return [first,last];
    }
    function decodeBoundary(n,offset){
        if(!compactExactBatch){charge(n.raw.length);return literalDecodedBoundary(n,raw,offset);}
        if(!compactPlainText.has(n)){
            charge(n.raw.length);
            // Only direct literal identity allows an O(1) repeated cut.
            // Escaped entities, physical CRLF and capped table ranges
            // retain the established exact lexical decoder instead.
            const actual=raw.slice(n.pStart,n.pEnd);
            compactPlainText.set(n,n.raw===actual?{decodedLength:actual.length,decodedHash:hash(actual)}:null);
        }else if(!compactPlainText.get(n))charge(n.raw.length);
        const direct=compactPlainText.get(n);
        if(!direct)return literalDecodedBoundary(n,raw,offset);
        if(offset<0||offset>n.raw.length||
            (offset>0&&offset<n.raw.length&&n.raw.charCodeAt(offset-1)>=0xd800&&n.raw.charCodeAt(offset-1)<=0xdbff&&
                n.raw.charCodeAt(offset)>=0xdc00&&n.raw.charCodeAt(offset)<=0xdfff))
            throw Error('compact literal boundary splits a Unicode scalar');
        return {rawHtmlOffset:n.start+offset,...direct};
    }
    function resolve(q,affinity){
        if(!Number.isSafeInteger(q)||q<0||q>raw.length||!['before-rich','after-rich'].includes(affinity))
            throw Error('invalid raw projection boundary');
        if(q>0&&q<raw.length&&raw.charCodeAt(q-1)>=0xd800&&raw.charCodeAt(q-1)<=0xdbff&&
            raw.charCodeAt(q)>=0xdc00&&raw.charCodeAt(q)<=0xdfff)throw Error('projection boundary splits Unicode scalar');
        const text=[],children=[],groups=[];
        let opaque=false;
        function childPoint(n,path,i,extra={}){
            const list=n.children||[],at=i<list.length?list[i].start:i?list[i-1].end:
                n.type==='root'?0:n.start+n.open.length;
            return {kind:'child-boundary',parentPath:path,childOffset:i,rawHtmlOffset:at,...extra};
        }
        function visit(n,path,parentBlocked=false,parentSafe=false){
            if(++work>2000000)throw Error('editor boundary analysis work budget exceeded');
            if(n.pStart===undefined||q<n.pStart||q>n.pEnd)return;
            if(n.type==='comment'||transient(n)){if(n.pStart===q)opaque=true;return;}
            if(omitted(n))return; // parent collects contiguous zero-width groups
            if(n.type==='text'){
                if(!parentBlocked&&parentSafe&&n.pStart<q&&q<n.pEnd){
                    const offset=q-n.pStart;
                    text.push({kind:'text',path,textUtf16Offset:offset,...decodeBoundary(n,offset)});
                }
                return;
            }
            const blocked=parentBlocked||(n.type==='element'&&
                (BLOCKED_NOTE_ANCESTORS.has(n.name)||n.attrs.contenteditable?.toLowerCase()==='false'||Object.hasOwn(n.attrs,'hidden')));
            const safe=!blocked&&(n.type==='root'||NOTE_PARENTS.has(n.name));
            // A zero-width non-atomic wrapper can contain distinct
            // rich/empty anchors at one projected position. Don't guess
            // a side of structural markup with no source origin.
            if(n.type!=='root'&&n.pStart===q&&n.pEnd===q)opaque=true;
            const list=n.children||[],[from,to]=childWindow(n,q);
            for(let i=from;i<=to;i++){
                if(++work>2000000)throw Error('editor boundary analysis work budget exceeded');
                const prev=list[i-1],next=list[i];
                const left=prev?.pEnd??n.pStart,right=next?.pStart??(prev?.pEnd??n.pStart);
                if(safe&&left===q&&right===q&&(list.length||n.type==='root'))
                    children.push(childPoint(n,path,i));
            }
            for(let i=from;i<to;){
                if(++work>2000000)throw Error('editor boundary analysis work budget exceeded');
                const c=list[i];
                if(omitted(c)&&c.pStart===q&&c.pEnd===q){
                    let j=i+1;
                    while(j<to&&omitted(list[j])&&list[j].pStart===q&&list[j].pEnd===q)j++;
                    groups.push({safe,before:childPoint(n,path,i,{richCount:j-i}),after:childPoint(n,path,j,{richCount:j-i})});
                    i=j;continue;
                }
                if(!omitted(c))visit(c,[...path,i],blocked,safe);
                i++;
            }
        }
        visit(root,[]);
        if(opaque)throw Error('opaque/zero-width structure at target');
        if(groups.length){
            if(groups.length!==1||!groups[0].safe||text.length)
                throw Error('ambiguous or noneditable rich affinity');
            return affinity==='before-rich'?groups[0].before:groups[0].after;
        }
        if(text.length){
            if(text.length!==1||children.length)throw Error('ambiguous literal boundary');
            return text[0];
        }
        if(!children.length)throw Error('no safe parent boundary');
        // Prefer the unique outermost valid parent when nested formatting
        // boundaries coincide; never insert inside an interactive node.
        const depth=children.reduce((min,c)=>Math.min(min,c.parentPath.length),Infinity);
        const peers=children.filter(c=>c.parentPath.length===depth);
        if(peers.length!==1)throw Error('ambiguous sibling boundary');
        return peers[0];
    }
    return {raw,ids,duplicateIds,resolve};
}
// Narrow native legacy button identity migration helper. The caller
// supplies a previously inspected atomic record's exact raw subtree.
function legacyNoteIdentityOpening(raw){
    if(typeof raw!=='string'||raw.length>2*1024*1024)return null;
    try{
        const token=scanTokens(raw).next().value;
        if(!token||token.text||token.comment||token.closing||token.selfClosing||token.name!=='button')return null;
        const issues=new BoundedIssues(),attrs=parseAttributes(token.raw,issues);
        if(issues.size||Object.hasOwn(attrs,'id')||!(attrs.class||'').split(/\s+/).includes('note-button')||
            Object.hasOwn(attrs,'data-spectral-note-context')||Object.hasOwn(attrs,'data-spectral-note-anchor-context')||
            Object.keys(attrs).some(k=>k.startsWith('on')))return null;
        const message=attrs['data-message'];
        if(typeof message!=='string'||message.length>1024*1024||!(/^[A-Za-z0-9+/]*={0,2}$/.test(message)))return null;
        const bytes=Buffer.from(message,'base64');
        if(bytes.toString('base64')!==message||!Buffer.from(bytes.toString('utf8'),'utf8').equals(bytes))return null;
        const lead=/^<button(?=\s|>)/i.exec(token.raw);if(!lead)return null;
        return {insertOffset:lead[0].length,payloadSha256:createHash('sha256').update(bytes).digest('hex')};
    }catch{return null;}
}
// Internal read-only lexical tree for a separate sandboxed visual
// preview. Never use this as executable browser HTML or mutation authority.
function finalizeFidelityParse(parsed,rawProjection,opening){
    return {...parsed,rawProjection,rootAttrs:parseAttributes(opening,parsed.issues),decodeText:raw=>decodeEntities(raw,parsed.issues)};
}
function fidelityReviewParse(fragment,opening){
    const parsed=parseEditorTree(fragment);
    return finalizeFidelityParse(parsed,projectTree(parsed.root,parsed.issues),opening);
}
// Dedicated internal visual path for a single immutable input. The
// semantic inspector and visual tree use the same certified lexical
// parse, not a global cache or a public inspection payload. The visual
// typed-tree projection is still independently reconstructed and checked.
// On an unavailable inspection retain the prior independent parse path.
function inspectFidelityEditorHtml(html,fragment,opening,options){
    const capture={},inspection=inspectEditorHtmlInternal(html,options,capture);
    if(capture.fragment!==fragment)throw Error('Exact visual editor fragment does not match its inspection.');
    if(!inspection.analysisAvailable||!capture.root)return {inspection,parsed:fidelityReviewParse(fragment,opening)};
    const {root,issues,rawProjection}=capture;
    return {inspection,parsed:finalizeFidelityParse({root,issues},rawProjection,opening)};
}
module.exports={sourceCoordinateMap,inspectEditorHtml,compareEditorHtml,compareInspections,compareInventories,itemView,literalSourceNodes,createEditorBoundaryIndex,catalogReusableReferences,legacyNoteIdentityOpening,fidelityReviewParse,inspectFidelityEditorHtml};
