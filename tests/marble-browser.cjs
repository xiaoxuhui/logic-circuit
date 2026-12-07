function zipText(bytes,name){let p=0;while(bytes.readUInt32LE(p)===0x04034b50){const size=bytes.readUInt32LE(p+18),n=bytes.readUInt16LE(p+26),extra=bytes.readUInt16LE(p+28);if(bytes.subarray(p+30,p+30+n).toString()===name)return bytes.subarray(p+30+n+extra,p+30+n+extra+size).toString();p+=30+n+extra+size;}throw Error('Missing ZIP file: '+name);}
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs'),P=require('../src/presets');let pw;
try{pw=require('playwright');}catch{pw=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));}
process.env.PORT='0';const server=require('../scripts/serve.cjs');
(async()=>{
  if(!server.listening)await new Promise(resolve=>server.once('listening',resolve));
  const browser=await pw.chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1500,height:1000}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('http://127.0.0.1:'+server.address().port);
    async function load(source){await page.locator('#file-input').setInputFiles({name:'independent-marble.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(source))});await page.waitForFunction(()=>document.getElementById('file-input').value==='');}
    async function open(){await page.locator('#marble-open').click();await page.waitForFunction(()=>LogicMarbleView.getStatus().ready||document.getElementById('marble-message').classList.contains('error'));assert.ok(await page.evaluate(()=>LogicMarbleView.getStatus().ready),await page.locator('#marble-message').textContent());}
    async function finish(){const previous=await page.evaluate(()=>{const s=LogicMarbleView.getStatus();return {cycle:s.cycle,next:s.complete&&s.delays.length>0};});await page.locator('#marble-settle').click();await page.waitForFunction(previous=>{const s=LogicMarbleView.getStatus();return s.complete&&(!previous.next||s.cycle>previous.cycle);},previous);}
    await load(P.load('adder'));const original=await page.evaluate(()=>LogicApp.getState());await open();
    assert.equal(await page.locator('#marble-inputs [data-input]').count(),3);
    const converted=await page.evaluate(()=>JSON.stringify(LogicMarbleView.getBoard()));
    await page.locator('#marble-fit').click();await page.waitForFunction(()=>LogicMarbleView.getStatus().camera.scale<.7&&LogicMarbleView.getStatus().rendering.visibleNodes>0);
    assert.equal(await page.evaluate(()=>JSON.stringify(LogicMarbleView.getBoard())),converted);
    const overview=await page.evaluate(()=>{const c=document.getElementById('marble-canvas'),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let structure=0,placeholder=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i]>100&&pixels[i+1]>110&&pixels[i+2]>120)structure++;if(pixels[i]===35&&pixels[i+1]===51&&pixels[i+2]===65)placeholder++;}return {structure,placeholder};});
    assert.ok(overview.structure>100);assert.equal(overview.placeholder,0);fs.mkdirSync(path.resolve('tests/artifacts'),{recursive:true});await page.screenshot({path:path.resolve('tests/artifacts/billiard-overview.png')});
    await page.locator('#marble-follow').click();
    for(let row=0;row<8;row++){
      for(let bit=0;bit<3;bit++)if((await page.evaluate(()=>LogicMarbleView.getStatus().inputs))[bit].value!==(row>>bit&1)){
        await page.locator('#marble-inputs [data-input]').nth(bit).click();await page.waitForFunction(({bit,value})=>LogicMarbleView.getStatus().inputs[bit].value===value,{bit,value:row>>bit&1});
      }
      await finish();const total=(row&1)+(row>>1&1)+(row>>2&1);assert.deepEqual(await page.evaluate(()=>LogicMarbleView.getStatus().outputs.map(p=>p.value)),[total&1,total>>1]);
    }
    await page.locator('#marble-golly-name').fill('台球碰撞测试');
    for(const name of ['台球碰撞测试.zip','台球碰撞测试 (2).zip']){
      const downloaded=page.waitForEvent('download');await page.locator('#marble-golly-export').click();const file=await downloaded;assert.equal(file.suggestedFilename(),name);const rle=zipText(fs.readFileSync(await file.path()),'Circuit.rle');assert.match(rle,/\n@RULE LogicBilliard-v1\n/);assert.match(rle,/rule = LogicBilliard-v1/);assert.match(rle,/#C INPUT A bit 0 = 1/);
      const restored=JSON.parse(require('../src/conway-exchange').readGollySave(rle));assert.ok(restored.nodes.filter(p=>p.type==='input').every(p=>p.value===1));await page.waitForFunction(()=>document.getElementById('marble-golly-feedback').textContent.includes('已导出'));
    }
    assert.deepEqual(await page.evaluate(()=>LogicApp.getState()),original);
    await page.context().route('https://golly.sourceforge.io/webapp/golly.html',route=>route.fulfill({contentType:'text/html',body:'<title>Independent Golly link check</title>'}));const popup=page.waitForEvent('popup');await page.locator('#marble-golly-open').click();const destination=await popup;await destination.waitForLoadState();assert.equal(destination.url(),'https://golly.sourceforge.io/webapp/golly.html');await destination.close();
    await page.evaluate(()=>{window.savedBilliardWorker=window.Worker;window.Worker=class extends window.savedBilliardWorker{postMessage(data){setTimeout(()=>super.postMessage(data),500);}};});
    await page.locator('#marble-golly-export').click();await page.locator('#marble-golly-export').click();assert.match(await page.locator('#marble-golly-feedback').textContent(),/已取消/);await page.evaluate(()=>window.Worker=window.savedBilliardWorker);
    await page.locator('#marble-reset').click();await page.waitForFunction(()=>LogicMarbleView.getStatus().tick===0);
    await page.locator('#marble-speed').selectOption('4');await page.locator('#marble-run').click();await page.waitForFunction(()=>{const s=LogicMarbleView.getStatus();return s.running&&s.tick>4&&s.particles.length>0;});
    const tick=await page.evaluate(()=>LogicMarbleView.getStatus().tick);await page.waitForFunction(tick=>LogicMarbleView.getStatus().tick>tick+3,tick);await page.locator('#marble-run').click();await page.waitForFunction(()=>!LogicMarbleView.getStatus().running);
    await page.keyboard.press('Control+a');await page.keyboard.press('Backspace');assert.deepEqual(await page.evaluate(()=>LogicApp.getState().nodes),original.nodes);
    const camera=await page.evaluate(()=>LogicMarbleView.getStatus().camera),rect=await page.locator('#marble-canvas').boundingBox();
    await page.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);await page.mouse.down({button:'right'});await page.mouse.move(rect.x+rect.width/2+45,rect.y+rect.height/2+30);await page.mouse.up({button:'right'});
    assert.notEqual((await page.evaluate(()=>LogicMarbleView.getStatus().camera)).x,camera.x);await page.mouse.wheel(0,-160);await page.waitForFunction(scale=>LogicMarbleView.getStatus().camera.scale>scale,camera.scale);
    await page.locator('#marble-follow').click();fs.mkdirSync(path.resolve('tests/artifacts'),{recursive:true});await page.screenshot({path:path.resolve('tests/artifacts/marble-mode.png')});
    await page.locator('#marble-close').click();assert.deepEqual(await page.evaluate(()=>LogicApp.getState()),original);
    await load(P.load('oscillator'));const memory=await page.evaluate(()=>LogicApp.getState());await open();
    for(const value of [0,1,0,1]){await finish();assert.deepEqual(await page.evaluate(()=>LogicMarbleView.getStatus().outputs.map(p=>p.value)),[value]);}
    assert.match(await page.locator('#marble-memory').textContent(),/非物理回环/);await page.keyboard.press('Escape');await page.waitForFunction(()=>!LogicMarbleView.getStatus().active);assert.deepEqual(await page.evaluate(()=>LogicApp.getState()),memory);
    const bus={version:1,definitions:{},nodes:[{id:'i',type:'input',bits:8,value:170,x:0,y:0},{id:'o',type:'output',bits:8,x:400,y:0}],wires:[{id:'w',a:{node:'i',dir:'out',port:0},b:{node:'o',dir:'in',port:0}}]};await load(bus);await open();assert.equal(await page.locator('#marble-inputs .input-bus-row').count(),1);assert.equal(await page.locator('#marble-inputs [data-input]').count(),8);await finish();assert.match(await page.locator('#marble-outputs').textContent(),/10101010.*170/);await page.locator('#marble-close').click();
    bus.displayFormat='hex';await load(bus);await open();await finish();assert.match(await page.locator('#marble-outputs').textContent(),/0xAA/);await page.locator('#marble-close').click();
    bus.displayFormat='unsigned';bus.nodes[0].value=3;bus.nodes.forEach(n=>n.fractionBits=2);await load(bus);await open();await finish();assert.match(await page.locator('#marble-outputs').textContent(),/0\.75/);await page.locator('#marble-close').click();
    const fallback=await browser.newPage();await fallback.addInitScript(()=>{const NativeWorker=window.Worker;window.Worker=class extends NativeWorker{constructor(url,options){if(/marble-worker|billiard-golly-worker/.test(String(url)))throw Error('isolated worker fallback');super(url,options);}};});await fallback.goto('http://127.0.0.1:'+server.address().port);await fallback.locator('#marble-open').click();await fallback.waitForFunction(()=>LogicMarbleView.getStatus().ready);await fallback.locator('#marble-settle').click();await fallback.waitForFunction(()=>LogicMarbleView.getStatus().complete);const fallbackDownload=fallback.waitForEvent('download');await fallback.locator('#marble-golly-export').click();assert.match(zipText(fs.readFileSync(await (await fallbackDownload).path()),'Circuit.rle'),/\n@RULE LogicBilliard-v1\n/);await fallback.locator('#marble-close').click();await fallback.close();
    assert.deepEqual(errors,[]);console.log('PASS marbles: auto-conversion, all adder rows, real moving balls, pause/step, state between experiments, bus row, pan/zoom, Esc, worker fallback, source save untouched');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);server.close();process.exitCode=1;});
