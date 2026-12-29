'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {previewSvgThumbnail}=require('../lib/mergeSvgThumbnail');
const {validatePreparedTree}=require('../lib/sipStaticSvg');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const item=raw=>({kind:'svg',id:'x',ordinal:1,rawHashScope:'subtree',rawHash:hash(raw),subtreeHash:hash(raw),editorRange:{start:0,end:raw.length,unit:'utf16-code-unit'}});
const thumb=raw=>previewSvgThumbnail(raw,item(raw),'preview-a');
const wrap=s=>'<svg id="x" viewBox="0 0 100 100">'+s+'</svg>';
module.exports=test=>{
    test('merge SVG preview translates only shipped layout/typography into safe typed static data',()=>{
        const raw='<svg id="x" data-spectral-inline-svg="1" viewBox="0 0 100 100" style="display:block;width:100%;max-width:100%;height:auto;vertical-align:top" role="img" aria-label="A &amp; B"><g id="group"><text x="3" y="9" style="font:720 21px Segoe UI,Arial,sans-serif;fill:#122f32;white-space:pre">A &amp; B</text><rect width="10"/></g></svg>';
        const p=thumb(raw);assert.equal(p.state,'static');assert.equal(p.approximate,true);assert.equal(p.sourceHash,hash(raw));
        const m=validatePreparedTree(p.tree,p.id);assert.match(m,/font-weight="bold" font-size="21" font-family="sans-serif" fill="#122f32"/);
        assert.match(m,/white-space="pre"/);assert.match(m,/A &amp; B/);assert.ok(!m.includes('style=')&&!m.includes('data-spectral')&&!m.includes('id="group"'));
        assert.equal(thumb(raw).sourceHash,hash(raw));
    });
    test('thumbnail refuses hostile/unknown SVG, arbitrary CSS and references even when metadata resembles native markup',()=>{
        for(const raw of [wrap('<script>alert(1)</script>'),wrap('<foreignObject><p>HTML</p></foreignObject>'),
            wrap('<a href="javascript:alert(1)"/>'),wrap('<use href="#x"/>'),wrap('<image href="https://example.invalid/x"/>'),
            wrap('<rect width="10" onload="alert(1)"/>'),wrap('<g clip-path="url(#clip)"/>'),
            wrap('<text style="font:700 12px Consolas,monospace;fill:#123456;white-space:pre;background:url(x)">a</text>'),
            wrap('<text fill="red" style="font:700 12px Consolas,monospace;fill:#123456;white-space:pre">a</text>'),
            wrap('<text white-space="pre" style="font:700 12px Consolas,monospace;fill:#123456;white-space:pre">a</text>'),
            wrap('<text style="font:700 12px Consolas,monospace;fill:url(x);white-space:pre">a</text>'),
            '<svg viewBox="0 0 10 10" style="background:url(x)"><rect/></svg>',wrap('<rect id="x" id="y"/>'),
            wrap('<g xmlns="evil"/>'),wrap('<text>&xxe;</text>'),wrap('<rect/>'.repeat(257))]){
            assert.equal(thumb(raw).state,'unavailable',raw.slice(0,180));
        }
        const raw=wrap('<rect width="10"/>'),bad=item(raw);bad.subtreeHash=hash('forged');
        assert.equal(previewSvgThumbnail(raw,bad,'preview-a').state,'unavailable');
    });
    test('actual shipped kdtree SVG static preview subset is identified exactly without altering original HTML/source',()=>{
        const root=path.resolve(__dirname,'../../../'),p=path.join(root,'kdtree.js'),s=fs.readFileSync(p,'utf8'),h=fs.readFileSync(p+'.html','utf8');
        const f=extractEditorInnerHtml(h),inv=inspectEditorHtml(h,{sourceText:s,sourceByteHash:hash(s)});
        const res=inv.inventory.filter(x=>x.kind==='svg').map(x=>previewSvgThumbnail(f,x,'thumb-'+x.ordinal));
        assert.equal(res.length,21);assert.equal(res.filter(x=>x.state==='static').length,11);
        for(const p of res.filter(x=>x.state==='static'))assert.ok(validatePreparedTree(p.tree,p.id));
        assert.equal(fs.readFileSync(p,'utf8'),s);assert.equal(fs.readFileSync(p+'.html','utf8'),h);
    });
};
