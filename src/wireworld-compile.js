(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./core'):root.LogicCore,typeof module==='object'&&module.exports?require('./domino-model'):root.LogicDomino,typeof module==='object'&&module.exports?require('./wireworld-model'):root.LogicWireworld);if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicWireworldCompile=api;})(typeof globalThis!=='undefined'?globalThis:this,function(C,D,W){
  'use strict';
  const PERIOD=16,mod=n=>(n%PERIOD+PERIOD)%PERIOD;
  function xorSources(p,graph){const driver=t=>{const a=graph.drivers.get(t)||[];return a.length===1?(a[0].type==='buffer'?driver(a[0].inputs[0]):a[0]):null;},children=p=>p?.type==='nand'?p.inputs.map(driver):[],[left,right]=children(p);if(left?.type!=='nand'||right?.type!=='nand')return null;const a=children(left),b=children(right);for(const common of a){if(common?.type!=='nand'||!b.includes(common))continue;const x=a.find(p=>p!==common),y=b.find(p=>p!==common),pair=children(common);if(x&&y&&x!==y&&pair.includes(x)&&pair.includes(y))return [x,y];}return null;}
  // Grid paths bevel right-angle turns, keeping nonadjacent wire cells out of each other's Moore neighbourhood.
  function route(points,radii={}){const result=[],append=p=>{if(!result.length||result.at(-1)[0]!==p[0]||result.at(-1)[1]!==p[1])result.push(p);},line=p=>{if(!result.length){append(p);return;}for(const q of W.line(...result.at(-1),...p).slice(1))append(q);};line(points[0]);for(let i=1;i<points.length-1;i++){const a=points[i-1],b=points[i],c=points[i+1],u=[Math.sign(b[0]-a[0]),Math.sign(b[1]-a[1])],v=[Math.sign(c[0]-b[0]),Math.sign(c[1]-b[1])];if(u[0]*v[0]+u[1]*v[1]===0&&Math.abs(u[0])+Math.abs(u[1])===1&&Math.abs(v[0])+Math.abs(v[1])===1){const r=Math.min(radii[i]||1,Math.floor(Math.hypot(b[0]-a[0],b[1]-a[1])/2),Math.floor(Math.hypot(c[0]-b[0],c[1]-b[1])/2));line([b[0]-u[0]*r,b[1]-u[1]*r]);line([b[0]+v[0]*r,b[1]+v[1]*r]);}else line(b);}line(points.at(-1));return result;}
  // As in the domino bus, bring a source to the outside track, fork it,
  // then keep the remaining tracks. Adjacent exchanges use three native XORs.
  function distributeInputs(inputs,emitters,put,wire){
    const owners=inputs.filter(p=>emitters.some(q=>q.owner===p)),order=owners.slice().reverse(),tile=buildCrossover(),pitch=180,right=-180;
    const track=i=>right-(owners.length-1-i)*pitch,remaining=new Map(owners.map(p=>[p,emitters.filter(q=>q.owner===p).length]));const first=emitters.slice().sort((a,b)=>a.y-b.y||a.x-b.x)[0],originY=Math.min(0,first.y-104-(order.length-1-order.indexOf(first.owner))*200);let y=originY,crossovers=0,ready=0;
    function padded(from,points,pad,vertical=false,sign=1){const a=vertical?[from.y,from.x]:[from.x,from.y],points2=points.map(p=>vertical?[p[1],p[0]]:p),path=[a],radii={};if(pad){const h=(pad+(pad%2?5:4))/2;path.push([a[0]+8,a[1]],[a[0]+8,a[1]+sign*h],[a[0]+22,a[1]+sign*h],[a[0]+22,a[1]]);if(pad%2)radii[4]=2;}const result=route([...path,...points2],radii);return vertical?result.map(([x,y])=>[y,x]):result;}
    function connect(from,points,phase,vertical=false,sign=1){const plain=padded(from,points,0,vertical),need=phase===undefined?0:mod(phase-from.phase-plain.length+1),pad=need>0&&need<4?need+16:need,path=padded(from,points,pad,vertical,sign);if(path.length-plain.length!==pad)throw Error('公共输入线路相位未同步');wire(path);const [x,y]=path.at(-1),result={x,y,phase:mod(from.phase+path.length-1),ready:from.ready+path.length-1};ready=Math.max(ready,result.ready);return result;}
    let pins=order.map((owner,i)=>{const x=track(i),ring=[[2,0],[3,0],[4,0],[5,1],[6,2],[6,3],[6,4],[5,5],[4,6],[3,6],[2,6],[1,5],[0,4],[0,3],[0,2],[1,1]];if(owner.type==='delay'){wire(route([[x,originY-30],[x,originY]]));owner.seeds=[{head:[x,originY-16],tail:[x,originY-17]}];owner.feedbackPort={x,y:originY,phase:0,ready:16,start:{x,y:originY-30}};}else{for(const [dx,dy] of ring)put(x+2+dy,originY-17+dx);wire(route([[x+2,originY-13],[x,originY-11],[x,originY]]));owner.seeds=[{head:[x+3,originY-16],tail:[x+4,originY-17]}];owner.oscillator=ring.map(([dx,dy])=>[x+2+dy,originY-17+dx]);}return {x,y:originY,phase:0,ready:16};});
    function stage(pair){const left=track(pair),base=y,phase=mod(pins[pair].phase+route([[left,base],[left,base+40],[left+60,base+40],[left+60,base+60]]).length-1),entryA=connect(pins[pair],[[left,base+40],[left+60,base+40],[left+60,base+60]],phase,true,-1),entryB=connect(pins[pair+1],[[left+180,base+40],[left+120,base+40],[left+120,base+60]],phase,true,1);
      for(const [x,ty] of tile.basePattern.cells)if(x>=0)put(left+60+ty,base+60+x);
      const reached=Math.max(entryA.ready,entryB.ready)+128,outPhase=mod(phase+tile.outputs[0].phase),ends=pins.map((p,i)=>{if(i===pair)return connect({x:left+60,y:base+113,phase:outPhase,ready:reached},[[left+60,base+170],[left,base+170],[left,base+200]],0,true,1);if(i===pair+1)return connect({x:left+120,y:base+113,phase:outPhase,ready:reached},[[left+120,base+150],[left+180,base+150],[left+180,base+200]],0,true,-1);return connect(p,[[p.x,base+200]],0,true,i<pair?-1:1);});
      [order[pair],order[pair+1]]=[order[pair+1],order[pair]];pins=ends;y+=200;crossovers++;
    }
    for(const target of emitters.slice().sort((a,b)=>a.y-b.y||a.x-b.x)){
      let position=order.indexOf(target.owner);while(position<order.length-1){stage(position);position++;}
      const tapY=target.y-40;if(tapY<y+32)throw Error('公共输入分岔间距不足');pins=pins.map(p=>connect(p,[[p.x,tapY]]));y=tapY;
      const pin=pins.at(-1),branch=connect(pin,[[pin.x+8,y+8]]);connect(branch,[[-30,y+8],[-30,target.y],[target.x,target.y]],target.phase,false,-1);
      const retire=remaining.get(target.owner)===1;pins=pins.map((p,i)=>{if(i===pins.length-1){if(retire)return null;return connect(p,[[p.x-8,y+8],[p.x-8,y+22],[p.x,y+30]]);}return connect(p,[[p.x,y+30]],mod(pin.phase+30),true,-1);});if(retire){pins.pop();order.pop();}remaining.set(target.owner,remaining.get(target.owner)-1);y+=30;
    }
    return {ready,crossovers,sharedInputs:true,origins:owners.map(p=>p.id)};
  }
  function build(source,options={}){
    const simplify=options.simplify!==false;
    source=C.validate(source);let graph;try{graph=D.flatten(source,{preservePortDirection:true});}catch(error){if(error.message.includes('反馈环'))throw Error('当前电路的反馈回路需要延迟线才能转换；画布中可以直接绘制循环线路');throw error;}const crossing=simplify&&recognizeCrossover(graph);if(crossing){const result=buildCrossover(source,crossing);result.options={simplify};return result;}const cells=new Map(),inputs=[],sourceMap=new Map(),expressions=new Map(),nets=new Map(),outputs=[],registers=[],modules=[];let gateCount=0;
    const put=(x,y,state=W.WIRE)=>{const id=x+','+y;if(!cells.has(id)||state!==W.WIRE)cells.set(id,[x,y,state]);},wire=points=>{for(const p of points)put(...p);},sources=graph.items.filter(p=>p.type==='input'||p.type==='delay').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||(a.sourceX||0)-(b.sourceX||0)||b.bit-a.bit),shared=true,emitters=[],constant={id:'constant-one',label:'默认 1',type:'constant',bit:0,value:1,seeds:[]},slot=shared?Math.max(128,200*sources.length+128):40;let clockLead=0;
    for(const p of sources){const input={id:p.id,group:p.scope+"/"+p.node,label:p.label,bit:p.bit,value:p.value,type:p.type,seeds:[]};inputs.push(input);sourceMap.set(p,input);expressions.set(p,{type:'source',source:input,w:48,h:slot});}
    const zero={type:'zero',w:16,h:slot},one={type:'source',source:constant,w:48,h:slot},isOne=a=>a.type==='source'&&a.source===constant,same=(a,b)=>a===b||a.type==='source'&&b.type==='source'&&a.source===b.source;
    const not=a=>!simplify?({type:'not',a,w:a.w+70,h:a.h+(shared?slot:0)}):a.type==='zero'?one:isOne(a)?zero:a.type==='not'?a.a:({type:'not',a,w:a.w+70,h:a.h+(shared?slot:0)});
    const or=(a,b)=>!simplify?({type:'or',a,b,w:Math.max(a.w,b.w)+75,h:a.h+b.h+32}):a.type==='zero'?b:b.type==='zero'?a:isOne(a)||isOne(b)?one:same(a,b)?a:a.type==='not'&&same(a.a,b)||b.type==='not'&&same(b.a,a)?one:({type:'or',a,b,w:Math.max(a.w,b.w)+75,h:a.h+b.h+32});
    const xor=(a,b)=>a.type==='zero'?b:b.type==='zero'?a:same(a,b)?zero:a.type==='not'&&same(a.a,b)||b.type==='not'&&same(b.a,a)?one:isOne(a)?not(b):isOne(b)?not(a):({type:'xor',a,b,w:Math.max(a.w,b.w)+80,h:a.h+b.h+32});
    const net=t=>{if(nets.has(t))return nets.get(t);const children=(graph.drivers.get(t)||[]).map(p=>expressions.get(p));if(children.some(p=>!p))throw Error('转换拓扑未就绪');const expr=children.reduce((a,b)=>a?or(a,b):b,null)||zero;nets.set(t,expr);return expr;};
    for(const p of graph.order){if(p.type==='buffer'){expressions.set(p,net(p.inputs[0]));continue;}const pair=simplify&&xorSources(p,graph);if(pair){const a=expressions.get(pair[0]),b=expressions.get(pair[1]);if(a&&b){expressions.set(p,xor(a,b));continue;}}const a=net(p.inputs[0]),b=net(p.inputs[1]),expr=same(a,b)?not(a):or(not(a),not(b));expressions.set(p,['not','or'].includes(expr.type)?{...expr,nand:true}:expr);}
    const ring=[[2,0],[3,0],[4,0],[5,1],[6,2],[6,3],[6,4],[5,5],[4,6],[3,6],[2,6],[1,5],[0,4],[0,3],[0,2],[1,1]];
    function oscillator(x,y,tapPhase,input){if(shared){put(x+4,y);emitters.push({x:x+4,y,phase:tapPhase,owner:input||constant});return;}for(const p of ring)put(x+p[0],y+p[1]);const index=mod(2-tapPhase),head=[x+ring[index][0],y+ring[index][1]],previous=ring[mod(index-1)],tail=[x+previous[0],y+previous[1]];if(input){input.seeds.push({head,tail});input.oscillator=ring.map(([dx,dy])=>[x+dx,y+dy]);}else{put(...head,W.HEAD);put(...tail,W.TAIL);}}
    function negative(x,y,inputPhase,clockY=y+6){
      wire(route([[x-30,y],[x+3,y],[x+5,y-2],[x+7,y-2],[x+8,y-1]]));
      const lead=shared?route([[x-22,clockY],[x-20,clockY-2],[x-20,y+4],[x+5,y+4],[x+8,y+1]]):route([[x-22,y+6],[x-20,y+4],[x+5,y+4],[x+8,y+1]]);oscillator(x-26,clockY,shared?mod(inputPhase+40-lead.length+1):mod(inputPhase+10));wire(lead);clockLead=Math.max(clockLead,lead.length-1);
      for(let i=7;i<=9;i++)put(x+i,y);wire(route([[x+8,y+1],[x+9,y+2],[x+10,y+2],[x+12,y],[x+19,y]]));
    }
    function merge(x,y){for(const sign of [-1,1])wire(route([[x-8,y+sign],[x,y+sign],[x+1,y+sign*2],[x+2,y+sign*2],[x+3,y+sign]]));wire(route([[x+2,y],[x+14,y]]));}
    function connection(from,to,channel,pad=0,sign=1){const points=[[from.x,from.y]],radii={};if(pad){const h=(pad+(pad%2?5:4))/2;points.push([from.x+8,from.y],[from.x+8,from.y+sign*h],[from.x+22,from.y+sign*h],[from.x+22,from.y]);if(pad%2)radii[4]=2;}points.push([channel,from.y],[channel,to.y],[to.x,to.y]);return route(points,radii);}
    function place(e,x,y){if(!Number.isFinite(e.w)||!Number.isFinite(e.h))throw Error('展开后的电路过大');if(e.nand)gateCount++;
      if(e.type==='zero'){const cy=y+(shared?e.h/2:14);wire(route([[x,cy],[x+15,cy]]));return {x:x+15,y:cy,phase:0,ready:0};}
      if(e.type==='source'){if(e.source.type==='delay'&&!shared){if(e.source.feedbackPort)return e.source.feedbackPort;wire(route([[x,y+14],[x+47,y+14]]));e.source.seeds.push({head:[x+15,y+14],tail:[x+14,y+14]});const port={x:x+47,y:y+14,phase:0,ready:32,start:{x,y:y+14}};e.source.feedbackPort=port;return port;}const cy=y+(shared?e.h/2:14);oscillator(x+10,cy+2,15,e.source);wire(route([[x+14,cy+2],[x+16,cy],[x+47,cy]]));return {x:x+47,y:cy,phase:0,ready:48};}
      if(e.type==='not'){const a=place(e.a,x,y),X=x+e.a.w+50,points=route([[a.x,a.y],[X-30,a.y]]),length=points.length-1;wire(points);negative(X,a.y,mod(a.phase+length),shared?y+e.a.h+slot/2:a.y+6);modules.push({type:e.nand?'nand':'not',x:X,y:a.y});return {x:X+19,y:a.y,phase:mod(a.phase+length+51),ready:a.ready+length+51};}
      if(e.type==='xor'){const a=place(e.a,x,y),b=place(e.b,x,y+e.a.h+32),X=x+Math.max(e.a.w,e.b.w)+60,Y=y+e.a.h+16,pa=connection(a,{x:X+1,y:Y-3},X+1),pb=connection(b,{x:X+1,y:Y+3},X+1),phase=mod(a.phase+pa.length-1),need=mod(phase-b.phase-pb.length+1),pad=need>0&&need<4?need+16:need,padded=connection(b,{x:X+1,y:Y+3},X+1,pad);wire(pa);wire(padded);const mask=['.#','.#','####','#..###','####','.#','.#'];for(let row=0;row<mask.length;row++)for(let col=0;col<mask[row].length;col++)if(mask[row][col]==='#')put(X+col,Y-3+row);wire(route([[X+5,Y],[X+19,Y]]));modules.push({type:'xor',native:true,x:X,y:Y});gateCount++;return {x:X+19,y:Y,phase:mod(phase+19),ready:Math.max(a.ready+pa.length-1,b.ready+padded.length-1)+19};}
      const a=place(e.a,x,y),b=place(e.b,x,y+e.a.h+32),X=x+Math.max(e.a.w,e.b.w)+60,Y=y+e.a.h+16,pa=connection(a,{x:X-8,y:Y-1},X-18),pb=connection(b,{x:X-8,y:Y+1},X-18),phase=mod(a.phase+pa.length-1),needed=mod(phase-b.phase-pb.length+1),padding=needed>0&&needed<4?needed+16:needed,padded=connection(b,{x:X-8,y:Y+1},X-18,padding,1);if(padded.length-pb.length!==padding)throw Error('线路相位未对齐');wire(pa);wire(padded);merge(X,Y);modules.push({type:e.nand?'nand':'or',x:X,y:Y});return {x:X+14,y:Y,phase:mod(phase+22),ready:Math.max(a.ready+pa.length-1,b.ready+padded.length-1)+22};
    }
    let y=0;const sinks=graph.items.filter(p=>p.type==='output'||p.type==='delay').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||b.bit-a.bit);
    const roots=sinks.length?sinks:graph.order.filter(p=>!graph.order.some(q=>q.inputs.some(t=>(graph.drivers.get(t)||[]).includes(p))));
    for(const p of roots){const expr=sinks.length?net(p.inputs[0]):expressions.get(p),result=place(expr,0,y),port={...result,x:result.x+8,phase:mod(result.phase+8),ready:result.ready+8,id:p.id,label:p.type==='delay'?p.label+' · 下一轮':p.label,bit:p.bit,node:p.node,value:null};wire(route([[result.x,result.y],[port.x,port.y]]));if(p.type==='delay')registers.push({...port,source:p.id});else outputs.push({...port,terminal:p.type!=='output'});y+=expr.h+32;}
    if(!roots.length)for(const p of sources){place(expressions.get(p),0,y);y+=72;}
    let inputRouting=null;if(shared&&emitters.length){if(emitters.some(p=>p.owner===constant))inputs.push(constant);inputRouting=distributeInputs(inputs,emitters,put,wire);for(const p of [...outputs,...registers])p.ready+=inputRouting.ready+clockLead;
      let maxX=-Infinity,maxY=-Infinity;for(const [x,y] of cells.values()){maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}for(const [i,p] of outputs.entries()){const x=maxX+40+(outputs.length-1-i)*32,y=maxY+40,path=route(registers.length?[[p.x,p.y],[x,p.y]]:[[p.x,p.y],[x,p.y],[x,y]]);wire(path);p.x=x;p.y=path.at(-1)[1];p.phase=mod(p.phase+path.length-1);p.ready+=path.length-1;}
    }
    const feedbacks=[];
    if(registers.length){
      let minX=Infinity,maxX=-Infinity,maxY=-Infinity;
      for(const [x,y] of cells.values()){
        minX=Math.min(minX,x);
        maxX=Math.max(maxX,x);
        maxY=Math.max(maxY,y);
      }
      for(const [i,p] of registers.slice().sort((a,b)=>(inputs.find(q=>q.id===a.source)?.feedbackPort?.x||0)-(inputs.find(q=>q.id===b.source)?.feedbackPort?.x||0)).entries()){const input=inputs.find(q=>q.id===p.source),port=input?.feedbackPort;if(!port)continue;const margin=24+i*24,left=minX-margin,right=maxX+margin;let loop;for(let extra=0;extra<PERIOD&&!loop;extra++)for(const radius of [1,2]){const path=route([[p.x,p.y],[right,p.y],[right,maxY+margin+extra],[left,maxY+margin+extra],[left,port.start.y-i*24],[port.start.x,port.start.y-i*24],[port.x,port.y]],{1:radius});if(mod(p.phase+path.length-1+0)===port.phase){loop=path;break;}}if(!loop)throw Error('延迟反馈相位未对齐');if(i===0)cells.delete(port.start.x+','+port.start.y);wire(loop);const rootLead=0;for(let j=1;j<loop.length;j++)if(mod(loop.length-1-j+rootLead)===0)input.seeds.push({head:loop[j],tail:loop[j-1]});feedbacks.push({source:p.source,x:port.x,y:port.y,phase:port.phase,ready:port.ready,settle:Math.max(0,p.ready-port.ready),length:loop.length-1,path:loop});}}
    const result={source,options:{simplify},period:PERIOD,inputs,outputs,registers,feedbacks,modules,inputRouting,gateCount,logicalGates:graph.order.filter(p=>p.type==='nand').length,basePattern:{version:1,kind:'wireworld',generation:0,cells:[...cells.values()]},maxReady:[outputs,registers].reduce((max,ports)=>ports.reduce((m,p)=>Math.max(m,p.ready),max),0)};if(inputRouting){for(const p of result.basePattern.cells){const x=p[0];p[0]=p[1];p[1]=-x;}for(const p of [...outputs,...registers,...modules,...feedbacks]){const x=p.x;p.x=p.y;p.y=-x;}for(const p of feedbacks)p.path=p.path.map(([x,y])=>[y,-x]);for(const p of inputs)if(p.oscillator)p.oscillator=p.oscillator.map(([x,y])=>[y,-x]);for(const p of inputs)for(const seed of p.seeds)for(const key of ['head','tail']){const x=seed[key][0];seed[key][0]=seed[key][1];seed[key][1]=-x;}}return result;
  }
  function activate(board,values={}){
    const pattern={...board.basePattern,cells:board.basePattern.cells.map(p=>[...p])},index=new Map(pattern.cells.map((p,i)=>[p[0]+','+p[1],i]));
    const enabled=input=>input.type==='constant'||(values[input.id]===undefined?input.value:values[input.id]);
    for(const input of board.inputs)if(enabled(input))for(const {head,tail} of input.seeds){pattern.cells[index.get(head.join(','))][2]=W.HEAD;pattern.cells[index.get(tail.join(','))][2]=W.TAIL;}
    if(!board.feedbacks?.length)return pattern;
    // Construct a warm initial field. A seeded return wire by itself leaves an
    // empty packet in the forward computation, which circulates forever even
    // in Q -> Q. Prime the native cells with the initial delay streams held at
    // their boundaries; runtime then evolves this complete pattern unmodified.
    const world=new W.World(pattern),warmup=(Math.ceil(board.maxReady/PERIOD)+1)*PERIOD;
    function initialStream(feedback,from,to,generation){
      const input=board.inputs.find(p=>p.id===feedback.source),on=enabled(input),cells=[];
      for(let j=from;j<to;j++){
        const phase=mod(j-feedback.length),state=on&&phase===mod(generation)?W.HEAD:on&&phase===mod(generation-1)?W.TAIL:W.WIRE;
        cells.push([...feedback.path[j],state]);
      }
      return cells;
    }
    for(let generation=1;generation<=warmup;generation++){
      world.step(false);
      const cells=board.feedbacks.flatMap(p=>initialStream(p,Math.max(0,p.path.length-30),p.path.length,generation));
      world.edit([...new Map(cells.map(p=>[p[0]+','+p[1],p])).values()]);
    }
    const cells=board.feedbacks.flatMap(p=>initialStream(p,PERIOD,p.path.length,warmup));
    world.edit([...new Map(cells.map(p=>[p[0]+','+p[1],p])).values()]);
    return {...world.snapshot(),generation:0};
  }
  function crossoverSource(){
    const nodes=[{id:'A',type:'input',label:'A',value:0,x:0,y:0},{id:'B',type:'input',label:'B',value:0,x:0,y:240}],wires=[];
    const nand=(id,a,b,x,y)=>{nodes.push({id,type:'nand',x,y});for(const [from,port] of [[a,0],[b,1]])wires.push({id:'w'+wires.length,a:{node:from,dir:'out',port:0},b:{node:id,dir:'in',port}});return id;},xor=(id,a,b,x,y)=>{const t=nand(id+'t',a,b,x,y),u=nand(id+'u',a,t,x+220,y-80),v=nand(id+'v',b,t,x+220,y+80);return nand(id+'o',u,v,x+440,y);};
    const mixed=xor('mix','A','B',260,120),top=xor('top','A',mixed,960,-120),bottom=xor('bottom',mixed,'B',960,440);
    for(const [id,label,from,y] of [['outB','输出 B',top,-120],['outA','输出 A',bottom,440]]){nodes.push({id,type:'output',label,x:1660,y});wires.push({id:'w'+wires.length,a:{node:from,dir:'out',port:0},b:{node:id,dir:'in',port:0}});}
    return {version:1,wireworldExample:'xor-crossover',nodes,wires,definitions:{}};
  }
  function recognizeCrossover(graph){
    const inputs=graph.items.filter(p=>p.type==='input').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||(a.sourceX||0)-(b.sourceX||0)||b.bit-a.bit),outputs=graph.items.filter(p=>p.type==='output').sort((a,b)=>(a.sourceY||0)-(b.sourceY||0)||b.bit-a.bit);if(inputs.length!==2||outputs.length!==2||graph.items.some(p=>p.type==='delay'||p.forced))return null;
    const driver=token=>{const list=graph.drivers.get(token)||[];return list.length===1?(list[0].type==='buffer'?driver(list[0].inputs[0]):list[0]):null;},children=p=>p?.type==='nand'?p.inputs.map(driver):[];
    function xor(p){const [left,right]=children(p);if(left?.type!=='nand'||right?.type!=='nand')return null;const a=children(left),b=children(right);for(const t of a){if(t?.type!=='nand'||!b.includes(t))continue;const x=a.find(p=>p!==t),y=b.find(p=>p!==t),pair=children(t);if(x&&y&&x!==y&&pair.includes(x)&&pair.includes(y))return [x,y];}return null;}
    const ends=outputs.map(p=>driver(p.inputs[0]));let signals;
    if(!graph.order.filter(p=>p.type==='nand').length&&ends[0]===inputs[1]&&ends[1]===inputs[0])signals=ends;
    else if(graph.order.filter(p=>p.type==='nand').length===12){const pairs=ends.map(xor);if(pairs.some(p=>!p))return null;const mixed=pairs[0].find(p=>pairs[1].includes(p)),original=xor(mixed);if(!original||!original.every(p=>inputs.includes(p)))return null;signals=pairs.map(pair=>{const outer=pair.find(p=>p!==mixed);return original.includes(outer)?original.find(p=>p!==outer):null;});}
    if(!signals||signals[0]===signals[1]||!signals.every(p=>inputs.includes(p)))return null;return {inputs,outputs,physical:signals.map(p=>p===inputs[0]?1:0),logicalGates:graph.order.filter(p=>p.type==='nand').length};
  }
  function buildCrossover(source=crossoverSource(),mapping){
    source=C.validate(source);mapping=mapping||recognizeCrossover(D.flatten(source,{preservePortDirection:true}));if(!mapping)throw Error('当前电路不是两路交换结构');const cells=new Map(),inputs=[],modules=[];
    const put=(x,y,state=W.WIRE)=>{const key=x+','+y;if(!cells.has(key)||state!==W.WIRE)cells.set(key,[x,y,state]);},wire=points=>{for(const p of points)put(...p);};
    const ring=[[2,0],[3,0],[4,0],[5,1],[6,2],[6,3],[6,4],[5,5],[4,6],[3,6],[2,6],[1,5],[0,4],[0,3],[0,2],[1,1]];
    function oscillator(x,y,phase,input){for(const [dx,dy] of ring)put(x+dx,y+dy);const i=mod(2-phase),head=[x+ring[i][0],y+ring[i][1]],previous=ring[mod(i-1)],tail=[x+previous[0],y+previous[1]];if(input){input.seeds.push({head,tail});input.oscillator=ring.map(([dx,dy])=>[x+dx,y+dy]);}else{put(...head,W.HEAD);put(...tail,W.TAIL);}}
    function connect(from,points){const path=route([[from.x,from.y],...points]);wire(path);const [x,y]=path.at(-1),length=path.length-1;return {x,y,phase:mod(from.phase+length),ready:from.ready+length};}
    function outer(from,y,target,sign){
      for(let h=16;h<256;h++)for(const radius of [1,2]){
        const path=route([[from.x,from.y],[6,y+sign*2],[6,y+sign*h],[41,y+sign*h],[41,y+sign*3]],{2:radius});
        if(from.ready+path.length-1!==target.ready)continue;
        wire(path);return {x:41,y:y+sign*3,phase:target.phase,ready:target.ready};
      }
      throw Error('三异或交叉器的完整传播时间未对齐');
    }
    // All three XORs balance the entire path, not just its phase modulo 16.
    // Otherwise a changed input can be XORed with an older copy of itself,
    // injecting false pulses into a feedback loop on every crossing.
    function xor(a,b,x,y){if(a.ready!==b.ready||a.phase!==b.phase)throw Error('异或输入时序未同步');const mask=['.#','.#','####','#..###','####','.#','.#'];for(let row=0;row<mask.length;row++)for(let col=0;col<mask[row].length;col++)if(mask[row][col]==='#')put(x+col,y-3+row);modules.push({type:'xor',native:true,x:x+1,y});return {x:x+5,y,phase:mod(a.phase+5),ready:a.ready+5};}
    function input(id,y){const original=mapping.inputs[id==='A'?0:1],p={id:original.id,group:original.scope+"/"+original.node,label:original.label,bit:original.bit,type:'input',value:original.value,seeds:[]};inputs.push(p);oscillator(-17,y+2,3,p);wire(route([[-13,y+2],[-11,y],[0,y]]));return {x:0,y,phase:0,ready:16};}
    const a=input('A',0),b=input('B',60),af=connect(a,[[4,0]]),bf=connect(b,[[4,60]]),
      am=connect(af,[[6,2],[10,2],[10,21],[21,21],[21,27]]),bm=connect(bf,[[6,58],[10,58],[10,39],[21,39],[21,33]]),
      mixed=xor(am,bm,20,30),fork=connect(mixed,[[28,30]]),
      topB=connect(fork,[[30,28],[34,28],[34,9],[41,9],[41,3]]),bottomA=connect(fork,[[30,32],[34,32],[34,51],[41,51],[41,57]]),
      topA=outer(af,0,topB,-1),bottomB=outer(bf,60,bottomA,1),
      top=connect(xor(topA,topB,40,0),[[53,0]]),bottom=connect(xor(bottomA,bottomB,40,60),[[53,60]]),
      outputs=[{...top,id:'root/outB:0',node:'outB',label:'输出 B',bit:0,value:null},{...bottom,id:'root/outA:0',node:'outA',label:'输出 A',bit:0,value:null}];
    const mapped=mapping.outputs.map((p,i)=>({...outputs[mapping.physical[i]],id:p.id,node:p.node,label:p.label,bit:p.bit}));return {source,period:PERIOD,inputs,outputs:mapped,registers:[],modules,gateCount:3,logicalGates:mapping.logicalGates,crossovers:1,sharedInputs:true,basePattern:{version:1,kind:'wireworld',generation:0,cells:[...cells.values()]},maxReady:Math.max(...mapped.map(p=>p.ready))};
  }
  return {PERIOD,LAYOUT_VERSION:7,route,build,activate,crossoverSource,buildCrossover};
});
