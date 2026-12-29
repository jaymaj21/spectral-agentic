'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto'),{deflateSync,inflateSync}=require('node:zlib');
const {canonicalPng,previewPngThumbnail}=require('../lib/reviewPngThumbnail');
const raster=require('../media/review-raster');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const hash=x=>createHash('sha256').update(x).digest('hex');
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
function crc(data){let n=~0;for(const b of data){n^=b;for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);}return (~n)>>>0;}
function chunk(type,body){
    const n=Buffer.alloc(body.length+12);n.writeUInt32BE(body.length);n.write(type,4);body.copy(n,8);n.writeUInt32BE(crc(n.subarray(4,n.length-4)),n.length-4);return n;
}
function png({pixel=123,width=1,height=1,depth=8,interlace=0,extra=[],raw=null,tail=[]}={}){
    const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=depth;header[9]=6;header[12]=interlace;
    return Buffer.concat([signature,chunk('IHDR',header),...extra,chunk('IDAT',deflateSync(raw??Buffer.from([0,pixel,2,3,255]))),chunk('IEND',Buffer.alloc(0)),...tail]);
}
const img=(b,attrs='')=>'<img id="raster" alt="literal preview" '+attrs+' src="data:image/png;base64,'+b.toString('base64')+'">';
const item=raw=>({kind:'img',rawHashScope:'subtree',rawHash:hash(raw),subtreeHash:hash(raw),editorRange:{start:0,end:raw.length,unit:'utf16-code-unit'}});
const thumb=raw=>previewPngThumbnail(raw,item(raw));
module.exports=function(test){
    test('embedded PNG preview re-encodes bounded pixel scanlines, drops all ancillary metadata and uses fresh literal img element',()=>{
        const raw=img(png({extra:[chunk('tEXt',Buffer.from('comment\0<script>unsafe</script>'))]})),p=thumb(raw);
        assert.equal(p.state,'raster');assert.equal(p.width,1);assert.equal(p.height,1);assert.equal(p.sourceHash,hash(raw));
        const canonical=Buffer.from(p.pngBase64,'base64');assert.equal(hash(canonical),p.previewHash);assert.ok(!canonical.includes(Buffer.from('tEXt')));
        assert.deepEqual(canonicalPng(canonical).png,canonical);
        assert.ok(raster.verify(p,p.sourceHash));
        const node=raster.createNode({createElement:tag=>({tag,attributes:{},setAttribute(k,v){this.attributes[k]=v;}})},p,p.sourceHash);
        assert.equal(node.tag,'img');assert.deepEqual(Object.keys(node.attributes).sort(),['alt','decoding','loading','src']);
        assert.ok(node.attributes.src.startsWith('data:image/png;base64,'));
    });
    test('PNG preview rejects active/external/unknown image markup, CRC errors, noncanonical encoding and compressed/dimension bombs',()=>{
        const good=png(),bad=Buffer.from(good);bad[29]^=1;
        for(const raw of [img(good,'onerror="alert(1)"'),img(good,'srcset="https://example.invalid/x 1x"'),
            img(good,'style="background:url(x)"'),'<img src="https://example.invalid/x.png">','<img src="data:image/svg+xml;base64,PHN2Zz4=">',
            img(bad),img(png({width:99999999})),img(png({height:2048,width:2048})),img(png({depth:16})),img(png({interlace:1})),
            img(png({extra:[chunk('acTL',Buffer.alloc(8))]})),img(png({extra:[chunk('tRNS',Buffer.alloc(6))]})),
            img(png({extra:[chunk('EVIL',Buffer.alloc(2))]})),img(png({raw:Buffer.alloc(65536)})),img(png({raw:Buffer.from([5,1,2,3,4])})),
            img(png({tail:[Buffer.from('<html>')]})),img(good).replace('base64,','base64, ')]){
            assert.equal(thumb(raw).state,'unavailable',raw.slice(0,180));
        }
        const raw=img(good),forged=item(raw);forged.rawHash=hash('different');
        assert.equal(previewPngThumbnail(raw,forged).state,'unavailable');
    });
    test('browser raster verification refuses forged MIME, size, dimensions, CRC and external data',()=>{
        const raw=img(png()),p=thumb(raw),bad=Buffer.from(p.pngBase64,'base64');bad[29]^=1;
        for(const q of [{...p,mime:'image/svg+xml'},{...p,pngBase64:'https://evil.invalid/image.png'},{...p,width:100},
            {...p,encodedBytes:1},{...p,pngBase64:bad.toString('base64')},{...p,sourceHash:hash('wrong')}]){
            assert.throws(()=>raster.verify(q,p.sourceHash));
        }
    });
    test('actual kdtree embedded PNG 1056 × 648 is previewed without changing original source or image bytes',()=>{
        const root=path.resolve(__dirname,'../../../'),p=path.join(root,'kdtree.js'),s=fs.readFileSync(p,'utf8'),h=fs.readFileSync(p+'.html','utf8');
        const f=extractEditorInnerHtml(h),i=inspectEditorHtml(h,{sourceText:s,sourceByteHash:hash(s)}).inventory.find(x=>x.kind==='img');
        const preview=previewPngThumbnail(f,i);assert.equal(preview.state,'raster');assert.deepEqual([preview.width,preview.height],[1056,648]);
        assert.equal(preview.sourceHash,i.rawHash);assert.ok(raster.verify(preview,i.rawHash));assert.equal(fs.readFileSync(p,'utf8'),s);
        assert.equal(fs.readFileSync(p+'.html','utf8'),h);
    });
};
module.exports.png=png;
module.exports.img=img;
