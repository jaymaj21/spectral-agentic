#!/usr/bin/env node
'use strict';
// Offline client-side asset preparation only. No token, listener, network,
// arbitrary execution or writes. The selected original is never modified.
const {prepareInlinePng}=require('./lib/sipInlinePng');
const {MAX_BYTES}=require('./media/sipInlinePng');
const {readLocalAssetSnapshot,requireSameAsset}=require('./lib/sipLocalAssetSnapshot');
const fail=message=>{throw Error(message);};
const readImageSnapshot=filename=>readLocalAssetSnapshot(filename,{maxBytes:MAX_BYTES,label:'Image'});
function prepareLocalPng(filename){
    const original=readImageSnapshot(filename),prepared=prepareInlinePng({kind:'media',presentation:'image',alt:'',
        asset:{kind:'inline',mime:'image/png',base64:original.bytes.toString('base64'),sha256:original.sha256}},'offline-png');
    const current=readImageSnapshot(filename);
    requireSameAsset(original,current,'Image');
    // Ship canonical sanitized bytes, not the original metadata. The
    // receiving host independently revalidates this exact SHA and PNG.
    return {kind:'inline',mime:'image/png',base64:prepared.descriptor.base64,sha256:prepared.canonicalSha256};
}
const usage='Usage: node sip_prepare_png.cjs LOCAL.png\nOffline: validates one bounded static PNG and emits canonical metadata-stripped asset JSON to stdout only. No token or listener. Exit 0 success, 2 refused. Do not expose sensitive image content.';
function main(args=process.argv.slice(2)){
    if(args.length===1&&['--help','-h'].includes(args[0])){console.log(usage);return;}
    try{
        if(args.length!==1||args[0].startsWith('-'))fail('Exactly one named input file required.');
        console.log(JSON.stringify(prepareLocalPng(args[0])));
    }catch(e){
        // Do not echo paths or payloads from OS exceptions.
        const message=e?.code&&typeof e.code==='string'&&/^E[A-Z0-9]+$/.test(e.code)?'Unable to read the selected local image.':(e?.message??'Unable to prepare image.');
        console.error('Spectral PNG preparation: '+message+'\n'+usage);process.exitCode=2;
    }
}
if(require.main===module)main();
module.exports={prepareLocalPng,readImageSnapshot};
