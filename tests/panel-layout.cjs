const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:950}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.APP_URL||'http://127.0.0.1:8765/');
  assert.match(await page.title(),/V4\.0/);
  assert.equal(await page.locator('header .ver').innerText(),'V4.0');
  await page.locator('#qSkip').click();
  await page.locator('#cards .card').filter({hasText:'作品例A'}).click();
  await page.locator('#gap5').click();
  const panelIds=['sizePanel','toolsPanel','stockPanel'];
  const toggle=id=>page.locator(`[data-panel="${id}"]`);
  const stage=page.locator('#stage');
  const canvas=stage.locator('canvas:not(#dimCv)');
  const focus=page.locator('#focus3d');
  const fingerprint=await page.evaluate(()=>designFingerprint());

  async function checkLayout(visible){
   const {left,right,bottom,canvasWidth,canvasHeight,screenWidth,screenHeight}=await page.evaluate(()=>{
    const stage=$('stage'),box=stage.getBoundingClientRect(),canvas=stage.querySelector('canvas:not(#dimCv)');
    return {left:box.left,right:box.right,bottom:box.bottom,canvasWidth:canvas.width,canvasHeight:canvas.height,
     screenWidth:innerWidth,screenHeight:innerHeight};
   });
   for(const [i,id] of panelIds.entries()){
    assert.equal(await page.locator('#'+id).isVisible(),visible[i],id+' visibility');
    assert.equal(await toggle(id).getAttribute('aria-pressed'),String(visible[i]),id+' button state');
   }
   assert.equal(left>0,visible[0],'left edge fills or leaves room for the left panel');
   assert.equal(right<screenWidth,visible[1],'right edge fills or leaves room for the right panel');
   assert.equal(bottom<screenHeight,visible[2],'bottom edge fills or leaves room for the stock panel');
   const rect=await canvas.boundingBox();
   assert.equal(canvasWidth,Math.round(rect.width),'WebGL canvas width follows the layout');
   assert.equal(canvasHeight,Math.round(rect.height),'WebGL canvas height follows the layout');
  }

  // All visibility combinations at desktop and a smaller laptop size.
  for(const viewport of [{width:1500,height:950},{width:1024,height:700}]){
   await page.setViewportSize(viewport);
   for(let bits=7;bits>=0;bits--){
    const visible=panelIds.map((_,i)=>Boolean(bits&(1<<i)));
    for(const [i,id] of panelIds.entries()){
     if(await page.locator('#'+id).isVisible()!==visible[i])await toggle(id).click();
    }
    await checkLayout(visible);
   }
   assert.equal(await focus.innerText(),'すべて表示');
   await focus.click();
   await checkLayout([true,true,true]);
  }

  await page.locator('#dimBtn').click();
  assert(await page.locator('#dimCv').isVisible());
  assert(!(await page.locator('#stockPanel').isVisible()));
  assert(await toggle('stockPanel').isDisabled());
  await page.locator('#dimBtn').click();
  await checkLayout([true,true,true]);

  await page.locator('#cutStudy').click();
  await toggle('sizePanel').click();
  assert(await page.locator('#studyPane').isVisible(),'individual toggles preserve the active study view');
  await focus.click();
  assert(!(await page.locator('#studyPane').isVisible()));
  assert(!(await page.locator('#dimCv').isVisible()));
  await checkLayout([false,false,false]);

  await page.locator('#mSteps [data-s="view"]').click();
  assert(await page.locator('#view').isVisible());
  await page.locator('#mSteps [data-s="main"]').click();
  await checkLayout([false,false,false]);
  await focus.click();
  await checkLayout([true,true,true]);

  assert.equal(await page.evaluate(()=>designFingerprint()),fingerprint,'panel choices do not edit the design');
  assert(!(await page.evaluate(()=>hasUnsavedChanges())));
  assert.deepEqual(errors,[]);
  console.log('PASS V4.0, all eight panel layouts, WebGL sizing, 3D-only and restored views');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
