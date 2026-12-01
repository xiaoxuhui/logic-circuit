const assert=require('node:assert/strict'),path=require('node:path'),C=require('../src/core');
let pw;try{pw=require('playwright');}catch{pw=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));}
process.env.PORT='0';const server=require('../scripts/serve.cjs');
(async()=>{
  if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
  const browser=await pw.chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const wire=(id,a,b,dir='in')=>({id,a:{node:a,dir:'out',port:0},b:{node:b,dir,port:0}});
    const definition=C.makeDefinition({nodes:[{id:'i',type:'input',x:0,y:0},{id:'d',type:'delay',x:250,y:0}],wires:[wire('return','d','i','out')],definitions:{}},'无输出回流');
    const source={version:1,definitions:{g:definition},nodes:[{id:'i',type:'input',x:0,y:0,value:0},{id:'g',type:'custom',def:'g',x:250,y:0},{id:'o',type:'output',x:600,y:0}],wires:[wire('input','i','g'),wire('probe','i','o')],delayState:{'root/g/d':1}};
    await page.goto('http://127.0.0.1:'+server.address().port);
    await page.locator('#file-input').setInputFiles({name:'isolated-input-return.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});
    await page.waitForFunction(()=>LogicApp.getSimulation().outputs.o?.[0]===1);
    assert.equal(await page.locator('[data-node="o"] .single-indicator text').textContent(),'1');
    assert.equal(await page.evaluate(()=>LogicApp.getState().nodes.find(n=>n.id==='i').value),0);
    const before=await page.evaluate(()=>LogicApp.getState());
    await page.locator('#expand').click();
    await page.waitForFunction(()=>LogicApp.getView().expanded&&!LogicApp.getView().pending);
    assert.equal(await page.locator('[data-expanded-node="o"] .digit-cell text').textContent(),'1');
    assert.ok(await page.locator('[data-expanded-wire="input"] .high').count(),'external input wire shows the returned high level');
    await page.locator('#back-to-circuit').click();
    assert.deepEqual(await page.evaluate(()=>LogicApp.getState()),before);
    await page.reload();await page.waitForFunction(()=>LogicApp.getSimulation().outputs.o?.[0]===1);
    assert.equal(await page.evaluate(()=>LogicApp.getState().nodes.find(n=>n.id==='i').value),0);
    assert.deepEqual(errors,[]);
    console.log('PASS input backflow: packaged and expanded output/colour agree; stored input unchanged; reload retains state; independent save only');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
