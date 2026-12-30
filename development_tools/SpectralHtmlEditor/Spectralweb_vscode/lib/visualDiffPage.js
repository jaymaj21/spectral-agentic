'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const asset=name=>fs.readFileSync(path.join(__dirname,'../media',name),'utf8').replace(/\r\n?/g,'\n');
const digest=s=>createHash('sha256').update(s,'utf8').digest('base64');
function renderVisualDiffHtml(report){
    if(report?.format!=='spectral-visual-diff-v1')throw Error('Expected bounded visual diff data.');
    if(report.offline===true&&(report.session!==null||report.richPaging||report.contextPaging||report.renderedLanePaging||report.fidelityReviewAvailable))throw Error('Offline review cannot carry a host session or paging authority.');
    const data=JSON.stringify(report).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    const css=asset('merge-review.css')+(report.renderedLanePaging?'\n'+asset('rendered-source-lane.css'):''),js=asset('sipStaticSvg.js')+'\n'+asset('review-raster.js')+'\n'+asset('sipInlineWav.js')+'\n'+asset('review-audio.js')+'\n'+asset('review-payload.js')+'\n'+asset('note-context-review.js')+'\n'+(report.renderedLanePaging?asset('rendered-lane-style.js')+'\n'+asset('rendered-source-lane.js')+'\n':'')+asset('visual-diff.js');
    if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unexpected review asset boundary.');
    const csp="default-src 'none'; script-src 'sha256-"+digest(js)+"'; style-src 'sha256-"+digest(css)+"'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'; img-src data:; media-src data:";
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<meta http-equiv="Content-Security-Policy" content="'+csp+'"><title>Spectral Visual Diff</title><style>'+css+'</style></head>'+
        '<body><header><div class="brand">SPECTRAL <span>VISUAL DIFF</span></div><h1>Compare code and explanations separately</h1>'+
        (report.offline===true?'<p>'+(report.history?'Offline committed-blob snapshot.':report.workingComparison?'Offline pinned baseline and saved working-copy snapshot.':'Offline saved-file snapshot.')+' No live recheck, navigation, export or complete paging. Source and annotation previews may contain private contents; share deliberately.</p>':report.workingComparison?'<p>Pinned committed baseline versus saved working copy. Current file changes invalidate this review; no checkout writes. Unsaved drafts and staged index are not included.</p>':report.history?'<p>Historical Git comparison of pinned committed objects. Open read-only captured source, not the current checkout. Optional audit is a separate new JSON file.</p>':'<p>Saved-file comparison. Optional complete review audit is a separate new JSON file; original files are never written.</p>')+'</header><main id="review"><noscript>This view requires its local authored script.</noscript></main>'+
        '<script type="application/json" id="review-data">'+data+'</script><script>'+js+'</script></body></html>';
}
module.exports={renderVisualDiffHtml};
