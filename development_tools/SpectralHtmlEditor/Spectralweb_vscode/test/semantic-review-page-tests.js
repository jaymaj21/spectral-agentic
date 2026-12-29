'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const {spawnSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {reviewCombined}=require('../lib/semanticCombinedReview');
const {previewExport}=require('../lib/semanticMergeExport');
const {renderReviewHtml}=require('../lib/semanticReviewPage');
const hash=x=>createHash('sha256').update(x).digest('hex');
const note=(id,t)=>'<button class="note-button" id="'+id+'" data-message="'+Buffer.from(t).toString('base64')+'">N</button>';
const html=(s,f)=>'<!doctype html><html><head></head><body><div id="editor" data-source-file="example.js">\n'+f+'\n</div><script id="spectralweb-metadata" type="application/json">'+JSON.stringify({format:'spectralweb-vscode-html',version:1,sourceFileName:'example.js',plainText:s})+'</script></body></html>';
const src=['x=1;y=2;','x=3;y=2;','x=4;y=5;'];
const attack='</script><img src="https://example.invalid/no" onerror="globalThis.PWNED=1"><script>globalThis.PWNED=1</script> & <svg>';
const H=src.map((s,i)=>html(s,s+note('review-note',['base','left',attack][i])));
const opts={baseSource:src[0],leftSource:src[1],rightSource:src[2],baseSourceHash:hash(src[0]),leftSourceHash:hash(src[1]),rightSourceHash:hash(src[2])};
const initial=()=>reviewCombined(...H,opts);
const pickSource=p=>({...p.choicesTemplate,source:{...p.choicesTemplate.source,choices:p.choicesTemplate.source.choices.map(x=>({...x,choose:'left'}))}});
const rich=()=>reviewCombined(...H,opts,pickSource(initial()));
const pickRich=p=>({...p.choicesTemplate,rich:{...p.choicesTemplate.rich,choices:p.choicesTemplate.rich.choices.map(x=>({...x,choose:'right'}))}});
const complete=()=>reviewCombined(...H,opts,pickRich(rich()));
function unpack(page){
    const m=page.match(/<script type="application\/json" id="review-data">([\s\S]*?)<\/script><script>([\s\S]*?)<\/script>/);
    assert.ok(m);return {data:JSON.parse(m[1]),raw:m[1],js:m[2]};
}
// Minimal DOM/event harness deliberately does not interpret data as HTML.
// The authored script is executed in an isolated VM, only controlled
// DOM methods available. Browser test is a separate optional check.
function runPage(page,{webview=false}={}){
    const {data,js}=unpack(page),downloads=[],blobs=new Map(),messages=[],globalEvents={};
    let id=0;
    class E{
        constructor(tag,text=''){this.tagName=tag;this.textContent=text;this.children=[];this.events={};this.hidden=false;this.disabled=false;}
        append(...nodes){this.children.push(...nodes);}
        replaceChildren(...nodes){this.children=[...nodes];}
        insertBefore(node,before){const i=this.children.indexOf(before);if(i<0)this.children.push(node);else this.children.splice(i,0,node);}
        setAttribute(k,v){this[k]=v;}
        addEventListener(k,f){this.events[k]=f;}
        remove(){}
        click(){if(this.disabled)return;if(this.tagName==='a')downloads.push({name:this.download,data:JSON.parse(blobs.get(this.href))});else this.events.click?.();}
        change(){if(!this.disabled)this.events.change?.();}
        set innerHTML(_){throw Error('active innerHTML forbidden');}
    }
    // Exact serializer model for the closed SVG typed DOM; no raw HTML
    // parsing or active attribute interpretation. Native check separate.
    const esc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
    class SVG extends E{
        constructor(tag){super(tag);this.attrs=[];this.namespaceURI='http://www.w3.org/2000/svg';}
        setAttribute(k,v){this.attrs.push([k,v]);}
        setAttributeNS(_ns,k,v){this.setAttribute(k,v);}
        appendChild(c){this.append(c);}
        get outerHTML(){return '<'+this.tagName+this.attrs.map(([k,v])=>' '+k+'="'+esc(v).replace(/"/g,'&quot;')+'"').join('')+'>'+
            this.children.map(c=>c instanceof SVG?c.outerHTML:esc(c.textContent)).join('')+'</'+this.tagName+'>';}
    }
    const root=new E('main'),body=new E('body'),d=new E('script',JSON.stringify(data));body.append(root);
    const document={body,getElementById:k=>k==='review-data'?d:root,createElement:k=>new E(k),createElementNS:(ns,k)=>{if(ns!=='http://www.w3.org/2000/svg')throw Error('Unexpected namespace');return new SVG(k);},createTextNode:t=>new E('#text',t)};
    const ctx=vm.createContext({document,atob:s=>Buffer.from(s,'base64').toString('binary'),btoa:s=>Buffer.from(s,'binary').toString('base64'),...(webview?{acquireVsCodeApi:()=>({postMessage:m=>messages.push(JSON.parse(JSON.stringify(m)))}),addEventListener:(type,fn)=>{globalEvents[type]=fn;}}:{}),Blob:class{constructor(parts){this.text=parts.join('');}},URL:{createObjectURL(b){const k='blob:'+(++id);blobs.set(k,b.text);return k;},revokeObjectURL(k){blobs.delete(k);}},setTimeout(f){f();}});
    vm.runInContext(js,ctx,{timeout:1000});
    const all=()=>{const out=[];function walk(n){out.push(n);for(const c of n.children)walk(c);}walk(body);return out;};
    const find=(tag,text)=>all().find(n=>n.tagName===tag&&n.textContent===text);
    return {all,find,downloads,ctx,messages,hostMessage:data=>globalEvents.message?.({data}),radio:(name,value)=>all().find(x=>x.tagName==='input'&&x.name===name&&x.value===value)};
}
function fixture(fn){
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spectral-review-page-'));
    try{
        const files={};for(const [i,s] of ['base','left','right'].entries()){
            files[s]={source:path.join(dir,s+'.js'),html:path.join(dir,s+'.html')};
            fs.writeFileSync(files[s].source,src[i]);fs.writeFileSync(files[s].html,H[i]);
        }
        fn(dir,files);
    }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
module.exports=function(test){
    test('offline page escapes hostile note strings and hashes exact authored CSP assets',()=>{
        const page=renderReviewHtml(rich()),{raw,js,data}=unpack(page);
        assert.equal((page.match(/<script\b/g)||[]).length,2);assert.ok(!raw.includes('<'));assert.ok(!raw.includes('&'));
        assert.equal(data.richGroups[0].alternatives.right.notePreview,attack);
        assert.ok(!page.includes('<img src="https://example.invalid/no"'));
        const csp=page.match(/Content-Security-Policy" content="([^"]+)"/)[1],css=page.match(/<style>([\s\S]*?)<\/style>/)[1];
        for(const s of [js,css])assert.ok(csp.includes('sha256-'+createHash('sha256').update(s).digest('base64')));
        assert.ok(csp.includes("default-src 'none'"));assert.ok(csp.includes("connect-src 'none'"));
    });
    test('source choices remain unselected until explicit action and generate valid round-two manifest',()=>{
        const u=runPage(renderReviewHtml(initial()));
        assert.ok(!u.all().filter(x=>x.type==='radio').some(x=>x.checked));
        u.radio('source-0','left').change();u.find('button','Download choices.json').click();
        const m=u.downloads[0].data,p=reviewCombined(...H,opts,m);assert.equal(p.status,'needs-rich-choices');assert.equal(m.rich,null);
        assert.equal(m.source.choices[0].choose,'left');
    });
    test('rich choice downloads manifest, hostile note is text and never executed',()=>{
        const u=runPage(renderReviewHtml(rich()));
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===attack));assert.equal(u.ctx.PWNED,undefined);
        u.radio('rich-0','right').change();u.find('button','Download choices.json').click();
        const p=reviewCombined(...H,opts,u.downloads[0].data);assert.equal(p.status,'verified-combined-preview',JSON.stringify(p));
        assert.equal(p.sourceCandidate,'x=3;y=5;');
    });
    test('offline merge review exposes exact styled choices and selected text without allocating original active markup',()=>{
        const {prepareStyledText}=require('../lib/sipStyledText');
        const t=['Base literal <b> & 🦉','Base literal <b> & 🦉','Changed literal <script> & 🦉'];
        const cards=t.map((text,i)=>prepareStyledText({kind:'styled-text',text,style:{bold:i===1}},'explanation').markup);
        const F=src.map((s,i)=>html(s,s+cards[i]));
        const first=reviewCombined(...F,opts),second=reviewCombined(...F,opts,pickSource(first));
        const page=renderReviewHtml(second),u=runPage(page);
        assert.ok(!unpack(page).raw.includes('<'));
        assert.ok(u.all().some(n=>n.tagName==='pre'&&n.textContent===t[2]));
        assert.ok(u.all().some(n=>n.tagName==='p'&&n.textContent==='Compared with ancestor: literal text unchanged · style changed: bold'));
        assert.equal(u.all().filter(n=>n.tagName==='svg'||n.tagName==='img').length,0);
        u.radio('rich-0','right').change();u.find('button','Download choices.json').click();
        const final=reviewCombined(...F,opts,u.downloads[0].data);
        assert.equal(final.status,'verified-combined-preview');assert.equal(final.companionHtml,html('x=3;y=5;','x=3;y=5;'+cards[2]));
        const v=runPage(renderReviewHtml(final));assert.ok(v.all().some(n=>n.tagName==='pre'&&n.textContent===t[2]));
        assert.equal(v.ctx.PWNED,undefined);
    });
    test('changed source choice invalidates existing rich choices and hides old verified output',()=>{
        const u=runPage(renderReviewHtml(complete()));
        u.radio('source-0','right').change();
        u.find('button','Download choices.json').click();
        assert.equal(u.downloads[0].data.rich,null);
        const p=reviewCombined(...H,opts,u.downloads[0].data);assert.equal(p.status,'needs-rich-choices');
        const sections=u.all().filter(x=>x.tagName==='section');
        assert.ok(sections.find(x=>x.children[0].textContent==='Verified exact output').hidden);
        assert.ok(sections.find(x=>x.children[0].textContent==='Rich annotation conflicts').hidden);
        assert.ok(sections.find(x=>x.children[0].textContent==='Explanation context after source choices').hidden);
        assert.ok(sections.find(x=>x.children[0].textContent==='Annotations in the verified output').hidden);
    });
    test('offline context includes original source evidence, and hostile source remains inert text',()=>{
        const rawSource='let example = '+JSON.stringify(attack)+';';
        const escaped=rawSource.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]));
        const companion=html(rawSource,escaped+note('hostile-source','explanation'))
            .replace(/(<script id="spectralweb-metadata" type="application\/json">)([\s\S]*)(<\/script>)/,(_,a,m,z)=>a+m.replace(/</g,'\\u003c')+z);
        const p=reviewCombined(companion,companion,companion,{baseSource:rawSource,leftSource:rawSource,rightSource:rawSource,
            baseSourceHash:hash(rawSource),leftSourceHash:hash(rawSource),rightSourceHash:hash(rawSource)});
        assert.equal(p.status,'verified-combined-preview',JSON.stringify(p));
        const page=renderReviewHtml(p),{data,raw}=unpack(page);
        assert.ok(!raw.includes('<'));assert.equal(data.annotationContext.branches.base.records[0].before.preview,rawSource);
        const u=runPage(page);assert.equal(u.ctx.PWNED,undefined);
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===rawSource));
        assert.ok(u.find('h2','Explanation context after source choices'));
    });
    test('selected output annotation filter and explicit rich route are inert; changed rich choice hides trace',()=>{
        const p=complete(),page=renderReviewHtml(p),{data}=unpack(page),u=runPage(page);
        const chosen=data.outputAnnotationProvenance.records.find(r=>r.id==='review-note');
        assert.equal(chosen.origin.rule,'explicit-rich-choice');assert.equal(chosen.origin.side,'right');
        assert.equal(chosen.notePreview,attack);assert.equal(u.ctx.PWNED,undefined);
        const panel=u.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Annotations in the verified output');
        const filter=u.all().find(x=>x.tagName==='select'&&x['aria-label']==='Filter output annotations');
        const rows=panel.children.filter(x=>x.className==='decision');
        assert.ok(rows.length);filter.value='all';filter.change();assert.ok(rows.every(x=>!x.hidden));
        assert.ok(u.all().some(x=>x.tagName==='pre'&&x.textContent===attack));
        u.radio('rich-0','base').change();assert.equal(panel.hidden,true);
        assert.equal(u.all().find(x=>x.tagName==='section'&&x.children[0].textContent==='Explanation context after source choices').hidden,false);
    });
    test('approval is disabled until explicit review checkbox; any changed choice invalidates approval',()=>fixture((dir,files)=>{
        const p=previewExport(files,pickRich(rich()),path.join(dir,'new'),'example.js'),u=runPage(renderReviewHtml(p));
        assert.equal(p.status,'approval-required');
        const a=u.find('button','Download approval.json'),check=u.all().find(n=>n.type==='checkbox');
        assert.equal(a.disabled,true);a.click();assert.equal(u.downloads.length,0);
        check.checked=true;check.change();assert.equal(a.disabled,false);a.click();
        assert.deepEqual(u.downloads[0].data,{...p.approvalTemplate,approved:true});
        u.radio('rich-0','base').change();assert.equal(a.disabled,true);assert.equal(check.checked,false);
        a.click();assert.equal(u.downloads.length,1);
        assert.equal(fs.existsSync(path.join(dir,'new')),false);
    }));
    test('CLI review page is self-contained, read-only and includes verified exact output',()=>fixture((dir,files)=>{
        const args=[path.resolve(__dirname,'../spectral-merge-review-page.cjs'),...['base','left','right'].map(s=>files[s].html),
            ...['base','left','right'].flatMap(s=>['--'+s+'-source',files[s].source])];
        const before=Object.values(files).flatMap(x=>[x.html,x.source]).map(p=>fs.readFileSync(p));
        const p=spawnSync(process.execPath,args,{encoding:'utf8'});assert.equal(p.status,0,p.stderr);
        assert.equal(unpack(p.stdout).data.status,'needs-source-choices');
        const choices=path.join(dir,'choices.json');fs.writeFileSync(choices,JSON.stringify(pickRich(rich())));
        const q=spawnSync(process.execPath,[...args,'--choices',choices,'--output-dir',path.join(dir,'new'),'--source-name','example.js'],{encoding:'utf8'});
        assert.equal(q.status,0,q.stderr);const d=unpack(q.stdout).data;assert.equal(d.status,'verified-combined-preview');
        assert.equal(d.complete.companion,complete().companionHtml);assert.equal(d.approvalTemplate.approved,false);
        assert.equal(fs.existsSync(path.join(dir,'new')),false);
        assert.deepEqual(Object.values(files).flatMap(x=>[x.html,x.source]).map(p=>fs.readFileSync(p)),before);
    }));
};

module.exports.runPage=runPage;
module.exports.unpack=unpack;
