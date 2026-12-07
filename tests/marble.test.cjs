const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../src/core'),P=require('../src/presets'),M=require('../src/marble-model');
const node=(id,type,x=0,y=0,extra={})=>({id,type,x,y,...extra}),wire=(id,a,b,port=0,dir='in')=>({id,a:{node:a,dir:'out',port:0},b:{node:b,dir,port}});
function check(source,sim){const expected=C.simulate(source).outputs;for(const p of sim.status().outputs)assert.equal(p.value,expected[p.group.slice(5)][p.bit],p.id);}
test('native elastic collisions and mirrors compute every NAND, XOR and full-adder row without core simulation',()=>{
  for(const id of ['nand','xor','adder'])for(let row=0;row<2**P.load(id).nodes.filter(n=>n.type==='input').length;row++){
    const source=P.load(id);source.nodes.filter(n=>n.type==='input').forEach((n,i)=>n.value=row>>i&1);const before=C.clone(source),expected=C.simulate(source).outputs,saved=C.simulate;
    let sim;try{C.simulate=()=>{throw Error('Marbles must compute their own outputs');};sim=new M.Simulator(M.build(source));sim.finish();}finally{C.simulate=saved;}
    assert.equal(sim.complete,true);for(const p of sim.status().outputs)assert.equal(p.value,expected[p.group.slice(5)][p.bit]);assert.deepEqual(source,before);
  }
});
test('nested gates, input backflow, merged nets and unequal bus widths retain their bits',()=>{
  const child=C.makeDefinition(P.load('xor'),'嵌套异或'),source={version:1,definitions:{xor:child},nodes:[node('a','input'),node('b','input',0,180),node('g','custom',250,0,{def:'xor'}),node('o','output',500)],wires:[wire('a','a','g'),wire('b','b','g',1),wire('o','g','o')]};
  for(let row=0;row<4;row++){source.nodes[0].value=row&1;source.nodes[1].value=row>>1;const sim=new M.Simulator(M.build(source));sim.finish();check(source,sim);}
  const bus={version:1,definitions:{},nodes:[node('a','input',0,0,{bits:4,value:10}),node('b','input',0,180,{bits:2,value:3}),node('o','output',500,0,{bits:8})],wires:[wire('a','a','o'),wire('b','b','o')]};const sim=new M.Simulator(M.build(bus));sim.finish();check(bus,sim);assert.equal(sim.inputs.length,6);assert.equal(sim.status().outputs.map(p=>p.value).join(''),'00001011');
  const def=C.makeDefinition({nodes:[node('i','input'),node('one','nand',200)],wires:[wire('back','one','i',0,'out')],definitions:{}},'回流');
  const back={version:1,definitions:{back:def},nodes:[node('i','input'),node('g','custom',250,0,{def:'back'}),node('o','output',500)],wires:[wire('in','i','g'),wire('out','i','o')]};const returned=new M.Simulator(M.build(back));returned.finish();check(back,returned);assert.equal(returned.status().outputs[0].value,1);
});
test('input switches restart only the marble copy and temporary forced signals remain observed',()=>{
  const source=P.load('xor'),before=C.clone(source),sim=new M.Simulator(M.build(source));
  for(const row of [0,1,3,2,0]){for(let bit=0;bit<2;bit++)sim.setInput(sim.inputs[bit].id,row>>bit&1);sim.finish();assert.equal(sim.status().outputs[0].value,(row&1)^(row>>1&1));}
  assert.deepEqual(source,before);assert.throws(()=>sim.setInput(sim.inputs[0].id,2),/0.*1/);
  source.wireOverrides={[source.wires.at(-1).id]:[1]};const forced=new M.Simulator(M.build(source));forced.finish();check(source,forced);
});
test('delay state is supplied between experiments, without pretending it is a physical closed loop',()=>{
  for(const id of ['oscillator','counter4']){
    const source=P.load(id),before=C.clone(source),board=M.build(source),sim=new M.Simulator(board);
    assert.equal(board.delays.length,id==='oscillator'?1:4);
    for(let round=0;round<20;round++){sim.finish();check(source,sim);assert.equal(sim.status().ballCount,sim.status().currentBalls);source.delayState=C.step(source);sim.nextRound();assert.equal(sim.cycle,round+2);assert.equal(sim.tick,0);}
    assert.deepEqual(source.nodes,before.nodes);assert.deepEqual(source.definitions,before.definitions);
  }
});
test('conversion simplification is optional; no supply mechanism exists during a run',()=>{
  const source={version:1,definitions:{},nodes:[node('i','input'),node('a','nand',200),node('b','nand',400),node('o','output',600)],wires:[wire('a','i','a'),wire('aa','i','a',1),wire('b','a','b'),wire('bb','a','b',1),wire('out','b','o')]};
  assert.equal(M.build(source).counts.nand,0);assert.equal(M.build(source).counts.interactions,0);assert.equal(M.build(source,{simplify:false}).counts.nand,2);
  const cycle={version:1,definitions:{},nodes:[node('g','nand')],wires:[wire('feedback','g','g')]};assert.throws(()=>M.build(cycle),/延迟线/);assert.throws(()=>M.build({version:1,definitions:{},nodes:[],wires:[]}),/画布为空/);
});
test('large shared circuits convert without expanding expression trees exponentially',()=>{
  const source=require('./large-expansion-fixture.cjs')(),before=C.countComponents(source),board=M.build(source,{simplify:false});assert.equal(board.counts.nand,before.nand);assert.equal(before.nand,30000);assert.ok(board.stages.length<before.nand*20);const sim=new M.Simulator(board);sim.finish();assert.ok(sim.complete);
});
test('zoomed-out views include balls beyond rail 200 and preserve totals when pixels coincide',()=>{
  const tracks=4096,board={initial:Array.from({length:tracks},(_,id)=>({id,value:1})),inputs:[],outputs:[],delays:[],tracks,endAt:2,stages:[{type:'hold',x:0,width:2}]},sim=new M.Simulator(board);
  const full=sim.status({start:0,count:tracks});assert.equal(full.particles.length,tracks);assert.equal(full.particles.at(-1).y,(tracks-1)*16);
  const overview=sim.status({start:0,count:tracks,resolution:100});assert.equal(overview.particles.reduce((n,p)=>n+(p.count||1),0),tracks);assert.ok(overview.particles.length<1000);assert.ok(overview.particles.some(p=>p.y>200*16));
  assert.equal(sim.tick,0);assert.equal(sim.ballCount,tracks);
});
