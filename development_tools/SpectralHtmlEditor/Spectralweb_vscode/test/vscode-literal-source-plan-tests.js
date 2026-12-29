'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {planNativeLiteralSourceInsert}=require('../lib/vscodeLiteralSourcePlan');
const {nativeNoteMarkup}=require('../lib/sipNativeNote'),{extractEditorInnerHtml}=require('../lib/spectralwebCore');
const sha=s=>createHash('sha256').update(s).digest('hex'),vscode={workspace:{isTrusted:true},EndOfLine:{LF:1,CRLF:2}};
const item=(index,text,affinity='after-rich',eol='verbatim')=>({target:{kind:'index',index,space:'source',affinity},payload:{kind:'source',text,eol}});
const esc=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r\n|\r|\n/g,'<br>');
// Independent native coordinate model: line segment table with physical
// CRLF or LF lengths, then clamp offsets and characters exactly.
function model(file,text,eol){
    const d={uri:{scheme:'file',authority:'',fsPath:file,toString:()=>file},version:4,eol:eol==='\r\n'?2:1,isDirty:false,isClosed:false,isUntitled:false,
        getText(){return text;},positionAt(offset){
            let remaining=Math.max(0,Math.min(offset,text.length)),line=0;
            for(const seg of text.split(eol)){
                if(remaining<=seg.length+eol.length-1)return {line,character:Math.min(remaining,seg.length)};
                remaining-=seg.length+eol.length;line++;
            }
            return {line:line-1,character:text.split(eol).at(-1).length};
        },offsetAt(p){const lines=text.split(eol);return lines.slice(0,p.line).reduce((n,s)=>n+s.length+eol.length,0)+Math.min(lines[p.line].length,p.character);}};
    return d;
}
function fixture(fn){const dir=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-native-plan-'));try{fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}}
module.exports=test=>{
    test('exact native source plan independently replays equal-position ordered inserts, BOM/EOL/Unicode and EOF without mutation',()=>fixture(dir=>{
        let count=0;
        for(const eol of ['\n','\r\n'])for(const bom of ['', '\uFEFF'])for(const a of ['abc','a🦉'])for(const ending of ['',eol]){
            const source=a+eol+'xyz'+ending,file=path.join(dir,'fixture.txt'),bytes=Buffer.from(bom+source,'utf8');fs.writeFileSync(file,bytes);
            const note=nativeNoteMarkup('existing','source neutral note'),fragment=esc(a)+note+'<br>xyz'+(ending?'<br>':'');
            const items=[item('1.end','/*A*/','after-rich'),item('1.end','/*B*/','before-rich'),item('2.1','\nC','after-rich','document')];
            const doc=model(file,source,eol),p=planNativeLiteralSourceInsert(vscode,doc,fragment,items),q=p.proof;
            assert.equal(q.documentVersion,4);assert.equal(q.edits.length,2);assert.equal(q.edits[0].text,'/*B*//*A*/');assert.deepEqual(q.edits[0].items,[1,0]);
            assert.deepEqual(q.edits[0].position,{line:0,character:a.length});assert.equal(q.edits[0].fileByteOffset,Buffer.byteLength(bom+a));
            assert.deepEqual(q.edits[1].position,{line:1,character:1});assert.equal(q.edits[1].text,eol+'C');
            const expected=a+'/*B*//*A*/'+eol+'x'+eol+'Cyz'+ending;
            assert.equal(p.sourceCandidateText,expected);assert.equal(q.sourceCandidateFileSha256,sha(Buffer.from(bom+expected)));
            assert.equal(q.sourceBeforeFileSha256,sha(bytes));assert.equal(q.sourceCandidateBytes,Buffer.byteLength(bom+expected));
            const output=Buffer.from(bom+expected);let restored=expected;
            for(const e of q.edits.slice().reverse())restored=restored.slice(0,e.inverseStart)+restored.slice(e.inverseEnd);
            assert.equal(restored,source);assert.ok(p.editorCandidateFragment.includes(note));assert.ok(p.recheck(doc,fragment,items));
            assert.ok(Object.isFrozen(q)&&Object.isFrozen(q.edits)&&Object.isFrozen(q.edits[0].items)&&Object.isFrozen(q.edits[0].position));
            assert.deepEqual(fs.readFileSync(file),bytes);assert.equal(doc.getText(),source);assert.equal(doc.version,4);assert.notDeepEqual(output,bytes);count++;
        }
        assert.equal(count,16);
    }));
    test('native source plan refuses mixed/CR-only EOL, mismatching normalized buffer, incompatible verbatim insert and broken native position',()=>fixture(dir=>{
        const file=path.join(dir,'x.js');
        for(const source of ['a\r\nb\nc','a\rb']){fs.writeFileSync(file,source);const doc=model(file,source,'\n');assert.throws(()=>planNativeLiteralSourceInsert(vscode,doc,esc(source),[item('1.end','x')]),/EOL differ/);}
        const source='a\r\nb';fs.writeFileSync(file,source);const fragment=esc(source);
        assert.throws(()=>planNativeLiteralSourceInsert(vscode,model(file,'a\nb','\n'),fragment,[item('1.end','x')]),/native text\/EOL differ/);
        assert.throws(()=>planNativeLiteralSourceInsert(vscode,model(file,source,'\r\n'),fragment,[item('1.end','\nX')]),/native document EOL/);
        const doc=model(file,source,'\r\n');doc.positionAt=()=>({line:99,character:99});doc.offsetAt=()=>1;
        assert.throws(()=>planNativeLiteralSourceInsert(vscode,doc,fragment,[item('1.end','x')]),/position\/offset roundtrip/);
        fs.writeFileSync(file,Buffer.from([0xc0,0xaf]));assert.throws(()=>planNativeLiteralSourceInsert(vscode,model(file,'??','\n'),'??',[item('1.end','x')]));
    }));
    test('version-bound native plan recheck rejects same-text later version, replacement document, rich/items/dirty/closed/trust and physical same-byte replacement',()=>fixture(dir=>{
        const file=path.join(dir,'x.js'),source='abc',fragment=source,items=[item('1.end','x')];fs.writeFileSync(file,source);
        const doc=model(file,source,'\n'),api={...vscode,workspace:{isTrusted:true}},p=planNativeLiteralSourceInsert(api,doc,fragment,items);
        doc.version++;assert.throws(()=>p.recheck(doc,fragment,items),/version/);doc.version--;
        assert.throws(()=>p.recheck(model(file,source,'\n'),fragment,items),/version/);
        assert.throws(()=>p.recheck(doc,fragment+'<b></b>',items),/rich snapshot/);assert.throws(()=>p.recheck(doc,fragment,[item('1.end','y')]),/items changed/);
        doc.isDirty=true;assert.throws(()=>p.recheck(doc,fragment,items),/Clean open/);doc.isDirty=false;
        doc.isClosed=true;assert.throws(()=>p.recheck(doc,fragment,items),/Clean open/);doc.isClosed=false;
        api.workspace.isTrusted=false;assert.throws(()=>p.recheck(doc,fragment,items),/trust changed/);api.workspace.isTrusted=true;
        doc.eol=2;assert.throws(()=>p.recheck(doc,fragment,items),/version/);doc.eol=1;
        fs.renameSync(file,file+'.old');fs.writeFileSync(file,source);
        assert.throws(()=>p.recheck(doc,fragment,items),/identity or bytes changed/);
        assert.equal(fs.readFileSync(file,'utf8'),source);assert.equal(fs.readFileSync(file+'.old','utf8'),source);
    }));
    test('actual kdtree legacy native plan refuses implicit normalization, independently verifies exact candidate offsets and retains rich payloads',()=>fixture(dir=>{
        const root=path.resolve(__dirname,'../../../'),s=path.join(root,'kdtree.js'),h=s+'.html',source=fs.readFileSync(s,'utf8'),html=fs.readFileSync(h,'utf8'),fragment=extractEditorInnerHtml(html),file=path.join(dir,'kdtree.js');
        fs.writeFileSync(file,source);const doc=model(file,source,'\r\n'),items=[item('4.3','/*A*/ '),item('5.3','/*B*/ ')];
        assert.throws(()=>planNativeLiteralSourceInsert(vscode,doc,fragment,items));
        const p=planNativeLiteralSourceInsert(vscode,doc,fragment,items,{allowLegacy:true});
        assert.equal(p.proof.mappingMode,'unique-normalized-origin');assert.equal(p.proof.rawProjectionExact,false);assert.equal(p.proof.richInventoryPreserved,true);
        let bytes=Buffer.from(source);for(const e of p.proof.edits.slice().reverse())bytes=Buffer.concat([bytes.subarray(0,e.fileByteOffset),Buffer.from(e.text),bytes.subarray(e.fileByteOffset)]);
        assert.equal(bytes.toString('utf8'),p.sourceCandidateText);assert.equal(sha(bytes),p.proof.sourceCandidateFileSha256);
        assert.deepEqual(p.proof.edits.map(e=>e.position),[{line:3,character:3},{line:4,character:3}]);
        assert.equal(fs.readFileSync(s,'utf8'),source);assert.equal(fs.readFileSync(h,'utf8'),html);assert.equal(fs.readFileSync(file,'utf8'),source);
    }));
    test('native plan accepts exact byte targets and true EOF, refuses split UTF8/CRLF, preserves tabs and blank runs',()=>fixture(dir=>{
        const file=path.join(dir,'x.js'),source='\t🦉x  \r\n\r\n\u200Btail  ',fragment=source.replace(/\r\n/g,'\n');
        fs.writeFileSync(file,'\uFEFF'+source);const doc=model(file,source,'\r\n');
        const byte=(offset,text)=>({target:{kind:'source-byte',offset,affinity:'after-rich'},payload:{kind:'source',text,eol:'verbatim'}});
        const p=planNativeLiteralSourceInsert(vscode,doc,fragment,[byte(5,'Z'),item('end','\r\n')]);
        assert.equal(p.proof.edits[0].position.character,3);assert.equal(p.proof.edits[0].fileByteOffset,8);
        assert.equal(p.sourceCandidateText,'\t🦉Zx  \r\n\r\n\u200Btail  \r\n');
        assert.throws(()=>planNativeLiteralSourceInsert(vscode,doc,fragment,[byte(2,'X')]));
        assert.throws(()=>planNativeLiteralSourceInsert(vscode,doc,fragment,[byte(Buffer.byteLength('\t🦉x  \r'),'X')]));
        assert.equal(fs.readFileSync(file,'utf8'),'\uFEFF'+source);
        fs.writeFileSync(file,'');const empty=model(file,'','\n'),q=planNativeLiteralSourceInsert(vscode,empty,'',[item('end','x')]);
        assert.equal(q.sourceCandidateText,'x');assert.deepEqual(q.proof.edits[0].position,{line:0,character:0});assert.equal(fs.statSync(file).size,0);
    }));

};
