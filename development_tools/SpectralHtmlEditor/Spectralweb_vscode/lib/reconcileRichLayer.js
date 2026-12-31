'use strict';
const {createHash}=require('node:crypto');

// Deliberately bounded, dependency-free reconciliation. Does not claim to be an
// HTML parser: retain only balanced, understood markup whose projection matches
// the old source. The real webview checks the result independently before edit.
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
const BLOCK = new Set('p div li h1 h2 h3 h4 h5 h6'.split(' '));
const INLINE = new Set('a abbr abbrev b bdi bdo cite code del em font i ins kbd mark q s samp small span strike strong sub sup time tt u var'.split(' '));
const OMIT = new Set('svg img picture audio video canvas object embed iframe button'.split(' '));
const OMIT_CLASSES = new Set(['cursor','cursor-marker','line-number','note-button','image-button-reveal','spectral-attachment']);
const normalize = text => String(text).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
const escape = text => String(text).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function decode(text) {
    const entities = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
    // Unknown or malformed entities are not interpreted speculatively.
    return text.replace(/&(?:#x[0-9a-f]+|#\d+|[a-z][\da-z]*);?/gi, token => {
        if (!token.endsWith(';')) throw Error('unsupported entity syntax');
        const name = token.slice(1,-1).toLowerCase();
        if (name[0] === '#') {
            const code = name[1] === 'x' ? Number.parseInt(name.slice(2),16) : Number(name.slice(1));
            if (!Number.isFinite(code) || code === 0 || code > 0x10ffff ||
                (code >= 0xd800 && code <= 0xdfff) || (code >= 0x80 && code <= 0x9f)) throw Error('unsupported numeric entity');
            return String.fromCodePoint(code);
        }
        if (!Object.prototype.hasOwnProperty.call(entities,name)) throw Error('unknown named entity');
        return entities[name];
    });
}
// Streaming scanner for line projection; callers requiring random token
// access retain the exact array wrapper. No parse or error policy change.
function* iterateTokens(html) {
    const tag = /^<\/?[a-z][\w:-]*(?:\s+(?:[^"'<>]|"[^"]*"|'[^']*')*)?\s*\/?>/i;
    for (let i=0;i<html.length;) {
        if (html[i] !== '<') {
            let end = html.indexOf('<',i);
            if (end < 0) end = html.length;
            yield { raw:html.slice(i,end), text:true }; i=end; continue;
        }
        if (html.startsWith('<!--',i)) {
            const end=html.indexOf('-->',i+4);
            if(end<0) throw Error('unterminated comment');
            yield {raw:html.slice(i,end+3),comment:true}; i=end+3; continue;
        }
        const match=tag.exec(html.slice(i));
        if(!match) throw Error('unsupported markup');
        const raw=match[0], m=raw.match(/^<(\/?)([\w:-]+)/);
        const name=m[2].toLowerCase();
        const classes=(raw.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(x=>x!==undefined)||'').split(/\s+/);
        yield {raw,name,closing:!!m[1],selfClosing:/\/\s*>$/.test(raw),omitted:OMIT.has(name)||classes.some(x=>OMIT_CLASSES.has(x))};
        i+=raw.length;
    }
}
function tokenize(html) { return Array.from(iterateTokens(html)); }
function parseUnits(html) {
    const stack=[],units=[];
    let raw='',projection='',rich=false;
    let parts=[], partStart=null;
    function finish(implicit=false) {
        units.push({html:raw,text:normalize(projection),rich,implicit,parts});
        raw='';projection='';rich=false;parts=[];partStart=null;
    }
    const excluded=()=>stack.some(x=>x.omitted);
    const addText=token=>{
        raw+=token.raw;
        if(excluded())return;
        const text=normalize(decode(token.raw));
        if(stack.length===0)parts.push({kind:'plain',html:token.raw,text,start:projection.length,end:projection.length+text.length});
        projection+=text;
    };
    for(const token of iterateTokens(html)){
        if(token.text){addText(token);continue;}
        if(token.comment){raw+=token.raw;rich=true;continue;}
        const {name}=token;
        if(token.closing){
            const last=stack.pop();
            if(!last||last.name!==name)throw Error('unbalanced markup');
            raw+=token.raw;
            if(!excluded()&&!last.omitted&&BLOCK.has(name)){
                if(!stack.length){
                    // The webview emits an implicit newline after top-level blocks.
                    finish(true);continue;
                }
                projection+='\n';
            }
            if(!stack.length&&partStart){
                parts.push({kind:'rich',html:raw.slice(partStart.raw),text:projection.slice(partStart.text),
                    start:partStart.text,end:projection.length,omitted:last.omitted});
                partStart=null;
            }
            continue;
        }
        const hidden=excluded()||token.omitted;
        if(!hidden && name==='br'){
            if(!stack.length){finish();continue;}
            projection+='\n';raw+=token.raw;continue;
        }
        if(!hidden&&!INLINE.has(name)&&!BLOCK.has(name))throw Error('unsupported visible element '+name);
        if(!stack.length)partStart={raw:raw.length,text:projection.length};
        raw+=token.raw;rich=true;
        if(VOID.has(name)||token.selfClosing){
            // Non-void HTML self-closing syntax is interpreted differently by browsers.
            if(!VOID.has(name)&&!excluded()&&name!=='svg')throw Error('unsupported self-closing element');
            if(!stack.length&&partStart){
                parts.push({kind:'rich',html:raw.slice(partStart.raw),text:'',start:projection.length,end:projection.length,omitted:hidden});
                partStart=null;
            }
            continue;
        }
        stack.push({name,omitted:hidden});
    }
    if(stack.length)throw Error('unbalanced markup');
    finish();
    return units;
}
function unitsForSource(html,source,parsed=null) {
    const units=parsed??parseUnits(html);
    if(!source.endsWith('\n')&&units.length>1&&units.at(-1).html===''&&units.at(-2).implicit) return units.slice(0,-1);
    return units;
}
function indexLines(lines) {
    const map=new Map();
    lines.forEach((line,i)=>{if(!map.has(line))map.set(line,[]);map.get(line).push(i);});
    return map;
}
function occurrences(lines,index,pattern) {
    return (index.get(pattern[0])||[]).filter(i=>i+pattern.length<=lines.length&&pattern.every((line,j)=>lines[i+j]===line));
}
function findAnchor(oldLines,newLines,oldIndex,newIndex,start,span) {
    const pattern=oldLines.slice(start,start+span);
    const a=occurrences(oldLines,oldIndex,pattern),b=occurrences(newLines,newIndex,pattern);
    if(a.length===1&&b.length===1)return b[0];
    if(a.length!==b.length)return null; // insertion/deletion of identical anchors is ambiguous.
    // Duplicated line: use a unique matching context, not its ordinal.
    for(let radius=1;radius<=2;radius++){
        const before=Math.min(radius,start),after=Math.min(radius,oldLines.length-start-span);
        if(!before&&!after)break;
        const context=oldLines.slice(start-before,start+span+after);
        const inOld=occurrences(oldLines,oldIndex,context),inNew=occurrences(newLines,newIndex,context);
        if(inOld.length===1&&inNew.length===1)return inNew[0]+before;
    }
    return null;
}
function stableChangedLine(oldLines,newLines,oldIndex,newIndex,start) {
    // A replacement must have a unique adjacent unchanged line on each
    // available side, with exactly one line between them in the new source.
    if(oldLines.length===1)return null;
    const left=start===0?-1:findAnchor(oldLines,newLines,oldIndex,newIndex,start-1,1);
    const right=start===oldLines.length-1?newLines.length:findAnchor(oldLines,newLines,oldIndex,newIndex,start+1,1);
    return left!==null&&right!==null&&right-left===2?left+1:null;
}
function editPlainPart(unit,replacement) {
    const original=unit.text;
    if(unit.implicit || original.includes('\n') || !unit.parts.length) return null;
    // Same-line edits are safe only when every rich visible anchor remains
    // unique, and excluded annotations are adjacent to such an anchor.
    const marked=unit.parts.filter(p=>p.kind==='rich'&&p.text);
    if(!marked.length||marked.some(p=>original.indexOf(p.text)!==original.lastIndexOf(p.text)||
        replacement.indexOf(p.text)<0||replacement.indexOf(p.text)!==replacement.lastIndexOf(p.text)))return null;
    for(const p of unit.parts.filter(p=>p.kind==='rich'&&!p.text)){
        if(!marked.some(m=>m.end===p.start||m.start===p.start))return null;
    }
    let left=0,right=0;
    while(left<original.length&&left<replacement.length&&original[left]===replacement[left])left++;
    while(right<original.length-left&&right<replacement.length-left&&
        original[original.length-1-right]===replacement[replacement.length-1-right])right++;
    const end=original.length-right;
    const plain=unit.parts.find(p=>p.kind==='plain'&&p.start<left&&end<p.end);
    if(!plain)return null; // edit at rich boundary or across multiple parts: unresolved.
    const updated=original.slice(plain.start,left)+replacement.slice(left,replacement.length-right)+original.slice(end,plain.end);
    // Comments/other untracked material must not disappear.
    if(unit.parts.map(p=>p.html).join('')!==unit.html)return null;
    return unit.parts.map(p=>p===plain?escape(updated):p.html).join('');
}
function attr(raw,name) {
    // Literal attribute name, never interpret a selector or executable text.
    return raw.match(new RegExp('(?:^|\\s)'+name+'\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))','i'))
        ?.slice(1).find(x=>x!==undefined);
}
function richSummary(html) {
    const ids=[],notes=[],kinds=new Map();
    for(const t of tokenize(html)){
        if(!t.name||t.closing)continue;
        const id=attr(t.raw,'id');
        if(id&&ids.length<24)ids.push(id.slice(0,200));
        const classes=(attr(t.raw,'class')||'').split(/\s+/);
        let kind=null;
        if(classes.includes('note-button')){
            kind='note';
            const message=attr(t.raw,'data-message');
            if(message&&message.length<=16384&&/^[A-Za-z0-9+/]*={0,2}$/.test(message)&&notes.length<8)
                notes.push(Buffer.from(message,'base64').toString('utf8').slice(0,180));
        } else if(classes.includes('spectral-attachment'))kind='attachment';
        else if(['svg','img','picture','audio','video','canvas','object','embed','iframe'].includes(t.name))kind=t.name;
        else if(t.name==='a')kind='link';
        else if(attr(t.raw,'style')||['b','strong','i','em','u','mark','font','code'].includes(t.name))kind='formatting';
        if(kind)kinds.set(kind,(kinds.get(kind)||0)+1);
    }
    return {ids,kinds:Object.fromEntries(kinds),notePreviews:notes,
        fragmentSha256:createHash('sha256').update(html,'utf8').digest('hex')};
}
function hasSemanticAnnotation(html) {
    return Object.keys(richSummary(html).kinds).some(k=>k!=='formatting');
}
function conflictRecord(html,oldText,oldLine,span,reason,newLines=[],status='unresolved') {
    return {status,reason,scope:[],oldProjectionLine:oldLine+1,span,
        oldText:String(oldText).slice(0,480),newProjectionLines:newLines.slice(0,12).map(i=>i+1),...richSummary(html)};
}
// A structural line container has an identity independent of the text it
// carries. Never infer this from a generic span or an annotation's id.
function editStructuralLine(unit,replacement) {
    if(unit.implicit||unit.text.includes('\n')||unit.parts.length!==1)return null;
    const shell=unit.parts[0];
    if(shell.kind!=='rich'||shell.html!==unit.html)return null;
    const tokens=tokenize(shell.html),begin=tokens[0],end=tokens.at(-1);
    if(begin?.name!=='span'||end?.name!=='span'||!end.closing||!attr(begin.raw,'id'))return null;
    const cls=(attr(begin.raw,'class')||'').split(/\s+/);
    if(!cls.some(c=>c==='kd-line'||c==='spectral-line'||c==='spectral-source-line')&&
        attr(begin.raw,'data-spectral-role')!=='source-line')return null;
    const inner=shell.html.slice(begin.raw.length,-end.raw.length);
    const innerUnits=parseUnits(inner);
    if(innerUnits.length!==1||innerUnits[0].text!==unit.text)return null;
    const parts=innerUnits[0].parts;
    if(parts.length>256)return null;
    if(parts.map(p=>p.html).join('')!==inner)return null; // opaque/comments require full recovery
    const old=unit.text,proposals=[],unresolved=[];
    // Retain unchanged rich fragments only when their visible anchor is
    // unique in both lines. Partial changed inner styling is not guessed.
    for(let i=0;i<parts.length;i++){
        const p=parts[i];
        if(p.kind!=='rich'||!p.text)continue;
        const start=replacement.indexOf(p.text);
        if(start<0||start!==replacement.lastIndexOf(p.text)||old.indexOf(p.text)!==old.lastIndexOf(p.text)){
            unresolved.push({part:p,reason:'edited-or-ambiguous-inline-anchor'});
            continue;
        }
        proposals.push({part:p,start,end:start+p.text.length,index:i});
    }
    proposals.sort((a,b)=>a.start-b.start||a.index-b.index);
    const collisions=new Set();
    // A reordered or overlapping rich span cannot safely carry formatting
    // or annotations. Keep original artifacts in recovery.
    for(let i=0;i<proposals.length;i++)for(let j=i+1;j<proposals.length;j++){
        if(proposals[i].end>proposals[j].start||proposals[i].index>proposals[j].index){
            collisions.add(proposals[i]);collisions.add(proposals[j]);
        }
    }
    const accepted=proposals.filter(p=>!collisions.has(p));
    for(const p of collisions)unresolved.push({part:p.part,reason:'overlapping-or-reordered-inline-anchor'});
    const zero=[];
    for(let i=0;i<parts.length;i++){
        const p=parts[i];
        if(p.kind!=='rich'||p.text)continue;
        const neighbors=parts.filter((q,j)=>q.kind==='rich'&&q.text&&
            ((q.end===p.start&&j<i)||(q.start===p.start&&j>i)));
        // If the annotation originally sat between two rich anchors, do
        // not silently prefer the surviving side after the other becomes
        // ambiguous, even when one candidate position is still known.
        if(!neighbors.length||neighbors.some(q=>!accepted.some(a=>a.part===q))){
            unresolved.push({part:p,reason:'unattached-inline-annotation'});continue;
        }
        const at=new Set();
        for(const a of accepted){
            if(a.part.end===p.start&&a.index<i)at.add(a.end);
            if(a.part.start===p.start&&a.index>i)at.add(a.start);
        }
        if(at.size!==1){unresolved.push({part:p,reason:'unattached-inline-annotation'});continue;}
        zero.push({part:p,start:at.values().next().value,end:at.values().next().value,index:i});
    }
    const all=[...accepted,...zero].sort((a,b)=>a.start-b.start||a.index-b.index);
    let cursor=0,markup='';
    for(const p of all){
        if(p.start<cursor)return null;
        markup+=escape(replacement.slice(cursor,p.start))+p.part.html;
        cursor=p.end;
    }
    markup+=escape(replacement.slice(cursor));
    const merged=begin.raw+markup+end.raw;
    // Independently check the exact replacement line and stable shell.
    if(parseUnits(merged).map(x=>x.text).join('\n')!==replacement)return null;
    return {html:merged,anchorId:attr(begin.raw,'id'),unresolved,review:all.filter(x=>hasSemanticAnnotation(x.part.html)).map(x=>x.part)};
}
function unwrapSingleSourceContainer(html,oldText,newText,depth,appendProof,units) {
    // Generated walkthroughs commonly wrap the entire source in one styled
    // span, with document-level diagrams outside it. Keep that shell once,
    // and reconcile the independently balanced lines inside it. This differs
    // from splitting or cloning an actual multiline annotation.
    if(depth>=4)return null;
    if(units.length!==1)return null;
    const parts=units[0].parts;
    if(parts.map(p=>p.html).join('')!==html)return null;
    const visible=parts.filter(p=>p.text!=='');
    if(visible.length!==1||visible[0].kind!=='rich'||!visible[0].text.includes('\n'))return null;
    const shell=visible[0],tokens=tokenize(shell.html);
    if(tokens[0]?.name!=='span'||tokens.at(-1)?.name!=='span'||!tokens.at(-1).closing)return null;
    const begin=tokens[0].raw,end=tokens.at(-1).raw;
    // Only explicitly identified structural source wrappers, never ordinary
    // multiline highlight/annotation spans (which are atomic).
    const wrapperClasses=(begin.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(x=>x!==undefined)||'').split(/\s+/);
    if(!wrapperClasses.some(c=>c==='kd-src'||c==='spectral-source'))return null;
    const inner=shell.html.slice(begin.length,shell.html.length-end.length);
    const projection=parseUnits(inner).map(u=>u.text).join('\n');
    const noEdgeNewlines=x=>x.replace(/^\n+|\n+$/g,'');
    if(noEdgeNewlines(projection)!==noEdgeNewlines(oldText))return null;
    const leading=x=>(x.match(/^\n*/)||[''])[0].length;
    const trailing=x=>(x.match(/\n*$/)||[''])[0].length;
    if(leading(projection)<leading(oldText)||trailing(projection)<trailing(oldText))return null;
    const paddedNew='\n'.repeat(leading(projection)-leading(oldText))+newText+
        '\n'.repeat(trailing(projection)-trailing(oldText));
    const result=reconcileRichLayer(inner,projection,paddedNew,depth+1,appendProof);
    if(result.html===null)return null;
    const merged=parts.map(p=>p===shell?begin+result.html+end:p.html).join('');
    if(noEdgeNewlines(parseUnits(merged).map(u=>u.text).join('\n'))!==noEdgeNewlines(newText))return null;
    return {html:merged,retained:result.retained+parts.filter(p=>p!==shell&&p.kind==='rich').length,
        unresolved:result.unresolved,conflicts:(result.conflicts||[]).map(c=>({...c,scope:[{kind:"source-wrapper",id:attr(begin,"id")||null},...c.scope]}))};
}
// The renderer intentionally normalizes layout-only whitespace. This check
// is used ONLY for recognizing existing section wrappers and the preview;
// the authoritative document bytes are never synthesized from it.
const rendererProjection = text => String(text)
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g,' ')
    .replace(/\r\n?|\r/g,'\n').replace(/[ \t]+\n/g,'\n')
    .replace(/\n{3,}/g,'\n\n').trim();
const lineKey = line => line.replace(/[ \t]+$/,'');
// Transport a contiguous source edit into the layout projection without
// flattening its additional blank lines and formatting-only whitespace.
// Nonblank lines must match monotonically, and a changed interval with
// ambiguous blank-line boundaries is delegated to the conservative fallback.
function transportSectionEdit(oldSlice,newSlice,oldRaw) {
    const old=oldSlice.split('\n'),next=newSlice.split('\n'),raw=oldRaw.split('\n');
    const o=old.map((line,i)=>({line:lineKey(line),i})).filter(x=>x.line.trim());
    const r=raw.map((line,i)=>({line:lineKey(line),i})).filter(x=>x.line.trim());
    if(o.length!==r.length||o.some((x,i)=>x.line!==r[i].line))return null;
    const mapping=new Map(o.map((x,i)=>[x.i,r[i].i]));
    let a=0,b=0;
    while(a<old.length&&a<next.length&&old[a]===next[a])a++;
    while(b<old.length-a&&b<next.length-a&&old[old.length-1-b]===next[next.length-1-b])b++;
    const end=old.length-b;
    if(a===old.length&&next.length>a&&old.at(-1).trim()&&r.length){
        const appended=[...raw.slice(0,r.at(-1).i+1),...next.slice(a)].join('\n');
        if(rendererProjection(appended)===rendererProjection(newSlice))return appended;
    }
    const boundary=i=>{
        if(mapping.has(i))return mapping.get(i);
        // For a blank boundary use equally sized adjacent blank runs only.
        let left=i-1,right=i;
        while(left>=0&&!mapping.has(left))left--;
        while(right<old.length&&!mapping.has(right))right++;
        const l=left<0?-1:mapping.get(left),rr=right===old.length?raw.length:mapping.get(right);
        if(i===old.length)return raw.length;
        if(rr-l!==right-left)return null;
        return l+i-left;
    };
    const startRaw=boundary(a),endRaw=boundary(end);
    if(startRaw===null||endRaw===null||startRaw>endRaw)return null;
    const patched=[...raw.slice(0,startRaw),...next.slice(a,next.length-b),...raw.slice(endRaw)].join('\n');
    return rendererProjection(patched)===rendererProjection(newSlice)?patched:null;
}
function splitStructuralSections(html,oldText,newText,depth,appendProof,units) {
    if(depth>=4)return null;
    if(units.length!==1)return null;
    const parts=units[0].parts;
    if(parts.map(p=>p.html).join('')!==html)return null;
    if(rendererProjection(units[0].text)!==rendererProjection(oldText))return null;
    const sections=[];
    // Only explicitly tagged source containers. Zero-projection material
    // (diagrams, hidden playback state, etc.) stays at its existing section.
    for(const part of parts){
        if(!rendererProjection(part.text))continue;
        if(part.kind!=='rich')return null;
        const tokens=tokenize(part.html),begin=tokens[0],end=tokens.at(-1);
        if(begin?.name!=='span'||end?.name!=='span'||!end.closing)return null;
        const cls=(begin.raw.match(/\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)?.slice(1).find(x=>x!==undefined)||'').split(/\s+/);
        if(!cls.some(c=>c==='kd-src'||c==='spectral-source'))return null;
        sections.push({part,begin:begin.raw,end:end.raw,inner:part.html.slice(begin.raw.length,-end.raw.length)});
    }
    if(sections.length<2)return null;
    const oldLines=oldText.split('\n'),newLines=newText.split('\n');
    const oldKeys=oldLines.map(lineKey),newKeys=newLines.map(lineKey);
    const oi=indexLines(oldKeys),ni=indexLines(newKeys);
    let lastOld=-1,lastNew=-1;
    for(let i=0;i<sections.length;i++){
        const section=sections[i], first=section.part.text.split('\n').map(lineKey).find(l=>l.trim()!=='');
        if(!first)return null;
        if(i===0){section.oldStart=0;section.newStart=0; lastOld=0;lastNew=0;continue;}
        // A changed or multiply occurring separator is not a license to
        // move a whole illustrated section. Keep the original in recovery.
        const oldMatches=oi.get(first)||[],newMatches=ni.get(first)||[];
        if(oldMatches.length!==1)return null;
        section.oldStart=oldMatches[0];
        if(newMatches.length===1)section.newStart=newMatches[0];
        else if(!newMatches.length){
            // Header replacement: infer the boundary only from unchanged
            // unique neighboring anchors on both sides, at the same spacing.
            let l=section.oldStart-1,r=section.oldStart+1;
            while(l>=0&&!oldKeys[l].trim())l--;
            while(r<oldKeys.length&&!oldKeys[r].trim())r++;
            if(l<0||r>=oldKeys.length)return null;
            const nl=findAnchor(oldKeys,newKeys,oi,ni,l,1),nr=findAnchor(oldKeys,newKeys,oi,ni,r,1);
            if(nl===null||nr===null||nr-nl!==r-l)return null;
            section.newStart=nl+section.oldStart-l;
        } else return null;
        if(section.oldStart<=lastOld||section.newStart<=lastNew)return null;
        lastOld=section.oldStart;lastNew=section.newStart;
    }
    let retained=0, unresolved=0;const conflicts=[];
    const replacements=new Map();
    for(let i=0;i<sections.length;i++){
        const s=sections[i], next=sections[i+1];
        const oldSlice=oldLines.slice(s.oldStart,next?.oldStart??oldLines.length).join('\n')+(next?'\n':'');
        const newSlice=newLines.slice(s.newStart,next?.newStart??newLines.length).join('\n')+(next?'\n':'');
        if(rendererProjection(s.part.text)!==rendererProjection(oldSlice))return null;
        if(oldSlice===newSlice){
            // Preserve byte-for-byte markup, including every note and ID.
            replacements.set(s.part,s.part.html);retained++;continue;
        }
        let inner=s.inner, oldRaw=parseUnits(inner).map(u=>u.text).join('\n');
        // The first wrapper may contain a leading layout newline inside a
        // styled token; preserve this offset when it is not source text.
        const leading=x=>(x.match(/^\n*/)||[''])[0].length;
        let extraLead=Math.max(0,leading(oldRaw)-leading(oldSlice));
        // In the walkthrough, a layout newline is inside the first styled
        // source token. Remove only this provably layout-only prefix when
        // new lines are prepended, so the original first annotated line can
        // travel intact rather than being treated as a two-line atomic block.
        if(i===0&&extraLead&&newSlice.endsWith(oldSlice)){
            const tokens=tokenize(inner);
            const firstText=tokens.find(t=>t.text);
            if(firstText&&firstText.raw.startsWith('\n'.repeat(extraLead))){
                const candidate=tokens.map(t=>t===firstText?t.raw.slice(extraLead):t.raw).join('');
                const projected=parseUnits(candidate).map(u=>u.text).join('\n');
                if(projected===oldRaw.slice(extraLead)){
                    inner=candidate;oldRaw=projected;extraLead=0;
                }
            }
        }
        const target=transportSectionEdit(oldSlice,newSlice,oldRaw)??('\n'.repeat(extraLead)+newSlice);
        const result=reconcileRichLayer(inner,oldRaw,target,depth+1,appendProof);
        if(result.html===null)return null;
        replacements.set(s.part,s.begin+result.html+s.end);
        retained+=1+result.retained;unresolved+=result.unresolved;
        conflicts.push(...(result.conflicts||[]).map(c=>({...c,scope:[{kind:'source-section',section:i+1,id:attr(s.begin,'id')||null,
            oldSourceStartHint:s.oldStart+1,newSourceStartHint:s.newStart+1},...c.scope]})));
    }
    // Validate the assembled representation against the actual renderer
    // projection, in addition to exact per-section candidate verification.
    const merged=parts.map(p=>replacements.get(p)??p.html).join('');
    if(rendererProjection(parseUnits(merged).map(u=>u.text).join('\n'))!==rendererProjection(newText))return null;
    retained+=parts.filter(p=>!replacements.has(p)&&p.kind==='rich').length;
    return {html:merged,retained,unresolved,conflicts};
}
// An independently replayed native append may preserve the positions of
// every existing line, even when its text is duplicated elsewhere. Layout
// padding at a structural wrapper edge may be dropped by transportSectionEdit;
// never grant positional identity to those trailing blank units.
function verifiedAppendPrefixLines(oldText,newText,appendProof){
    if(!appendProof)return 0;
    const core=oldText.replace(/\n+$/,'');
    if(!core||!newText.startsWith(core+'\n')||rendererProjection(newText)===rendererProjection(oldText))return 0;
    return core.split('\n').length;
}
// Preserve exact source-line IDs stranded in renderer-only trailing blank
// rows. They were zero-width at the old logical EOF, so retain their tags at
// that identical boundary, rather than dropping them or guessing a new line.
// Only explicit empty source-line spans with passive structural attributes
// qualify. Any actual annotation or opaque content falls back to review.
function emptySourceLineMarkup(html){
    if(!html)return true;
    const tokens=tokenize(html);
    if(tokens.length!==2||tokens[0].name!=='span'||tokens[0].closing||tokens[1].name!=='span'||!tokens[1].closing)return false;
    const begin=tokens[0].raw,classes=(attr(begin,'class')||'').split(/\s+/);
    if(!attr(begin,'id')||(!classes.some(c=>['kd-line','spectral-line','spectral-source-line'].includes(c))&&attr(begin,'data-spectral-role')!=='source-line'))return false;
    return /^<span(?:\s+(?:id|class|data-ln|data-spectral-role)\s*=\s*(?:"[^"]*"|'[^']*'))+\s*>$/i.test(begin);
}
function appendPreservingLayout(html,oldText,newText,appendProof,units){
    if(!appendProof)return null;
    const markupText=units.map(u=>u.text).join('\n');
    // A flat legacy view may include extra layout-only trailing blank rows
    // which the authoritative source does not. The entire nonblank prefix
    // must still be literally identical; no general normalized guess.
    if(markupText!==oldText){
        if(markupText.replace(/\n+$/,'')!==oldText.replace(/\n+$/,''))return null;
        oldText=markupText;
    }
    const prefixLines=verifiedAppendPrefixLines(oldText,newText,appendProof);
    if(!prefixLines)return null;
    const core=oldText.replace(/\n+$/,'');
    let count=0,cursor=0,prefixEnd=-1,tail='';
    for(let i=0;i<units.length;i++){
        const u=units[i],span=u.text.split('\n').length;
        if(html.slice(cursor,cursor+u.html.length)!==u.html)return null;
        cursor+=u.html.length;
        if(count<prefixLines){
            count+=span;
            if(count>prefixLines)return null;
            if(count===prefixLines){if(u.implicit)return null;prefixEnd=cursor;}
        }else{
            if(u.text!==''||u.implicit||!emptySourceLineMarkup(u.html))return null;
            tail+=u.html;
        }
        if(i+1<units.length&&!u.implicit){
            const br=/^<br(?:\s*\/)?\s*>/i.exec(html.slice(cursor));
            if(!br)return null;
            cursor+=br[0].length;
        }
    }
    if(cursor!==html.length||prefixEnd<0||count!==prefixLines)return null;
    // Do not alter any tag or text in the retained prefix or empty line IDs.
    // The only discarded tokens are renderer-only trailing BR separators.
    const suffix=newText.slice(core.length+1);
    const merged=html.slice(0,prefixEnd)+tail+'<br/>'+escape(suffix).replace(/\n/g,'<br/>');
    if(unitsForSource(merged,newText).map(u=>u.text).join('\n')!==newText)return null;
    return {html:merged,retained:units.filter(u=>u.rich).length,unresolved:0,conflicts:[]};
}
function reconcileRichLayer(html,oldSource,newSource,depth=0,appendProof=false) {
    try {
        const oldText=normalize(oldSource),newText=normalize(newSource);
        // All three conservative input layout probes inspect the same
        // immutable parse. Reparse the independently generated candidate as
        // before; never reuse input evidence to certify output.
        const parsed=parseUnits(html);
        const multi=splitStructuralSections(html,oldText,newText,depth,appendProof,parsed);
        if(multi)return multi;
        const wrapped=unwrapSingleSourceContainer(html,oldText,newText,depth,appendProof,parsed);
        if(wrapped)return wrapped;
        const append=appendPreservingLayout(html,oldText,newText,appendProof,parsed);
        if(append)return append;
        const oldLines=oldText.split('\n'),newLines=newText.split('\n');
        const units=unitsForSource(html,oldText,parsed);
        if(units.map(u=>u.text).join('\n')!==oldText)throw Error('saved HTML projection does not match companion source');
        const oldIndex=indexLines(oldLines),newIndex=indexLines(newLines);
        const proposals=[],conflicts=[],verifiedPrefix=verifiedAppendPrefixLines(oldText,newText,appendProof);
        let offset=0;
        for(const unit of units){
            const span=unit.text.split('\n').length;
            if(unit.rich){
                let at=offset+span<=verifiedPrefix?offset:findAnchor(oldLines,newLines,oldIndex,newIndex,offset,span),markup=unit.html,partial=[];
                const pattern=oldLines.slice(offset,offset+span);
                const matches=occurrences(newLines,newIndex,pattern);
                let target=null;
                if(at===null&&span===1){
                    target=stableChangedLine(oldLines,newLines,oldIndex,newIndex,offset);
                    if(target!==null){
                        const structural=editStructuralLine(unit,newLines[target]);
                        if(structural){
                            at=target;markup=structural.html;
                            partial=structural.unresolved.map(x=>({...conflictRecord(x.part.html,unit.text,offset,span,x.reason,[target]),anchorId:structural.anchorId}));
                            partial.push(...structural.review.map(p=>({...conflictRecord(p.html,unit.text,offset,span,
                                'retained-inline-annotation-on-edited-line',[target],'retained-needs-review'),anchorId:structural.anchorId})));
                        }else{
                            const edited=editPlainPart(unit,newLines[target]);
                            if(edited!==null){
                                at=target;markup=edited;
                                if(hasSemanticAnnotation(edited))
                                    partial.push(conflictRecord(unit.html,unit.text,offset,span,
                                        'retained-anchor-on-edited-line',[target],'retained-needs-review'));
                            }
                        }
                    }
                }
                if(at!==null)proposals.push({at,span,markup,implicit:unit.implicit,unit,offset,partial});
                else conflicts.push(conflictRecord(unit.html,unit.text,offset,span,
                    target!==null?'changed-line-no-safe-inline-anchor':matches.length?'ambiguous-anchor':'deleted-or-changed-anchor',
                    target!==null?[target]:matches));
            }
            offset+=span;
        }
        const occupied=new Map(),collisions=new Set();
        proposals.forEach((p,i)=>{for(let j=p.at;j<p.at+p.span;j++){
            if(occupied.has(j)){collisions.add(i);collisions.add(occupied.get(j));}
            else occupied.set(j,i);
        }});
        const accepted=proposals.filter((_p,i)=>!collisions.has(i));
        for(const i of collisions){
            const p=proposals[i];
            conflicts.push(conflictRecord(p.unit.html,p.unit.text,p.offset,p.span,'colliding-anchor',[p.at]));
        }
        for(const p of accepted)conflicts.push(...p.partial);
        for(const c of conflicts)c.candidates=c.newProjectionLines.map(line=>({line,text:String(newLines[line-1]??'').slice(0,300)}));
        const byStart=new Map(accepted.map(p=>[p.at,p]));
        const fragments=[];
        for(let i=0;i<newLines.length;){
            const p=byStart.get(i);let implicit=false;
            if(p){fragments.push(p.markup);i+=p.span;implicit=p.implicit;}
            else{fragments.push(escape(newLines[i]));i++;}
            if(i<newLines.length&&!implicit)fragments.push('<br/>');
        }
        const merged=fragments.join('');
        // Check the candidate with the same conservative parser independently
        // of anchor selection; real browser projection is an additional guard.
        if(unitsForSource(merged,newText).map(u=>u.text).join('\n')!==newText)throw Error('merged projection mismatch');
        return {html:merged,retained:accepted.length,unresolved:conflicts.filter(c=>c.status==="unresolved").length,conflicts};
    } catch(error) {
        return {html:null,retained:0,unresolved:null,conflicts:[],reason:error.message};
    }
}
// Build a preview from a verified complete-line placement plan. This
// narrow route covers a flat exact renderer or exact explicit single
// source-container shell. Legacy padding/section layouts stay with existing
// review unless their structural transformation is independently understood.
function reconcileNativeLineOrigins(html,oldSource,newSource,plan){
    const oldText=normalize(oldSource),newText=normalize(newSource);
    const oldLines=oldText.split('\n'),newLines=newText.split('\n');
    if(plan.old.length!==oldLines.length||plan.next.length!==newLines.length)return null;
    const build=(fragment,depth=0)=>{
        const units=unitsForSource(fragment,oldText);
        if(units.map(u=>u.text).join('\n')!==oldText)return null;
        if(depth===0){
            // Multi-section walkthroughs have a distinct global/local
            // layout map. Do not treat the whole assembled section as a
            // changed multiline annotation in this deliberately flat route.
            const containers=units.flatMap(u=>u.parts).filter(p=>p.kind==='rich'&&
                (attr(tokenize(p.html)[0]?.raw||'','class')||'').split(/\s+/).some(c=>['kd-src','spectral-source'].includes(c)));
            if(containers.length&&(containers.length!==1||units.length!==1||units[0].parts.length!==1))return null;
        }
        if(depth===0&&units.length===1&&units[0].parts.length===1){
            const part=units[0].parts[0],tokens=tokenize(part.html),begin=tokens[0],end=tokens.at(-1);
            if(part.kind==='rich'&&part.html===fragment&&begin?.name==='span'&&end?.name==='span'&&end.closing&&
                (attr(begin.raw,'class')||'').split(/\s+/).some(c=>['kd-src','spectral-source'].includes(c))){
                const inner=build(fragment.slice(begin.raw.length,-end.raw.length),1);
                return inner?.html===null?inner:inner&&{...inner,html:begin.raw+inner.html+end.raw};
            }
        }
        // A multi-line raw structure must remain contiguous; no duplicate
        // text matching or changed-rich-line rescue in this proof path.
        const byStart=new Map(),used=new Set(),conflicts=[];let offset=0;
        for(const unit of units){
            const span=unit.text.split('\n').length,at=plan.placements[offset];
            if(unit.rich){
                if(at===null||at===undefined||Array.from({length:span},(_,k)=>plan.placements[offset+k]).some((v,k)=>v!==at+k)||
                    Array.from({length:span},(_,k)=>at+k).some(i=>used.has(i))){
                    conflicts.push(conflictRecord(unit.html,unit.text,offset,span,'native-origin-changed-or-discontinuous'));
                }else{
                    byStart.set(at,{unit,span});for(let j=at;j<at+span;j++)used.add(j);
                }
            }
            offset+=span;
        }
        if(conflicts.length)return {html:null,unresolved:conflicts.length,conflicts,reason:'native source identity changed; rich context must be reviewed'};
        const fragments=[];
        for(let i=0;i<newLines.length;){
            const p=byStart.get(i);let implicit=false;
            if(p){fragments.push(p.unit.html);implicit=p.unit.implicit;i+=p.span;}
            else{fragments.push(escape(newLines[i]));i++;}
            if(i<newLines.length&&!implicit)fragments.push('<br/>');
        }
        const merged=fragments.join('');
        if(unitsForSource(merged,newText).map(u=>u.text).join('\n')!==newText)return null;
        return {html:merged,retained:byStart.size,unresolved:0,conflicts:[]};
    };
    try{
        const result=build(html);
        if(result?.html!==null&&result&&unitsForSource(result.html,newText).map(u=>u.text).join('\n')!==newText)return null;
        return result;
    }catch(_){return null;}
}
module.exports={reconcileRichLayer,reconcileNativeLineOrigins,parseUnits,richSummary};
