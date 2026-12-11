const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),G=require('../src/redstone-golly'),Zip=require('../src/billiard-golly'),Presets=require('../src/presets');let pw;
try{pw=require('playwright');}catch{pw=require(path.resolve(path.dirname(process.execPath),'../node_modules/playwright'));}
(async()=>{
  const base=G.compile(Presets.load('xor')),browser=await pw.chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1400,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{errors.push(d.message());await d.dismiss();});await page.goto('https://golly.sourceforge.io/webapp/golly.html',{waitUntil:'networkidle',timeout:45000});await page.waitForFunction(()=>typeof Module._Next==='function');
    const archive=Zip.packageZIP({},{files:[[G.RULE+'.rule',G.ruleText],['Circuit.rle',G.toRLE(base)]]});await page.locator('#upload_file').setInputFiles({name:'redstone-bridge.zip',mimeType:'application/zip',buffer:Buffer.from(archive)});await page.evaluate(()=>on_file_change());await page.waitForTimeout(1000);
    for(let row=0;row<4;row++){
      const pattern={...base,cells:base.cells.map(p=>p.slice()),inputs:base.inputs.map((p,i)=>({...p,value:row>>i&1}))};for(const p of pattern.inputs)pattern.cells.find(c=>c[0]===p.x&&c[1]===p.y)[2]=31+p.value;
      // Only levers change: gates and wires still hold the 00 row's values.
      const text=G.toRLE(pattern);await page.locator('#upload_file').setInputFiles({name:'row-'+row+'.rle',mimeType:'text/plain',buffer:Buffer.from(text)});await page.evaluate(()=>on_file_change());await page.waitForFunction(()=>document.querySelector('#state').options.length===59);
      await page.evaluate(count=>{for(let i=0;i<count;i++)Module._Next();},pattern.settleGenerations);
      const download=page.waitForEvent('download');await page.evaluate(name=>Module.ccall('SaveFile','void',['string'],[name]),'verified-redstone-'+row+'.rle');const saved=fs.readFileSync(await (await download).path(),'utf8');assert.match(saved,/rule = LogicRedstoneBridge-v1/);
      const origin=saved.match(/#CXRLE Pos=(-?\d+),(-?\d+)/)||text.match(/#CXRLE Pos=(-?\d+),(-?\d+)/),body=saved.split('\n@RULE')[0].split('\n').filter(s=>s&&!s.startsWith('#')&&!s.startsWith('x =')).join('');let x=Number(origin[1]),y=Number(origin[2]),output=null;const left=x,target=pattern.outputs[0];
      for(const [,n,s] of body.matchAll(/(\d*)([p-y]?[A-X]|[.bo$!])/g)){const count=Number(n||1);if(s==='$'){y+=count;x=left;}else if(s==='.'||s==='b')x+=count;else if(s!=='!'){const state=s==='o'?1:s.length===1?s.charCodeAt(0)-64:(s.charCodeAt(0)-111)*24+s.charCodeAt(1)-64;if(y===target.y&&x<=target.x&&target.x<x+count)output=state;x+=count;}}
      assert.equal(output,41+((row&1)^(row>>1)), 'Golly native XOR input '+row);assert.deepEqual(errors,[]);
    }
    fs.mkdirSync('tests/artifacts',{recursive:true});await page.screenshot({path:'tests/artifacts/golly-redstone-bridge.png'});console.log('PASS real Golly: all four XOR rows after changing only input cells, routed independent bridges, 59-state custom rule');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
