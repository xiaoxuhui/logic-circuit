(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./core'):root.LogicCore,typeof module==='object'&&module.exports?require('./domino-model'):root.LogicDomino,typeof module==='object'&&module.exports?require('./billiard-physics'):root.LogicBilliardPhysics,typeof module==='object'&&module.exports?require('./billiard-bus'):root.LogicBilliardBus);if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicMarble=api;})(globalThis,function(C,D,P,B){
  'use strict';
  function build(source,options={}){
    let graph;try{graph=D.flatten(source,{preservePortDirection:true});}catch(error){if(error.message.includes('反馈环'))throw Error('请在反馈回路中加入延迟线，台球模型将延迟线作为每拍初始状态');throw error;}
    const simplify=options.simplify!==false;
    if(!graph.items.length)throw Error('画布为空，请先搭建电路');
    const expressions=new Map(),netCache=new Map(),signals=[],inputPorts=[],delayPorts=[],rootNodes=new Map(source.nodes.map(p=>[p.id,p]));
    const make=(type,inputs=[],extra={})=>{const p={type,inputs,...extra};signals.push(p);return p;};
    const zero=make('source',[],{sourceType:'fixed',value:0,id:'zero',label:'空轨 0'}),one=make('source',[],{sourceType:'fixed',value:1,id:'supply',label:'辅助球 1'});
    for(const p of graph.items.filter(p=>p.type==='input'||p.type==='delay').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||(a.sourceX||0)-(b.sourceX||0)||b.bit-a.bit)){
      if(p.constant||p.forced){expressions.set(p,p.value?one:zero);continue;}
      const port={id:p.id,group:p.scope+'/'+p.node,label:p.label,bit:p.bit,value:p.value,fractionBits:rootNodes.has(p.node)&&p.scope==='root'?C.nodeFractionBits(rootNodes.get(p.node),source):0};
      const signal=make('source',[],{...port,sourceType:p.type});expressions.set(p,signal);port.signal=signal;
      (p.type==='delay'?delayPorts:inputPorts).push(port);
    }
    const or=(a,b)=>simplify?(a===zero?b:b===zero?a:a===one||b===one?one:a===b?a:make('or',[a,b])):make('or',[a,b]);
    const net=token=>{if(netCache.has(token))return netCache.get(token);const drivers=(graph.drivers.get(token)||[]).map(p=>expressions.get(p));if(drivers.some(p=>!p))throw Error('台球线路拓扑未就绪');const p=drivers.length?drivers.reduce(or):zero;netCache.set(token,p);return p;};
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
    const nodes=signals.filter(p=>needed.has(p)),uses=new Map(),tokens=new Map(),initial=[],operations=[];
    for(const p of nodes)for(const q of p.inputs)uses.set(q,(uses.get(q)||0)+1);
    let serial=0;
    const resource=(value,label='空轨',sourceId=null)=>{const id=serial++;initial.push({id,value,label,sourceId});return id;};
    const interact=(p,q,label)=>{const a=resource(0),d=resource(0),out=[serial++,serial++,serial++,serial++];operations.push({input:[a,p,q,d],output:out,label});return out;};
    const invert=p=>interact(resource(1,'辅助球'),p,'非')[3];
    function take(p){
      if(p===one||p===zero)return resource(p.value,p.value?'辅助球':'空轨');
      let token=tokens.get(p);if(token===undefined)throw Error('台球线路未生成');
      const count=uses.get(p)||0;uses.set(p,count-1);
      if(count>1){const result=interact(token,resource(1,'复制辅助球'),'复制');token=result[1];tokens.set(p,result[2]);}
      return token;
    }
    for(const p of nodes){
      if(p.type==='source'){if(p!==one&&p!==zero)tokens.set(p,resource(p.value,p.label,p.id));}
      else if(p.type==='nand'){
        if(simplify&&p.inputs[0]===p.inputs[1]){
          // One electrical net, one physical NOT; its second syntactic use is removed.
          uses.set(p.inputs[0],uses.get(p.inputs[0])-1);tokens.set(p,invert(take(p.inputs[0])));
        }else tokens.set(p,invert(interact(take(p.inputs[0]),take(p.inputs[1]),'与')[1]));
      }else if(p.type==='or')tokens.set(p,invert(interact(invert(take(p.inputs[0])),invert(take(p.inputs[1])),'与')[1]));
      else tokens.set(p,take(p.inputs[0]));
    }
    const outputTokens=[...outputs,...delays].map(p=>tokens.get(p.signal)),bus=B.create(initial.map(()=>0)),locations=new Map(initial.map((p,i)=>[p.id,bus.nodes[i]])),stages=[];
    initial.forEach((p,i)=>bus.nodes[i].id=p.id);
    let root=bus.root,x=0,swaps=0;
    function route(id,to){const from=B.index(locations.get(id));if(from===to)return;if(from<to)throw Error('台球接线顺序无效');const width=(from-to)*18;stages.push({type:'move',from,to,x,width});root=B.move(root,from,to);x+=width;swaps+=from-to;}
    for(const op of operations){
      op.input.forEach((id,i)=>route(id,i));stages.push({type:'interaction',x,width:40,label:op.label});x+=40;
      op.output.forEach((id,i)=>{const n=B.at(root,i);locations.delete(n.id);n.id=id;locations.set(id,n);});
    }
    outputTokens.forEach((id,i)=>route(id,i));
    if(!x){stages.push({type:'hold',x:0,width:2});x=2;}
    const serialize=(p,i,delay=false)=>({...p,signal:undefined,source:undefined,lane:i,sourceId:delay?p.source.id:undefined});
    return {initial,stages,inputs:inputPorts.map(p=>({...serialize(p,initial.findIndex(q=>q.sourceId===p.id)),sourceId:p.id})),outputs:outputs.map((p,i)=>serialize(p,i)),delays:delays.map((p,i)=>serialize(p,outputs.length+i,true)),tracks:initial.length,endAt:x,bounds:{minX:-3,minY:-4,maxX:x+3,maxY:Math.max(4,(initial.length-1)*16+4)},displayFormat:source.displayFormat||'unsigned',options:{simplify},counts:{nand:nodes.filter(p=>p.type==='nand').length,or:nodes.filter(p=>p.type==='or').length,delay:delays.length,interactions:operations.length,crossovers:swaps,tracks:initial.length}};
  }
  function layout(board,view){
    const walls=[],cells=[],start=Math.max(0,view.start),end=Math.min(board.tracks,start+view.count),minX=Math.max(0,view.minX),maxX=Math.min(board.endAt,view.maxX);
    let lo=0,hi=board.stages.length;
    while(lo<hi){const mid=(lo+hi)>>1,s=board.stages[mid];if(s.x+s.width<minX)lo=mid+1;else hi=mid;}
    for(let i=lo;i<board.stages.length;i++){
      const stage=board.stages[i];if(stage.x>maxX)break;
      const w=stage.type==='move'?18:stage.width,k0=Math.max(0,Math.floor((minX-stage.x)/w)),k1=Math.min(stage.width/w,Math.ceil((maxX-stage.x)/w));
      for(let k=k0;k<k1;k++){
        const x=stage.x+k*w,type=stage.type==='move'?'swap':stage.type,lane=type==='swap'?stage.from-k-1:0,size=type==='swap'?2:type==='interaction'?4:0;
        if(size&&lane+size>start&&lane<end){const g=P.geometry(type);cells.push({x,lane,width:w,type,label:type==='swap'?'交叉':stage.label});for(const p of g.walls)if(p.x+x>=minX-1&&p.x+x<=maxX+1)walls.push({x:x+p.x,y:lane*16+p.y});}
        for(let row=start;row<end;row++)if(!size||row<lane||row>=lane+size)for(let t=Math.max(0,Math.ceil(minX-x));t<Math.min(w,Math.ceil(maxX-x));t++)walls.push({x:x+t,y:row*16+(t%2?2:-1)});
      }
    }
    return {walls,cells};
  }
  class Simulator{
    constructor(board){this.board=board;this.inputs=board.inputs.map(p=>({...p}));this.delays=board.delays.map(p=>({...p}));this.cycle=1;this.reset();}
    reset(){
      const values=new Map([...this.inputs,...this.delays].map(p=>[p.sourceId,p.value]));
      this.root=B.create(this.board.initial.map(p=>values.get(p.sourceId)??p.value)).root;
      this.tick=0;this.endAt=this.board.endAt;this.stage=0;this.moved=0;this.complete=false;this.ballCollisions=0;this.reflections=0;this.ballCount=B.sum(this.root);
    }
    moveSteps(stage,count){
      if(count<=this.moved)return;
      const from=stage.from-this.moved,to=stage.from-count,bit=B.at(this.root,from).value,ones=B.prefix(this.root,from)-B.prefix(this.root,to),distance=from-to;
      this.reflections+=B.sum(this.root)*18*distance;
      for(const [neighbor,number] of [[0,distance-ones],[1,ones]])if(number){const cell=P.cell('swap',neighbor+2*bit);this.ballCollisions+=number*cell.ballCollisions;this.reflections+=number*(cell.reflections-(neighbor+bit)*18);}
      this.root=B.move(this.root,from,to);this.moved=count;
    }
    mask(start,size){let mask=0;for(let i=0;i<size;i++)mask|=B.at(this.root,start+i).value<<i;return mask;}
    advanceTo(target){
      target=Math.min(this.endAt,Math.max(this.tick,target));
      while(this.stage<this.board.stages.length){
        const s=this.board.stages[this.stage],elapsed=Math.min(s.width,target-s.x);if(elapsed<0)break;
        if(s.type==='move')this.moveSteps(s,Math.floor(elapsed/18));
        if(target<s.x+s.width)break;
        if(s.type==='interaction'){
          const cell=P.cell('interaction',this.mask(0,4)),active=this.mask(0,4).toString(2).replace(/0/g,'').length;
          this.reflections+=(B.sum(this.root)-active)*40+cell.reflections;this.ballCollisions+=cell.ballCollisions;
          for(let i=0;i<4;i++)B.set(B.at(this.root,i),cell.output>>i&1);
        }else if(s.type==='hold')this.reflections+=B.sum(this.root)*s.width;
        this.stage++;this.moved=0;
      }
      this.tick=target;this.complete=this.stage===this.board.stages.length;return this.status();
    }
    step(){return this.advanceTo(this.tick+1);}
    finish(){return this.advanceTo(this.endAt);}
    setInput(id,value){const p=this.inputs.find(p=>p.id===id);if(!p||![0,1].includes(value))throw Error('台球输入必须是 0 或 1');p.value=value;this.reset();}
    nextRound(){if(!this.complete)throw Error('请先完成当前一拍');const values=this.delays.map(p=>B.at(this.root,p.lane).value);this.delays.forEach((p,i)=>p.value=values[i]);this.cycle++;this.reset();}
    changed(){return this.complete&&this.delays.some(p=>p.value!==B.at(this.root,p.lane).value);}
    status(view={start:0,count:40}){
      const s=this.board.stages[this.stage],elapsed=s?this.tick-s.x:0,active=s?.type==='interaction'?{type:'interaction',lane:0,time:elapsed}:s?.type==='move'?{type:'swap',lane:s.from-this.moved-1,time:elapsed-this.moved*18}:null;
      const start=Math.max(0,Math.floor(view.start)),count=Math.min(this.board.tracks-start,Math.max(1,Math.ceil(view.count))),particles=[],pixelSpan=Math.max(1,count/(view.resolution||count));
      const phase=this.tick%2,dy=phase<=1?phase:2-phase;
      const add=(a,b)=>{for(const p of B.occupied(this.root,a,b-a,pixelSpan))particles.push({id:B.prefix(this.root,Math.floor(p.lane)),count:p.count,x:this.tick,y:p.lane*16+(this.complete?0:dy),vx:1,vy:this.complete?-1:phase<1?1:-1});};
      if(active){const end=start+count,size=active.type==='swap'?2:4;add(start,Math.min(end,active.lane));add(Math.max(start,active.lane+size),end);}else add(start,start+count);
      let extraCollisions=0,extraReflections=0;
      if(active){const cell=P.cell(active.type,this.mask(active.lane,active.type==='swap'?2:4)),native=P.sample(cell,active.time),first=B.prefix(this.root,active.lane);native.balls.sort((a,b)=>a.y-b.y).forEach((p,i)=>{const y=p.y+active.lane*16;if(y>=(start-1)*16&&y<=(start+count)*16)particles.push({...p,id:first+i,x:this.tick,y});});extraCollisions=native.ballCollisions;extraReflections=native.reflections+(B.sum(this.root)-native.balls.length)*Math.min(cell.width,Math.floor(active.time+1e-8)+1);}
      else if(s)extraReflections=B.sum(this.root)*Math.min(s.width,Math.floor(elapsed+1e-8)+1);
      return {tick:this.tick,endAt:this.endAt,complete:this.complete,cycle:this.cycle,active,inputs:this.inputs.map(p=>({...p})),outputs:this.board.outputs.map(p=>({...p,value:this.complete?B.at(this.root,p.lane).value:null})),delays:this.delays.map(p=>({...p,next:this.complete?B.at(this.root,p.lane).value:null})),particles,ballCount:this.ballCount,currentBalls:B.sum(this.root),energy:this.ballCount,ballCollisions:this.ballCollisions+extraCollisions,reflections:this.reflections+extraReflections};
    }
  }
  function createController(send){
    let sim,timer=null,speed=1,view={start:0,count:40};const stop=()=>{clearInterval(timer);timer=null;};
    const emit=()=>send({status:{...sim.status(view),running:!!timer}});
    return {destroy:stop,handle(data){try{
      if(data.type==='build'){stop();const board=build(data.state,data.options);sim=new Simulator(board);send({board});emit();return;}
      if(!sim)return;
      if(data.type==='run'){
        stop();speed=Math.max(.25,Math.min(16,Number(data.speed)||1));
        if(data.value){if(sim.complete){if(sim.delays.length)sim.nextRound();else sim.reset();}
          let previous=Date.now();timer=setInterval(()=>{const now=Date.now(),dt=Math.min(10,(now-previous)*speed/80);previous=now;sim.advanceTo(sim.tick+dt);if(sim.complete)stop();emit();},32);
        }emit();
      }else if(data.type==='input'){stop();sim.setInput(data.id,data.value);emit();}
      else if(data.type==='step'){stop();sim.step();emit();}
      else if(data.type==='settle'){stop();if(sim.complete){if(sim.delays.length)sim.nextRound();else sim.reset();}sim.finish();emit();}
      else if(data.type==='reset'){stop();sim.reset();emit();}
      else if(data.type==='speed')speed=Math.max(.25,Math.min(16,Number(data.speed)||1));
      else if(data.type==='view'){view=data.view;emit();}
    }catch(error){stop();send({error:error.message});}}};
  }
  return {build,layout,Simulator,createController};
});
