(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./core'):root.LogicCore,typeof module==='object'&&module.exports?require('./domino-model'):root.LogicDomino);if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicMarble=api;})(globalThis,function(C,D){
  'use strict';
  function point(rail,t){const p=rail.path,u=1-t;return {x:u*u*u*p[0].x+3*u*u*t*p[1].x+3*u*t*t*p[2].x+t*t*t*p[3].x,y:u*u*u*p[0].y+3*u*u*t*p[1].y+3*u*t*t*p[2].y+t*t*t*p[3].y};}
  function build(source,options={}){
    let graph;try{graph=D.flatten(source,{preservePortDirection:true});}catch(error){if(error.message.includes('反馈环'))throw Error('请在反馈回路中加入延迟线，弹珠仓会在下一拍放行');throw error;}
    const simplify=options.simplify!==false;
    if(!graph.items.length)throw Error('画布为空，请先搭建电路');
    const expressions=new Map(),netCache=new Map(),signals=[],inputPorts=[],delayPorts=[],rootNodes=new Map(source.nodes.map(p=>[p.id,p]));
    const make=(type,inputs=[],extra={})=>{const p={type,inputs,...extra};signals.push(p);return p;};
    const zero=make('source',[],{sourceType:'fixed',value:0,id:'zero',label:'空轨 0'}),one=make('source',[],{sourceType:'fixed',value:1,id:'supply',label:'默认 1 · 供球仓'});
    for(const p of graph.items.filter(p=>p.type==='input'||p.type==='delay').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||(a.sourceX||0)-(b.sourceX||0)||b.bit-a.bit)){
      if(p.constant||p.forced){expressions.set(p,p.value?one:zero);continue;}
      const port={id:p.id,group:p.scope+'/'+p.node,label:p.label,bit:p.bit,value:p.value,fractionBits:rootNodes.has(p.node)&&p.scope==='root'?C.nodeFractionBits(rootNodes.get(p.node),source):0};
      const signal=make('source',[],{...port,sourceType:p.type});expressions.set(p,signal);port.signal=signal;
      (p.type==='delay'?delayPorts:inputPorts).push(port);
    }
    const or=(a,b)=>simplify?(a===zero?b:b===zero?a:a===one||b===one?one:a===b?a:make('or',[a,b])):make('or',[a,b]);
    const net=token=>{if(netCache.has(token))return netCache.get(token);const drivers=(graph.drivers.get(token)||[]).map(p=>expressions.get(p));if(drivers.some(p=>!p))throw Error('弹珠轨道拓扑未就绪');const p=drivers.length?drivers.reduce(or):zero;netCache.set(token,p);return p;};
    for(const p of graph.order){
      if(p.type==='buffer'){expressions.set(p,net(p.inputs[0]));continue;}
      const a=net(p.inputs[0]),b=net(p.inputs[1]);let result;
      if(simplify&&(a===zero||b===zero))result=one;
      else if(simplify&&a===one&&b===one)result=zero;
      else if(simplify&&a===b&&a.type==='nand'&&a.inputs[0]===a.inputs[1])result=a.inputs[0];
      else result=make('nand',[a,b],{id:p.id,label:p.label||'与非门'});
      expressions.set(p,result);
    }
    const outputs=[],delays=[];
    for(const p of graph.items.filter(p=>p.type==='output'||p.type==='delay').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||b.bit-a.bit)){
      const sink=make(p.type==='delay'?'store':'output',[net(p.inputs[0])],{id:p.id+'/sink',label:p.label,bit:p.bit,group:p.scope+'/'+p.node});
      const port={id:p.id,label:p.label,bit:p.bit,group:p.scope+'/'+p.node,signal:sink,fractionBits:rootNodes.has(p.node)&&p.scope==='root'?C.nodeFractionBits(rootNodes.get(p.node),source):0};
      if(p.type==='delay')delays.push({...port,source:expressions.get(p),value:p.value});else outputs.push(port);
    }
    const needed=new Set([...inputPorts.map(p=>p.signal),...delayPorts.map(p=>p.signal)]),stack=[...outputs.map(p=>p.signal),...delays.map(p=>p.signal),...(!simplify?signals.filter(p=>p.type!=='source'):[])];
    if(!outputs.length&&!delays.length)stack.push(...graph.order.map(p=>expressions.get(p)));
    while(stack.length){const p=stack.pop();if(needed.has(p))continue;needed.add(p);stack.push(...p.inputs);}
    if([...needed].some(p=>p.type==='nand'))needed.add(one);
    const nodes=signals.filter(p=>needed.has(p)),ids=new Map(nodes.map((p,i)=>[p,i]));
    for(const p of nodes)p.level=p.type==='source'?0:1+Math.max(...p.inputs.map(q=>q.level));
    const sources=[...nodes.filter(p=>p.type==='source'&&p.sourceType!=='fixed'),...nodes.filter(p=>p.type==='source'&&p.sourceType==='fixed'&&p!==one),...(needed.has(one)?[one]:[])];
    sources.forEach((p,i)=>{p.x=110;p.y=70+i*92;});
    const baseY=sources.at(-1).y,levels=new Map();
    for(const p of nodes)if(p.type!=='source'){if(!levels.has(p.level))levels.set(p.level,[]);levels.get(p.level).push(p);}
    for(const [level,list] of [...levels].sort((a,b)=>a[0]-b[0])){
      list.sort((a,b)=>a.inputs.reduce((s,p)=>s+p.x,0)/a.inputs.length-b.inputs.reduce((s,p)=>s+p.x,0)/b.inputs.length);
      list.forEach((p,i)=>{p.x=330+i*200;p.y=baseY+level*220;});
    }
    const rails=[],outgoing=nodes.map(()=>[]),incoming=nodes.map(()=>[]);
    function rail(from,to,port,kind='data'){
      const a={x:from.x,y:from.y+30},b={x:to.x+(kind==='clock'?0:to.inputs.length===2?(port?25:-25):0),y:to.y-(kind==='clock'?0:34)};
      let path;
      if(kind==='return'){const x=Math.max(from.x,to.x)+100;path=[a,{x,y:a.y+65},{x,y:b.y-65},b];}
      else if(kind==='waste')path=[{x:from.x,y:from.y},{x:from.x+35,y:from.y+10},{x:from.x+70,y:from.y+32},{x:from.x+70,y:from.y+70}];
      else{const distance=Math.max(40,(b.y-a.y)*.45);path=[a,{x:a.x,y:a.y+distance},{x:b.x,y:b.y-distance},b];}
      const result={id:rails.length,from:ids.get(from),to:ids.get(to),port,kind,path,duration:0};
      let length=0,previous=point(result,0);for(let step=1;step<=24;step++){const p=point(result,step/24);length+=Math.hypot(p.x-previous.x,p.y-previous.y);previous=p;}
      result.duration=kind==='return'?48:Math.max(10,Math.ceil(length/14));rails.push(result);outgoing[result.from].push(result.id);if(kind==='data')incoming[result.to].push(result.id);return result;
    }
    for(const p of nodes)if(p.type!=='source')p.inputs.forEach((input,i)=>rail(input,p,i));
    for(const p of nodes)if(p.type==='nand'){p.clock=rail(one,p,0,'clock').id;p.waste=rail(p,p,0,'waste').id;}
    for(const p of nodes){
      if(p.type==='source')p.fireAt=0;
      else{const data=Math.max(...incoming[ids.get(p)].map(id=>nodes[rails[id].from].fireAt+rails[id].duration));p.fireAt=Math.max(data+8,p.clock===undefined?0:rails[p.clock].duration+8);}
    }
    for(const p of delays)p.rail=rail(p.signal,p.source,0,'return').id;
    const serialize=p=>({...p,node:ids.get(p.signal),signal:undefined,source:p.source?ids.get(p.source):undefined});
    const maxX=nodes.reduce((m,p)=>Math.max(m,p.x+150),500),maxY=nodes.reduce((m,p)=>Math.max(m,p.y+120),500),endAt=nodes.reduce((m,p)=>Math.max(m,p.fireAt+(p.waste===undefined?0:rails[p.waste].duration)),1);
    return {nodes:nodes.map(p=>({...p,inputs:p.inputs.map(q=>ids.get(q))})),rails,outgoing,incoming,inputs:inputPorts.map(serialize),delays:delays.map(serialize),outputs:outputs.map(serialize),displayFormat:source.displayFormat||'unsigned',supply:ids.get(one),endAt,bounds:{minX:20,minY:15,maxX,maxY},options:{simplify},counts:{nand:nodes.filter(p=>p.type==='nand').length,or:nodes.filter(p=>p.type==='or').length,delay:delays.length,rails:rails.length}};
  }
  class Heap{
    constructor(){this.items=[];}
    push(event){const a=this.items;let i=a.length;a.push(event);while(i){const parent=(i-1)>>1;if(a[parent].at<=event.at)break;a[i]=a[parent];i=parent;}a[i]=event;}
    peek(){return this.items[0];}
    pop(){const a=this.items,result=a[0],last=a.pop();if(a.length){let i=0;while(i*2+1<a.length){let child=i*2+1;if(child+1<a.length&&a[child+1].at<a[child].at)child++;if(a[child].at>=last.at)break;a[i]=a[child];i=child;}a[i]=last;}return result;}
  }
  class Simulator{
    constructor(board){this.board=board;this.inputs=board.inputs.map(p=>({...p}));this.delays=board.delays.map(p=>({...p}));this.cycle=1;this.reset();}
    reset(lift=false){
      const b=this.board;this.tick=0;this.offset=lift?48:0;this.endAt=b.endAt+this.offset;this.complete=false;this.events=new Heap();this.active=new Map();this.states=new Int8Array(b.nodes.length).fill(-1);this.hits=new Uint8Array(b.nodes.length);this.changes=new Map();
      const values=new Map([...this.inputs.map(p=>[p.node,p.value]),...this.delays.map(p=>[p.source,p.value])]);
      b.nodes.forEach((p,index)=>{
        if(p.type==='source'){this.states[index]=values.get(index)??p.value;this.change(index);this.events.push({at:this.offset,type:'source',node:index});}
        else if(p.type==='nand'){const r=b.rails[p.clock];this.events.push({at:this.offset+p.fireAt-r.duration,type:'depart',rail:r.id});}
        else this.events.push({at:this.offset+p.fireAt,type:'settle',node:index});
      });
      if(lift)for(const p of this.delays)if(p.value)this.events.push({at:0,type:'depart',rail:p.rail});
    }
    change(node){this.changes.set(node,[node,this.states[node],this.hits[node]]);}
    emit(node,at){for(const id of this.board.outgoing[node])if(this.board.rails[id].kind==='data')this.events.push({at,type:'depart',rail:id});}
    advanceTo(target){
      target=Math.min(this.endAt,Math.max(this.tick,target));
      while(this.events.peek()?.at<=target){
        const event=this.events.pop(),b=this.board;
        if(event.type==='source'){if(this.states[event.node])this.emit(event.node,event.at);}
        else if(event.type==='depart'){const rail=b.rails[event.rail];this.active.set(rail.id,{rail:rail.id,start:event.at,end:event.at+rail.duration});this.events.push({at:event.at+rail.duration,type:'arrive',rail:rail.id});}
        else if(event.type==='arrive'){
          const rail=b.rails[event.rail];this.active.delete(rail.id);
          if(rail.kind==='data'){this.hits[rail.to]|=1<<rail.port;this.change(rail.to);}
          else if(rail.kind==='clock'){
            const node=b.nodes[rail.to],blocked=this.hits[rail.to]===3;
            this.states[rail.to]=Number(!blocked);this.change(rail.to);
            if(blocked)this.events.push({at:event.at,type:'depart',rail:node.waste});else this.emit(rail.to,event.at);
          }
        }else if(event.type==='settle'){
          this.states[event.node]=Number(!!this.hits[event.node]);this.change(event.node);if(this.states[event.node])this.emit(event.node,event.at);
        }
      }
      this.tick=target;this.complete=target>=this.endAt&&!this.events.items.length;return this.status();
    }
    step(){return this.advanceTo(this.tick+1);}
    finish(){return this.advanceTo(this.endAt);}
    setInput(id,value){const p=this.inputs.find(p=>p.id===id);if(!p||![0,1].includes(value))throw Error('弹珠输入必须是 0 或 1');p.value=value;this.reset();}
    nextRound(){if(!this.complete)throw Error('请先完成当前一拍');const values=this.delays.map(p=>this.states[p.node]);this.delays.forEach((p,i)=>p.value=values[i]);this.cycle++;this.reset(true);}
    changed(){return this.complete&&this.delays.some(p=>p.value!==this.states[p.node]);}
    status(){return {tick:this.tick,endAt:this.endAt,complete:this.complete,cycle:this.cycle,inputs:this.inputs.map(({id,group,label,bit,value,fractionBits})=>({id,group,label,bit,value,fractionBits})),outputs:this.board.outputs.map(p=>({...p,value:this.states[p.node]<0?null:this.states[p.node]})),delays:this.delays.map(p=>({id:p.id,label:p.label,bit:p.bit,value:p.value,next:this.states[p.node]<0?null:this.states[p.node]})),particles:[...this.active.values()]};}
  }
  function createController(send){
    let sim,timer=null,speed=1;const stop=()=>{clearInterval(timer);timer=null;};
    const emit=(reset=false)=>{send({status:{...sim.status(),running:!!timer},changes:[...sim.changes.values()],reset});sim.changes.clear();};
    return {destroy:stop,handle(data){try{
      if(data.type==='build'){stop();const board=build(data.state,data.options);sim=new Simulator(board);send({board});emit(true);return;}
      if(!sim)return;
      if(data.type==='run'){
        stop();speed=Math.max(.25,Math.min(16,Number(data.speed)||1));
        if(data.value){if(sim.complete){if(sim.delays.length)sim.nextRound();else sim.reset();emit(true);}
          let previous=Date.now(),credit=0;timer=setInterval(()=>{const now=Date.now();credit=Math.min(64,credit+(now-previous)*speed/16);previous=now;const steps=Math.floor(credit);credit-=steps;
            if(!steps)return;
            sim.advanceTo(sim.tick+steps);
            if(sim.complete){if(sim.changed()){emit();sim.nextRound();emit(true);return;}else stop();}emit();
          },16);
        }emit();
      }else if(data.type==='input'){stop();sim.setInput(data.id,data.value);emit(true);}
      else if(data.type==='step'){stop();sim.step();emit();}
      else if(data.type==='settle'){stop();let reset=false;if(sim.complete){if(sim.delays.length)sim.nextRound();else sim.reset();reset=true;}sim.finish();emit(reset);}
      else if(data.type==='reset'){stop();sim.reset();emit(true);}
      else if(data.type==='speed'){speed=Math.max(.25,Math.min(16,Number(data.speed)||1));}
    }catch(error){stop();send({error:error.message});}}};
  }
  return {build,point,Simulator,createController};
});
