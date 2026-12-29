'use strict';
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{deflateSync,inflateSync}=require('node:zlib');
const {prepareInlinePng}=require('../lib/sipInlinePng'),wire=require('../media/sipInlinePng');
const {canonicalPng,previewPngThumbnail}=require('../lib/reviewPngThumbnail');
const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview');
const {createEditorBoundaryIndex,inspectEditorHtml}=require('../lib/semanticRichDiff');
const {png}=require('./review-png-thumbnail-tests');
const digest=b=>createHash('sha256').update(b).digest('hex');
const crc=data=>{let n=~0;for(const b of data){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (~n)>>>0;};
function chunk(type,body){const out=Buffer.alloc(body.length+12);out.writeUInt32BE(body.length);out.write(type,4);body.copy(out,8);out.writeUInt32BE(crc(out.subarray(4,out.length-4)),out.length-4);return out;}
const payload=(bytes=png(),id='image',alt='Literal & "owl" 🦉')=>({kind:'media',presentation:'image',asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:digest(bytes)},alt,id});
const source='const owl = "🦉";\r\nsecond;',fragment='const owl = "🦉";<br>second;';
const target={kind:'index',space:'source',index:'1.14',affinity:'after-rich'};
module.exports=test=>{
    test('inline PNG host checks exact original digest and canonicalizes static scanlines without ancillary or active bytes',()=>{
        const raw=Buffer.from([0,1,2,3,255,80,90,100,120]),bytes=png({width:2,height:1,raw,extra:[chunk('tEXt',Buffer.from('comment\0<script>unsafe</script>'))]});
        const p=prepareInlinePng(payload(bytes),'image');assert.equal(p.originalSha256,digest(bytes));assert.notEqual(p.originalSha256,p.canonicalSha256);
        assert.deepEqual(Object.keys(p.descriptor).sort(),['alt','base64','height','id','kind','width']);
        const canonical=Buffer.from(p.descriptor.base64,'base64');assert.equal(digest(canonical),p.canonicalSha256);
        assert.equal(canonical.includes(Buffer.from('tEXt')),false);assert.deepEqual(canonicalPng(canonical).png,canonical);
        const idatLength=canonical.readUInt32BE(33);assert.deepEqual(inflateSync(canonical.subarray(41,41+idatLength)),raw);
        const node=wire.createNode({createElement:tag=>({tag,attrs:[],setAttribute(k,v){this.attrs.push([k,v]);}})},p.descriptor);
        assert.equal(node.tag,'img');assert.deepEqual(node.attrs.map(a=>a[0]),['id','src','alt','width','height','contenteditable']);
        assert.equal(node.attrs.find(a=>a[0]==='alt')[1],'Literal & "owl" 🦉');assert.match(p.markup,/alt="Literal &amp; &quot;owl&quot; 🦉"/);
    });
    test('PNG rejects malformed/hash/MIME/staged/filename/path, noncanonical base64, bad CRC, APNG, bombs and nonportable alt',()=>{
        const valid=png(),bad=Buffer.from(valid);bad[29]^=1;
        for(const bytes of [Buffer.from('<svg onload="bad()"/>'),bad,png({width:99999999}),png({width:2048,height:2048}),png({depth:16}),png({interlace:1}),
            png({extra:[chunk('acTL',Buffer.alloc(8))]}),png({extra:[chunk('tRNS',Buffer.alloc(6))]}),png({extra:[chunk('EVIL',Buffer.alloc(2))]}),
            png({raw:Buffer.alloc(65536)}),png({raw:Buffer.from([5,1,2,3,4])}),png({tail:[Buffer.from('<html>')]})])
            assert.throws(()=>prepareInlinePng(payload(bytes),'image'),e=>e.code==='UNSAFE_CONTENT');
        const p=payload(),a=p.asset;
        for(const invalid of [{...p,filename:'x.png'},{...p,presentation:'audio'},{...p,asset:{kind:'staged',handle:'x'}},{...p,asset:{...a,mime:'image/svg+xml'}},
            {...p,asset:{...a,sha256:'0'.repeat(64)}},{...p,asset:{...a,base64:a.base64+'\n'}},{...p,asset:{...a,base64:a.base64.replace('==','A=')}},
            {...p,asset:{...a,base64:'A'.repeat(524292)}},{...p,asset:{...a,path:'/tmp/x'}},{...p,url:'https://example.invalid'},
            {...p,alt:'<img onerror="bad()">'},{...p,alt:'bad\nlabel'},{...p,alt:'bad\u00a0label'}])
            assert.throws(()=>prepareInlinePng(invalid,'image'));
        assert.throws(()=>prepareInlinePng(p,'different'));assert.throws(()=>prepareInlinePng(payload(valid,'bad id'),'bad id'));
    });
    test('closed webview PNG descriptor independently requires canonical three chunks, exact dimensions and CRC; refuses arbitrary attrs',()=>{
        const p=prepareInlinePng(payload(),'image').descriptor,b=Buffer.from(p.base64,'base64');
        b[29]^=1;
        for(const q of [{...p,width:2},{...p,base64:b.toString('base64')},{...p,base64:png({extra:[chunk('tEXt',Buffer.from('comment\0text'))]}).toString('base64')},
            {...p,base64:'https://example.invalid/x'},{...p,base64:p.base64+'\n'},{...p,alt:'<literal>'},{...p,src:'data:image/svg+xml,foo'},{...p,onerror:'bad'}])
            assert.throws(()=>wire.createNode({createElement(){throw Error('must not reach DOM');}},q),/Invalid closed/);
    });
    test('typed mixed PNG, note, diagram preview proves exact raw compiler projection, counts image as source-neutral and reviews raster',()=>{
        const items=[{target,payload:payload()},{target,payload:{kind:'note',id:'note',text:'literal'}}];
        const candidate=previewStaticRichBatch(source,fragment,items),p=candidate.plans[0];assert.equal(p.kind,'media');assert.equal(p.descriptor.kind,'png');
        assert.ok(candidate.rawProjectionUnchanged);assert.equal(createEditorBoundaryIndex(candidate.editorHtml).raw,createEditorBoundaryIndex(fragment).raw);
        const inv=inspectEditorHtml('<div id="editor">'+candidate.editorHtml+'</div>',{sourceText:source,sourceByteHash:digest(source)});
        const media=inv.inventory.find(x=>x.id==='image');assert.equal(media.kind,'img');assert.equal(media.category,'annotation');assert.ok(inv.projectionVerified);
        assert.equal(media.anchor.sourceStartRange[0],15);assert.equal(previewPngThumbnail(candidate.editorHtml,media).state,'raster');
    });
    test('aggregate PNG pixel budget refuses compression-heavy batches before mutation, even under frame/markup limits',()=>{
        const width=1024,height=1024,bytes=png({width,height,raw:Buffer.alloc((width*4+1)*height)});
        assert.ok(bytes.length<20000);const items=[0,1,2].map(i=>({target,payload:payload(bytes,'image'+i)}));
        assert.equal(previewStaticRichBatch(source,fragment,items.slice(0,2)).plans.length,2);
        assert.throws(()=>previewStaticRichBatch(source,fragment,items),e=>e.code==='LIMIT');
        assert.equal(createEditorBoundaryIndex(fragment).raw,source.replace(/\r\n/g,'\n'));
    });
};
