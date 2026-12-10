const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:950},acceptDownloads:true});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.APP_URL||'http://127.0.0.1:8765/');
  const choose=key=>page.evaluate(key=>chooseWork(key,true),key);
  const part=id=>page.locator(`#parts [data-part-id="${id}"]`);
  const remove=page.locator('#removePart');
  const restore=id=>page.locator(`[data-restore-part="${id}"]`);
  const ids=()=>page.evaluate(()=>parts().map(p=>p.id));

  await choose('E');
  for(const id of ['bo','L','tp','b1']){
   await part(id).click();
   assert.equal(await remove.count(),0,id+' is protected');
  }
  await choose('A');
  await page.evaluate(()=>{state.hole={id:'sh',x:130};refresh();});
  await part('sh').click();
  await remove.click();
  assert(!(await ids()).includes('sh'));
  assert.equal(await page.locator('#holeSel option[value="sh"]').count(),0);
  assert(!(await page.locator('#size3 [data-d="sh"]').isVisible()));
  assert(await page.evaluate(()=>hasUnsavedChanges()));

  for(const [step,section] of [['draw','draw'],['view','view'],['sheet','sheet']]){
   await page.locator(`#mSteps [data-s="${step}"]`).click();
   assert(await page.locator(`#${section}`).isVisible(),step+' opens after removing the shelf');
   assert(!(await page.locator('#modal').isVisible()));
  }
  assert.equal(await page.locator('#sBody tbody tr').filter({hasText:'棚板'}).count(),0);
  assert(!(await page.locator('#sBody').innerText()).includes('ケーブルの穴 φ25'));
  await page.locator('#mSteps [data-s="main"]').click();

  const download=page.waitForEvent('download');
  await page.locator('#save').click();
  const buffer=await fs.readFile(await (await download).path());
  const saved=JSON.parse(buffer);
  assert.equal(saved.version,14);
  assert.deepEqual(saved.removedParts,['sh']);
  await choose('B');
  await page.locator('#openFile').setInputFiles({name:'design.json',mimeType:'application/json',buffer});
  await page.waitForFunction(()=>state.work==='A'&&!designReading);
  assert(!(await ids()).includes('sh'));
  await restore('sh').click();
  assert((await ids()).includes('sh'));
  assert.equal(await page.locator('#holeSel').inputValue(),'sh','restores the saved hole with the shelf');

  for(const [key,support,dependent] of [['D','sh','dv'],['I','dv','sh']]){
   await choose(key);
   await part(support).click();
   assert.match(await page.locator('#partRemoval').innerText(),/一緒に外れます/);
   await remove.click();
   assert(!(await ids()).some(id=>id===support||id===dependent));
   assert.equal(await restore(dependent).count(),0);
   await restore(support).click();
   assert((await ids()).includes(dependent));
  }
  await choose('F');
  const thirdLabel=await part('d3').innerText();
  await part('d1').click();
  await remove.click();
  assert.equal(await part('d3').innerText(),thirdLabel,'remaining dividers keep their original numbers');

  const checked=await page.evaluate(()=>{
   const expected={
    A:['sh'],B:['sh'],C:['dv'],D:['sh','dv'],E:['sh'],F:['d1','d2','d3'],
    G:['dv'],H:['sh','dv'],I:['sh','dv'],J:['dA','dB'],K:['sh'],L:['bo'],
   };
   const dependent={D:['sh','dv'],I:['dv','sh']};
   let checked=0;
   for(const [key,removable] of Object.entries(expected)){
    chooseWork(key,true);
    if(JSON.stringify(REMOVABLE_PARTS[key])!==JSON.stringify(removable))throw Error(key+' eligible parts');
    const all=parts(),fullView=drawViewSheet();
    const initialTriangles=new DataView(buildSTL(5)).getUint32(80,true);
    for(let bits=1;bits<(1<<removable.length);bits++){
     state.removedParts=removable.filter((_,i)=>bits&(1<<i));
     const removed=new Set(state.removedParts);
     const rule=dependent[key];
     if(rule&&removed.has(rule[0]))removed.add(rule[1]);
     const fail=message=>{throw Error(key+' '+state.removedParts.join(',')+': '+message);};
     const ps=parts(),layout=nest(ps),present=ps.map(p=>p.id);
     if(present.join()!==all.filter(p=>!removed.has(p.id)).map(p=>p.id).join())fail('part list');
     if(layout.left.length||blockingIssues(ps).length)fail('blocked manufacturing');
     const stockIds=layout.boards.flatMap(b=>b.placed.flatMap(p=>p.members)).sort();
     if(stockIds.join()!==present.sort().join())fail('stock layout');
     if(nailSpots(ps).some(n=>removed.has(n.driver)||removed.has(n.into)))fail('stale nail');
     const view=drawViewSheet();
     if(view===fullView||/NaN|undefined|Infinity/.test(view+manualSheet()))fail('drawings');
     const triangleCount=new DataView(buildSTL(5)).getUint32(80,true);
     if(triangleCount===0||triangleCount>=initialTriangles)fail('STL contains removed board');
     checked++;
    }
   }
   chooseWork('I',true);
   const batch=new Uint8Array(buildAllSTL(5,'GHIJKL'));
   state.removedParts=['dv'];
   const rebuilt=new Uint8Array(buildAllSTL(5,'GHIJKL'));
   if(batch.length!==rebuilt.length||batch.some((byte,index)=>byte!==rebuilt[index]))throw Error('original STL samples changed');
   if(!partIsRemoved('sh'))throw Error('batch STL export reset the active design');
   return checked;
  });
  assert.equal(checked,26);
  assert.deepEqual(errors,[]);
  console.log('PASS board removal and restore, JSON, drawings and original STL samples across '+checked+' board combinations');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
