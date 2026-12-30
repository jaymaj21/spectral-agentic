'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createHash}=require('node:crypto');
const {inspectEditorHtml}=require('../lib/semanticRichDiff');
const {reviewRich}=require('../lib/semanticRichReview');
const web=fs.readFileSync(path.join(__dirname,'../media/editor.js'),'utf8');
const standalone=fs.readFileSync(path.join(__dirname,'../../spectralMultiCursor.html'),'utf8');
const id=n=>'spectral-media-'+n.toString(16).padStart(2,'0').repeat(16);
const hash=s=>createHash('sha256').update(s).digest('hex');
function node(tag,id='',children=[]){
    const n={tag,id,children,parentElement:null,querySelectorAll(sel){
        const all=children.flatMap(x=>[x,...x.querySelectorAll('*')]);
        return sel==='[id]'?all.filter(x=>x.id):sel==='*'?all:all.filter(x=>['img','picture','svg','audio','video','.spectral-attachment'].includes(x.tag));
    },closest(sel){return sel.split(',').map(x=>x.trim()).includes(tag)?this:this.parentElement?.closest(sel)||null;}};
    for(const child of children)child.parentElement=n;
    return n;
}
function context(source,values=[1,2,3,4,5]){
    const editor=node('div'),c=vm.createContext({editor,crypto:{getRandomValues(b){if(!values.length)throw Error('no random');b.fill(values.shift());}},
        document:{getElementById:()=>editor},getInsertionRange(){return c.range;},insertNodeAtRange(n,r){assert.equal(r.collapsed,true);c.inserted=n;},
        scheduleSend(){c.sends=(c.sends||0)+1;},savedEditorRange:null});
    const start=source.indexOf('function spectralMediaNodes(');
    const end=source.indexOf(source===web?'function makeMessageButton(':'function createMessageButton(',start);
    assert.ok(start>=0&&end>start,'native media helper absent');
    vm.runInContext(source.slice(start,end),c);
    return c;
}
module.exports=function(test){
    test('new media roots gain unique IDs in both editors, protecting existing IDs and SVG descendants',()=>{
        for(const source of [web,standalone]){
            const c=context(source,[1,1,2,3]),svgChild=node('g',id(1)),svg=node('svg','',[svgChild]);
            c.media=svg;assert.equal(vm.runInContext('giveNewSpectralMediaId(media, editor)',c),id(2));
            assert.equal(svgChild.id,id(1));assert.equal(svg.id,id(2));
            c.editor.children.push(svg);
            c.media=node('audio','authored-audio');assert.equal(vm.runInContext('giveNewSpectralMediaId(media,editor)',c),'authored-audio');
            c.media=node('img');assert.equal(vm.runInContext('giveNewSpectralMediaId(media,editor)',c),id(3));
        }
    });
    test('new fragment identifies only anonymous outer records and keeps existing or referenced IDs',()=>{
        for(const source of [web,standalone]){
            const c=context(source),old=node('img'),copy=node('video',id(1)),nested=node('img'),picture=node('picture','',[nested]),svgRoot=node('svg','svg-id',[node('img')]);
            c.editor.children.push(old,copy,picture,svgRoot);
            c.previous=new Set([old]);
            vm.runInContext('identifyInsertedSpectralMedia(editor,editor,previous)',c);
            assert.equal(old.id,'');assert.equal(copy.id,id(1));assert.equal(picture.id,id(2));assert.equal(nested.id,'');
            assert.equal(svgRoot.id,'svg-id');assert.equal(svgRoot.children[0].id,'');
            c.fragment=node('div',[].join(''),[node('audio')]);vm.runInContext('identifyInsertedSpectralMedia(fragment,editor)',c);
            assert.equal(c.fragment.children[0].id,id(3));
        }
    });
    test('media entropy failure preserves usable payload and no ID is created',()=>{
        const c=context(web,[]);c.media=node('audio');c.media.src='data:audio/wav;base64,AA==';
        assert.equal(vm.runInContext('giveNewSpectralMediaId(media,editor)',c),null);
        assert.equal(c.media.src,'data:audio/wav;base64,AA==');assert.equal(c.media.id,'');
    });
    test('VS Code media insertion collapses a selected source range, not replacing source',()=>{
        const c=context(web);c.media=node('img');c.range={collapsed:false,collapse(end){assert.equal(end,false);this.collapsed=true;},deleteContents(){throw Error('source deletion');}};
        const start=web.indexOf('function insertNewSpectralMediaAtSelection('),end=web.indexOf('function insertNodeAtSelection(',start);
        assert.ok(start>=0&&end>start);vm.runInContext(web.slice(start,end),c);
        vm.runInContext('insertNewSpectralMediaAtSelection(media)',c);
        assert.equal(c.inserted,c.media);assert.equal(c.media.id,id(1));assert.equal(c.sends,1);
        // The async SVG/media paths now share a captured-target insertion
        // helper. Exercise the actual helper instead of requiring a
        // particular duplicated inline spelling in insertSvg.
        const d=context(web);d.media=node('svg');d.range={collapsed:false,collapse(end){assert.equal(end,false);this.collapsed=true;},deleteContents(){throw Error('source deletion');}};
        d.saveSnapshot=()=>{d.saved=true;};
        const h=web.indexOf('function insertCapturedMedia('),hEnd=web.indexOf('function handleEditorPaste(',h);
        assert.ok(h>=0&&hEnd>h);vm.runInContext(web.slice(h,hEnd),d);
        vm.runInContext('insertCapturedMedia(media,range)',d);
        assert.equal(d.inserted,d.media);assert.equal(d.media.id,id(1));assert.equal(d.sends,1);assert.equal(d.saved,true);
        // Standalone now routes SVG through the same deferred lease
        // semantics, explicitly collapsing a captured range before read.
        // Keep this source-safety assertion over the actual routed helper;
        // standalone-deferred-media-tests also executes its actual DOM
        // model for noncollapsed selection, late read, reparse and rollback.
        const svgStart=standalone.indexOf('function insertSvg() {'),svgEnd=standalone.indexOf('function getEditorCaretRangeForMove()',svgStart);
        const imported=standalone.slice(svgStart,svgEnd);
        assert.ok(svgStart>=0&&svgEnd>svgStart);
        assert.match(imported,/openStandaloneMediaPicker\('SVG import',range,/);
        assert.match(imported,/giveNewSpectralMediaId\(svg,context\.snapshot\.editor\);[\s\S]*insertStandaloneImportedMedia\(svg,target,context\)/);
        assert.match(standalone,/SpectralDeferredActions\.captureRange\(root,range,\{collapseEnd:true\}\)/);
        const safeStart=standalone.indexOf('function insertStandaloneImportedMedia('),safeEnd=standalone.indexOf('function insertDownloadLinkAtSavedRange()',safeStart);
        const safe=standalone.slice(safeStart,safeEnd);assert.ok(safeStart>=0&&safeEnd>safeStart);
        assert.match(safe,/!target\.collapsed/);
        assert.match(safe,/standaloneExactProjection\(candidate\)!==before/);
        assert.match(safe,/standaloneExactProjection\(reparsed\.content\)!==before/);
        assert.match(safe,/insertNodeAtEditorRange\(node,target\)/);
        assert.doesNotMatch(safe,/deleteContents\(/);
    });
    test('native generated media IDs permit explicit three-way payload resolution without code changes',()=>{
        for(const [tag,html] of [['img',p=>'<img id="'+id(1)+'" src="data:image/png;base64,'+p+'">'],['audio',p=>'<audio id="'+id(1)+'" src="data:audio/wav;base64,'+p+'"></audio>'],['svg',p=>'<svg id="'+id(1)+'"><text>'+p+'</text></svg>']]){
            const c=context(web),n=node(tag);c.media=n;assert.equal(vm.runInContext('giveNewSpectralMediaId(media,editor)',c),id(1));
            const src='x;',layer=p=>'<html><body><div id="editor" data-source-file="x.js">\n'+src+html(p)+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:src})+'</script></body></html>';
            const B=layer('AA=='),L=layer('AQ=='),R=layer('Ag=='),o={baseSource:src,leftSource:src,rightSource:src,baseSourceHash:hash(src),leftSourceHash:hash(src),rightSourceHash:hash(src)};
            const p=reviewRich(B,L,R,o);assert.equal(p.status,'needs-rich-choices',JSON.stringify(p));assert.equal(p.groups[0].recordId,n.id);
            const m=p.choicesTemplate;m.choices[0].choose='right';const q=reviewRich(B,L,R,o,m);
            assert.equal(q.status,'verified-rich-choice-preview');assert.equal(q.companionHtml,R);
            assert.equal(inspectEditorHtml(q.companionHtml,{sourceText:src,sourceByteHash:hash(src)}).projectionVerified,true);
        }
    });
};
