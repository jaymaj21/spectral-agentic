'use strict';
// Compare the actual independent Tcl reader to the existing Node SIP/1
// parser, using hex frames for arbitrary invalid UTF-8 and no code eval.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const web=path.resolve(__dirname,'../SpectralHtmlEditor/Spectralweb_vscode');
const {readJson,parseRequest,isResponse,canonical,MAX_FRAME_BYTES}=require(path.join(web,'lib/sipProtocol'));
assert.deepEqual(fs.readFileSync(path.join(__dirname,'sip-v1.schema.json')),
    fs.readFileSync(path.join(__dirname,'../spectral-protocol/spectral-insert-v1.schema.json')));
assert.deepEqual(fs.readFileSync(path.join(__dirname,'sip-v1.schema.json')),
    fs.readFileSync(path.join(web,'lib/sip-v1.schema.json')));
const examples=JSON.parse(fs.readFileSync(path.join(__dirname,'../spectral-protocol/spectral-insert-v1.examples.json'),'utf8'));
const cases=[];
function add(mode,bytes,expected){
    bytes=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes,'utf8');
    let actual;
    try {
        const tree=mode==='request'?parseRequest(bytes):readJson(bytes);
        if(mode==='response'&&!isResponse(tree))actual='ERR BAD_RESPONSE';
        else actual='OK '+Buffer.from(canonical(tree),'utf8').toString('hex');
    } catch(e){assert.ok(e.code,e.stack);actual='ERR '+e.code;}
    if(expected!==undefined)assert.equal(actual.startsWith('OK ')?'OK':actual,expected,mode+' '+bytes.subarray(0,100).toString('hex'));
    cases.push({mode,bytes,actual});
}
function json(mode,o,expected){add(mode,JSON.stringify(o),expected);}
for(const example of examples){
    json('request',example.request,'OK');json('response',example.response,'OK');
}
for(const [raw,expected] of [
    ['null','OK'],['false','OK'],['true','OK'],['0','OK'],['-1','OK'],['9007199254740991','OK'],['-9007199254740991','OK'],
    ['[]','OK'],['{}','OK'],['{"__proto__":{"constructor":"[exec not-a-command]"}}','OK'],
    ['{"t":"\\ud83e\\udd89 \\u20ac \\u0061 \\/ \\\\ \\n \\t \\b \\f \\r \\""}','OK'],
    ['"🦉𐀀漢é😀"','OK'],['"\\ufeff"','OK'],['"\\u0001\\u001f"','OK'],
    ['{"🦉":1,"a":{},"10":2,"2":3,"":"x","é":4}','OK'],
    ['','ERR BAD_JSON'],[' ','ERR BAD_JSON'],['{}{}','ERR BAD_JSON'],['{"x":1,"x":2}','ERR BAD_JSON'],
    ['{"x":1,"\\u0078":2}','ERR BAD_JSON'],['{"🦉":1,"\\ud83e\\udd89":2}','ERR BAD_JSON'],
    ['{"x":{"a":true,"a":false}}','ERR BAD_JSON'],['{"x":"\\u0000"}','ERR BAD_JSON'],
    ['"\\ud800"','ERR BAD_JSON'],['"\\udc00"','ERR BAD_JSON'],['"\\ud800a"','ERR BAD_JSON'],['"\\ud800\\u0061"','ERR BAD_JSON'],
    ['"\\udbff\\udfff"','OK'],['"\\q"','ERR BAD_JSON'],['"\\u123"','ERR BAD_JSON'],
    ['"abc','ERR BAD_JSON'],['"x\nx"','ERR BAD_JSON'],['"x\x00x"','ERR BAD_JSON'],
    ['{"x":1,}','ERR BAD_JSON'],['[1,]','ERR BAD_JSON'],['{1:2}','ERR BAD_JSON'],
    ['-0','ERR BAD_JSON'],['01','ERR BAD_JSON'],['-01','ERR BAD_JSON'],['1.0','ERR BAD_JSON'],
    ['1e0','ERR BAD_JSON'],['+1','ERR BAD_JSON'],['9007199254740992','ERR BAD_JSON'],['-9007199254740992','ERR BAD_JSON'],
    ['['.repeat(32)+'0'+']'.repeat(32),'OK'],['['.repeat(33)+'0'+']'.repeat(33),'ERR LIMIT'],
    ['['+'0,'.repeat(49998)+'0]','OK'],['['+'0,'.repeat(49999)+'0]','ERR LIMIT'],
    ['"'+ 'a'.repeat(MAX_FRAME_BYTES-2)+'"','OK'],['"'+ 'a'.repeat(MAX_FRAME_BYTES-1)+'"','ERR LIMIT']
])add('read',raw,expected);
// Explicit invalid byte sequences: overlong, surrogate, truncate,
// stray continuations, U+110000, modified UTF-8 null, BOM at start.
for(const hex of ['c0af','c080','eda080','edbfbf','f4908080','f5808080','8080','e282','f09fa6','ff','fe','efbbbf7b7d','00','2278007922']){
    add('read',Buffer.from(hex,'hex'),'ERR BAD_JSON');
}
// All Unicode boundary scalars that are valid UTF-8; including code
// points normally rejected by XML but not JSON/SIP.
for(const cp of [1,31,32,127,128,2047,2048,0xd7ff,0xe000,0xfffe,0xffff,0x10000,0x10ffff])
    json('read',String.fromCodePoint(cp),'OK');
