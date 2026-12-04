const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true});
 try{
  const page=await browser.newPage({hasTouch:true,viewport:{width:1366,height:900}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.APP_URL||'http://127.0.0.1:8765/');

  // This quiz type normally recommends K. It must still start with only A–J.
  await page.locator('#qCode').fill('133133');
  await page.locator('#qCodeGo').click();
  assert.equal(await page.locator('#quizCards [data-go]:visible').count(),10);
  assert.equal(await page.locator('#quizOriginalCards [data-go]:visible').count(),0);
  await page.locator('#quizMoreWorks').click();
  assert.equal(await page.locator('#quizOriginalCards [data-go]:visible').count(),2);
  await page.locator('[data-go="L"]').click();
  assert(await page.locator('#gapDialog').isVisible());
  await page.locator('#gap5').click();
  assert.equal(await page.evaluate(()=>state.work),'L');

  await page.locator('#mSteps [data-s="pick"]').click();
  assert.equal(await page.locator('#cards .card:visible').count(),10);
  assert.equal(await page.locator('#originalCards .card:visible').count(),0);
  await page.locator('#moreWorks').click();
  assert.equal(await page.locator('#moreWorks').getAttribute('aria-expanded'),'true');
  assert.equal(await page.locator('#originalCards .card:visible').count(),2);
  await page.locator('#moreWorks').click();
  assert.equal(await page.locator('#originalCards .card:visible').count(),0);
  await page.locator('#cards .card').filter({hasText:'作品例A'}).click();
  await page.locator('#gap5').click();

  // Observe the camera after each presented frame, through the existing Three.js camera API.
  await page.evaluate(()=>{
   const lookAt=THREE.PerspectiveCamera.prototype.lookAt;
   THREE.PerspectiveCamera.prototype.lookAt=function(target){
    lookAt.call(this,target);
    window.observedCamera={target:target.toArray(),rotation:this.quaternion.toArray(),distance:this.position.distanceTo(target)};
   };
   markDirty();
  });
  const camera=async()=>{
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   return page.evaluate(()=>window.observedCamera);
  };
  const close=(a,b)=>Math.abs(a-b)<1e-6;
  const samePose=(pose,initial)=>{
   assert(pose.target.every((value,i)=>close(value,initial.target[i])),'camera target moved');
   assert(pose.rotation.every((value,i)=>close(value,initial.rotation[i])),'camera rotated');
  };

  const client=await page.context().newCDPSession(page);
  const canvas=page.locator('#stage canvas:not(#dimCv)');
  const box=await canvas.boundingBox();
  const cx=Math.round(box.x+box.width/2),cy=Math.round(box.y+box.height*.62);
  const left={id:1,x:cx-55,y:cy},right={id:2,x:cx+55,y:cy};
  const touch=(type,touchPoints=[])=>client.send('Input.dispatchTouchEvent',{type,touchPoints});
  await page.locator('[data-part-id="L"]').click();
  const initial=await camera();

  await touch('touchStart',[left,right]);
  await touch('touchEnd');
  assert.deepEqual(await camera(),initial,'a two-finger tap leaves the camera unchanged');
  assert.equal(await page.evaluate(()=>state.sel),'L','a two-finger tap keeps the selected board');

  await touch('touchStart',[left]);
  await touch('touchStart',[left,right]);
  await touch('touchMove',[{...left,x:left.x-35},{...right,x:right.x+35}]);
  const zoomedIn=await camera();
  samePose(zoomedIn,initial);
  assert(zoomedIn.distance<initial.distance,'spreading two fingers zooms in');

  await touch('touchMove',[{...left,x:left.x+20},{...right,x:right.x-20}]);
  const zoomedOut=await camera();
  samePose(zoomedOut,initial);
  assert(zoomedOut.distance>initial.distance,'bringing two fingers together zooms out');

  await touch('touchMove',[{...left,x:left.x+45,y:cy+25},{...right,x:right.x+5,y:cy+25}]);
  const translated=await camera();
  samePose(translated,initial);
  assert(close(translated.distance,zoomedOut.distance),'moving both fingers in parallel does not zoom');
  await touch('touchMove',[{id:left.id,x:cx+25,y:cy-10},{id:right.id,x:cx+25,y:cy+60}]);
  const twisted=await camera();
  samePose(twisted,initial);
  assert(close(twisted.distance,zoomedOut.distance),'turning two fingers at the same distance does not zoom');
  await touch('touchCancel');

  await touch('touchStart',[left]);
  await touch('touchMove',[{...left,x:left.x+28}]);
  await touch('touchEnd');
  const rotated=await camera();
  assert(!rotated.rotation.every((value,i)=>close(value,initial.rotation[i])),'a new one-finger drag still rotates the camera');
  assert(close(rotated.distance,zoomedOut.distance),'one-finger drag keeps the zoom level');
  assert.deepEqual(errors,[]);
  console.log('PASS original work disclosure, touch tap, pinch in/out, parallel touch movement and single-touch orbit');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
