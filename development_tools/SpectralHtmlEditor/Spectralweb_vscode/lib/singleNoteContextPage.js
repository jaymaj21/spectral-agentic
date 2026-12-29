'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {noteContextAuditView,explanationContextAuditView}=require('./singleNoteContextAudit');
const asset=name=>fs.readFileSync(path.join(__dirname,'../media',name),'utf8').replace(/\r\n?/g,'\n');
const digest=s=>createHash('sha256').update(s,'utf8').digest('base64');
function renderContextHtml(audit,{webview=null}={},explanations=false){
    const view=explanations?explanationContextAuditView(audit):noteContextAuditView(audit),title=explanations?'captured explanation':'note context';
    const data=JSON.stringify({...view,...(webview?{webview}:{})}).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    const css=asset('merge-review.css'),js=asset('note-context-review.js')+'\n'+asset('single-note-context.js');
    if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('Unexpected review asset boundary.');
    const csp="default-src 'none'; script-src 'sha256-"+digest(js)+"'; style-src 'sha256-"+digest(css)+"'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'";
    return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<meta http-equiv="Content-Security-Policy" content="'+csp+'"><title>Spectral ' + title + ' inspection</title><style>'+css+'</style></head>'+
        '<body><header><div class="brand">SPECTRAL <span>'+ (explanations?'EXPLANATION CONTEXT':'NOTE CONTEXT') +'</span></div><h1>Inspect current captured '+ (explanations?'explanations':'note context') +'</h1>'+
        (webview?'<p>One saved source and companion. No original writes; optional audit JSON is a separate new file.</p></header>':'<p>One saved source and companion. No history, matching, merging, review declarations or writes.</p></header>')+
        '<main id="review"><noscript>This view uses its own local authored script.</noscript></main>'+
        '<script type="application/json" id="review-data">'+data+'</script><script>'+js+'</script></body></html>';
}
function renderSingleNoteContextHtml(audit,options){return renderContextHtml(audit,options,false);}
function renderSingleExplanationContextHtml(audit,options){return renderContextHtml(audit,options,true);}
module.exports={renderSingleNoteContextHtml,renderSingleExplanationContextHtml};
