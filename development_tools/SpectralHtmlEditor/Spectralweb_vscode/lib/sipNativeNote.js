'use strict';
// Exact deterministic inert native note serialization, shared by
// edge transaction verification and offline source anchor previews.
const {ATTR,parseNoteContext}=require('./noteContextEvidence');
const {ATTR:ANCHOR_ATTR,parseNoteAnchorContext}=require('./noteAnchorContext');
const noteId=id=>typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)&&!/[\r\n]/.test(id);
function nativeNoteMarkup(id,text,noteContext,noteAnchorContext){
    if(!noteId(id))throw Error('Invalid inserted note identity.');
    if(noteContext!==undefined&&!parseNoteContext(noteContext))throw Error('Invalid note context declaration.');
    if(noteAnchorContext!==undefined&&(!parseNoteContext(noteContext)||!parseNoteAnchorContext(noteAnchorContext)))throw Error('Invalid note anchor context declaration.');
    return '<button type="button" class="note-button" id="'+id+'" data-message="'+Buffer.from(text,'utf8').toString('base64')+'"'+(noteContext===undefined?'':' '+ATTR+'="'+noteContext+'"')+
        (noteAnchorContext===undefined?'':' '+ANCHOR_ATTR+'="'+noteAnchorContext+'"')+'>N</button>';
}
module.exports={nativeNoteMarkup};
