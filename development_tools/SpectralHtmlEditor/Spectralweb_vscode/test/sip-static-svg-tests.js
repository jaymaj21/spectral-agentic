'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {prepareStaticSvg,parseStaticSvg,validatePreparedTree,LIMITS}=require('../lib/sipStaticSvg');
const {previewStaticRichBatch}=require('../lib/sipStaticSvgPreview');
const {createEditorBoundaryIndex}=require('../lib/semanticRichDiff');
const {extractEditorInnerHtml}=require('../lib/spectralwebCore');
const payload=(svg,alt='diagram',id='svg_test')=>({kind:'svg',svg,alt,id});
const prep=(svg,alt,id)=>prepareStaticSvg(payload(svg,alt,id),id||'svg_test');
const wrap=s=>'<svg viewBox="0 0 100 100">'+s+'</svg>';
const idx=index=>({kind:'index',space:'source',index,affinity:'after-rich'});
module.exports=function(test){
    test('static SVG canonical typed tree contains only allowlisted geometry and literal accessible label',()=>{
        const p=prep(wrap('<g transform="translate(2, 3)" fill="none"><rect x="1.0" y="2" width="20" height="10" stroke="#123"/><circle cx="50" cy="50" r="4" fill="red"/><text x="25" y="10" font-family="sans-serif">A &amp; B &#x1F989;<tspan font-weight="bold"> &lt;script&gt;</tspan></text></g>'),'A "diagram" & more');
        assert.equal(p.tree.tag,'svg');assert.equal(p.tree.attrs[0][1],'http://www.w3.org/2000/svg');
        assert.ok(p.markup.includes('id="svg_test" role="img" aria-label="A &quot;diagram&quot; &amp; more" contenteditable="false"'));
        assert.ok(p.markup.includes('transform="translate(2 3)"'));assert.ok(p.markup.includes('width="20" height="10"'));
        assert.ok(p.markup.includes('A &amp; B 🦉'));assert.ok(p.markup.includes('&lt;script&gt;'));
        assert.ok(!p.markup.includes('<script>'));assert.equal(createEditorBoundaryIndex(p.markup).raw,'');
    });
    test('prepared static SVG tree is independently revalidated before any browser DOM allocation',()=>{
        const p=prep(wrap('<g><circle r="3"/><text>safe</text></g>'),'label');
        assert.equal(validatePreparedTree(p.tree,p.id),p.markup);
        const cases=[
            t=>t.attrs.at(-1)[1]='true',
            t=>t.attrs.push(['onload','alert(1)']),
            t=>t.children[0].attrs.push(['href','https://example.invalid']),
            t=>t.children[0].children[0].attrs.push(['id','foreign']),
            t=>t.children[0].children[0].children.push('not allowed'),
            t=>t.children[0].children[0].attrs[0][1]='1e999',
            t=>t.children[0].children.push({tag:'script',attrs:[],children:['x']}),
            t=>t.children[0].children[1].children.push(''),
            t=>t.children[0].children[0].extra='untrusted'
        ];
        for(const mutate of cases){
            const tree=structuredClone(p.tree);mutate(tree);
            assert.throws(()=>validatePreparedTree(tree,p.id),e=>e.code==='UNSAFE_CONTENT');
        }
    });
    test('static SVG rejects executable elements, external references, CSS, namespaces, raw injected identities and entity tricks',()=>{
        const bad=[
            '<script>alert(1)</script>','<foreignObject><div>HTML</div></foreignObject>','<image href="https://example.invalid/a"/>',
            '<use href="#other"/>','<a href="javascript:alert(1)"/>','<animate attributeName="x"/>','<style>@import "x";</style>',
            '<rect width="10" onload="alert(1)"/>','<rect style="background:url(x)"/>','<path d="M0 0" stroke="url(#other)"/>',
            '<g xmlns="evil"/>','<g xml:base="file:///"/>','<path id="other" d="M0 0"/>','<g class="cursor"/>','<g data-spectral-video-src="x"/>',
            '<rect width="1" width="2"/>','<rect WIDTH="1"/>','<rect width=1/>','<rect fill="&#x75;rl(x)"/>',
            '<text>&xxe;</text>','<text>&#0;</text>','<text>&#xD800;</text>','<text>&#x110000;</text>',
            '<rect><circle/></rect>','<text><g/></text>','<g>visible</g>','<svg viewBox="0 0 1 1"/>','<!--comment-->',
            '<![CDATA[<script>]]>','<g></rect>','<g>','<g/></svg><svg viewBox="0 0 2 2">'
        ];
        for(const b of bad)assert.throws(()=>prep(wrap(b)),e=>e.code==='UNSAFE_CONTENT',b);
        for(const b of ['<!DOCTYPE svg [<!ENTITY x SYSTEM "file:///tmp/x">]>'+wrap(''), '<?xml version="1.0"?>'+wrap(''),'<svg xmlns="https://wrong" viewBox="0 0 1 1"/>','<svg/>'])
            assert.throws(()=>prep(b),e=>e.code==='UNSAFE_CONTENT',b);
        assert.throws(()=>prepareStaticSvg(payload(wrap(''),'a','different'),'wrong'));
        assert.throws(()=>prep(wrap(''),'bad\nalt'));
    });
    test('static SVG validates finite bounded geometry and path command arity, arc flags, transform and structural budgets',()=>{
        const d='M0 0 L10 20 H30 V40 C0 1 2 3 4 5 S0 1 2 3 Q1 2 3 4 T5 6 A7 8 0 1 0 9 10 z';
        assert.ok(prep(wrap('<path d="'+d+'"/>')).markup.includes('A 7 8 0 1 0 9 10 z'));
        for(const b of ['<path d="L 0 0"/>','<path d="M 0"/>','<path d="M 0 0 Z 2"/>','<path d="M0 0 A-1 2 0 1 0 3 4"/>',
            '<path d="M0 0 A1 2 0 2 0 3 4"/>','<path d="M0 0 L1e999 2"/>','<polygon points="0 0 1 1"/>',
            '<circle r="-1"/>','<circle r="1e9"/>','<g transform="matrix(1 2 3 4 5)"/>','<g transform="scale(999)"/>',
            '<g transform="skewX(90)"/>','<g opacity="1.1"/>','<text font-size="10000">x</text>','<rect stroke-dasharray="0 0"/>'])
            assert.throws(()=>prep(wrap(b)),e=>e.code==='UNSAFE_CONTENT',b);
        assert.throws(()=>prep(wrap('<g>'.repeat(LIMITS.depth)+'</g>'.repeat(LIMITS.depth))));
        assert.throws(()=>prep(wrap('<circle/>'.repeat(LIMITS.nodes))));
        assert.throws(()=>prep(wrap('<text>'+'x'.repeat(LIMITS.text+1)+'</text>')));
        assert.throws(()=>prep(wrap(' '.repeat(LIMITS.bytes))));
        assert.throws(()=>prep(wrap('<path d="M 0 0 '+('L 1 1 '.repeat(10001))+'"/>')));
    });
    test('offline static SVG and note preview verifies exact raw source, rich affinity, source coordinates and same-point order',()=>{
        const source='alpha & 🦉 beta\r\nsecond',html='alpha &amp; 🦉 beta<br>second';
        const items=[{target:idx('1.9'),payload:payload(wrap('<path d="M 0 0 L 100 20"/>'),'first','diagram1')},
            {target:idx('1.9'),payload:{kind:'note',text:'next',id:'note1'}},
            {target:idx('2.3'),payload:payload(wrap('<circle r="3"/>'),'second','diagram2')}];
        const result=previewStaticRichBatch(source,html,items);
        assert.equal(result.rawProjectionUnchanged,true);assert.equal(createEditorBoundaryIndex(result.editorHtml).raw,source.replace(/\r\n/g,'\n'));
        assert.ok(result.editorHtml.includes('🦉<svg'));assert.ok(result.editorHtml.indexOf('id="diagram1"')<result.editorHtml.indexOf('id="note1"'));
        assert.ok(result.editorHtml.includes('sec<svg'));const restored=result.plans.reduce((s,p)=>s.replace(p.markup,''),result.editorHtml);
        assert.equal(restored,html);
        assert.throws(()=>previewStaticRichBatch(source,html,[items[0],{...items[2],payload:payload(wrap('<script/>'),'bad','bad')}]),e=>e.code==='UNSAFE_CONTENT');
        assert.throws(()=>previewStaticRichBatch(source,html,[items[0],items[0]]),e=>e.code==='BAD_TARGET');
    });
    test('static SVG preview retains all original multimedia and exact source bytes in the shipped kdtree walkthrough',()=>{
        const srcFile=path.join(__dirname,'../../../kdtree.js');
        const src=fs.readFileSync(srcFile,'utf8'),carrier=fs.readFileSync(srcFile+'.html','utf8'),html=extractEditorInnerHtml(carrier);
        const result=previewStaticRichBatch(src,html,[{target:idx('4.5'),payload:payload(wrap('<rect x="1" y="1" width="15" height="15" fill="#abc"/>'),'example','ai_static_diagram')}]);
        assert.equal(result.editorHtml.replace(result.plans[0].markup,''),html);
        assert.equal(createEditorBoundaryIndex(result.editorHtml).raw,createEditorBoundaryIndex(html).raw);
        assert.equal((result.editorHtml.match(/<svg\b/gi)||[]).length,(html.match(/<svg\b/gi)||[]).length+1);
        assert.equal(fs.readFileSync(srcFile,'utf8'),src);assert.equal(fs.readFileSync(srcFile+'.html','utf8'),carrier);
    });
};
