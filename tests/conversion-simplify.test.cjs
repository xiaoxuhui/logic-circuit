const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../src/core'),K=require('../src/wireworld-compile'),W=require('../src/wireworld-model'),M=require('../src/minecraft-model'),G=require('../src/golly-export'),Life=require('../src/conway-life'),D=require('../src/domino-model');
const node=(id,type,x=0,value=0)=>({id,type,x,y:0,...(type==='input'?{value}:{})}),wire=(id,a,b,port=0)=>({id,a:{node:a,dir:'out',port:0},b:{node:b,dir:'in',port}});
const doubleNot=value=>({version:1,definitions:{},nodes:[node('i','input',0,value),node('a','nand',200),node('b','nand',400),node('o','output',600)],wires:[wire('a','i','a'),wire('aa','i','a',1),wire('b','a','b'),wire('bb','a','b',1),wire('o','b','o')]});
test('Wireworld switch retains both NANDs when off and preserves native results in both states',()=>{
  for(const value of [0,1])for(const simplify of [true,false]){
    const source=doubleNot(value),before=C.clone(source),board=K.build(source,{simplify}),world=new W.World(K.activate(board));
    assert.equal(board.modules.length,simplify?0:2);let result;
    for(let generation=0;generation<=board.maxReady+16;generation++){const p=board.outputs[0];if(generation>=p.ready&&generation%16===p.phase)result=Number(world.get(p.x,p.y)===W.HEAD);world.step(false);}
    assert.equal(result,value);assert.deepEqual(source,before);
  }
});
test('Minecraft switch controls removal without bypassing the physical NAND or OR/NOT implementations',()=>{
  for(const basis of ['nand','or-not'])for(const simplify of [true,false]){
    const source=doubleNot(0),before=C.clone(source),graph=M.compile(source,{simplify});assert.equal(graph.optimization.renderedNands,simplify?0:2);
    const model=M.build(source,()=>{},{basis,simplify});assert.deepEqual(model.unrouted,[]);
    for(const value of [false,true,false]){if(model.world.cells.get(model.levers[0].key).on!==value)model.simulation.toggle(model.levers[0].key);for(let tick=0;tick<180;tick++)model.simulation.step();assert.equal(model.world.cells.get(model.lamps[0].key).on,value);}
    assert.deepEqual(source,before);
  }
});
test('Life switch preserves raw NAND expressions when off and computes both input rows from native cells',()=>{
  const ship=[[0,0],[3,0],[4,1],[0,2],[4,2],[1,3],[2,3],[3,3],[4,3]];
  for(const value of [0,1])for(const simplify of [true,false]){
    const source=doubleNot(value),before=C.clone(source),pattern=G.buildPattern(source,{loop:true,simplify});
    assert.equal(pattern.gates.length,simplify?0:2);
    const world=new Life.World(pattern.cells);world.advance(pattern.generation);const p=pattern.outputs[0];
    assert.equal(Number(ship.every(([x,y])=>world.get(p.x+x,p.y+y))),value);assert.deepEqual(source,before);
  }
});
test('Domino switch retains constant-fed logic while preserving actual toppling output',()=>{
  const source={version:1,definitions:{},nodes:[node('g','nand'),node('o','output',400)],wires:[wire('out','g','o')]},before=C.clone(source),sizes=[];
  for(const simplify of [true,false]){const board=D.build(source,{simplify}),sim=new D.Simulator(board);sizes.push(board.bones.length);sim.run();assert.equal(sim.status().outputs[0].value,1);}
  assert.ok(sizes[1]>sizes[0]);assert.deepEqual(source,before);
});
test('Wireworld backups and reset retain the conversion choice independently of the global preference',()=>{
  let last;const controller=W.createController(data=>{if(data.pattern)last=data;},K);
  try{
    controller.handle({type:'convert',state:doubleNot(1),options:{simplify:false}});
    const pattern=last.pattern;assert.equal(pattern.options.simplify,false);
    controller.handle({type:'load',pattern});assert.equal(last.status.conversionOptions.simplify,false);assert.deepEqual(last.pattern.cells,pattern.cells);
    controller.handle({type:'reset'});assert.equal(last.pattern.options.simplify,false);assert.deepEqual(last.pattern.cells,pattern.cells);
  }finally{controller.destroy();}
});
