const {test}=require('node:test'),assert=require('node:assert/strict'),G=require('../src/billiard-golly'),P=require('../src/billiard-physics'),M=require('../src/marble-model'),Presets=require('../src/presets'),Exchange=require('../src/conway-exchange');
// Parse the exported TABLE rather than calling the exporter's transition helper.
function rule(text){const table=text.split('@TABLE')[1].split('@COLORS')[0],vars=new Map(),rules=[];for(const line of table.split('\n').map(s=>s.trim())){if(line.startsWith('var ')){const [,name,list]=line.match(/^var (\w+)=\{([\d,]+)\}$/);vars.set(name,list.split(',').map(Number));}else if(/^\d,/.test(line))rules.push(line.split(',').map(s=>/^\d+$/.test(s)?Number(s):s));}assert.equal(rules.length,16);return n=>{for(const r of rules)if(r.slice(0,9).every((s,i)=>typeof s==='number'?s===n[i]:vars.get(s).includes(n[i])))return r[9];return n[0];};}
const offsets=[[0,0],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]],transition=rule(G.ruleText),key=(x,y)=>x+','+y;
function automaton(cells){
  const fixed=new Map(cells.filter(p=>p[2]===1||p[2]===9).map(([x,y,s])=>[key(x,y),s]));let moving=new Map(cells.filter(p=>p[2]!==1&&p[2]!==9).map(([x,y,s])=>[key(x,y),s]));
  return {step(){const candidates=new Set();for(const k of moving.keys()){const [x,y]=k.split(',').map(Number);for(const [dx,dy] of offsets)candidates.add(key(x+dx,y+dy));}const next=new Map();for(const k of candidates){if(fixed.has(k))continue;const [x,y]=k.split(',').map(Number),n=offsets.map(([dx,dy])=>moving.get(key(x+dx,y+dy))||fixed.get(key(x+dx,y+dy))||0),s=transition(n);if(s)next.set(k,s);}moving=next;},balls(){return [...moving].filter(([,s])=>s>=2&&s<=7).map(([k,s])=>[...k.split(',').map(Number),s]).sort((a,b)=>a[1]-b[1]);},dynamic(){return moving;}};
}
function decode(text){const [pattern]=text.split('\n@RULE'),[,x,y]=pattern.match(/#CXRLE Pos=(-?\d+),(-?\d+)/).map(Number),body=pattern.split('\n').filter(s=>s&&!s.startsWith('#')&&!s.startsWith('x =')).join('');assert.match(body,/^(?:\d*[.A-J$])*!$/);const result=[];let cx=x,cy=y;for(const [,n,s] of body.matchAll(/(\d*)([.A-J$!])/g)){const count=Number(n||1);if(s==='$'){cy+=count;cx=x;}else if(s==='.'){cx+=count;}else if(s!=='!'){for(let i=0;i<count;i++)result.push([cx++,cy,s.charCodeAt(0)-64]);}}return result;}
test('exported Moore rule reproduces every collision and crossover input at each physical integer time',()=>{
  for(const type of ['swap','interaction'])for(const mask of type==='swap'?[0,1,2,3]:[0,2,4,6]){
    const g=P.geometry(type),initial=Array.from({length:g.size},(_,i)=>mask>>i&1?[{id:i,x:0,y:i*16,vx:1,vy:-1}]:[]).flat(),ca=automaton([...g.walls.map(p=>[p.x,p.y,1]),...initial.map(p=>[p.x,p.y,2])]);
    for(let t=0;t<g.width;t++){
      for(let phase=0;phase<3;phase++){ca.step();assert.equal(ca.balls().length,initial.length);}
      // Advance physical dynamics to the following pre-contact sample. The CA
      // handles contacts at the next sample's detect phase, not its stream phase.
      const native=P.sample(P.cell(type,mask),t+1-1e-6).balls.sort((a,b)=>a.y-b.y);
      assert.equal(ca.balls().length,native.length);ca.balls().forEach((p,i)=>{assert.ok(Math.abs(p[0]-native[i].x)<1e-5);assert.ok(Math.abs(p[1]-native[i].y)<1e-5);assert.equal(p[2],native[i].vy<0?2:3);});
    }
  }
});
test('self-contained RLE preserves exact hardware, initial switches, original save, markers and next-state ports',async()=>{
  for(const name of ['nand','oscillator']){
    const source=Presets.load(name),before=JSON.stringify(source),board=M.build(source),progress=[];
    const exported=await G.exportRLE(board,{saveComments:Exchange.gollySaveComments(source),onProgress:p=>progress.push(p.progress)}),cells=decode(exported.text),walls=M.layout(board,{minX:0,maxX:board.endAt,start:0,count:board.tracks}).walls.map(p=>key(p.x,p.y));
    assert.deepEqual(cells.filter(p=>p[2]===1).map(p=>key(p[0],p[1])).sort(),[...new Set(walls)].sort());
    assert.deepEqual(cells.filter(p=>p[2]===2).map(p=>p[1]),board.initial.flatMap((p,i)=>p.value?[i*16]:[]));
    assert.equal(Exchange.readGollySave(exported.text),JSON.stringify(source));assert.match(exported.text,new RegExp('rule = '+G.RULE));assert.match(exported.text,/\n@RULE LogicBilliard-v1\n/);assert.equal(exported.generation,board.endAt*3);assert.ok(progress.length);assert.equal(JSON.stringify(source),before);
    for(const p of board.inputs)assert.match(exported.text,new RegExp('INPUT .* = '+p.value+' at \\(0,'+p.lane*16+'\\)'));
    if(board.delays.length)assert.match(exported.text,/#C NEXT_STATE/);
  }
});
test('actual exported cells and parsed rule compute all four NAND rows with conserved balls and unabsorbed outputs',async()=>{
  const board=M.build(Presets.load('nand'));
  for(let bits=0;bits<4;bits++){
    const inputs=board.inputs.map((p,i)=>({...p,value:bits>>i&1})),out=await G.exportRLE(board,{inputs}),cells=decode(out.text),ca=automaton(cells),count=cells.filter(p=>p[2]===2).length;
    for(let generation=0;generation<out.generation;generation++)ca.step();
    assert.equal(ca.balls().length,count);assert.equal(Number(ca.dynamic().has(key(board.endAt,0))),Number(bits!==3));
    for(let i=0;i<9;i++)ca.step();assert.equal(ca.balls().length,count);
  }
});
test('compatibility ZIP carries a valid rule file, RLE and instructions with standard CRC checksums',async()=>{
  const result=await G.exportRLE(M.build(Presets.load('nand'))),bytes=Buffer.from(G.packageZIP(result)),files=new Map();let pos=0;
  while(bytes.readUInt32LE(pos)===0x04034b50){assert.equal(bytes.readUInt16LE(pos+8),0);const size=bytes.readUInt32LE(pos+18),length=bytes.readUInt16LE(pos+26),extra=bytes.readUInt16LE(pos+28),name=bytes.subarray(pos+30,pos+30+length).toString(),data=bytes.subarray(pos+30+length+extra,pos+30+length+extra+size);assert.equal(require('node:zlib').crc32(data),bytes.readUInt32LE(pos+14));files.set(name,data.toString());pos+=30+length+extra+size;}
  assert.equal(files.get(G.RULE+'.rule'),G.ruleText);assert.equal(files.get('Circuit.rle'),result.text);assert.match(files.get('README.txt'),/Circuit.rle/);assert.equal(bytes.readUInt32LE(pos),0x02014b50);assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
});
module.exports={decode,automaton};
