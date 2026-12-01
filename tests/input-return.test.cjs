const {test}=require('node:test'),assert=require('node:assert/strict'),C=require('../src/core'),E=require('../src/expanded'),D=require('../src/domino-model'),Exchange=require('../src/conway-exchange');
const node=(id,type,x=0,y=0,extra={})=>({id,type,x,y,...extra});
const wire=(id,a,b,port=0,dir='in')=>({id,a:{node:a,dir:'out',port:0},b:{node:b,dir,port}});
function returningGate(bits=1,value=1){
  return C.makeDefinition({nodes:[node('i','input',0,0,{bits}),node('drive','input',0,160,{bits,constant:true,value})],wires:[wire('return','drive','i',0,'out')],definitions:{}},'回流门');
}
function board(definition,bits=1,value=0){
  return {version:1,definitions:{g:definition},nodes:[node('i','input',0,0,{bits,value}),node('g','custom',240,0,{def:'g'}),node('o','output',500,0,{bits})],wires:[wire('in','i','g'),wire('probe','i','o')]};
}
test('an internal drive returns through an input even when the gate has no output',()=>{
  const definition=C.makeDefinition({nodes:[node('i','input'),node('one','nand',250)],wires:[wire('return','one','i',0,'out')],definitions:{}},'与非门回流');
  const source=board(definition),before=C.clone(source);
  for(const useTruthTables of [true,false]){
    const result=C.simulate(source,{},0,{scope:'root',memory:{},useTruthTables});
    assert.deepEqual(result.outputs.o,[1]);assert.deepEqual(result.wires.in,[1]);
    assert.deepEqual(result.portValues['g:in:0'],[1]);assert.deepEqual(result.portValues['i:out:0'],[1]);
    assert.deepEqual(result.values.i,[[0]],'backflow changes the wire, not the stored switch');assert.deepEqual(result.issues,[]);
  }
  assert.deepEqual(E.build(source).leaves.find(p=>p.id==='o'&&p.scope==='root').output,[1]);
  assert.deepEqual(source,before);
  const disconnected=C.clone(source);disconnected.wires=disconnected.wires.filter(w=>w.id!=='in');
  const unconnected=C.simulate(disconnected);assert.deepEqual(unconnected.portValues['g:in:0'],[1]);assert.deepEqual(unconnected.outputs.o,[0]);
});
test('computed return values follow another input and go low without retaining an old high',()=>{
  const definition=C.makeDefinition({nodes:[node('i','input'),node('b','input',0,160),node('not','nand',250)],wires:[wire('a','b','not'),wire('b','b','not',1),wire('return','not','i',0,'out')],definitions:{}},'可变回流');
  const source=board(definition);source.nodes.push(node('b','input',0,160));source.wires.push(wire('b','b','g',1));
  const run=C.createSimulator();
  for(const value of [0,1,0,1,1,0]){
    source.nodes.at(-1).value=value;
    const result=run(source);assert.deepEqual(result.outputs.o,[1-value]);assert.deepEqual(result.portValues['g:in:1'],[value]);assert.deepEqual(result.issues,[]);
  }
});
test('input aliases connect outside branches and unwired sibling boundary ports',()=>{
  const definition=C.makeDefinition({nodes:[node('a','input'),node('b','input',0,160),node('o','output',400)],wires:[wire('alias','a','b',0,'out'),wire('out','a','o')],definitions:{}},'输入直连');
  const source=board(definition);source.nodes.splice(1,0,node('b','input',0,160));source.wires.push(wire('second','b','g',1));
  for(let a=0;a<2;a++)for(let b=0;b<2;b++){
    source.nodes[0].value=a;source.nodes[1].value=b;
    const result=C.simulate(source);assert.deepEqual(result.outputs.o,[a|b]);
    assert.deepEqual(result.portValues['g:in:0'],[a|b]);assert.deepEqual(result.portValues['g:in:1'],[a|b]);
  }
  source.wires=source.wires.filter(w=>w.id!=='second');source.nodes[0].value=1;
  assert.deepEqual(C.simulate(source).portValues['g:in:1'],[1]);
});
test('return drives propagate through nested instances without leaking to siblings or retaining old values',()=>{
  const parent=C.makeDefinition({definitions:{g:returningGate()},nodes:[node('i','input'),node('child','custom',250,0,{def:'g'})],wires:[wire('to-child','i','child')]},'嵌套回流');
  const source=board(parent);source.definitions.inner=returningGate();source.definitions.g.nodes.find(n=>n.id==='child').def='inner';
  source.definitions.idle=C.makeDefinition({nodes:[node('i','input')],wires:[],definitions:{}},'独立输入');
  source.nodes.push(node('other','custom',240,220,{def:'idle'}),node('otherOut','output',500,220));source.wires.push(wire('other-wire','other','otherOut',0,'in'));
  // A zero-output gate's input can be observed using an input-to-input wire.
  source.wires.at(-1).a.dir='in';
  const run=C.createSimulator();assert.deepEqual(run(source).outputs,{o:[1],otherOut:[0]});
  assert.deepEqual(run(source).outputs,{o:[1],otherOut:[0]});assert.ok(run.stats.cacheHits);
  source.definitions.inner.nodes.find(n=>n.id==='drive').value=0;
  assert.deepEqual(run(source).outputs,{o:[0],otherOut:[0]});
});
test('bus returns retain low bits, zero-extend and combine with external high bits',()=>{
  const source=board(returningGate(4,10),8,240),result=C.simulate(source);
  assert.deepEqual(result.outputs.o,C.bitArray(250,8));assert.deepEqual(result.portValues['g:in:0'],C.bitArray(10,4));
  const narrow=board(returningGate(8,128)),back=C.simulate(narrow);assert.deepEqual(back.wires.in,C.bitArray(128,8),'a reverse driver contributes its complete wire width');
  const wide=board(returningGate(128,'1'.repeat(128)),256,0);
  assert.deepEqual(C.simulate(wide).outputs.o,[...Array(128).fill(1),...Array(128).fill(0)]);
});
test('delay returns use the current instance state and next-step sampling remains simultaneous',()=>{
  const definition=C.makeDefinition({nodes:[node('i','input'),node('write','input',0,160),node('d','delay',220)],wires:[wire('return','d','i',0,'out'),wire('write','write','d')],definitions:{}},'延迟回流');
  const source=board(definition);source.nodes.push(node('write','input',0,160,{value:0}));source.wires.push(wire('write','write','g',1));source.delayState={'root/g/d':1};
  assert.deepEqual(C.simulate(source).outputs.o,[1]);assert.equal(C.step(source)['root/g/d'],0);
  source.delayState=C.step(source);assert.deepEqual(C.simulate(source).outputs.o,[0]);
  source.nodes.at(-1).value=1;assert.deepEqual(C.simulate(source).outputs.o,[0]);source.delayState=C.step(source);assert.deepEqual(C.simulate(source).outputs.o,[1]);
});
test('temporary overrides dominate input returns and do not poison cached rows',()=>{
  const source=board(returningGate()),run=C.createSimulator();assert.deepEqual(run(source).outputs.o,[1]);
  source.wireOverrides={in:[0]};assert.deepEqual(run(source).outputs.o,[0]);delete source.wireOverrides;assert.deepEqual(run(source).outputs.o,[1]);
  source.scopedWireOverrides={'root/g':{return:[0]}};assert.deepEqual(run(source).outputs.o,[0]);delete source.scopedWireOverrides;assert.deepEqual(run(source).outputs.o,[1]);
});
test('transient row warnings disappear when a returned input makes the complete circuit settle',()=>{
  const feedback=C.makeDefinition({nodes:[node('i','input'),node('not','nand',200),node('o','output',400)],wires:[wire('a','i','not'),wire('b','i','not',1),wire('back','not','i',0,'out'),wire('out','not','o')],definitions:{}},'反馈反相');
  const source=board(returningGate());source.definitions.feedback=feedback;
  source.nodes.push(node('f','custom',240,200,{def:'feedback'}));source.wires.push(wire('supply','i','f'));
  const result=C.simulate(source);assert.deepEqual(result.outputs.o,[1]);assert.deepEqual(result.issues,[]);
});
test('mode conversion joins input boundaries so actual backflow reaches the external output',()=>{
  const source=board(returningGate());
  const graph=D.flatten(source,{preservePortDirection:true}),output=graph.items.find(p=>p.type==='output');
  assert.ok(graph.drivers.get(output.inputs[0]).some(p=>p.node==='drive'));
  const item=Exchange.exportFunctions(source).functions[0],Parse=require('../src/vendor/conway/logic-parse'),Expand=require('../src/vendor/conway/logic-expand');
  assert.equal(Parse.parse(Expand.instantiateFunction(item,Object.fromEntries(item.inputs.map(p=>[p.name,p.defaultValue])))).expected,1);
});
