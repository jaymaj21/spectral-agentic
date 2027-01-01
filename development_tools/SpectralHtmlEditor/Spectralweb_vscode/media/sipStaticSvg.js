'use strict';
const SIPStaticSvg = (() => {
// A deliberately restricted, dependency-free SVG data parser.
// Never attaches or parses arbitrary markup through an HTML renderer.
// The result is a small typed tree of allowlisted SVG elements,
// attributes and literal text, not an executable source string.
const NS='http://www.w3.org/2000/svg';
function utf8Bytes(s){let n=0;for(const c of s){const cp=c.codePointAt(0);n+=cp<128?1:cp<2048?2:cp<65536?3:4;}return n;}
const LIMITS=Object.freeze({bytes:262144,nodes:2048,depth:24,attributes:32,geometryNumbers:20000,text:32768});
const TAGS=new Set('svg g rect circle ellipse line polyline polygon path text tspan title desc'.split(' '));
const CONTAINERS=new Set(['svg','g']);
const TEXT=new Set(['text','tspan','title','desc']);
const COMMON=new Set('fill stroke stroke-width stroke-linecap stroke-linejoin stroke-miterlimit stroke-dasharray stroke-dashoffset fill-rule opacity fill-opacity stroke-opacity transform'.split(' '));
const TEXT_ATTRS=new Set('x y dx dy font-size font-family font-weight font-style text-anchor dominant-baseline white-space text-decoration'.split(' '));
const SPEC={
    svg:new Set(['xmlns','viewBox','width','height','preserveAspectRatio']),
    g:new Set(),rect:new Set(['x','y','width','height','rx','ry']),
    circle:new Set(['cx','cy','r']),ellipse:new Set(['cx','cy','rx','ry']),
    line:new Set(['x1','y1','x2','y2']),polyline:new Set(['points']),polygon:new Set(['points']),
    path:new Set(['d']),text:TEXT_ATTRS,tspan:TEXT_ATTRS,title:new Set(),desc:new Set()
};
const NONNEG=new Set(['width','height','r','rx','ry','stroke-width','stroke-miterlimit','font-size']);
const COLORS=new Set('none transparent currentColor black white gray grey silver red green blue yellow orange purple navy teal maroon lime aqua fuchsia olive brown pink cyan magenta'.split(' '));
const NUM='[+-]?(?:[0-9]+(?:\\.[0-9]*)?|\\.[0-9]+)(?:[eE][+-]?[0-9]+)?';
const EXACT_NUMBER=new RegExp('^'+NUM+'$');
const PATH_ARITY={M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0};
const fail=message=>{throw Object.assign(new Error(message),{code:'UNSAFE_CONTENT'});};
function scalarText(s){
    if(typeof s!=='string')fail('SVG literal must be a string.');
    for(const ch of s){const cp=ch.codePointAt(0);
        if(cp===0||cp<32&&!['\t','\n','\r'].includes(ch)||cp>=0x7f&&cp<=0x9f||
            cp>=0xd800&&cp<=0xdfff||cp===0xfffe||cp===0xffff)fail('Unsupported SVG character.');
    }
    return s;
}
function decode(s){
    let out='',at=0;
    while(at<s.length){
        const next=s.indexOf('&',at);
        if(next<0){out+=s.slice(at);break;}
        out+=s.slice(at,next);
        const m=/^&(?:amp|lt|gt|quot|apos|#[0-9]{1,7}|#x[0-9a-fA-F]{1,6});/.exec(s.slice(next));
        if(!m)fail('Unknown or unterminated SVG entity.');
        const name=m[0].slice(1,-1);
        if(name[0]==='#'){
            const cp=name[1]==='x'?parseInt(name.slice(2),16):Number(name.slice(1));
            if(!Number.isInteger(cp)||cp<1||cp>0x10ffff)fail('Invalid SVG scalar reference.');
            out+=String.fromCodePoint(cp);
        }else out+=({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"})[name];
        at=next+m[0].length;
    }
    return scalarText(out);
}
function number(s,low=-1000000,high=1000000){
    if(!EXACT_NUMBER.test(s)||s.length>32)fail('Invalid SVG number.');
    const n=Number(s);
    if(!Number.isFinite(n)||n<low||n>high)fail('SVG number outside static diagram limits.');
    return n;
}
// Strict number sequences with whitespace/comma separators. Compact SVG
// sign separation (e.g. 10-5) is intentionally not accepted here; the
// author can send an equivalent explicit-space sequence.
function numberList(s,budget,low=-1000000,high=1000000){
    if(!s.trim()||/^\s*,|,\s*$|,\s*,/.test(s))fail('Invalid SVG number sequence.');
    const list=s.trim().split(/(?:\s*,\s*|\s+)/);
    budget.numbers+=list.length;
    if(budget.numbers>LIMITS.geometryNumbers)fail('SVG geometry budget exceeded.');
    return list.map(x=>number(x,low,high));
}
function pathData(s,budget){
    if(!s.length||s.length>65536||/^\s*,|,\s*$|,\s*,|[MmLlHhVvCcSsQqTtAaZz]\s*,|,\s*[MmLlHhVvCcSsQqTtAaZz]/.test(s))fail('Invalid SVG path.');
    const re=new RegExp('(?:[MmLlHhVvCcSsQqTtAaZz]|'+NUM+')','y'),tokens=[];
    let i=0;
    while(i<s.length){
        const sep=/^[ \t\n\r,]+/.exec(s.slice(i));
        if(sep)i+=sep[0].length;
        if(i===s.length)break;
        re.lastIndex=i;const m=re.exec(s);
        if(!m)fail('Unknown SVG path token.');
        tokens.push(m[0]);i=re.lastIndex;
        if(tokens.length>LIMITS.geometryNumbers*2)fail('SVG path budget exceeded.');
    }
    if(!/^M$/i.test(tokens[0]||''))fail('SVG path must begin with moveto.');
    let t=0;
    while(t<tokens.length){
        const command=tokens[t++],arity=PATH_ARITY[command.toUpperCase()];
        if(arity===undefined)fail('SVG path requires a command.');
        const params=[];
        while(t<tokens.length&&!/^[A-Za-z]$/.test(tokens[t]))params.push(tokens[t++]);
        if(arity===0?params.length!==0:!params.length||params.length%arity!==0)fail('SVG path command arity mismatch.');
        budget.numbers+=params.length;
        if(budget.numbers>LIMITS.geometryNumbers)fail('SVG geometry budget exceeded.');
        params.forEach((x,k)=>{
            const v=number(x);
            if(command.toUpperCase()==='A'){
                if(k%7<2&&v<0)fail('Negative SVG arc radius.');
                if([3,4].includes(k%7)&&x!=='0'&&x!=='1')fail('Invalid SVG arc flag.');
            }
        });
    }
    return tokens.join(' ');
}
function transform(s,budget){
    const out=[];let rest=s.trim();
    while(rest){
        if(out.length>=8)fail('Too many SVG transforms.');
        const m=/^(translate|scale|rotate|matrix|skewX|skewY)\s*\(([^()]*)\)/.exec(rest);
        if(!m)fail('Unsupported SVG transform.');
        const args=numberList(m[2],budget,-10000,10000),n=args.length;
        if(!({translate:[1,2],scale:[1,2],rotate:[1,3],matrix:[6],skewX:[1],skewY:[1]})[m[1]].includes(n))fail('Invalid SVG transform arity.');
        // Avoid pathological skew asymptotes and huge multiplicative scales.
        if(m[1]==='scale'&&args.some(x=>Math.abs(x)>100)||m[1]==='matrix'&&args.slice(0,4).some(x=>Math.abs(x)>100)||
            ['skewX','skewY'].includes(m[1])&&Math.abs(args[0])>80)fail('SVG transform exceeds static diagram limits.');
        out.push(m[1]+'('+args.join(' ')+')');
        rest=rest.slice(m[0].length).trim();
        if(rest.startsWith(',')){rest=rest.slice(1).trim();if(!rest)fail('Trailing SVG transform separator.');}
    }
    if(!out.length)fail('Empty SVG transform.');
    return out.join(' ');
}
function attribute(tag,name,value,budget){
    if(!SPEC[tag].has(name)&&(!COMMON.has(name)||tag==='title'||tag==='desc'))fail('Unsupported SVG attribute: '+name);
    if(value.length>65536)fail('SVG attribute too large.');
    if(name==='xmlns'){if(value!==NS)fail('Invalid SVG namespace.');return value;}
    if(name==='d')return pathData(value,budget);
    if(name==='transform')return transform(value,budget);
    if(name==='viewBox'){
        const a=numberList(value,budget);
        if(a.length!==4||a[2]<0.001||a[3]<0.001)fail('Invalid SVG viewBox.');
        return a.join(' ');
    }
    if(name==='points'){
        const a=numberList(value,budget);
        if(a.length%2||a.length<(tag==='polygon'?6:4))fail('Invalid SVG points.');
        return a.join(' ');
    }
    if(name==='stroke-dasharray'){
        if(value==='none')return value;
        const a=numberList(value,budget,0,10000);
        if(a.length>64||!a.some(x=>x>0))fail('Invalid SVG dash array.');
        return a.join(' ');
    }
    if(name==='fill'||name==='stroke'){
        if(!COLORS.has(value)&&!/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value))fail('Only literal SVG colors supported.');
        return value;
    }
    if(['opacity','fill-opacity','stroke-opacity'].includes(name))return String(number(value,0,1));
    const choices={'stroke-linecap':['butt','round','square'],'stroke-linejoin':['miter','round','bevel'],
        'fill-rule':['nonzero','evenodd'],'font-family':['sans-serif','serif','monospace'],
        'font-weight':['normal','bold','400','700'],'font-style':['normal','italic'],
        'white-space':['pre'],'text-decoration':['none','underline'],'text-anchor':['start','middle','end'],'dominant-baseline':['auto','middle','central','hanging','alphabetic'],
        preserveAspectRatio:['none','xMinYMin','xMidYMid','xMaxYMax','xMinYMin meet','xMidYMid meet','xMaxYMax meet','xMidYMid slice']};
    if(Object.hasOwn(choices,name)){if(!choices[name].includes(value))fail('Unsupported SVG presentation value.');return value;}
    // All remaining allowlisted attributes are literal scalar geometry.
    if(++budget.numbers>LIMITS.geometryNumbers)fail('SVG geometry budget exceeded.');
    const high=tag==='svg'&&['width','height'].includes(name)?4096:name==='font-size'?256:name==='stroke-width'?256:1000000;
    return String(number(value,NONNEG.has(name)?0:-1000000,high));
}
function parseStaticSvg(markup){return parseStaticSvgWithin(markup,LIMITS.bytes);}
function parseStaticSvgWithin(markup,byteLimit){
    if(typeof markup!=='string'||!markup.length||markup.length>byteLimit||utf8Bytes(markup)>byteLimit)fail('SVG exceeds byte limit.');
    scalarText(markup);markup=markup.replace(/\r\n|\r/g,'\n');
    const budget={nodes:0,numbers:0,text:0};let root=null,stack=[],i=0;
    while(i<markup.length){
        if(markup[i]!=='<'){
            let end=markup.indexOf('<',i);if(end<0)end=markup.length;
            const raw=markup.slice(i,end),parent=stack.at(-1);
            const literal=parent&&TEXT.has(parent.tag)?decode(raw).replace(/\r\n|\r/g,'\n'):raw;
            if(parent&&TEXT.has(parent.tag)){
                budget.text+=literal.length;if(budget.text>LIMITS.text)fail('SVG text budget exceeded.');
                if(literal)parent.children.push(literal);
            }else if(!/^\s*$/.test(literal))fail('SVG text outside supported text element.');
            i=end;continue;
        }
        const close=/^<\/([A-Za-z][A-Za-z0-9]*)\s*>/.exec(markup.slice(i));
        if(close){
            if(stack.at(-1)?.tag!==close[1])fail('Unbalanced SVG close tag.');
            stack.pop();i+=close[0].length;continue;
        }
        const start=/^<([A-Za-z][A-Za-z0-9]*)(?=[\s/>])/.exec(markup.slice(i));
        if(!start||!TAGS.has(start[1]))fail('Unsupported SVG element or declaration.');
        const tag=start[1],parent=stack.at(-1);
        if(!parent?(root!==null||tag!=='svg'):tag==='svg'||!(CONTAINERS.has(parent.tag)||(parent.tag==='text'||parent.tag==='tspan')&&tag==='tspan'))
            fail('Unsupported SVG element nesting.');
        if(++budget.nodes>LIMITS.nodes||stack.length>=LIMITS.depth)fail('SVG structural budget exceeded.');
        const node={tag,attrs:[],children:[]};let p=i+start[0].length,seen=new Set(),self=false;
        for(;;){
            const end=/^\s*(\/?)>/.exec(markup.slice(p));
            if(end){self=end[1]==='/';p+=end[0].length;break;}
            const a=/^\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/.exec(markup.slice(p));
            if(!a||seen.has(a[1])||seen.size>=LIMITS.attributes)fail('Malformed, duplicate or excessive SVG attributes.');
            seen.add(a[1]);node.attrs.push([a[1],attribute(tag,a[1],decode(a[2]??a[3]),budget)]);p+=a[0].length;
        }
        if(!parent){
            // A finite canvas is required. Root namespace is always fixed.
            if(!seen.has('viewBox')&&!(seen.has('width')&&seen.has('height')))fail('SVG requires viewBox or bounded dimensions.');
            node.attrs=node.attrs.filter(([k])=>k!=='xmlns');node.attrs.unshift(['xmlns',NS]);root=node;
        }else parent.children.push(node);
        if(!self)stack.push(node);
        i=p;
    }
    if(!root||stack.length)fail('SVG must contain exactly one closed root.');
    return root;
}
const escapeText=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const escapeAttr=s=>escapeText(s).replace(/"/g,'&quot;');
const serialize=n=>'<'+n.tag+n.attrs.map(([k,v])=>' '+k+'="'+escapeAttr(v)+'"').join('')+'>'+n.children.map(c=>typeof c==='string'?escapeText(c):serialize(c)).join('')+'</'+n.tag+'>';
function prepareStaticSvg(payload,id){
    if(payload?.kind!=='svg'||typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)||
        /[\r\n]/.test(id)||payload.id!==undefined&&payload.id!==id)fail('Invalid SVG identity.');
    if(typeof payload.alt!=='string'||payload.alt.length>2048)fail('Invalid SVG alternative text.');
    const alt=scalarText(payload.alt);
    if(Array.from(alt).length>1024||/[\r\n\t]/.test(alt))fail('SVG alternative text must be one bounded literal line.');
    const tree=parseStaticSvg(payload.svg);
    tree.attrs.push(['id',id],['role','img'],['aria-label',alt],['contenteditable','false']);
    return {tree,markup:serialize(tree),id};
}
// Defense in depth on the LOCAL typed tree, not an SVG/HTML parser in
// the browser. Validate the entire tree before allocating any DOM node.
function validatePreparedTree(tree,id){
    if(typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)||/[\r\n]/.test(id))fail('Invalid SVG identity.');
    const budget={nodes:0,numbers:0,text:0};
    function visit(n,parent,depth){
        if(!n||typeof n!=='object'||Object.keys(n).sort().join(',')!=='attrs,children,tag'||
            !TAGS.has(n.tag)||!Array.isArray(n.attrs)||!Array.isArray(n.children)||n.children.length>LIMITS.nodes+LIMITS.text||
            ++budget.nodes>LIMITS.nodes||depth>=LIMITS.depth||n.attrs.length>LIMITS.attributes+5)
            fail('Invalid static SVG tree.');
        if(!parent?n.tag!=='svg':n.tag==='svg'||!(CONTAINERS.has(parent)||(parent==='text'||parent==='tspan')&&n.tag==='tspan'))
            fail('Invalid static SVG nesting.');
        const seen=new Set();
        const suffix=!parent?[['id',id],['role','img'],['aria-label',null],['contenteditable','false']]:[];
        const regular=n.attrs.length-suffix.length;
        if(regular<0||regular>LIMITS.attributes+1)fail('Invalid static SVG attributes.');
        for(let i=0;i<n.attrs.length;i++){
            const a=n.attrs[i];
            if(!Array.isArray(a)||a.length!==2||typeof a[0]!=='string'||typeof a[1]!=='string'||seen.has(a[0]))fail('Invalid static SVG attribute.');
            const [k,v]=a;seen.add(k);
            if(i>=regular){
                const fixed=suffix[i-regular];
                if(!fixed||k!==fixed[0]||fixed[1]!==null&&v!==fixed[1])fail('Invalid SVG root metadata.');
                if(k==='aria-label'&&(v.length>2048||Array.from(scalarText(v)).length>1024||/[\r\n\t]/.test(v)))fail('Invalid SVG label.');
            }else if(attribute(n.tag,k,scalarText(v),budget)!==v)fail('Noncanonical SVG attribute.');
        }
        if(!parent&&(n.attrs[0]?.[0]!=='xmlns'||n.attrs[0][1]!==NS||
            !seen.has('viewBox')&&!(seen.has('width')&&seen.has('height'))))fail('Invalid SVG canvas.');
        for(const c of n.children){
            if(typeof c==='string'){
                if(!c.length||!TEXT.has(n.tag)||c.includes('\r')||(budget.text+=c.length)>LIMITS.text)fail('Invalid static SVG text.');
                scalarText(c);
            }else visit(c,n.tag,depth+1);
        }
    }
    visit(tree,null,0);
    const markup=serialize(tree);
    // canonical serialization may expand small entity spellings.
    if(utf8Bytes(markup)>2*LIMITS.bytes)fail('Static SVG serialized size limit.');
    return markup;
}
// Review-only exact canonical payload recognition. The generated
// serialization can expand accepted entity spellings, hence the same
// 2x output-bound as validatePreparedTree, not a larger input grammar.
// Only the fixed root suffix is stripped, never arbitrary attributes.
function parseCanonicalStaticSvg(markup,id){
    if(typeof markup!=='string'||markup.length>2*LIMITS.bytes||utf8Bytes(markup)>2*LIMITS.bytes||typeof id!=='string'||
        !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)||/[\r\n]/.test(id))return null;
    const end=markup.indexOf('>');if(end<0)return null;
    const root=markup.slice(0,end+1),m=/ id="([A-Za-z][A-Za-z0-9_.:-]{0,127})" role="img" aria-label="([^"<>]*)" contenteditable="false">$/.exec(root);
    if(!m||m[1]!==id||m[2].length>16384)return null;
    try{
        const tree=parseStaticSvgWithin(root.slice(0,m.index)+'>'+markup.slice(end+1),2*LIMITS.bytes);
        tree.attrs.push(['id',id],['role','img'],['aria-label',decode(m[2])],['contenteditable','false']);
        return validatePreparedTree(tree,id)===markup?tree:null;
    }catch{return null;}
}
function recognizeCanonicalStaticSvg(markup,id){
    return parseCanonicalStaticSvg(markup,id)!==null;
}
function createStaticSvgNode(doc,tree,id){
    const markup=validatePreparedTree(tree,id);
    function build(n){
        const e=doc.createElementNS(NS,n.tag);
        for(const [k,v] of n.attrs){
            if(k==='xmlns')e.setAttributeNS('http://www.w3.org/2000/xmlns/','xmlns',v);
            else e.setAttribute(k,v);
        }
        for(const c of n.children)e.appendChild(typeof c==='string'?doc.createTextNode(c):build(c));
        return e;
    }
    const node=build(tree);
    // Refuse serializer disagreement before the node touches the editor.
    if(node.outerHTML!==markup)fail('Native SVG serialization cannot be verified.');
    return node;
}
return Object.freeze({parseStaticSvg,prepareStaticSvg,validatePreparedTree,recognizeCanonicalStaticSvg,parseCanonicalStaticSvg,createStaticSvgNode,LIMITS,NS});
})();
if(typeof module==='object'&&module.exports)module.exports=SIPStaticSvg;
