'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {previewCompanion,splitEnvelope}=require('../lib/semanticCompanionEnvelope');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const hash=x=>createHash('sha256').update(x).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const encode=x=>JSON.stringify(x).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
function html(s,f,t='2026-12-28T00:00:00.000Z',head='<style>.editor{color:red}</style>'){
    return '<!doctype html><html><head>'+head+'</head><body><script>/* preserved but never executed */</script>\n<div id="editor" data-source-file="example.js">\n'+f+'\n</div>\n<script id="spectralweb-metadata" type="application/json">'+
        encode({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',savedAt:t,plainText:s,unknown:'keep'})+'</script>\n</body></html>';
}
const options=(b,l,r)=>({baseSource:b,leftSource:l,rightSource:r,baseSourceHash:hash(b),leftSourceHash:hash(l),rightSourceHash:hash(r)});
module.exports=function(test){
    test('full companion preview preserves exact common shell, authoritative source and inherited timestamp',()=>{
        const b='x=1;\r\n',l='x=2;\r\n',a=note('a','old'),A=note('a','new');
        const B=html(b,'x=1;'+a),L=html(l,'x=2;'+a,'2026-12-28T01:00:00.000Z'),R=html(b,'x=1;'+A,'2026-12-28T02:00:00.000Z');
        const p=previewCompanion(B,L,R,options(b,l,b));
        assert.equal(p.status,'verified-companion-preview',JSON.stringify(p));
        assert.equal(p.companionHtml,L.replace(a,A));assert.equal(p.sourceCandidate,l);
        assert.equal(p.provenance.savedAtInherited,'2026-12-28T01:00:00.000Z');
        assert.equal(p.companionSha256,hash(p.companionHtml));assert.equal(p.mergeReady,false);
        assert.equal(splitEnvelope(p.companionHtml,l).metadata.unknown,'keep');
    });
    test('both source changes and rich changes reconstruct exact source metadata, not carrier stale source',()=>{
        const b='a=1;b=2',l='a=3;b=2',r='a=1;b=4',a=note('n','old'),A=note('n','new');
        const p=previewCompanion(html(b,b+a),html(l,l+a),html(r,r+A),options(b,l,r));
        assert.equal(p.status,'verified-companion-preview',JSON.stringify(p));
        assert.equal(p.sourceCandidate,'a=3;b=4');assert.equal(extractEditorInnerHtml(p.companionHtml),'a=3;b=4'+A);
        assert.equal(splitEnvelope(p.companionHtml,p.sourceCandidate).metadata.plainText,p.sourceCandidate);
    });
    test('shell differences cannot silently discard CSS, scripts or other metadata changes',()=>{
        const b='x',B=html(b,b);
        for(const R of [html(b,b,undefined,'<style>.editor{color:blue}</style>'),B.replace('preserved but never executed','changed script'),B.replace('"unknown":"keep"','"unknown":"different"')]){
            const p=previewCompanion(B,B,R,options(b,b,b));
            assert.equal(p.code,'outer-shell-change',JSON.stringify(p));assert.equal(p.companionHtml,undefined);
        }
    });
    test('missing, duplicate, nested or stale metadata and multiple editor boundaries refuse',()=>{
        const b='x',B=html(b,b);
        for(const R of [B.replace('"plainText":"x"','"plainText":"y"'),B.replace('"plainText":"x"','"plainText":"x","plainText":"x"'),
            B.replace('"unknown":"keep"','"unknown":{"k":1}'),B.replace('id="spectralweb-metadata"','id="other"'),
            B.replace('<div id="editor"','<div id="editor"></div><div id="editor"')]){
            assert.equal(previewCompanion(B,B,R,options(b,b,b)).code,'unverified-envelope');
        }
    });
    test('source containing script-closing text is encoded, unchanged literal source and original shell verified',()=>{
        const b='const x="</script>&";',f='const x="&lt;/script&gt;&amp;";',B=html(b,f);
        const p=previewCompanion(B,B,B,options(b,b,b));
        assert.equal(p.status,'verified-companion-preview',JSON.stringify(p));
        assert.equal(p.sourceCandidate,b);assert.equal(splitEnvelope(p.companionHtml,b).metadata.plainText,b);
        assert.ok(p.companionHtml.includes('\\u003c/script\\u003e\\u0026'));
    });
    test('actual shipped kdtree full companion can compose two literal source edits with independent note',async()=>{
        const root=path.resolve(__dirname,'../../../');
        const B=await fs.readFile(path.join(root,'kdtree.js.html'),'utf8'),b=await fs.readFile(path.join(root,'kdtree.js'),'utf8');
        const l=b.replace('this.left = null;','this.left = true;'),r=b.replace('result.nearestNode = root;','result.nearestNode = node;');
        const rewrite=(doc,src)=>doc.replace(/(<script id="spectralweb-metadata" type="application\/json">)([\s\S]*?)(<\/script>)/,
            (_,a,m,z)=>a+JSON.stringify({...JSON.parse(m),plainText:src},null,2).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]))+z);
        const L=rewrite(B.replace('.left = <span style="color:#614395">null</span>','.left = <span style="color:#614395">true</span>'),l);
        const R=rewrite(B.replace('result.nearestNode = root;','result.nearestNode = node;').replace(/(<button\b[^>]*class="note-button"[^>]*data-message=")[^"]+/,'$1'+Buffer.from('Updated note').toString('base64')),r);
        const p=previewCompanion(B,L,R,options(b,l,r));
        assert.equal(p.status,'verified-companion-preview',JSON.stringify({status:p.status,reason:p.reason,shells:p.shells}));
        assert.equal(p.sourceCandidate,l.replace('result.nearestNode = root;','result.nearestNode = node;'));
        assert.equal(p.proof.metadataExact,true);assert.equal(p.proof.commonShellVerified,true);
        assert.equal(splitEnvelope(p.companionHtml,p.sourceCandidate).shellHash,splitEnvelope(B,b).shellHash);
    });
    test('companion CLI returns inert JSON without writing any input file',async()=>{
        const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spectral-companion-'));
        try{
            const src=['a=1;b=2','a=3;b=2','a=1;b=4'],H=[],S=[];
            for(let i=0;i<3;i++){H.push(path.join(dir,i+'.html'));S.push(path.join(dir,i+'.js'));await fs.writeFile(H[i],html(src[i],src[i]));await fs.writeFile(S[i],src[i]);}
            const all=[...H,...S],before=await Promise.all(all.map(f=>fs.readFile(f)));
            const cmd=path.resolve(__dirname,'../spectral-merge-companion.cjs'),args=[cmd,...H,'--base-source',S[0],'--left-source',S[1],'--right-source',S[2]];
            const result=spawnSync(process.execPath,[...args,'--json'],{encoding:'utf8'});assert.equal(result.status,0,result.stderr+result.stdout);
            const p=JSON.parse(result.stdout);assert.equal(p.sourceCandidate,'a=3;b=4');assert.ok(p.companionHtml.includes('a=3;b=4'));
            const human=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(human.status,0);assert.ok(!human.stdout.includes('<script>'));
            assert.deepEqual(await Promise.all(all.map(f=>fs.readFile(f))),before);
        }finally{await fs.rm(dir,{recursive:true,force:true});}
    });
};
