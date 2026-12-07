const {test}=require('node:test'),assert=require('node:assert/strict'),P=require('../src/billiard-physics'),M=require('../src/marble-model'),Presets=require('../src/presets');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,`${a} != ${b}`);
test('paper interaction and crossover use fixed mirrors, conserve balls and energy for every input',()=>{
  for(const type of ['swap','interaction'])for(const mask of type==='swap'?[0,1,2,3]:[0,2,4,6]){
    const c=P.cell(type,mask),expected=type==='swap'?((mask&1)<<1)|((mask&2)>>1):({0:0,2:8,4:1,6:6})[mask];
    assert.equal(c.output,expected);assert.deepEqual(c.walls,P.geometry(type).walls);
    const ids=c.trace[0].balls.map(p=>p.id);
    for(const state of c.trace){assert.deepEqual(state.balls.map(p=>p.id),ids);near(state.balls.reduce((s,p)=>s+(p.vx*p.vx+p.vy*p.vy)/2,0),ids.length);}
    if(mask===(type==='swap'?3:6))assert.equal(c.ballCollisions,2);
  }
});
test('equal-mass collision exchanges velocities and reverses without losing information',()=>{
  const world=new P.World([{id:0,x:0,y:0,vx:1,vy:1},{id:1,x:0,y:16,vx:1,vy:-1}],[]);
  world.advance(8);assert.equal(world.ballCollisions,1);assert.deepEqual(world.balls.map(p=>p.vy),[-1,1]);near(world.energy(),2);
  for(const type of ['swap','interaction']){
    const c=P.cell(type,type==='swap'?3:6),start=P.sample(c,.25),end=P.sample(c,c.width-.25),reverse=new P.World(end.balls.map(p=>({...p,vx:-p.vx,vy:-p.vy})),c.walls);
    reverse.advance(c.width-.5);
    reverse.balls.forEach(p=>{const q=start.balls.find(q=>q.id===p.id);near(p.x,q.x);near(p.y,q.y);near(p.vx,-q.vx);near(p.vy,-q.vy);});
  }
});
test('complete generated NAND hardware agrees with uncached hard-disk physics, including crossings and garbage',()=>{
  for(let row=0;row<4;row++){
    const source=Presets.load('nand');source.nodes.filter(p=>p.type==='input').forEach((p,i)=>p.value=row>>i&1);
    const board=M.build(source),walls=M.layout(board,{minX:0,maxX:board.endAt,start:0,count:board.tracks}).walls;
    const initial=board.initial.flatMap((p,i)=>p.value?[{id:i,x:0,y:i*16,vx:1,vy:-1}]:[]),world=new P.World(initial,walls),fast=new M.Simulator(board);
    // Include actual collisions, mirror contacts, stage transitions and final detectors.
    const times=[.25,7.25,8.25,...board.stages.slice(1).map(s=>s.x+.25),board.endAt].sort((a,b)=>a-b);
    for(const t of times){
      world.advance(t-world.time);fast.advanceTo(t);const positions=fast.status({start:0,count:board.tracks}).particles.sort((a,b)=>a.y-b.y),native=world.balls.slice().sort((a,b)=>a.y-b.y);
      assert.equal(positions.length,initial.length);
      positions.forEach((p,i)=>{near(p.x,native[i].x);near(p.y,native[i].y);near(p.vx,native[i].vx);near(p.vy,native[i].vy);});
    }
    assert.equal(fast.ballCollisions,world.ballCollisions);assert.equal(fast.reflections,world.reflections);
    assert.equal(fast.status().outputs[0].value,Number(row!==3));near(world.energy(),initial.length);
    assert.equal(world.balls.length,initial.length);if(row)assert.ok(world.balls.length>fast.status().outputs.filter(p=>p.value).length);
  }
});
