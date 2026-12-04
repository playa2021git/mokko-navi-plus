const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');

(async()=>{
 const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1500,height:950}}),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(process.env.APP_URL||'http://127.0.0.1:8765/');
  const summary=await page.evaluate(()=>{
   const same=(a,b)=>Math.abs(a-b)<1e-6;
   const labels=lines=>lines.map(l=>(l.origin?'右から ':'左から ')+mm(l.distance)+' mm');
   let boardsChecked=0,threePieceRows=0;
   function checkBoard(b,gap,fixedThree=false){
    const lines=stockMeasureLines(b);
    if(b.placed.length===3)threePieceRows++;
    if(fixedThree&&b.placed.length===3){
     const [a,c,d]=b.placed;
     if(a.x!==0||!same(c.x,a.len+gap)||!same(d.x+d.len,b.w))throw Error('three-piece placement');
     if(lines.length!==4||lines.filter(l=>l.origin!==0).length!==1)throw Error('three-piece datums');
    }
    if(lines.some(l=>l.mark<=0||l.mark>=b.w||l.distance!==Math.abs(l.origin-l.mark)))throw Error('invalid measurement');
    for(const [i,p] of b.placed.entries()){
     if(i&&p.x<b.placed[i-1].x+b.placed[i-1].len+gap-1e-6)throw Error('kerf overlap');
     for(const mark of [p.x,p.x+p.len]){
      if(same(mark,0)||same(mark,b.w))continue;
      const fromRight=p.endE||(p.fromRight&&!p.endS);
      if(!lines.some(l=>same(l.mark,mark)&&l.origin===(fromRight?b.w:0)))throw Error('missing finish line');
     }
    }
    boardsChecked++;
   }
   function checkViews(ps){
    const expected=nest(ps).boards.flatMap(b=>labels(stockMeasureLines(b)));
    const stock=document.createElement('div');
    stock.innerHTML=manufacturingSheet(ps);
    const all=[...stock.querySelectorAll('text')];
    const printed=all.map(t=>t.textContent).filter(t=>/^(左|右)から [\d.]+ mm$/.test(t));
    if(JSON.stringify(printed)!==JSON.stringify(expected))throw Error('printed measurements differ');
    if(all.some(t=>t.textContent==='600'||Number(t.getAttribute('y'))>290))throw Error('print total or overflow');
    const drawn=[],fill=CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText=function(text,...args){
     if(this.canvas.id==='drawCv')drawn.push(text);
     return fill.call(this,text,...args);
    };
    try{
     goScreen('draw',true);
     if(state.screen!=='draw')throw Error('default geometry blocked');
     drawSheet();
    }finally{CanvasRenderingContext2D.prototype.fillText=fill;}
    if(drawn.includes('600'))throw Error('screen total');
    const screen=drawn.filter(t=>/^(左|右)から [\d.]+ mm$/.test(t));
    if(JSON.stringify(screen)!==JSON.stringify(expected))throw Error('screen measurements differ');
   }
   let worksChecked=0;
   for(const key of Object.keys(WORKS))for(const gap of [5,10]){
    chooseWork(key,true,gap);
    const ps=parts(),layout=nest(ps);
    if(layout.left.length){
     if(gap===5)throw Error(key+' default stock does not fit');
     continue;
    }
    layout.boards.forEach(b=>checkBoard(b,gap));
    checkViews(ps);
    worksChecked++;
    for(const d of WORKS[key].dims){
     for(const value of [d.min,d.max]){
      state.dims={[d.k]:value};
      const edited=nest(parts());
      if(!edited.left.length)edited.boards.forEach(b=>checkBoard(b,gap));
     }
    }
   }
   chooseWork('K',true);state.kSplit=true;state.bookend=true;
   nest(parts()).boards.forEach(b=>checkBoard(b,state.gap));
   checkViews(parts());

   // The uploaded example had four finish lines, including two sides of a 10 mm kerf.
   chooseWork('I',true,10);
   state.paperStock=false;
   state.dims={H:230};
   state.nestBoard={bo:'A',L:'A',R:'B',dv:'B',sh:'B',b1:'C',b2:'C'};
   state.nestX={bo:0,L:370,R:0,dv:240,sh:468};
   const ps=parts(),sample=nest(ps).boards.find(b=>b.id==='B');
   checkBoard(sample,10,true);
   checkViews(ps);
   const legacySample=labels(stockMeasureLines(sample));
   chooseWork('F',true);
   const paired=labels(stockMeasureLines(nest(parts()).boards[1]));

   function checkFinishMarks(expected){
    const print=document.createElement('div');
    print.innerHTML=manufacturingSheet(parts());
    const printed=[...print.querySelectorAll('[data-teacher-finish]')].map(mark=>{
     const x=Number(mark.querySelector('polyline').getAttribute('points').split(',')[0]);
     return [mark.dataset.teacherFinish,Math.round((x-22)/.28)];
    });
    if(JSON.stringify(printed)!==JSON.stringify(expected))throw Error('wrong teacher-finish lines: '+JSON.stringify(printed));
    const stroke=CanvasRenderingContext2D.prototype.stroke;
    let count=0;
    CanvasRenderingContext2D.prototype.stroke=function(...args){
     if(this.canvas.id==='drawCv'&&this.strokeStyle==='#ffda32')count++;
     return stroke.apply(this,args);
    };
    try{
     goScreen('draw',true);
     drawSheet();
    }finally{CanvasRenderingContext2D.prototype.stroke=stroke;}
    if(count!==printed.length)throw Error('teacher-finish lines differ between screen and print');
    if(!print.textContent.includes('先生に丸のこ盤')||!$('dfoot').textContent.includes('先生に丸のこ盤'))
     throw Error('missing teacher-finish instructions');
   }
   chooseWork('A',true);
   checkFinishMarks([['bo',260],['sh',260]]);
   state.drawZoom='C';drawSheet();
   if($('dfoot').querySelector('.teacher-finish'))throw Error('finish instructions shown on stock without marked cuts');
   state.nestX.bo=10;
   checkFinishMarks([['bo',10],['bo',270],['sh',260]]);
   chooseWork('D',true);
   checkFinishMarks([['bo',230],['dv',235],['sh',370]]);
   return {worksChecked,boardsChecked,threePieceRows,sample:legacySample,paired};
  });
  assert.deepEqual(summary.sample,['左から 230 mm','左から 240 mm','左から 458 mm','右から 125 mm']);
  assert.deepEqual(summary.paired,['左から 138 mm','左から 143 mm','左から 293 mm','右から 138 mm','右から 143 mm','右から 293 mm']);
  assert(summary.worksChecked>=12);
  assert(summary.threePieceRows>10);
  assert.deepEqual(errors,[]);
  console.log('PASS stock datums and teacher-finish lines on screen and print',summary);
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
