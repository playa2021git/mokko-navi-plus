const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const path=require('node:path');

(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1366,height:768},acceptDownloads:true}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.APP_URL||pathToFileURL(path.join(__dirname,'../index.html')).href);
  for(const key of 'ABCDEFGHIJ'){
   const gaps=await page.evaluate(key=>{
    chooseWork(key,true);selectWithGap(key);
    const gaps=$('gap10').disabled?[5]:[5,10];
    $('gapDialog').close();
    return gaps;
   },key);
   assert.deepEqual(gaps,'ACEJ'.includes(key)?[5,10]:[5],key+' allows 10 mm only if the paper layout fits');
   for(const gap of gaps){
    await page.evaluate(({key,gap})=>{chooseWork(key,true,gap);state.showEnds=true;refresh();},{key,gap});
    const result=await page.evaluate(()=>{
     const ps=parts(),layout=nest(ps);
     return {paper:layout.paper,unused:endsUnused(layout.boards),warnings:checkAll(ps,layout.left).msgs.filter(m=>m.lv!=='ok')};
    });
    assert.deepEqual(result,{paper:true,unused:[],warnings:[]},key+' initial layout and material-end warnings at '+gap+' mm');
    await page.locator('#mSteps [data-s="draw"]').click();
    assert(await page.locator('#draw').isVisible(),key+' opens marking without an end warning');
    assert(!(await page.locator('#modal').isVisible()),key+' no warning dialog');
   }
  }

  async function dragStock(id,delta){
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const point=await page.evaluate(id=>{
    const hit=nestHit.find(h=>h.id===id&&!h.hole),r=nestCv.getBoundingClientRect();
    return {x:r.left+(hit.x0+hit.x1)/2,y:r.top+(hit.y0+hit.y1)/2,scale:hit.sc};
   },id);
   await page.mouse.move(point.x,point.y);await page.mouse.down();
   await page.mouse.move(point.x+delta*point.scale,point.y,{steps:8});await page.mouse.up();
  }
  for(const [key,id,side,delta] of [['A','bo','左',18],['J','dA','右',-30]]){
   await page.evaluate(key=>chooseWork(key,true),key);
   await dragStock(id,delta);
   const unused=await page.evaluate(id=>{
    const {bd}=nestRange(parts(),id);
    return endsUnused().find(b=>b.id===bd.id);
   },id);
   assert.equal(unused?.side,side,key+' detects moving a part away from a stock end');
   await page.locator('#mSteps [data-s="draw"]').click();
   assert(await page.locator('#modal').isVisible());
   assert.match(await page.locator('#mBody').innerText(),new RegExp('材料'+unused.id+'の'+side+'端'));
   await page.locator('#mNo').click();
   await dragStock(id,-delta);
   assert.deepEqual(await page.evaluate(()=>endsUnused()),[],key+' clears warning after snapping back');

   await dragStock(id,delta);
   const saved=await page.evaluate(()=>{
    const createURL=URL.createObjectURL;
    let blob;
    URL.createObjectURL=value=>{blob=value;return createURL.call(URL,value);};
    try{saveFile();}finally{URL.createObjectURL=createURL;}
    return blob.text();
   });
   const before=await page.evaluate(()=>JSON.stringify(nest(parts())));
   await page.evaluate(()=>chooseWork('B',true));
   await page.locator('#openFile').setInputFiles({name:'design.json',mimeType:'application/json',buffer:Buffer.from(saved)});
   await page.waitForFunction(key=>!designReading&&state.work===key,key);
   assert.equal(await page.evaluate(()=>JSON.stringify(nest(parts()))),before,key+' restores the edited paper layout');
  }

  await page.locator('#openFile').setInputFiles({
   name:'legacy.json',mimeType:'application/json',
   buffer:Buffer.from(JSON.stringify({version:13,work:'A',nestX:{bo:320}})),
  });
  await page.waitForFunction(()=>!designReading&&state.work==='A');
  assert.deepEqual(await page.evaluate(()=>{
   const {bd,q}=nestRange(parts(),'bo');
   return {paper:state.paperStock,board:bd.id,x:q.x};
  }),{paper:false,board:'A',x:320});
  assert.deepEqual(errors,[]);
  console.log('PASS A–J paper layouts, initial marking access, drag warnings, and new/legacy JSON');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