// Strict schema parity: every published frame, all nested missing/extra
// keys and selected type mutations. Avoid a separate copy of the schema.
function* entries(o,p=[]){
    if(o&&typeof o==='object'){
        if(!Array.isArray(o)) yield [p,o];
        for(const [k,v] of Object.entries(o))yield* entries(v,[...p,k]);
    }
}
function at(o,p){for(const k of p)o=o[k];return o;}
for(const e of examples)for(const mode of ['request','response']){
    const o=e[mode];
    for(const [p,v] of entries(o)){
        let n=structuredClone(o);at(n,p).__unexpected__=true;json(mode,n);
        for(const k of Object.keys(v)){
            n=structuredClone(o);delete at(n,p)[k];json(mode,n);
            for(const replacement of [null,true,{},[],'',-1,2147483648,'not_a_matching_value!']){
                n=structuredClone(o);at(n,p)[k]=replacement;json(mode,n);
            }
        }
    }
}
const hello={v:1,token:'A'.repeat(43),id:'a',op:'hello'};
for(const v of ['1',true,null,2])json('request',{...hello,v},'ERR BAD_VERSION');
json('request',{...hello,id:'id\n'},'ERR BAD_REQUEST');
json('request',{...hello,token:'A'.repeat(43)+'\n'},'ERR BAD_REQUEST');
json('request',{...hello,op:'eval',code:'[exec not-a-command]'},'ERR BAD_REQUEST');
// Escape-bearing values must be data, never evaluated.
const example=examples.find(e=>e.request.op==='insert'&&e.request.items.some(i=>i.payload.kind==='note')).request;
const note=structuredClone(example);note.items=note.items.filter(i=>i.payload.kind==='note').slice(0,1);
note.items[0].payload.text='Literal [error EXECUTED] $env(HOME); {x} \\ end 🦉';json('request',note,'OK');
note.items[0].target={kind:'index',index:'2.3 + 1c',space:'source',affinity:'after-rich'};json('request',note,'ERR BAD_REQUEST');
for(const index of ['2.3','2.end','1.0','end']){
    note.items[0].target.index=index;json('request',note,'OK');
}
note.items[0].payload.text='🦉'.repeat(65536);json('request',note,'OK');
note.items[0].payload.text+='🦉';json('request',note,'ERR BAD_REQUEST');
// Generate deterministic random valid scalar strings and malformed byte
// inputs; lexical outcomes and canonical form must match actual Node.
let rng=0x12345678;
function rand(n){rng=(Math.imul(rng,1664525)+1013904223)>>>0;return rng%n;}
const chars=['a','[','{',';','"','\\','\n','\t','é','中','🦉','𐀀','\u0001','\u007f','\ufeff'];
for(let i=0;i<256;i++){
    let s='';for(let j=rand(50);j>0;j--)s+=chars[rand(chars.length)];
    json('read',{s,values:[true,null,-i||0,{},[]]},'OK');
    const b=Buffer.alloc(1+rand(16));for(let j=0;j<b.length;j++)b[j]=rand(256);
    add('read',b);
}
const input=cases.map(c=>c.mode+' '+c.bytes.toString('hex')).join('\n')+'\n';
const p=spawnSync(process.env.TCLSH||'tclsh',[path.join(__dirname,'test_sip_protocol_driver.tcl')],{
    input,encoding:'utf8',timeout:90000,maxBuffer:16*1024*1024,windowsHide:true
});
assert.ifError(p.error);assert.equal(p.status,0,p.stderr);
const lines=p.stdout.trimEnd().split(/\r?\n/);assert.equal(lines.length,cases.length,p.stderr);
for(let i=0;i<cases.length;i++){
    assert.equal(lines[i],cases[i].actual,'case '+i+' '+cases[i].mode+' '+cases[i].bytes.subarray(0,160).toString('hex'));
}
console.log('Tcl SIP/1 conformance: '+cases.length+' exact Node/Tcl outcomes and canonical frames; '+cases.filter(c=>c.actual.startsWith('OK')).length+' accepted, '+cases.filter(c=>c.actual.startsWith('ERR')).length+' rejected.');
