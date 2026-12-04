const assert=require('node:assert/strict'),path=require('node:path');let pw;
try{pw=require('playwright');}catch{pw=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));}
process.env.PORT='0';const server=require('../scripts/serve.cjs');
(async()=>{
  if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
  const browser=await pw.chromium.launch({headless:true,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>{
      const NativeWorker=window.Worker;window.conversionRequests=[];
      window.Worker=class extends NativeWorker{
        constructor(url,options){super(url,options);this.path=String(url);}
        postMessage(data,...args){if(data.options?.simplify!==undefined||data.simplify!==undefined)conversionRequests.push({path:this.path,simplify:data.options?.simplify??data.simplify});return super.postMessage(data,...args);}
      };
    });
    await page.goto('http://127.0.0.1:'+server.address().port);
    const button=page.locator('#conversion-simplify');assert.equal(await button.textContent(),'自动化简：开');
    const source={version:1,definitions:{},nodes:[{id:'g',type:'nand',x:0,y:0},{id:'o',type:'output',x:400,y:0}],wires:[{id:'out',a:{node:'g',dir:'out',port:0},b:{node:'o',dir:'in',port:0}}]};
    await page.locator('#file-input').setInputFiles({name:'independent-conversion-toggle.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('logic-workshop-v1')||'{}').nodes?.some(n=>n.id==='g'));
    const before=await page.evaluate(()=>LogicApp.getState());
    await button.click();assert.equal(await button.getAttribute('aria-pressed'),'false');await page.reload();
    assert.equal(await button.textContent(),'自动化简：关');assert.equal(await page.evaluate(()=>LogicApp.getConversionOptions().simplify),false);
    async function enter(id,worker,ready){
      const count=await page.evaluate(()=>conversionRequests.length);await page.locator('#'+id+'-open').click();
      await page.waitForFunction(({count,worker})=>conversionRequests.slice(count).some(p=>p.path.includes(worker)&&p.simplify===false),{count,worker},{timeout:30000});
      await page.waitForFunction(ready,null,{timeout:30000});await page.locator('#'+id+'-close').click();
    }
    await enter('domino','domino-model',()=>!document.getElementById('domino-run').disabled);
    await enter('wireworld','wireworld-worker',()=>LogicWireworldView.getStatus().ready&&LogicWireworldView.getPattern().options.simplify===false);
    await enter('life','conway-life-worker',()=>!document.getElementById('life-run').disabled);
    await enter('minecraft','minecraft-model',()=>!LogicMinecraftView.getStatus().loading&&LogicMinecraftView.getStatus().components>0);
    assert.deepEqual(await page.evaluate(()=>LogicApp.getState().nodes),before.nodes);
    const off=await page.evaluate(()=>conversionRequests.filter(p=>p.path.includes('domino-model')).at(-1));assert.equal(off.simplify,false);
    await button.click();const count=await page.evaluate(()=>conversionRequests.length);
    await page.locator('#domino-open').click();await page.waitForFunction(count=>conversionRequests.slice(count).some(p=>p.path.includes('domino-model')&&p.simplify===true),count);
    await page.waitForFunction(()=>!document.getElementById('domino-run').disabled);await page.locator('#domino-close').click();
    assert.deepEqual(await page.evaluate(()=>LogicApp.getState().nodes),before.nodes);assert.deepEqual(errors,[]);
    console.log('PASS conversion toggle: visible state, persisted preference, real options in all four workers, changed domino preparation key, original circuit retained');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
