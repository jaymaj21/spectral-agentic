'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process'),{createHash}=require('node:crypto');
const {png}=require('./review-png-thumbnail-tests'),{prepareInlinePng}=require('../lib/sipInlinePng'),{prepareLocalPng}=require('../sip_prepare_png.cjs');
const sha=x=>createHash('sha256').update(x).digest('hex');
function fixture(fn){const d=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-png-prep-'));try{fn(d);}finally{fs.rmSync(d,{recursive:true,force:true});}}
const cli=path.join(__dirname,'../sip_prepare_png.cjs');
const run=args=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',maxBuffer:2*1024*1024});
module.exports=test=>{
    test('offline PNG asset CLI uses real local bytes and same host validation, emits canonical asset JSON only and leaves file unchanged',()=>fixture(d=>{
        const f=path.join(d,'image name.png'),original=png();fs.writeFileSync(f,original);
        const p=run([f]);assert.equal(p.status,0,p.stderr);assert.equal(p.stderr,'');
        const asset=JSON.parse(p.stdout);assert.deepEqual(Object.keys(asset),['kind','mime','base64','sha256']);assert.equal(asset.kind,'inline');
        assert.equal(asset.sha256,sha(Buffer.from(asset.base64,'base64')));assert.deepEqual(prepareLocalPng(f),asset);
        const checked=prepareInlinePng({kind:'media',presentation:'image',alt:'literal',asset},'image');assert.equal(checked.canonicalSha256,asset.sha256);
        assert.deepEqual(fs.readFileSync(f),original);assert.deepEqual(fs.readdirSync(d),['image name.png']);
        assert.ok(!p.stdout.includes(f));assert.equal(run(['--help']).status,0);
    }));
    test('offline PNG asset CLI rejects malformed, large, empty, missing, directory, symlink, UNC, and extra option without stdout or source mutation',()=>fixture(d=>{
        const bad=path.join(d,'bad.png'),big=path.join(d,'big.png'),empty=path.join(d,'empty.png'),good=path.join(d,'good.png'),original=png();
        fs.writeFileSync(bad,Buffer.from('<svg>bad</svg>'));fs.writeFileSync(big,Buffer.alloc(393217));fs.writeFileSync(empty,'');fs.writeFileSync(good,original);
        const cases=[[bad],[big],[empty],[path.join(d,'missing.png')],[d],['\\\\server\\asset.png'],[],[good,'--port','3'],['--json',good]];
        if(process.platform!=='win32'){const link=path.join(d,'link.png');fs.symlinkSync(good,link);cases.push([link]);}
        for(const args of cases){const r=run(args);assert.equal(r.status,2,JSON.stringify(r));assert.equal(r.stdout,'');assert.ok(r.stderr.includes('Spectral PNG preparation'));assert.ok(!r.stderr.includes(d));}
        assert.deepEqual(fs.readFileSync(good),original);
    }));
    test('offline preparation of actual shipped kdtree image is metadata-stripped canonical and independently previewable',()=>fixture(d=>{
        const root=path.resolve(__dirname,'../../../'),sourcePath=path.join(root,'kdtree.js'),companionPath=sourcePath+'.html';
        const s=fs.readFileSync(sourcePath),h=fs.readFileSync(companionPath),{extractEditorInnerHtml}=require('../lib/spectralwebCore'),{inspectEditorHtml}=require('../lib/semanticRichDiff');
        const fragment=extractEditorInnerHtml(h.toString('utf8')),inv=inspectEditorHtml(h.toString('utf8'),{sourceText:s.toString('utf8'),sourceByteHash:sha(s)}),item=inv.inventory.find(x=>x.kind==='img');
        const bytes=Buffer.from(fragment.slice(item.editorRange.start,item.editorRange.end).match(/data:image\/png;base64,([A-Za-z0-9+/=]+)/)[1],'base64');
        const f=path.join(d,'actual.png');fs.writeFileSync(f,bytes);
        const asset=prepareLocalPng(f),expected=prepareInlinePng({kind:'media',presentation:'image',alt:'',asset:{kind:'inline',mime:'image/png',base64:bytes.toString('base64'),sha256:sha(bytes)}},'offline-png');
        assert.equal(asset.sha256,expected.canonicalSha256);assert.notEqual(asset.sha256,sha(bytes));assert.equal(expected.descriptor.width,1056);
        assert.equal(expected.descriptor.height,648);assert.deepEqual(fs.readFileSync(f),bytes);assert.deepEqual(fs.readFileSync(sourcePath),s);assert.deepEqual(fs.readFileSync(companionPath),h);
    }));
};
