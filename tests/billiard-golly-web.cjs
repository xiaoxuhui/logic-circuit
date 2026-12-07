// Optional network integration test, using a fresh context and a built-in NAND.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),G=require('../src/billiard-golly'),M=require('../src/marble-model'),Presets=require('../src/presets');let pw;
try{pw=require('playwright');}catch{pw=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));}
(async()=>{
  const source=Presets.load('nand');source.nodes.filter(p=>p.type==='input').forEach((p,i)=>p.value=i===0?1:0);
  const board=M.build(source),exported=await G.exportRLE(board),browser=await pw.chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1400,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());console.error('Golly dialog:',d.message());await d.dismiss();});
    await page.goto('https://golly.sourceforge.io/webapp/golly.html',{waitUntil:'networkidle',timeout:45000});await page.waitForFunction(()=>typeof Module._Next==='function');
    await page.locator('#upload_file').setInputFiles({name:'independent-billiard-nand.zip',mimeType:'application/zip',buffer:Buffer.from(G.packageZIP(exported))});
    // Golly installs the onchange callback when opening its file chooser. Call
    // its public handler directly for this programmatically populated input.
    await page.evaluate(()=>on_file_change());await page.waitForTimeout(1000);
    await page.locator('#upload_file').setInputFiles({name:'Circuit.rle',mimeType:'text/plain',buffer:Buffer.from(exported.text)});await page.evaluate(()=>on_file_change());
    await page.waitForFunction(()=>document.querySelector('#state').options.length===10);await page.screenshot({path:'tests/artifacts/golly-billiard-loaded.png'});
    await page.evaluate(generation=>{for(let i=0;i<generation;i++)Module._Next();},exported.generation);
    const downloaded=page.waitForEvent('download');await page.evaluate(()=>Module.ccall('SaveFile','void',['string'],['verified-billiard.rle']));const file=await downloaded,text=fs.readFileSync(await file.path(),'utf8');
    assert.match(text,/rule = LogicBilliard-v1/);
    const initialOrigin=exported.text.match(/#CXRLE Pos=(-?\d+),(-?\d+)/),origin=text.match(/#CXRLE Pos=(-?\d+),(-?\d+)/)||initialOrigin;
    let x=Number(origin[1]),y=Number(origin[2]),balls=0,output=0;const firstX=x,body=text.split('\n@RULE')[0].split('\n').filter(s=>s&&!s.startsWith('#')&&!s.startsWith('x =')).join('');
    for(const [,n,s] of body.matchAll(/(\d*)([.bA-Jo$!])/g)){const count=Number(n||1);if(s==='$'){y+=count;x=firstX;}else if(s==='.'||s==='b')x+=count;else if(s!=='!'){const state=s==='o'?1:s.charCodeAt(0)-64;if(state>=2&&state<=7){balls+=count;if(y===0&&x<=board.endAt&&x+count>board.endAt)output=1;}x+=count;}}
    assert.equal(balls,2);assert.equal(output,1);assert.deepEqual(errors,[]);fs.mkdirSync('tests/artifacts',{recursive:true});await page.screenshot({path:'tests/artifacts/golly-billiard-verified.png'});console.log('PASS real Golly web: packaged rule loaded, native CA ran '+exported.generation+' generations, NAND 10 -> 1, both balls conserved');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
