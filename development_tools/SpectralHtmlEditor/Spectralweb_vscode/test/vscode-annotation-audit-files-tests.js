'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto');
const {readDeclaredReview,verifyDeclaredReview,writeNewAudit}=require('../lib/vscodeAnnotationAuditFiles');
const {parseAnnotationReview}=require('../lib/annotationReviewAudit');
const uri=p=>({scheme:'file',authority:'',fsPath:p});
const hash=x=>createHash('sha256').update(x).digest('hex');
const fixture=fn=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-audit-file-'));try{return fn(dir);}finally{fs.rmSync(dir,{recursive:true,force:true});}};
module.exports=test=>{
    test('new audit file exclusive descriptor proof preserves occupied file and avoids symlinks',()=>fixture(dir=>{
        const p=path.join(dir,'first.json'),text='{"literal":"θ🚀"}',r=writeNewAudit(uri(p),text);
        assert.equal(r.sha256,hash(text));assert.equal(r.bytes,Buffer.byteLength(text));assert.equal(fs.readFileSync(p,'utf8'),text);
        assert.throws(()=>writeNewAudit(uri(p),'different'),/already exists/);
        assert.equal(fs.readFileSync(p,'utf8'),text);
        assert.throws(()=>writeNewAudit(uri(path.join(dir,'new.js')),text),/NEW local .json/);
        if(process.platform!=='win32'){
            const alias=path.join(dir,'alias.json');fs.symlinkSync(p,alias);
            assert.throws(()=>writeNewAudit(uri(alias),'different'),/already exists/);
            assert.equal(fs.readFileSync(p,'utf8'),text);assert.throws(()=>readDeclaredReview(uri(alias)),/regular/);
            const real=path.join(dir,'real');fs.mkdirSync(real);const link=path.join(dir,'link');fs.symlinkSync(real,link);
            assert.throws(()=>writeNewAudit(uri(path.join(link,'bad.json')),text),/parent/);
            assert.deepEqual(fs.readdirSync(real),[]);
        }
    }));
    test('bounded declared review preserves UTF8 envelope, handles BOM, refuses mutation and invalid UTF8',()=>fixture(dir=>{
        const p=path.join(dir,'review.json');fs.writeFileSync(p,'\ufeff{"content":"θ"}');
        const old=readDeclaredReview(uri(p));assert.equal(old.text,'\ufeff{"content":"θ"}');
        assert.deepEqual(parseAnnotationReview(old.text),{content:'θ'});
        assert.equal(verifyDeclaredReview(old).sha256,old.sha256);
        fs.writeFileSync(p,'{"other":"changed"}');assert.throws(()=>verifyDeclaredReview(old),/changed/);
        fs.writeFileSync(p,Buffer.from([0xff,0xc0]));assert.throws(()=>readDeclaredReview(uri(p)));
    }));
    test('partial audit write never removes other files or claims a verified report',()=>fixture(dir=>{
        const sentinel=path.join(dir,'original.json');fs.writeFileSync(sentinel,'safe');
        const p=path.join(dir,'partial.json');
        const io={...fs,writeFileSync(fd){fs.writeFileSync(fd,'partial');throw Error('fixture disk failure');}};
        assert.throws(()=>writeNewAudit(uri(p),'{"expected":true}',io),/incomplete or changed file may remain/);
        assert.equal(fs.readFileSync(sentinel,'utf8'),'safe');assert.equal(fs.readFileSync(p,'utf8'),'partial');
        assert.throws(()=>writeNewAudit(uri(p),'new'),/already exists/);
    }));
};
