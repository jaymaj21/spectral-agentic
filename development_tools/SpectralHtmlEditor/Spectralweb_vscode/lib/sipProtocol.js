'use strict';
// The published schema is mirrored into the self-contained extension;
// test/sip-runtime-tests.js checks exact byte parity.
const schema=require('./sip-v1.schema.json');
const {TextDecoder}=require('node:util');
const MAX_FRAME_BYTES=1048576, MAX_DEPTH=32, MAX_NODES=50000;
class ProtocolError extends Error {
    constructor(code,message){super(message);this.code=code;}
}
const fail=(code,message)=>{throw new ProtocolError(code,message);};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
function scalarString(s){
    // JSON permits escaped lone surrogates; the protocol does not.
    for(let i=0;i<s.length;i++){
        const c=s.charCodeAt(i);
        if(c===0)return false;
        if(c>=0xd800&&c<=0xdbff){
            const d=s.charCodeAt(++i);
            if(!(d>=0xdc00&&d<=0xdfff))return false;
        }else if(c>=0xdc00&&c<=0xdfff)return false;
    }
    return true;
}
// A bounded recursive-descent reader. JSON.parse is used ONLY on a
// single lexically checked JSON string, never on an entire object where
// duplicate keys would be discarded. No evaluation or interpolation.
function readJson(bytes){
    if(!Buffer.isBuffer(bytes))fail('BAD_JSON','Expected a byte frame.');
    if(bytes.length>MAX_FRAME_BYTES)fail('LIMIT','Frame exceeds 1 MiB.');
    let s;
    try{s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}catch(_){fail('BAD_JSON','Invalid UTF-8.');}
    if(s.startsWith('\uFEFF'))fail('BAD_JSON','JSON BOM is not supported.');
    let i=0,count=0;
    const bad=()=>fail('BAD_JSON','Invalid or noncanonical JSON.');
    const ws=()=>{while(i<s.length&&' \t\r\n'.includes(s[i]))i++;};
    function string(){
        const start=i++;
        for(;i<s.length;i++){
            const c=s[i];
            if(c==='"'){
                const raw=s.slice(start,++i);let value;
                try{value=JSON.parse(raw);}catch(_){bad();}
                if(!scalarString(value))bad();
                return value;
            }
            if(c==='\\'){i++;continue;}
            if(s.charCodeAt(i)<32)bad();
        }
        bad();
    }
    function value(depth){
        if(depth>MAX_DEPTH||++count>MAX_NODES)fail('LIMIT','JSON complexity limit exceeded.');
        ws();const c=s[i];
        if(c==='"')return string();
        if(c==='{'){
            i++;ws();const o=Object.create(null);
            if(s[i]==='}'){i++;return o;}
            for(;;){
                ws();if(s[i]!=='"')bad();
                const k=string();if(own(o,k))fail('BAD_JSON','Duplicate object key.');
                ws();if(s[i++]!==':')bad();o[k]=value(depth+1);
                ws();const end=s[i++];if(end==='}')return o;if(end!==',')bad();
            }
        }
        if(c==='['){
            i++;ws();const a=[];if(s[i]===']'){i++;return a;}
            for(;;){
                a.push(value(depth+1));ws();const end=s[i++];
                if(end===']')return a;if(end!==',')bad();
            }
        }
        for(const [literal,v] of [['true',true],['false',false],['null',null]]){
            if(s.startsWith(literal,i)){i+=literal.length;return v;}
        }
        // All numeric fields in SIP/1 are integers. Refuse exponent,
        // decimal and negative-zero spellings; never round big integers.
        const m=/^-?(?:0|[1-9][0-9]*)/.exec(s.slice(i,i+32));
        if(!m||m[0]==='-0')bad();i+=m[0].length;
        const n=Number(m[0]);if(!Number.isSafeInteger(n))bad();return n;
    }
    const parsed=value(0);ws();if(i!==s.length)bad();return parsed;
}
// Minimal closed schema vocabulary actually used by the published schema.
// An unexpected keyword is a maintenance error, not silently ignored.
const supported=new Set(['$ref','oneOf','type','const','enum','additionalProperties','properties','required','minItems','maxItems','items','minLength','maxLength','pattern','minimum','maximum']);
function matches(v,s){
    for(const k of Object.keys(s))if(!supported.has(k))throw Error('Unsupported SIP schema keyword');
    if(s.$ref){
        const p=s.$ref.match(/^#\/\$defs\/([A-Za-z0-9]+)$/);
        if(!p||!own(schema.$defs,p[1]))throw Error('Invalid SIP schema reference');
        return matches(v,schema.$defs[p[1]]);
    }
    if(s.oneOf)return s.oneOf.filter(x=>matches(v,x)).length===1;
    if(own(s,'const')&&v!==s.const)return false;
    if(s.enum&&!s.enum.includes(v))return false;
    switch(s.type){
    case 'object':
        if(v===null||typeof v!=='object'||Array.isArray(v))return false;
        if(s.required.some(k=>!own(v,k)))return false;
        return Object.keys(v).every(k=>own(s.properties,k)&&matches(v[k],s.properties[k]));
    case 'array':
        return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>matches(x,s.items));
    case 'string': {
        if(typeof v!=='string'||!scalarString(v))return false;
        const n=Array.from(v).length;
        if(n<s.minLength||n>s.maxLength)return false;
        // JS $ also matches before a final newline; SIP's patterns
        // deliberately require full-string matching.
        if(s.pattern){const re=new RegExp(s.pattern.endsWith('$')?s.pattern.slice(0,-1)+'(?![\\s\\S])':s.pattern);if(!re.test(v))return false;}
        return true;
    }
    case 'integer':return Number.isSafeInteger(v)&&v>=s.minimum&&v<=s.maximum;
    case 'boolean':return typeof v==='boolean';
    case 'null':return v===null;
    case undefined:return true;
    default:throw Error('Unsupported SIP schema type');
    }
}
function parseRequest(bytes){
    const v=readJson(bytes);
    if(v===null||typeof v!=='object'||Array.isArray(v))fail('BAD_REQUEST','Expected request object.');
    if(own(v,'v')&&v.v!==1)fail('BAD_VERSION','Unsupported protocol version.');
    if(!matches(v,schema.$defs.request))fail('BAD_REQUEST','Request does not match SIP/1 schema.');
    return v;
}
function canonical(value){
    if(value===null||typeof value!=='object')return JSON.stringify(value);
    if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
    return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
}
function isResponse(v){return matches(v,schema.$defs.response);}
module.exports={MAX_FRAME_BYTES,ProtocolError,readJson,parseRequest,canonical,isResponse};
