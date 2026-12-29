'use strict';
// Static, inert local review. No script, executable markup, input paths,
// buttons, candidate fragment, base64 payload, or write authority.
const esc=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const hex=n=>n.toString(16).padStart(4,'0');
// JSON literal notation makes boundaries, tabs and EOL explicit. Escape
// invisible/control/format characters too, including bidi override and
// Unicode line separators, so code cannot visually spoof the review.
function literal(s){
    return JSON.stringify(s).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Zs}]/gu,c=>{
        if(c===' ')return c;
        return c.split('').map(x=>'\\u'+hex(x.charCodeAt(0))).join('');
    });
}
function context(source,offset){
    // Bounded context, never split a surrogate pair at the clipping edges.
    let lo=Math.max(0,offset-160),hi=Math.min(source.length,offset+160);
    if(lo>0&&/[\uDC00-\uDFFF]/.test(source[lo]))lo++;
    if(hi<source.length&&/[\uDC00-\uDFFF]/.test(source[hi]))hi--;
    return {before:source.slice(lo,offset),after:source.slice(offset,hi),beforeClipped:lo>0,afterClipped:hi<source.length};
}
function eols(text){
    const e={CRLF:0,LF:0,CR:0};
    for(const m of text.matchAll(/\r\n|\r|\n/g))e[m[0]==='\r\n'?'CRLF':m[0]==='\r'?'CR':'LF']++;
    return 'CRLF '+e.CRLF+' · LF '+e.LF+' · CR '+e.CR;
}
function renderSourceInsertionPreviewPage(result,source,candidate,itemsSnapshot,readiness=null,impact=null){
    if(!result||result.status!=='verified-preview'||result.inverseVerified!==true||result.richInventoryPreserved!==true||
        result.rawEditorSpliceExact!==true||result.normalizedProjectionVerified!==true)throw Error('Verified proposal required.');
    const exact=result.rawProjectionExact===true;
    const rows=result.insertions.map((r,i)=>{
        const c=context(source,r.sourceUtf16Offset);
        return '<article><h2>Insertion '+(i+1)+' <span>request item '+(r.ordinal+1)+'</span></h2>'+
            '<dl><dt>Source index</dt><dd>'+esc(r.line+'.'+r.column)+'</dd><dt>Affinity</dt><dd>'+esc(r.affinity)+'</dd>'+
            '<dt>Physical file byte offset</dt><dd>'+esc(r.fileByteOffset)+'</dd><dt>Source byte offset (excludes BOM)</dt><dd>'+esc(r.sourceByteOffset)+'</dd>'+
            '<dt>Source UTF-16 offset</dt><dd>'+esc(r.sourceUtf16Offset)+'</dd><dt>Inserted bytes</dt><dd>'+esc(r.insertedBytes)+'</dd></dl>'+
            '<h3>Before insertion point'+(c.beforeClipped?' (clipped at left)':'')+'</h3><pre>'+esc(literal(c.before))+'</pre>'+
            '<h3>Proposed literal addition (complete)</h3><pre class="added">'+esc(literal(r.insertedText))+'</pre>'+
            '<h3>After insertion point'+(c.afterClipped?' (clipped at right)':'')+'</h3><pre>'+esc(literal(c.after))+'</pre></article>';
    }).join('');
    const proof=[
        ['Original source SHA-256',result.sourceBeforeFileSha256],['Proposed source SHA-256',result.sourceCandidateFileSha256],
        ['Original complete companion SHA-256',result.companionBeforeFileSha256],['Insertion JSON SHA-256',itemsSnapshot.sha256],
        ['Original editor fragment SHA-256',result.editorBeforeSha256],['Proposed editor fragment SHA-256',result.editorAfterSha256],
        ['Original raw projection SHA-256',result.editorRawBeforeSha256],['Proposed raw projection SHA-256',result.editorRawAfterSha256]
    ].map(([k,v])=>'<dt>'+esc(k)+'</dt><dd class="hash">'+esc(v)+'</dd>').join('');
    let native='';
    if(readiness){
        const ready=readiness.status==='verified-native-plan';
        native='<section class="proof"><h2>Native source edit readiness (captured)</h2><p class="'+(ready?'verified':'notice')+'"><strong>'+
            (ready?'Verified read-only native range plan.':'Native readiness refused. Offline proposal remains verified.')+'</strong> '+
            (ready?'Exact native buffer coordinates, candidate hashes and inverse agree. No edit or save has occurred.':esc(readiness.reason))+
            '</p><dl><dt>Captured native document version</dt><dd>'+esc(readiness.version)+'</dd><dt>Native document EOL</dt><dd>'+esc(readiness.eol)+'</dd></dl>';
        if(ready)native+='<p>Original native positions are 0-based line and UTF-16 character. Same-position insertions are coalesced in the verified source order.</p><ol>'+
            readiness.edits.map(e=>'<li>Native position '+esc(e.line+':'+e.character)+' · physical byte offset '+esc(e.fileByteOffset)+' · '+esc(e.insertedBytes)+' added bytes · '+esc(e.itemCount)+' request item(s)</li>').join('')+'</ol>';
        native+='<p>This is not authorization or evidence of a native edit, undo or Save. Recompute if the document or any file changes.</p></section>';
    }
    const impactSection=impact?require('./literalAnnotationImpactPage').renderLiteralAnnotationImpact(impact,{esc,literal}):'';
    const impactStyle=impact?require('./literalAnnotationImpactPage').IMPACT_CSS:'';
    const impactLead=impact?'<p class="notice"><strong>Explanation impact:</strong> '+esc(impact.summary.contextChanged)+' context-changed, '+esc(impact.summary.mappingUncertain)+' mapping-uncertain, '+esc(impact.summary.shiftOnly)+' shifted. Detailed retained-payload context review follows the precise insertion list.</p>':'';
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'">'+
        '<title>Spectral · literal source insertion proposal</title><style>'+
        'body{font:16px/1.55 system-ui,sans-serif;max-width:1040px;margin:2rem auto;padding:0 1rem;color:#18243a;background:#f4f6fa}h1{line-height:1.2}h2 span{font-size:.75em;color:#51627a;font-weight:normal}article,.proof{background:white;border:1px solid #b9c9df;border-radius:10px;padding:1rem;margin:1rem 0}dl{display:grid;grid-template-columns:minmax(12em,1fr) 2fr;gap:.3rem 1rem}dt{font-weight:600}dd{margin:0;overflow-wrap:anywhere}.hash,pre{font:14px/1.5 ui-monospace,monospace}pre{margin:.3rem 0 1rem;padding:.75rem;background:#f0f3f7;white-space:pre-wrap;overflow-wrap:anywhere;border-radius:5px;direction:ltr;unicode-bidi:isolate}.added{background:#e6f7eb;border:2px solid #2c854d}.notice{border-left:6px solid #876100;padding:1rem;background:#fff4d8}.verified{border-left:6px solid #2c854d;padding:1rem;background:#e6f7eb}@media(max-width:640px){dl{display:block}dd{margin-bottom:.5rem}}'+
        impactStyle+'</style></head><body><main><h1>Literal source insertion proposal</h1><p class="notice"><strong>Read-only · not applied · no Save.</strong> Captured saved files at review time only. This page does not reopen, monitor, edit, write or execute anything. Recompute the proposal if any input changes.</p>'+
        '<p class="'+(exact?'verified':'notice')+'"><strong>'+ (exact?'Exact raw projection (EOL-only normalization).':'Legacy normalized projection; uniquely verified insertion origins, not exact raw authority.')+'</strong> Source splice, raw editor splice, normalized agreement, existing rich inventory and exact inverse verified. No existing enrichment is modified by the proposal.</p>'+impactLead+
        '<section class="proof"><h2>Physical source evidence</h2><dl><dt>Encoding</dt><dd>'+esc(result.sourceEncoding)+'</dd><dt>Original file bytes</dt><dd>'+result.sourceBeforeBytes+'</dd><dt>Proposed file bytes</dt><dd>'+result.sourceCandidateBytes+'</dd><dt>Added bytes</dt><dd>'+result.sourceBytesAdded+'</dd><dt>Original EOL counts</dt><dd>'+esc(eols(source))+'</dd><dt>Proposed EOL counts</dt><dd>'+esc(eols(candidate))+'</dd><dt>Mapping mode</dt><dd>'+esc(result.mappingMode)+'</dd>'+proof+'</dl></section>'+native+
        '<p>Text is shown in JSON literal notation: quotes delimit exact text; CR, LF and tabs appear as escapes. Context is bounded to 160 UTF-16 units per side, clipped only at scalar boundaries. Addition text is complete. All positions refer to the same original source, not sequential edits.</p>'+rows +impactSection+'</main></body></html>';
}
module.exports={renderSourceInsertionPreviewPage};
