const fs=require('fs'),vm=require('vm'),assert=require('assert'),path=require('path');
const script=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
const ctx=vm.createContext({console});vm.runInContext(script.slice(script.indexOf('const T=12'),script.indexOf('const stage=')),ctx);const run=s=>vm.runInContext(s,ctx);
const paperPositions={
 A:['bo:0 L:285','sh:0 R:285','b1:0 b2:316'],
 B:['L:0 bo:430','R:0 sh:430','b1:0 b2:199 b3:406'],
 C:['bo:0 L:320','dv:0 R:320','b1:0 b2:314'],
 D:['bo:0 dv:235 sh:370','L:0 R:320','b1:0 b2:346'],
 E:['bo:0 sh:195 tp:410','L:0 R:320','b1:0 b2:386'],
 F:['bo:0 d1:462','d2:0 L:143 R:307 d3:462','b1:0'],
 G:['bo:0 h1:261 bk:320','L:0 R:195 dv:422','f1:0 f2:320'],
 H:['bo:0 sh:175 dv:430','L:0 R:320','b1:0 b2:199 b3:406'],
 I:['bo:0 sh:475','L:0 R:205 dv:412','b1:0 b2:314'],
 J:['bo:0 dB:450','L:0 R:167 dA:450','fr:0 bk:164'],
};
for(const [k,expected] of Object.entries(paperPositions)){
 run(`state.work='${k}';state.cornerBoth=state.work==='G';LBLKEY='';`);
 assert.deepEqual(Array.from(run("nest(parts()).boards.map(b=>b.placed.map(q=>q.id+':'+q.x).join(' '))")),expected,k+' paper layout');
 assert(run('endReport(parts()).every(r=>r.ok||r.fair)'),k+' factory ends used at joints, on the floor, or at aligned faces');
 assert(run('nest(parts()).boards.every(b=>b.placed.every((q,i)=>!i||q.x>=b.placed[i-1].x+b.placed[i-1].len+KERF))'),k+' kerf');
}
assert.equal(run("state.work='G';state.handle=true;nest(parts()).boards[0].placed.map(q=>q.id+':'+q.x).join(' ')"),'bo:0 bk:320','G hand holes omit the handle blank');
run('state.paperStock=false;state.cornerBoth=false');
for(const k of 'ABCDEFGHIJKL'){
 run(`state.work='${k}';state.dims={};state.corner=null;state.off={};state.nestX={};state.flip={};state.hole=null;state.handle=false;LBLKEY='';`);
 assert.equal(run('nest(parts()).left.length'),0,k+' fits');
 assert(run(`nest(parts()).boards.every(b=>b.placed.every((q,i)=>q.x===(b.placed.length===3&&i===2?b.w-q.len:i?b.placed[i-1].x+b.placed[i-1].len+KERF:0)&&q.x+q.len<=b.w))`),k+' default stock positions');
 const ps=run('JSON.stringify(parts())'),nails=run('JSON.stringify(nailSpots(parts()))');
 run(`for(const b of nest(parts()).boards){const q=b.placed.at(-1);if(q)state.nestX[q.id]=b.w-q.len;}`);
 assert(run('nest(parts()).boards.every(b=>!b.placed.length||b.placed.at(-1).endE)'),k+' right end');
 assert(run("parts().filter(p=>p.corners[3].type!=='none').every(p=>!factoryEnds(parts()).get(p.id)?.e)"),k+' factory edge kept away from cut');
 const saved=run('JSON.stringify({nestX:state.nestX,flip:state.flip})'),positions=run('JSON.stringify(nest(parts()))');
 run('state.nestX={};state.flip={}');run(`Object.assign(state,JSON.parse(${JSON.stringify(saved)}))`);assert.equal(run('JSON.stringify(nest(parts()))'),positions,k+' saved positions');
 run(`for(const b of nest(parts()).boards){const q=b.placed.at(-1);if(q&&q.x>1&&b.placed.length!==3)state.nestX[q.id]=q.x-1;}`);
 assert(run('nest(parts()).boards.every(b=>!b.placed.length||b.placed.at(-1).x===0||(b.placed.length===3?b.placed.at(-1).endE:!b.placed.at(-1).endE))'),k+' right end released');
 assert(run('nest(parts()).boards.every(b=>b.placed.every((q,i)=>q.x>=0&&q.x+q.len<=b.w&&(!i||q.x>=b.placed[i-1].x+b.placed[i-1].len+KERF)))'));
 assert.equal(run('JSON.stringify(parts())'),ps);assert.equal(run('JSON.stringify(nailSpots(parts()))'),nails);
 console.log('PASS',k,'legacy and original layouts, manual positions, ends, gaps, unchanged parts/nails');
}
assert(!script.includes('q.autoFlip='));assert(script.includes('Math.abs(x-target)<SNAP'));console.log('PASS: automatic stock orientation preserves factory edges; drag snap retained');
