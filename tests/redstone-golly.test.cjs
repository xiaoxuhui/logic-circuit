const {test}=require('node:test'),assert=require('node:assert/strict'),G=require('../src/redstone-golly'),P=require('../src/presets'),C=require('../src/core');
const key=(x,y)=>x+','+y,offsets=[[0,0],[0,-1],[1,0],[0,1],[-1,0]];
function parseRule(text){const section=text.split('@TABLE')[1].split('@COLORS')[0],vars=new Map(),rules=[];for(const line of section.split('\n').map(s=>s.trim()))if(line.startsWith('var ')){const [,name,values]=line.match(/^var (\w+)=\{([\d,]+)\}$/);vars.set(name,new Set(values.split(',').map(Number)));}else if(/^\w+,/.test(line))rules.push(line.split(',').map(s=>/^\d+$/.test(s)?Number(s):s));const cache=new Map();return n=>{const k=n.join(',');if(cache.has(k))return cache.get(k);let result=n[0];for(const row of rules)if(row.slice(0,5).every((s,i)=>typeof s==='number'?s===n[i]:vars.get(s).has(n[i]))){result=row[5];break;}cache.set(k,result);return result;};}
const next=parseRule(G.ruleText);
function world(pattern){const cells=new Map(pattern.cells.map(([x,y,s])=>[key(x,y),s]));let frontier=new Set(cells.keys());return {cells,set(x,y,s){cells.set(key(x,y),s);for(const [dx,dy] of offsets)if(cells.has(key(x+dx,y+dy)))frontier.add(key(x+dx,y+dy));},step(){const changes=[];for(const k of frontier){const [x,y]=k.split(',').map(Number),old=cells.get(k),value=next(offsets.map(([dx,dy])=>cells.get(key(x+dx,y+dy))||0));if(value!==old)changes.push([k,value]);}frontier=new Set();for(const [k,s] of changes){cells.set(k,s);const [x,y]=k.split(',').map(Number);for(const [dx,dy] of offsets)if(cells.has(key(x+dx,y+dy)))frontier.add(key(x+dx,y+dy));}return changes.length;},settle(limit=10000){for(let i=0;i<limit;i++)if(!this.step())return;throw Error('Digital CA did not settle');}};}
test('bridge states exactly encode up/right 00,01,10,11 and each channel ignores changes on the other',()=>{
  for(const previous of [43,44,45,46])for(let up=0;up<2;up++)for(let right=0;right<2;right++){
    assert.equal(G.bridgeState(up,right),43+right+2*up);
    const state=next([previous,0,0,15+up,31+right]);assert.equal(state,G.bridgeState(up,right));assert.equal(G.output(state,0),right);assert.equal(G.output(state,3),up);
    // Forward destinations see their own channel, not the bridge's whole state.
    assert.equal(next([1,0,0,0,state]),1+right);assert.equal(next([15,0,0,state,0]),15+up);
  }
});
test('other crossing orientations also preserve both bits for all combinations',()=>{
  for(let orientation=0;orientation<4;orientation++)for(let v=0;v<2;v++)for(let h=0;h<2;h++){
    const horizontal=orientation&1?2:0,vertical=orientation&2?1:3,n=[43+4*orientation,0,0,0,0];
    n[horizontal===0?4:2]=1+((1<<horizontal)-1)*2+h;n[vertical===3?3:1]=1+((1<<vertical)-1)*2+v;
    const s=next(n);assert.equal(s,43+4*orientation+h+2*v);assert.equal(G.output(s,horizontal),h);assert.equal(G.output(s,vertical),v);
  }
});
test('native exported rule follows changing inputs for NAND, XOR and a full adder with routed bridge cells',()=>{
  for(const name of ['nand','xor','adder']){
    const source=P.load(name),before=C.clone(source),pattern=G.compile(source),ca=world(pattern);assert.ok(pattern.bridges>0);
    for(let row=0;row<2**pattern.inputs.length;row++){
      pattern.inputs.forEach((p,i)=>{ca.set(p.x,p.y,31+(row>>i&1));source.nodes.find(n=>p.id==='root/'+n.id+':'+p.bit).value=row>>i&1;});ca.settle(pattern.settleGenerations);
      const expected=C.simulate(source).outputs;for(const p of pattern.outputs)assert.equal(ca.cells.get(key(p.x,p.y)),41+expected[p.id.split('/').at(-1).split(':')[0]][p.bit],name+' input row '+row);
    }
    assert.deepEqual(before,P.load(name));
  }
});
test('delay self-feedback is a real, consistently initialized closed path',()=>{
  const source={version:1,definitions:{},nodes:[{id:'d',type:'delay',x:0,y:0},{id:'o',type:'output',x:300,y:0}],wires:[{id:'w',a:{node:'d',dir:'out',port:0},b:{node:'d',dir:'in',port:0}},{id:'o',a:{node:'d',dir:'out',port:0},b:{node:'o',dir:'in',port:0}}],delayState:{'root/d':1}},pattern=G.compile(source),ca=world(pattern);
  for(let i=0;i<100;i++){ca.step();assert.equal(ca.cells.get(key(pattern.outputs[0].x,0)),42);}assert.equal(pattern.delays,1);
});
test('multi-state RLE carries the bridge rule and all ports, with no changes to the source',()=>{
  const source=P.load('adder'),before=C.clone(source),p=G.compile(source),text=G.toRLE(p);assert.match(text,/rule = LogicRedstoneBridge-v1/);assert.match(text,/\n@RULE LogicRedstoneBridge-v1/);assert.match(text,/#C INPUT/);assert.match(text,/#C OUTPUT/);assert.match(text,/not Minecraft geometry/);assert.deepEqual(source,before);
});
