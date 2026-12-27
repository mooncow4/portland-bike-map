import fs from 'fs';
const [w,s,e,n]=[-122.84,45.425,-122.47,45.655],T=JSON.parse(fs.readFileSync('/tmp/raw/tj.json')).tiles[0],L=[];
const X=(l,z)=>Math.floor((l+180)/360*2**z),Y=(l,z)=>Math.floor((1-Math.asinh(Math.tan(l*Math.PI/180))/Math.PI)/2*2**z);
for(let z=9;z<=14;z++)for(let x=X(w,z);x<=X(e,z);x++)for(let y=Y(n,z);y<=Y(s,z);y++)L.push([z,x,y]);
console.log(L.length);for(const [z,x,y] of L)fs.appendFileSync('/tmp/raw/tiles.txt',`url=${T.replace('{z}',z).replace('{x}',x).replace('{y}',y)}\noutput=/tmp/raw/tl/${z}-${x}-${y}.pbf\n`);
