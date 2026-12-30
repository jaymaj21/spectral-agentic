'use strict';
const assert=require('node:assert/strict');
const {projectSource,projectionOrigins,compactProjectionOrigins,minimalSourceReplacement,editHunks,reconcileSourceEdit}=require('../lib/sourceProjection');
const {cleanInvisibleChars}=require('../lib/spectralwebCore');

module.exports=function(test){
    test('Myers edits preserve whole supplementary Unicode scalars at UTF-16 offsets',()=>{
        assert.deepEqual(editHunks('x😀;','x😁;'),[{start:1,end:3,text:'😁'}]);
        assert.deepEqual(editHunks('x😀;','x🨀;'),[{start:1,end:3,text:'🨀'}]);
        assert.deepEqual(editHunks('a🦉b','a🦉🦊b'),[{start:3,end:3,text:'🦊'}]);
        assert.deepEqual(editHunks('a🦉b','ab'),[{start:1,end:3,text:''}]);
    });
    test('source projection origin map agrees with the actual legacy renderer in 4096 deterministic cases',()=>{
        let seed=0x5eec7;
        const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
        const alphabet=['a',' ','\t','\n','\r','\r\n','\u00a0','\u200b','\u200d','\ufeff','\u2028','λ','😃','\u3000'];
        for(let i=0;i<4096;i++){
            const raw=Array.from({length:rand(80)},()=>alphabet[rand(alphabet.length)]).join('');
            const tokens=projectionOrigins(raw);
            assert.equal(tokens.map(t=>t.ch).join(''),cleanInvisibleChars(raw));
            let last=0;
            for(const t of tokens){
                assert.ok(t.start>=last&&t.end>t.start&&t.end<=raw.length);
                last=t.end;
            }
        }
    });
    test('compact projection offsets exactly match the reference origin map with hidden whitespace and Unicode',()=>{
        let seed=0x57816fc1;const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
        const alphabet=['a',' ','\t','\r','\n','\r\n','\n \n','\u00a0','\u200b','\u200c','\u200d','\ufeff','\u2028','\u3000','\v','\f','λ','🦉'];
        for(let k=0;k<4096;k++){
            const raw=Array.from({length:rand(80)},()=>alphabet[rand(alphabet.length)]).join(''),old=projectSource(raw),reference=projectionOrigins(raw),c=compactProjectionOrigins(raw,old);
            assert.equal(c.length,reference.length);assert.ok(c.starts instanceof Uint32Array&&c.ends instanceof Uint32Array);
            for(let i=0;i<c.length;i++){assert.equal(c.starts[i],reference[i].start);assert.equal(c.ends[i],reference[i].end);assert.equal(old[i],reference[i].ch);}
        }
        assert.throws(()=>compactProjectionOrigins('a','x'),/origin mismatch/);
    });
    test('minimal native replacement replays exactly, never splitting CRLF or a supplementary scalar',()=>{
        const safe=(s,i)=>!(i>0&&i<s.length&&(s[i-1]==='\r'&&s[i]==='\n'||/[\uD800-\uDBFF]/.test(s[i-1])&&/[\uDC00-\uDFFF]/.test(s[i])));
        for(const [a,b] of [['x😀;','x😁;'],['a\r\nb','a\nq\r\nb'],['a\n','a\r\n'],['a\r\n','a\r'],['x',''],['','🦉'],['a','a']]){
            const p=minimalSourceReplacement(a,b);
            if(!p){assert.equal(a,b);continue;}
            assert.equal(a.slice(0,p.start)+p.text+a.slice(p.end),b);
            assert.ok(safe(a,p.start)&&safe(a,p.end)&&safe(b,p.start)&&safe(b,p.start+p.text.length));
        }
        let seed=91231;const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
        const alphabet=['x','y','\r','\n','\r\n','🦉','🦊','λ',' '];
        for(let i=0;i<2048;i++){
            const make=()=>Array.from({length:rand(30)},()=>alphabet[rand(alphabet.length)]).join('');
            const a=make(),b=make(),p=minimalSourceReplacement(a,b);
            if(!p){assert.equal(a,b);continue;}
            assert.equal(a.slice(0,p.start)+p.text+a.slice(p.end),b);
            assert.ok(safe(a,p.start)&&safe(a,p.end)&&safe(b,p.start)&&safe(b,p.start+p.text.length));
        }
    });
    test('megabyte-scale lossy C++-like source preserves exact hidden whitespace on a local edit',()=>{
        const raw=('  int somelongname = 1234567;  \r\n\r\n\r\n').repeat(38000)+'end();\r\n';
        assert.ok(raw.length>1400000&&raw.length<2000000);
        const middle=raw.indexOf('1234567',Math.floor(raw.length/2));
        const expected=raw.slice(0,middle)+'7654321'+raw.slice(middle+7),edited=projectSource(expected);
        const result=reconcileSourceEdit(raw,edited,'\r\n');assert.equal(result.text,expected);
        assert.deepEqual(minimalSourceReplacement(raw,result.text),{start:middle,end:middle+7,text:'7654321'});
    });
    test('bounded edit script replays 4096 deterministic multiple-hunk changes',()=>{
        let seed=0xfaceb00c;
        const rand=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
        const alphabet='aab !\nλ';
        for(let i=0;i<4096;i++){
            const make=()=>Array.from({length:rand(60)},()=>alphabet[rand(alphabet.length)]).join('');
            const old=make(),next=make(),hunks=editHunks(old,next);
            assert.notEqual(hunks,null);
            let out='',at=0;
            for(const h of hunks){assert.ok(h.start>=at&&h.end>=h.start);out+=old.slice(at,h.start)+h.text;at=h.end;}
            assert.equal(out+old.slice(at),next);
        }
        assert.equal(editHunks('abcdef','ghijkl',2),null);
    });
    test('multiple intentional edits preserve tabs, whitespace, Unicode, CRLF and triple blank lines',()=>{
        const raw='\tconst λ = 42;  \r\n\r\n\r\n// keep\u00a0this\u200btext\r\nlet answer = 2;\t\r\n';
        const expected=raw.replace('42','43').replace('answer = 2','answer = 3');
        assert.equal(reconcileSourceEdit(raw,projectSource(expected)).text,expected);
    });
    test('insertion at end of a code line keeps trailing spaces on that line',()=>{
        const raw='a  \r\nb\t\r\n';
        assert.equal(reconcileSourceEdit(raw,'ax\nb').text,'ax  \r\nb\t\r\n');
    });
    test('line insertion at file boundaries leaves original indentation and trailing spaces attached to original code',()=>{
        const leading='    foo()\nbar()';
        assert.equal(reconcileSourceEdit(leading,'//comment\n    foo()\nbar()').text,'//comment\n    foo()\nbar()');
        assert.throws(()=>reconcileSourceEdit(leading,'//comment\nfoo()\nbar()'),/cannot be mapped uniquely/);
        assert.throws(()=>reconcileSourceEdit(leading,'bar()'),/trimmed source boundary/);
        assert.equal(reconcileSourceEdit('a  \r\n','a\nb').text,'a  \r\nb');
        assert.equal(reconcileSourceEdit('a  ','a\nb').text,'a  \nb');
    });
    test('deletion of NBSP or compressed blank lines is refused instead of guessing',()=>{
        assert.throws(()=>reconcileSourceEdit('a\u00a0b','ab'),/hidden by rendering/);
        assert.throws(()=>reconcileSourceEdit('a\n\n\nb','a\nb'),/cannot be mapped uniquely|hidden/);
        assert.throws(()=>reconcileSourceEdit(' \r\n\t','hello'),/hidden whitespace/);
    });
    test('very large ordinary files use exact uniform-EOL fast path; lossy large replacements are bounded',()=>{
        const ordinary='abc\r\n'.repeat(1000)+'end';
        const replaced='different\n'.repeat(1500)+'end';
        assert.equal(reconcileSourceEdit(ordinary,replaced,'\r\n').text,replaced.replace(/\n/g,'\r\n'));
        assert.throws(()=>reconcileSourceEdit('\t'+('a'.repeat(900))+'!','b'.repeat(900)+'!'),/too large/);
    });
};
