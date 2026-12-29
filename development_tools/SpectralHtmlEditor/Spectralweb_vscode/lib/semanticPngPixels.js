'use strict';
// Exact semantic PNG pixel identity, separate from the existing SIP/HTML
// canonical transport container. The prior canonicalPng preserves PNG
// filter bytes and RGB/RGBA representation, so its hash is NOT a pixel
// hash. Keep old wire/storage fingerprints unchanged.
const {createHash}=require('node:crypto');
const {inflateSync}=require('node:zlib');
const {canonicalPng}=require('./reviewPngThumbnail');
const DOMAIN=Buffer.from('spectral-png-rgba-v2\0','ascii');
function requirePixel(ok){if(!ok)throw Error('Invalid bounded PNG pixel proof.');}
function paeth(a,b,c){
    const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
    return pa<=pb&&pa<=pc?a:pb<=pc?b:c;
}
// canonicalPng already validates signature, every CRC/chunk, complete
// single image, exact zlib consumption, dimensions, color type/filter,
// bounds and unsupported formats. Decode independently from its new
// bounded container, then normalize RGB as opaque RGBA. Preserve even
// invisible RGB values in transparent pixels; never silently accept
// loss of those values through a native decoder/re-encoder.
function semanticPngPixels(bytes){
    const {png,width,height}=canonicalPng(bytes);
    requirePixel(width*height<=1048576);
    const colorType=png[25],channels=colorType===2?3:colorType===6?4:0;
    requirePixel(channels>0);
    const stride=width*channels,expected=(stride+1)*height;
    const at=33,n=png.readUInt32BE(at);
    requirePixel(n>0&&png.toString('ascii',at+4,at+8)==='IDAT'&&at+12+n+12===png.length&&
        png.toString('ascii',at+16+n,at+20+n)==='IEND');
    const raw=inflateSync(png.subarray(at+8,at+8+n),{maxOutputLength:expected+1,info:true});
    requirePixel(raw.buffer.length===expected&&raw.engine.bytesWritten===n);
    const rgba=Buffer.alloc(width*height*4);
    let previous=Buffer.alloc(stride),row=Buffer.alloc(stride);
    for(let y=0;y<height;y++){
        const start=y*(stride+1),filter=raw.buffer[start];
        requirePixel(filter<=4);
        for(let x=0;x<stride;x++){
            const a=x>=channels?row[x-channels]:0,b=previous[x],c=x>=channels?previous[x-channels]:0;
            let predictor=0;
            if(filter===1)predictor=a;else if(filter===2)predictor=b;else if(filter===3)predictor=(a+b)>>>1;else if(filter===4)predictor=paeth(a,b,c);
            row[x]=(raw.buffer[start+1+x]+predictor)&255;
        }
        for(let x=0;x<width;x++){
            const source=x*channels,target=(y*width+x)*4;
            rgba[target]=row[source];rgba[target+1]=row[source+1];rgba[target+2]=row[source+2];rgba[target+3]=channels===4?row[source+3]:255;
        }
        [previous,row]=[row,previous];
    }
    const dims=Buffer.alloc(8);dims.writeUInt32BE(width,0);dims.writeUInt32BE(height,4);
    const hash=createHash('sha256').update(DOMAIN).update(dims).update(rgba).digest('hex');
    return {format:'spectral-png-rgba-v2',width,height,pixels:width*height,pixelSha256:hash,rgba};
}
module.exports={semanticPngPixels};
