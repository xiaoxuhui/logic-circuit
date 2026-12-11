(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./core'):root.LogicCore,typeof module==='object'&&module.exports?require('./domino-model'):root.LogicDomino);if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicRedstoneGolly=api;})(globalThis,function(C,D){
  'use strict';
  const RULE='LogicRedstoneBridge-v1',E=0,S=1,W=2,N=3,BRIDGE=43,STATES=59;
  const directions=[[1,0],[0,1],[-1,0],[0,-1]],base={input:31,nand:33,or:35,not:37,buffer:39,delay:39,output:41};
  function bridgeState(up,right){return BRIDGE+Number(!!right)+2*Number(!!up);}
  function output(state,direction){
    if(state>=1&&state<=30)return ((Math.floor((state-1)/2)+1)>>direction&1)?(state-1)&1:0;
    if(state>=31&&state<=40)return direction===E?(state-31)&1:0;
    if(state>=BRIDGE){const q=Math.floor((state-BRIDGE)/4),h=q&1?W:E,v=q&2?S:N,bits=(state-BRIDGE)%4;return direction===h?bits&1:direction===v?bits>>1:0;}
    return 0;
  }
  const lines=[],all=Array.from({length:STATES},(_,i)=>i),vars=new Map();
  const variable=(name,values)=>{vars.set(name,values);return name;};
  for(let i=1;i<=4;i++)variable('a'+i,all);
  // Table order: center,north,east,south,west,next. Direction d reads a
  // neighbour's output facing the center, rather than its visible whole state.
  const tableDir=[N,E,S,W],incoming=[];
  for(let i=0;i<4;i++){const d=tableDir[i],on=all.filter(s=>output(s,(d+2)%4));incoming[i]={on:variable('on'+i,on),off:variable('off'+i,all.filter(s=>!on.includes(s)))};}
  function transition(center,checks,next){lines.push([center,...Array.from({length:4},(_,i)=>checks[i]??'a'+(i+1)),next]);}
  for(let mask=1;mask<16;mask++){const lo=1+(mask-1)*2,c=variable('wire'+mask,[lo,lo+1]);for(let i=0;i<4;i++)transition(c,{[i]:incoming[i].on},lo+1);transition(c,{},lo);}
  for(const [kind,lo] of Object.entries(base)){if(kind==='input'||kind==='delay')continue;const c=variable(kind,[lo,lo+1]);
    if(kind==='nand'){transition(c,{2:incoming[2].on,3:incoming[3].on},lo);transition(c,{},lo+1);}
    else if(kind==='or'){transition(c,{2:incoming[2].on},lo+1);transition(c,{3:incoming[3].on},lo+1);transition(c,{},lo);}
    else if(kind==='not'){transition(c,{3:incoming[3].on},lo);transition(c,{},lo+1);}
    else{transition(c,{3:incoming[3].on},lo+1);transition(c,{},lo);}
  }
  for(let q=0;q<4;q++){
    const c=variable('bridge'+q,Array.from({length:4},(_,i)=>BRIDGE+q*4+i)),h=q&1?1:3,v=q&2?0:2;
    for(let up=0;up<2;up++)for(let right=0;right<2;right++)transition(c,{[h]:incoming[h][right?'on':'off'],[v]:incoming[v][up?'on':'off']},BRIDGE+q*4+right+2*up);
  }
  const colors=['0 11 21 32'];for(let s=1;s<STATES;s++){const on=s<BRIDGE?!!((s-1)&1):!!((s-BRIDGE)%4);colors.push(s+' '+(s>=BRIDGE?(['62 79 99','240 142 66','78 169 247','219 116 234'][(s-BRIDGE)%4]):s>=31&&s<=32?(on?'110 224 161':'46 92 68'):on?'247 112 70':'89 45 39'));}
  const ruleText=[`@RULE ${RULE}`,'Digital redstone logic encoding. This is not a 3D Minecraft block simulator.',
    'Wire levels are binary; 15-level attenuation, block powering and game-tick timing are not simulated.',
    'The first four bridge states are: up/right 00,01,10,11. Both channels update independently.',
    'Other bridge orientations have the same four states. Delay cells are one CA-generation buffers.',
    '', '@TABLE',`n_states:${STATES}`,'neighborhood:vonNeumann','symmetries:none',
    ...[...vars].map(([name,values])=>`var ${name}={${values.join(',')}}`),...lines.map(l=>l.join(',')),'','@COLORS',...colors,''].join('\n');
  function next(neighborhood){for(const line of lines)if(line.slice(0,5).every((s,i)=>typeof s==='number'?s===neighborhood[i]:vars.get(s).includes(neighborhood[i])))return line[5];return neighborhood[0];}
  function compile(source){
    const graph=D.flatten(source,{preservePortDirection:true}),nodes=[],ids=new Map(),nets=new Map();if(!graph.items.length)throw Error('画布为空，请先搭建电路');
    for(const p of graph.items){ids.set(p,nodes.length);nodes.push({kind:p.type==='input'?'input':p.type==='delay'?'delay':p.type==='output'?'output':p.type==='buffer'?'buffer':'nand',value:p.value||0,label:p.label||p.type,bit:p.bit||0,id:p.id,inputs:[],source:p});}
    function net(token){if(nets.has(token))return nets.get(token);const drivers=(graph.drivers.get(token)||[]).map(p=>ids.get(p));let id;if(!drivers.length){id=nodes.length;nodes.push({kind:'input',value:0,label:'未接线 · 0',id:'zero/'+id,constant:true,inputs:[]});}else{id=drivers[0];for(const driver of drivers.slice(1)){const next=nodes.length;nodes.push({kind:'or',value:0,label:'导线合并',inputs:[id,driver]});id=next;}}nets.set(token,id);return id;}
    for(const p of graph.items){const n=nodes[ids.get(p)];n.inputs=p.inputs.map(net);if(p.constant||p.forced)n.constant=true;}
    // Seed the complete wiring consistently with the current inputs/registers.
    // In particular, a register feeding itself starts with a full, stable loop.
    const waiting=new Map(),users=new Map(),ready=[];
    nodes.forEach((n,i)=>{if(n.kind==='input'||n.kind==='delay')ready.push(i);else{waiting.set(i,new Set(n.inputs).size);if(!n.inputs.length)ready.push(i);}for(const from of new Set(n.inputs)){if(!users.has(from))users.set(from,[]);users.get(from).push(i);}});
    for(let at=0;at<ready.length;at++){const id=ready[at],n=nodes[id];if(n.kind!=='input'&&n.kind!=='delay'){const a=nodes[n.inputs[0]]?.value||0,b=nodes[n.inputs[1]]?.value||0;n.value=n.kind==='nand'?Number(!(a&&b)):n.kind==='or'?Number(!!(a||b)):n.kind==='not'?1-a:a;}for(const user of users.get(id)||[])if(waiting.has(user)){waiting.set(user,waiting.get(user)-1);if(!waiting.get(user))ready.push(user);}}
    const cells=new Map(),edges=[],ports=[],outputs=[];let bridges=0;
    const key=(x,y)=>x+','+y;
    function track(x,y,mask,owner){const k=key(x,y),old=cells.get(k);if(old?.kind==='gate')throw Error('导出线路穿过了元件');if(!old){cells.set(k,{x,y,kind:'wire',mask,owners:new Map([[owner,mask]])});return;}old.mask|=mask;old.owners.set(owner,(old.owners.get(owner)||0)|mask);}
    function segment(a,b,owner){const dx=Math.sign(b.x-a.x),dy=Math.sign(b.y-a.y),dir=dx>0?E:dx<0?W:dy>0?S:N;for(let x=a.x,y=a.y;x!==b.x||y!==b.y;x+=dx,y+=dy)track(x,y,1<<dir,owner);}
    nodes.forEach((node,i)=>{node.x=i*16;node.y=0;cells.set(key(node.x,0),{x:node.x,y:0,kind:'gate',state:base[node.kind]+Number(!!node.value)});node.inputs.forEach((from,port)=>edges.push({from,to:i,port}));if(node.kind==='input'&&!node.constant)ports.push({id:node.id,label:node.label,bit:node.bit,value:node.value,x:node.x,y:0});if(node.kind==='output')outputs.push({id:node.id,label:node.label,bit:node.bit,x:node.x,y:0});});
    const last=new Map();edges.forEach((edge,index)=>last.set(edge.from,6+index*3));
    for(const [id,y] of last){const x=nodes[id].x;segment({x:x+1,y:0},{x:x+4,y:0},id);segment({x:x+4,y:0},{x:x+4,y},id);}
    edges.forEach((edge,index)=>{const from=nodes[edge.from],to=nodes[edge.to],y=6+index*3,x=to.x+(edge.port===1?0:-2),owner=edge.from,dir=x>from.x+4?E:W;track(from.x+4,y,1<<dir,owner);segment({x:from.x+4,y},{x,y},owner);segment({x,y},{x,y:edge.port===1?1:0},owner);if(edge.port===1)track(x,1,1<<N,owner);else{segment({x,y:0},{x:to.x,y:0},owner);}});
    const states=[];
    for(const cell of cells.values()){
      let state=cell.state;
      if(cell.kind==='wire'){
        if(cell.owners.size===1)state=1+(cell.mask-1)*2+Number(!!nodes[cell.owners.keys().next().value].value);
        else{
          const masks=[...cell.owners.values()],h=masks.filter(m=>m===1<<E||m===1<<W),v=masks.filter(m=>m===1<<N||m===1<<S);
          if(masks.length!==2||h.length!==1||v.length!==1)throw Error('线路交叉无法安全分离：'+key(cell.x,cell.y));
          const horizontal=[...cell.owners].find(([,m])=>m===h[0])[0],vertical=[...cell.owners].find(([,m])=>m===v[0])[0];state=BRIDGE+(h[0]===1<<W?4:0)+(v[0]===1<<S?8:0)+Number(!!nodes[horizontal].value)+2*Number(!!nodes[vertical].value);bridges++;
        }
      }
      states.push([cell.x,cell.y,state]);
    }
    return {cells:states,inputs:ports,outputs,bridges,nodes:nodes.length,edges:edges.length,settleGenerations:(Math.max(1,edges.length)*3+Math.max(1,nodes.length)*16+20)*Math.max(1,nodes.length),delays:nodes.filter(n=>n.kind==='delay').length};
  }
  function toRLE(pattern,saveComments=[]){
    const rows=new Map();let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for(const [x,y,s] of pattern.cells){if(!rows.has(y))rows.set(y,[]);rows.get(y).push([x,s]);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
    const symbol=s=>s<=24?String.fromCharCode(64+s):String.fromCharCode(111+Math.floor((s-1)/24))+String.fromCharCode(65+(s-1)%24),body=[];let line='',lastY=minY;
    const emit=(n,s)=>{if(!n)return;const t=(n===1?'':n)+s;if(line.length+t.length>72){body.push(line);line='';}line+=t;};
    for(const [y,items] of [...rows].sort((a,b)=>a[0]-b[0])){emit(y-lastY,'$');lastY=y;let cursor=minX;for(const [x,s] of items.sort((a,b)=>a[0]-b[0])){emit(x-cursor,'.');emit(1,symbol(s));cursor=x+1;}}emit(1,'!');if(line)body.push(line);
    const clean=s=>String(s).replace(/[\r\n]/g,' ');
    return [`#CXRLE Pos=${minX},${minY} Gen=0`,...saveComments,'#C Logic Workshop - binary redstone with independent two-channel bridges.',
      '#C This exports the digital circuit, not Minecraft geometry, 15-level dust attenuation or game-tick timing.',
      '#C Bridge up/right states 43..46 are 00,01,10,11. Other orientations use the next groups of four.',
      '#C Change an input lever to state 31 for 0, or 32 for 1. Ordinary crossings never merge channels.',
      `#C For an acyclic circuit allow up to ${pattern.settleGenerations} generations after changing inputs.`,
      ...(pattern.delays?['#C Delay cells are one-generation digital buffers. Feedback can evolve continuously; its timing differs from clocked circuit steps.']:[]),
      ...pattern.inputs.map(p=>`#C INPUT ${clean(p.label)} bit ${p.bit} = ${p.value} at (${p.x},${p.y})`),...pattern.outputs.map(p=>`#C OUTPUT ${clean(p.label)} bit ${p.bit} at (${p.x},${p.y}); state 42=1, 41=0`),
      `x = ${maxX-minX+1}, y = ${maxY-minY+1}, rule = ${RULE}`,...body,'',ruleText].join('\n');
  }
  return {RULE,RULE_STATES:STATES,BRIDGE,bridgeState,output,next,ruleText,compile,toRLE};
});
