'use strict';
const fs=require('node:fs'),path=require('node:path'),{makeProof}=require('../lib/literalAnchorTransport');
const dir=process.argv[2],root=path.resolve(__dirname,'../../../'),source=fs.readFileSync(path.join(root,'kdtree.js'),'utf8'),fragment=require('../lib/spectralwebCore').extractEditorInnerHtml(fs.readFileSync(path.join(root,'kdtree.js.html'),'utf8'));
const item=(index,text)=>({target:{kind:'index',index,space:'source',affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}});
const p=makeProof(source,fragment,[item('4.3','/*A*/ '),item('5.3','/*B*/ ')],{allowLegacy:true,allowScopeExpansion:true});
for(const [name,contents] of [['before.html',fragment],['after.html',p.proposal.editorHtml],['after.js',p.proposal.sourceText]])fs.writeFileSync(path.join(dir,name),contents,{flag:'wx'});
