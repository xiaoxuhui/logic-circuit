const assert=require('node:assert/strict'),path=require('node:path');
let pw;try{pw=require('playwright');}catch{pw=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));}
process.env.PORT='0';const server=require('../scripts/serve.cjs');
(async()=>{
  if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
  const browser=await pw.chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:960}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto('http://127.0.0.1:'+server.address().port);
    const source={version:1,definitions:{},nodes:[
      {id:'bus',type:'input',x:0,y:0,label:'输入',bits:8,value:170},
      {id:'single',type:'input',x:0,y:180,label:'输入',value:0},
      {id:'out',type:'output',x:500,y:180}],
      wires:[{id:'wire',a:{node:'single',dir:'out',port:0},b:{node:'out',dir:'in',port:0}}]};
    await page.locator('#file-input').setInputFiles({name:'isolated-input-panels.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});
    const original=await page.evaluate(()=>LogicApp.getState());
    async function checkInputs(id){
      await page.waitForFunction(id=>document.querySelectorAll('#'+id+' .input-bus-row').length===2,id,{timeout:30000});
      const rows=page.locator('#'+id+' .input-bus-row');assert.equal(await rows.count(),2);
      const bits=rows.first().locator('[data-input]');assert.equal(await bits.count(),8);
      assert.deepEqual(await bits.allTextContents(),[...'10101010']);
      const rects=await bits.evaluateAll(items=>items.map(item=>({y:item.getBoundingClientRect().y,w:item.getBoundingClientRect().width})));
      assert.ok(rects.every(rect=>rect.y===rects[0].y&&rect.w>=22),'eight bits remain on one row');
      assert.equal(await rows.nth(1).locator('[data-input]').count(),1,'same labels do not merge distinct sources');
    }
    await page.locator('#wireworld-open').click();await checkInputs('wireworld-inputs');
    await page.locator('#wireworld-tick').click();
    await page.waitForFunction(()=>{const s=LogicWireworldView.getStatus();return !s.running&&s.outputs[0]?.value===0;},null,{timeout:30000});
    await page.locator('#wireworld-step').click();
    await page.waitForFunction(()=>LogicWireworldView.getStatus().generation%16===1);
    const before=await page.evaluate(()=>LogicWireworldView.getPattern());
    await page.locator('#wireworld-inputs .input-bus-row').nth(1).locator('button').click();
    await page.waitForFunction(()=>LogicWireworldView.getStatus().inputs.find(p=>p.id==='root/single:0').value===1);
    const after=await page.evaluate(()=>LogicWireworldView.getPattern());
    assert.equal(after.generation,before.generation);assert.deepEqual(after.cells,before.cells);
    assert.equal(after.pendingInputs['root/single:0'],1);
    await page.locator('#wireworld-tick').click();
    await page.waitForFunction(()=>{const s=LogicWireworldView.getStatus();return !s.running&&s.outputs[0]?.value===1;},null,{timeout:30000});
    assert.ok(await page.evaluate(g=>LogicWireworldView.getStatus().generation>g,before.generation));
    await page.locator('#wireworld-close').click();
    await page.locator('#life-open').click();await checkInputs('life-inputs');
    await page.locator('#life-next').click();await page.waitForFunction(()=>document.getElementById('life-read-at').textContent.includes('代'),null,{timeout:30000});
    const generation=await page.locator('#life-generation').textContent();
    await page.locator('#life-inputs .input-bus-row').nth(1).locator('.signal-switch').click();
    await page.waitForFunction(()=>document.querySelectorAll('#life-inputs .input-bus-row')[1].querySelector('.signal-switch').textContent==='1');
    assert.equal(await page.locator('#life-generation').textContent(),generation,'Life edits its existing world at the safe phase');
    await page.locator('#life-next').click();await page.waitForFunction(()=>document.querySelector('#life-outputs .signal-switch')?.textContent==='1',null,{timeout:30000});
    await page.locator('#life-close').click();
    await page.locator('#domino-open').click();await checkInputs('domino-inputs');await page.locator('#domino-close').click();
    assert.deepEqual(await page.evaluate(()=>LogicApp.getState()),original);
    assert.deepEqual(errors,[]);
    console.log('PASS isolated panels: all inputs, duplicate labels, eight-bit rows; live Wireworld/Life edits preserve generation; full-sample tick; source save untouched');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
