'use strict';
const assert=require('assert/strict'),{capture,replay,mapRange,mapGap,boundary}=require('../lib/nativeEditOrigins');
let e=capture('repeat\nrepeat\nrepeat',1);
const old=e.base;
e=replay(e,[{rangeOffset:7,rangeLength:0,text:'repeat\n'}],old.slice(0,7)+'repeat\n'+old.slice(7),2);
assert.deepEqual(mapRange(e,0,7),{start:0,end:7});
assert.deepEqual(mapRange(e,7,14),{start:14,end:21});
assert.equal(mapRange(e,0,14),null);assert.equal(mapGap(e,7),null);assert.equal(mapGap(e,3),3);
e=replay(e,[{rangeOffset:14,rangeLength:6,text:'repeat'}],e.current,3);
assert.equal(mapRange(e,7,13),null); // equal replacement does not inherit original identity
assert.deepEqual(mapRange(e,14,20),{start:21,end:27});
let seed=0x4c9d01;const rnd=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed%n};
const alphabet=['a','b','c','\n','🦉','λ','12','\r\n',''];
let cases=0,queries=0,gapQueries=0,rejected=0;
for(let i=0;i<512;i++){
    const base='A🦉\r\nrepeat\r\nrepeat\nend',labels=Array.from({length:base.length},(_,i)=>i);
    let current=base,version=100,map=capture(base,version),reference=labels.slice();
    for(let j=0;j<12;j++){
        const valid=Array.from({length:current.length+1},(_,k)=>k).filter(k=>boundary(current,k));
        const a=valid[rnd(valid.length)],later=valid.filter(k=>k>=a),b=later[rnd(Math.min(later.length,4))],text=alphabet[rnd(alphabet.length)];
        // Exclude native edits which create an origin-run boundary in a
        // newly joined CRLF or Unicode pair; their evidence must fail closed.
        const after=current.slice(0,a)+text+current.slice(b),out=replay(map,[{rangeOffset:a,rangeLength:b-a,text}],after,++version);
        if(!out){rejected++;break;}
        reference.splice(a,b-a,...Array(text.length).fill(null));map=out;current=after;cases++;
        const oldBounds=Array.from({length:base.length+1},(_,k)=>k).filter(k=>boundary(base,k));
        for(let k=0;k<35;k++){
            let x=oldBounds[rnd(oldBounds.length)],y=oldBounds[rnd(oldBounds.length)];if(x>y)[x,y]=[y,x];
            if(x===y){
                const a=x?reference.indexOf(x-1):null,b=x<base.length?reference.indexOf(x):null;
                const left=x?(a>=0?a+1:null):0,right=x<base.length?(b>=0?b:null):current.length;
                const want=left!==null&&right!==null&&left===right&&boundary(current,left)?left:null;
                assert.equal(mapGap(map,x),want);gapQueries++;continue;
            }
            const start=reference.indexOf(x),length=y-x;
            const expect=start>=0&&boundary(current,start)&&boundary(current,start+length)&&reference.slice(start,start+length).every((v,t)=>v===x+t)&&reference.slice(start,start+length).length===length?{start,end:start+length}:null;
            assert.deepEqual(mapRange(map,x,y),expect);queries++;
        }
    }
}
const joined=capture('a\nb',1);
assert.equal(replay(joined,[{rangeOffset:1,rangeLength:0,text:'\r'}],'a\r\nb',2),null);
const multi=capture('abcdefghi',1),m=replay(multi,[{rangeOffset:5,rangeLength:2,text:'FGH'},{rangeOffset:1,rangeLength:1,text:''}],'acdeFGHhi',2);
assert.ok(m);assert.deepEqual(mapRange(m,2,5),{start:1,end:4});assert.equal(mapRange(m,0,3),null);assert.equal(mapGap(m,5),null);
assert.equal(replay(m,[{rangeOffset:1,rangeLength:0,text:'x'},{rangeOffset:1,rangeLength:0,text:'y'}],m.current,3),null);
console.log({acceptedNativeEvents:cases,independentRangeQueries:queries,independentGapQueries:gapQueries,conservativelyRejectedJoinedBoundaries:rejected,explicitJoinedBoundaryRefusal:true,multiEditReplay:true});
