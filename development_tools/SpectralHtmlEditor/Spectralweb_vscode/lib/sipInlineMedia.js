'use strict';
const {prepareInlinePng}=require('./sipInlinePng');
const {prepareInlineWav,prepareStagedWav}=require('./sipInlineWav');
function prepareInlineMedia(p,id){
    if(p?.presentation==='audio')return prepareInlineWav(p,id);
    return prepareInlinePng(p,id);
}
// A Symbol is never expressible in the closed JSON request. Only the
// authenticated session sets it after resolving a sealed larger WAV.
const LARGER_STAGED_WAV=Symbol('larger sealed staged WAV');
function prepareMediaItem(item,id){
    if(item[LARGER_STAGED_WAV]===true&&item.payload?.presentation==='audio')return prepareStagedWav(item.payload,id);
    return prepareInlineMedia(item.payload,id);
}
module.exports={prepareInlineMedia,prepareMediaItem,LARGER_STAGED_WAV};
