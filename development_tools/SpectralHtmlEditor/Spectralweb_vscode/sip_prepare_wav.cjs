#!/usr/bin/env node
'use strict';
// Offline client-side PCM WAV preparation. No network, token, listener,
// conversion, arbitrary execution or writes. Original is never modified.
const {prepareInlineWav}=require('./lib/sipInlineWav');
const {MAX_BYTES}=require('./media/sipInlineWav');
const {readLocalAssetSnapshot,requireSameAsset}=require('./lib/sipLocalAssetSnapshot');
const fail=message=>{throw Error(message);};
const readAudioSnapshot=filename=>readLocalAssetSnapshot(filename,{maxBytes:MAX_BYTES,label:'Audio'});
function prepareLocalWav(filename){
    const original=readAudioSnapshot(filename);
    const prepared=prepareInlineWav({kind:'media',presentation:'audio',alt:'',
        asset:{kind:'inline',mime:'audio/wav',base64:original.bytes.toString('base64'),sha256:original.sha256}},'offline-wav');
    requireSameAsset(original,readAudioSnapshot(filename),'Audio');
    // PCM validation is exact; no metadata removal, resampling or codec
    // transformation. Only a valid strict file produces the asset object.
    return {kind:'inline',mime:'audio/wav',base64:prepared.descriptor.base64,sha256:prepared.originalSha256};
}
const usage='Usage: node sip_prepare_wav.cjs LOCAL.wav\nOffline: validates one bounded canonical PCM16 RIFF/WAVE file and emits exact inline asset JSON to stdout only. No conversion, token or listener. Exit 0 success, 2 refused. Do not expose sensitive audio.';
function main(args=process.argv.slice(2)){
    if(args.length===1&&['--help','-h'].includes(args[0])){console.log(usage);return;}
    try{
        if(args.length!==1||args[0].startsWith('-'))fail('Exactly one named input file required.');
        console.log(JSON.stringify(prepareLocalWav(args[0])));
    }catch(e){
        const message=e?.code&&typeof e.code==='string'&&/^E[A-Z0-9]+$/.test(e.code)?'Unable to read the selected local audio.':(e?.message??'Unable to prepare audio.');
        console.error('Spectral WAV preparation: '+message+'\n'+usage);process.exitCode=2;
    }
}
if(require.main===module)main();
module.exports={prepareLocalWav,readAudioSnapshot};
