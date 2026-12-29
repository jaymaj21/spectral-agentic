'use strict';

// Compile a literal, source-neutral explanation into the existing closed
// static SVG representation. No user-supplied SVG/HTML/CSS, geometry,
// attribute names, font names, or executable strings cross this boundary.
const {prepareStaticSvg}=require('./sipStaticSvg');
const LIMITS=Object.freeze({lines:24,scalarsPerLine:72});
const FLAGS=['bold','italic','underline','monospace'];
const COLORS=['foreground','background'];
function fail(message,code='UNSAFE_CONTENT'){throw Object.assign(Error(message),{code});}
const escape=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function luminance(hex){
    const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
        .map(x=>x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4);
    return rgb[0]*0.2126+rgb[1]*0.7152+rgb[2]*0.0722;
}
function contrastRatio(a,b){
    const x=luminance(a),y=luminance(b);
    return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05);
}
function prepareStyledText(payload,id){
    if(!payload||payload.kind!=='styled-text'||Object.keys(payload).some(k=>!['kind','text','style','id'].includes(k))||
        payload.id!==undefined&&payload.id!==id)fail('Invalid styled explanation payload.');
    const literal=payload.text;
    // Explicit supported subset; reject rather than normalize/drop literal
    // characters. Ordinary Unicode letters, marks, numbers, punctuation
    // and symbols are supported. LF is the only line separator; controls,
    // format/bidi overrides, non-ASCII spaces, noncharacters and surrogates
    // are refused. In particular, NBSP serialization varies across DOMs.
    if(typeof literal!=='string'||!literal.length)fail('Styled explanation requires visible literal text with LF line breaks.');
    // Bound work before scanning/constructing arrays or XML.
    if(literal.length>2*LIMITS.lines*(LIMITS.scalarsPerLine+1))fail('Styled explanation size limit.','LIMIT');
    if(!/[^ \n]/.test(literal)||/[^\p{L}\p{M}\p{N}\p{P}\p{S} \n]/u.test(literal))
        fail('Styled explanation requires visible literal text with LF line breaks.');
    const lines=literal.split('\n'),scalars=lines.map(s=>Array.from(s));
    if(lines.length>LIMITS.lines||scalars.some(s=>s.length>LIMITS.scalarsPerLine))fail('Styled explanation exceeds line limits.','LIMIT');
    const style=payload.style===undefined?{}:payload.style;
    if(!style||typeof style!=='object'||Array.isArray(style)||Object.keys(style).some(k=>!FLAGS.includes(k)&&!COLORS.includes(k))||
        FLAGS.some(k=>Object.hasOwn(style,k)&&typeof style[k]!=='boolean')||
        COLORS.some(k=>Object.hasOwn(style,k)&&(typeof style[k]!=='string'||style[k].length!==7||!/^#[0-9A-Fa-f]{6}$/.test(style[k]))))
        fail('Invalid styled explanation style.');
    const flag=k=>Object.hasOwn(style,k)&&style[k]===true;
    const fg=Object.hasOwn(style,'foreground')?style.foreground:'#222222';
    const bg=Object.hasOwn(style,'background')?style.background:'#FFF8D8';
    // Avoid invisibly styled explanations. No automatic color correction.
    if(contrastRatio(fg,bg)<4.5)fail('Styled explanation foreground/background contrast is below 4.5:1.');
    // Generous fixed geometry, not browser font measurement. Font fallback
    // and complex shaping remain approximate; literal content in desc and
    // each line is exact and otherwise unchanged.
    const width=Math.max(128,28+Math.max(...scalars.map(s=>s.reduce((n,c)=>n+(c.codePointAt(0)<128?16:24),0))));
    const height=24*lines.length+20;
    const visible=lines.map((line,i)=>'<text x="14" y="'+(28+24*i)+'" font-size="14" font-family="'+
        (flag('monospace')?'monospace':'sans-serif')+'" font-weight="'+(flag('bold')?'bold':'normal')+
        '" font-style="'+(flag('italic')?'italic':'normal')+'" text-decoration="'+(flag('underline')?'underline':'none')+
        '" white-space="pre" fill="'+fg+'">'+escape(line)+'</text>').join('');
    const svg='<svg width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'"><title>Styled explanation</title><desc>'+
        escape(literal)+'</desc><rect x="1" y="1" width="'+(width-2)+'" height="'+(height-2)+'" rx="8" fill="'+bg+'"/>'+visible+'</svg>';
    // Keep permitted metadata fixed, and the exact full text in desc.
    // The concise single-line name is not a substitute for the description.
    const label='Styled explanation';
    return prepareStaticSvg({kind:'svg',svg,alt:label,id},id);
}
module.exports={prepareStyledText,contrastRatio,LIMITS};
