'use strict';

// A review-only subtype recognizer, not an HTML renderer or new format.
// Never infer a styled card from its title, appearance, CSS or ID alone.
// Reconstruct the entire canonical value using the same trusted compiler.
const {parseStaticSvg}=require('./sipStaticSvg');
const {prepareStyledText}=require('./sipStyledText');
const {stripMediaContextSuffix}=require('./mediaContextEvidence');
const MAX_RAW=65536;
function recognizeStyledExplanation(raw,id){
    // A known exact inert capture suffix is outside the canonical payload.
    // No other attribute is removed; the entire stripped representation
    // must still reproduce exactly from the trusted compiler.
    raw=stripMediaContextSuffix(raw)?.markup??raw;
    if(typeof raw!=='string'||raw.length>MAX_RAW||typeof id!=='string'||
        !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)||/[\r\n]/.test(id))return null;
    // Generated identity is a fixed root suffix, so no generic stripping
    // of arbitrary SVG attributes or markup. No browser parsing or fetch.
    const end=raw.indexOf('>');
    if(end<0)return null;
    const suffix=' id="'+id+'" role="img" aria-label="Styled explanation" contenteditable="false">';
    const root=raw.slice(0,end+1);
    if(!root.endsWith(suffix))return null;
    try{
        const t=parseStaticSvg(root.slice(0,-suffix.length)+'>'+raw.slice(end+1));
        const [title,desc,background,...lines]=t.children;
        if(title?.tag!=='title'||desc?.tag!=='desc'||background?.tag!=='rect'||!lines.length||
            lines.some(n=>n?.tag!=='text')||desc.children.some(c=>typeof c!=='string'))return null;
        const text=desc.children.join(''),attrs=Object.fromEntries(lines[0].attrs),rect=Object.fromEntries(background.attrs);
        const style={bold:attrs['font-weight']==='bold',italic:attrs['font-style']==='italic',
            underline:attrs['text-decoration']==='underline',monospace:attrs['font-family']==='monospace',
            foreground:attrs.fill,background:rect.fill};
        const rebuilt=prepareStyledText({kind:'styled-text',text,style,id},id);
        // Includes exact description vs every displayed line, dimensions,
        // all presentation attributes, ID, markup and order. An edited or
        // hostile lookalike is merely a generic SVG annotation.
        if(rebuilt.markup!==raw)return null;
        return {text,style,lines:text.split('\n').length,scalars:Array.from(text).length,representation:'sip-styled-text-v1'};
    }catch{return null;}
}
module.exports={recognizeStyledExplanation};
