'use strict';
// Optional real Chromium/Chrome/Edge smoke test. The full choice/download
// interaction is also covered by the dependency-free VM DOM tests.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {renderReviewHtml}=require('../lib/semanticReviewPage');
const chrome=process.env.CHROME_PATH||['C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/chromium','/usr/bin/google-chrome'].find(fs.existsSync);
if(!chrome)throw Error('Set CHROME_PATH to an installed Chrome, Chromium or Edge.');
const hash=x=>createHash('sha256').update(x).digest('hex');
const b='x=1;',l='x=2;',r='x=3;';
const note=t=>'<button class="note-button" id="test" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const h=(s,t)=>'<html><body><div id="editor" data-source-file="x.js">\n'+s+note(t)+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s})+'</script></body></html>';
const p=reviewCombined(h(b,'old'),h(l,'left'),h(r,'right'),{baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
assert.equal(p.status,'needs-source-choices');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-review-browser-'));
try{
    const page=path.join(tmp,'review.html');fs.writeFileSync(page,renderReviewHtml(p));
    const flags=['--headless=new','--disable-gpu','--disable-background-networking','--disable-extensions','--no-first-run','--user-data-dir='+path.join(tmp,'profile'),'--virtual-time-budget=5000','--dump-dom',pathToFileURL(page).href];
    const result=spawnSync(chrome,flags,{encoding:'utf8',timeout:45000,maxBuffer:8*1024*1024});
    if(result.error||result.status!==0)throw Error('Browser launch failed: '+(result.error?.message??result.stderr));
    assert.match(result.stdout,/<fieldset>/);assert.match(result.stdout,/name="source-0"/);
    assert.match(result.stdout,/Download choices.json<\/button>/);
    console.log('PASS: native review page rendered source alternatives and manifest control under exact CSP');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
