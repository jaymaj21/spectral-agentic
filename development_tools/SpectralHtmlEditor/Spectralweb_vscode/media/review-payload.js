'use strict';
// Host-computed inert embedded-payload hashes and labels only. No data
// URI, file path, payload decoding, media element, link or click action.
const SpectralReviewPayload=(()=>{
    const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
    const mime=x=>x===null||typeof x==='string'&&/^[a-z0-9][a-z0-9!#$&^_.+-]{0,63}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,63}$/.test(x);
    const filename=x=>x===null||typeof x==='string'&&x.length<=160&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x);
    const keys=['state','recordHash','kind','payloadHash','bytes','declaredMime','downloadName'];
    function verify(d,recordHash,kind){
        if(!d||Object.keys(d).length!==keys.length||!keys.every(k=>Object.hasOwn(d,k))||d.state!=='embedded-bytes'||
            !sha(recordHash)||d.recordHash!==recordHash||d.kind!==kind||!['attachment','video'].includes(kind)||!sha(d.payloadHash)||
            !Number.isSafeInteger(d.bytes)||d.bytes<0||d.bytes>2*1024*1024||!mime(d.declaredMime)||!filename(d.downloadName)||
            kind==='video'&&(!d.declaredMime?.startsWith('video/')||d.downloadName!==null||!d.bytes))throw Error('Invalid embedded payload evidence.');
        return true;
    }
    function describe(d){
        return ['Verified embedded payload bytes: '+d.bytes.toLocaleString('en-US')+' bytes · declared MIME '+(d.declaredMime??'unspecified'),
            'Decoded payload SHA-256 '+d.payloadHash,
            ...(d.kind==='attachment'?[d.downloadName===null?'Download name unavailable.':'Stored download name '+JSON.stringify(d.downloadName)]:[]),
            'Inert byte evidence only; file/media format and safety not certified, nothing opened or played.'];
    }
    function compare(a,ah,b,bh,kind){
        verify(a,ah,kind);verify(b,bh,kind);
        const sameBytes=a.payloadHash===b.payloadHash;
        if(sameBytes&&a.bytes!==b.bytes)throw Error('Inconsistent embedded payload hash and length.');
        return [...(sameBytes?['Embedded payload bytes identical; markup or placement may differ.']:['Embedded payload bytes changed ('+a.bytes+' → '+b.bytes+' bytes).']),
            'Declared MIME '+(a.declaredMime===b.declaredMime?'unchanged':'changed'),
            ...(kind==='attachment'?[a.downloadName===null||b.downloadName===null?'Stored download name comparison unavailable.':'Stored download name '+(a.downloadName===b.downloadName?'unchanged':'changed')]:[])];
    }
    return Object.freeze({verify,describe,compare});
})();
if(typeof module==='object'&&module.exports)module.exports=SpectralReviewPayload;
