'use strict';

// User-owned local review artifact, never render the original HTML or note
// contents as active Markdown. Untrusted snippets are indented code blocks.
const REASONS={
    'edited-or-ambiguous-inline-anchor':'The decorated text was edited or matched more than once.',
    'overlapping-or-reordered-inline-anchor':'Decorated spans overlap or changed ordering.',
    'unattached-inline-annotation':'The note/media has no uniquely retained adjacent anchor.',
    'changed-line-no-safe-inline-anchor':'A changed line was located, but its rich markup could not be safely carried.',
    'ambiguous-anchor':'Multiple possible matches; no unique anchor was established.',
    'deleted-or-changed-anchor':'The old source anchor no longer has an exact match.',
    'colliding-anchor':'Two rich fragments proposed the same source location.',
    'retained-inline-annotation-on-edited-line':'Retained at an unchanged inline anchor on an edited line; meaning may be stale.',
    'retained-anchor-on-edited-line':'Retained on an edited line; meaning may be stale.'
};
const limit=(value,n=600)=>String(value??'').slice(0,n);
const safeLine=value=>limit(value).replace(/[\u0000-\u001F\u007F]/g,c=>c==='\n'?'\\n':c==='\r'?'\\r':c==='\t'?'\\t':'�');
const literal=value=>'    '+safeLine(value);
function formatReconciliationReport({sourceName,recoveryName,result}) {
    const conflicts=result.conflicts||[];
    const lines=['# Spectral reconciliation review','','Source file (literal name):',literal(sourceName),'',
        'Original rich HTML recovery (in the same folder):',literal(recoveryName),'',
        'The source file remains authoritative. Reopening only prepares a preview; the original companion was not overwritten.',
        'Use the recovery HTML to inspect or manually restore displaced material. The report does not execute HTML or insert anything.',
        'The preview and this list correspond to the source at reopening time; reopen again if source has changed.','',''];
    if(result.html===null){
        lines.push('## Reconciliation could not verify this layout','','Reason:',literal(result.reason||'Unknown or unsupported companion format'),'',
            'The preview contains current source without enrichments. No automatic anchoring was attempted. The entire original remains recoverable.');
        return lines.join('\n')+'\n';
    }
    const unresolved=conflicts.filter(c=>c.status==='unresolved').length;
    const retained=conflicts.filter(c=>c.status==='retained-needs-review').length;
    lines.push('## Summary','',`- Matched or structurally retained rich blocks: ${result.retained}`,
        `- Unresolved fragments: ${result.unresolved}`,
        `- Retained fragments needing semantic review: ${retained}`,'',
        'A fragment may be styling, a structural line, a note, a link, or multimedia; a count is not a count of lost notes.',
        'The positions below are **HTML projection-relative**, not necessarily compiler source line numbers. For sectioned layouts, a source-start hint is given, but layout-only breaks can shift projected positions.',
        'All unaccepted material remains in the exact recovery HTML. A retained annotation on changed source may still be semantically outdated.','');
    if(!conflicts.length){lines.push('No individual unresolved or stale-review fragments were identified.');return lines.join('\n')+'\n';}
    const MAX=200;
    for(let idx=0;idx<Math.min(conflicts.length,MAX);idx++){
        const c=conflicts[idx];
        lines.push(`## ${idx+1}. ${c.status==='unresolved'?'Unresolved fragment':'Retained; review meaning'}`,'',
            REASONS[c.reason]||'Review the original and proposed placement.','');
        if(c.scope?.length){
            lines.push('Section/wrapper:',literal(JSON.stringify(c.scope)),'');
        }
        lines.push(`Old projected line ${c.oldProjectionLine}${c.span>1?` (spans ${c.span} lines)`:''}:`,literal(c.oldText),'');
        if(c.candidates?.length){
            lines.push('Possible / matched new projected location(s):');
            for(const p of c.candidates)lines.push(literal(`line ${p.line}: ${p.text}`));
            lines.push('');
        }else lines.push('No unique new location was established.','');
        if(c.anchorId)lines.push('Retained structural line ID:',literal(c.anchorId),'');
        if(c.ids?.length)lines.push('Fragment element IDs:',literal(JSON.stringify(c.ids)),'');
        if(c.kinds&&Object.keys(c.kinds).length)lines.push('Rich content types:',literal(JSON.stringify(c.kinds)),'');
        if(c.notePreviews?.length){
            lines.push('Original note preview(s) (literal text, truncated):');
            for(const note of c.notePreviews)lines.push(literal(note));
            lines.push('');
        }
        lines.push('Original fragment SHA-256:',literal(c.fragmentSha256),'');
    }
    if(conflicts.length>MAX)lines.push(`Additional ${conflicts.length-MAX} fragments are omitted from this bounded report; all remain in the exact original recovery.`,'');
    return lines.join('\n')+'\n';
}
module.exports={formatReconciliationReport};
