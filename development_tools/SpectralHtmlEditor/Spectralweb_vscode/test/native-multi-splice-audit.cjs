'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const lib=path.resolve(__dirname,'../lib');
const O=require(path.join(lib,'nativeEditOrigins')),{extractEditorInnerHtml}=require(path.join(lib,'spectralwebCore'));
const {spliceInterior,verifySplice}=require('../lib/nativeSectionSplice');
const dir=path.resolve(lib,'../../../'),old=fs.readFileSync(path.join(dir,'kdtree.js'),'utf8'),html=extractEditorInnerHtml(fs.readFileSync(path.join(dir,'kdtree.js.html'),'utf8'));
const starts=[0];for(const m of old.matchAll(/\r\n|\r|\n/g))starts.push(m.index+m[0].length);
const fixture=lines=>{
 let at=0,next='';const changes=lines.map(n=>({rangeOffset:starts[n-1],rangeLength:0,text:old.slice(starts[n-1],starts[n])})).sort((a,b)=>a.rangeOffset-b.rangeOffset);
 for(const c of changes){next+=old.slice(at,c.rangeOffset)+c.text;at=c.rangeOffset;}next+=old.slice(at);
 return {next,e:O.replay(O.capture(old,1),[...changes].reverse(),next,2),changes};
};
const cases=[[14,90],[40,80,104],[7,58,98,135],[7,14,40,58,59,80,90,98,104,135,140]];
for(const lines of cases){
 const {next,e}=fixture(lines),r=spliceInterior(old,html,next,e,2);
 assert.equal(r.identities,483);assert.equal(r.splices.length,lines.length);
 let recovered=r.candidate,shift=0;
 for(const cut of r.splices){const at=cut.htmlOffset+shift;assert.equal(r.candidate.slice(at,at+cut.insert.length),cut.insert);shift+=cut.insert.length;}
 for(const cut of [...r.splices].reverse()){
   const earlier=r.splices.filter(s=>s.htmlOffset<cut.htmlOffset).reduce((n,s)=>n+s.insert.length,0),at=cut.htmlOffset+earlier;
   recovered=recovered.slice(0,at)+recovered.slice(at+cut.insert.length);
 }
 assert.equal(recovered,html);
 assert.equal((r.candidate.match(/class="note-button"/g)||[]).length,24);
 assert.equal((r.candidate.match(/<svg\b/g)||[]).length,21);
 console.log('PROVED',lines.length,'independent native cuts on kdtree; exact original bytes, 483 anchors');
 if(lines.length===2)assert.throws(()=>verifySplice(old,html,next,r.candidate.replace('id="L95"','id="WRONG"'),e),/anchor identity/);
}
const at=starts[89],removed=old.slice(0,at)+old.slice(starts[90]),e=O.replay(O.capture(old,1),[{rangeOffset:at,rangeLength:starts[90]-at,text:''}],removed,2);
assert.throws(()=>spliceInterior(old,html,removed,e,2),/deletion or replacement/);
console.log('Negative: deletion and tampered identity refused.');
