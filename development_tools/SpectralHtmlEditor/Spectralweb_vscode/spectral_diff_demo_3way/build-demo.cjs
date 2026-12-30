'use strict';
// Deterministic standalone fixture generator. Run only in this demo folder.
const fs=require('node:fs'),path=require('node:path');
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const note=(id,text,color='#fff176')=>'<button class="note-button" id="'+id+'" style="background-color:'+color+'" data-message="'+Buffer.from(text,'utf8').toString('base64')+'">N</button>';
const diagram=(cap,color='#1565c0',curve='M25 105 L70 92 L115 63 L160 12')=>`<svg id="retry_curve" xmlns="http://www.w3.org/2000/svg" width="420" height="138" viewBox="0 0 420 138" style="display:block;width:420px;max-width:100%;height:auto">
<rect x="1" y="1" width="418" height="136" rx="8" fill="#f3f7fb" stroke="#8294aa"/>
<text x="16" y="19" font-size="13" font-weight="bold" fill="#172c45">Retry delay — cap at ${cap} ms</text>
<path d="M25 30 V111 H190" fill="none" stroke="#52667c" stroke-width="1.5"/>
<line x1="25" y1="39" x2="190" y2="39" stroke="#d04a35" stroke-dasharray="5 4"/>
<path d="${curve}" transform="translate(0 5)" fill="none" stroke="${color}" stroke-width="3"/>
<circle cx="25" cy="110" r="3.5" fill="${color}"/><circle cx="70" cy="97" r="3.5" fill="${color}"/><circle cx="115" cy="68" r="3.5" fill="${color}"/>
<text x="30" y="127" font-size="11" fill="#48617c">attempt →</text>
<text x="210" y="51" font-size="12" fill="#172c45">Exponential growth</text>
<text x="210" y="72" font-size="12" fill="#172c45">bounded by the cap.</text>
<text x="210" y="94" font-size="12" fill="#a33428">Red dashed: cap policy</text>
</svg>`;
const style='<style>body{font-family:Consolas,monospace;background:#fff}#editor{font-family:Consolas,monospace;white-space:pre-wrap;color:#18324d;background:#fff;font-size:15px;padding:12px}.note-button{background:#fff176;border:1px solid #9e8c43;color:#18324d;border-radius:4px;width:24px;height:23px;font-weight:bold;vertical-align:middle}.code-header{color:#173a73;font-weight:bold;background:#e8f0fe}.code-return{color:#00695c;font-weight:bold}</style>';
const cases={
 base:{initial:100,cap:900,factor:2,policy:'BASE: retry cap 900 ms. Keep the original responsiveness policy.',diagram:diagram(900),extraHead:'',extraTail:''},
 left:{initial:125,cap:700,factor:2,policy:'LEFT: cap at 700 ms for transient congestion. Preserve a responsive user experience.',diagram:diagram(900),extraHead:'',extraTail:note('left-testing','LEFT only: test attempts 0, 1 and 6, including the cap.','#c7e9bd')},
 right:{initial:100,cap:800,factor:3,policy:'RIGHT: cap at 800 ms for a longer service recovery window. Review the latency trade-off.',diagram:diagram(800,'#8b31aa','M25 105 L70 88 L115 54 L160 35 L190 35'),extraHead:note('right-factor','RIGHT only: growth factor becomes 3 for aggressive exponential backoff.','#c9dafa'),extraTail:''}
};
for(const [branch,c] of Object.entries(cases)){
 const lines=['function retryDelay(attempt) {','  const baseMs = '+c.initial+';','  const capMs = '+c.cap+';','  return Math.min(capMs, baseMs * '+c.factor+' ** attempt);','}','','module.exports = { retryDelay };'];
 const source=lines.join('\n')+'\n';
 const fragment='<span class="code-header">'+esc(lines[0])+'</span>'+c.extraHead+'<br>'+esc(lines[1])+'<br>'+esc(lines[2])+note('cap-policy',c.policy)+'<br>'+esc(lines[3])+'<br>'+c.diagram+esc(lines[4])+c.extraTail+'<br><br>'+esc(lines[6])+'<br>';
 const metadata=JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'retry.js',plainText:source}).replace(/[<>&]/g,v=>'\\u'+v.charCodeAt(0).toString(16).padStart(4,'0'));
 const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Retry delay — Spectral showcase</title>'+style+'</head><body><div id="editor" data-source-file="retry.js">'+fragment+'</div><script id="spectralweb-metadata" type="application/json">'+metadata+'</script></body></html>\n';
 fs.writeFileSync(path.join(__dirname,branch,'retry.js'),source);
 fs.writeFileSync(path.join(__dirname,branch,'retry.js.html'),html);
 if(branch!=='base'){
  const folder=path.join(__dirname,'standalone');fs.mkdirSync(folder,{recursive:true});
  const standalone='<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Standalone retry delay — '+branch+'</title>'+style+'</head><body><div id="editor" data-spectral-standalone="true">'+fragment+'</div></body></html>\n';
  fs.writeFileSync(path.join(folder,branch+'.html'),standalone);
 }
}
