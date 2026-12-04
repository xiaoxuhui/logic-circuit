(function(root,factory){
  const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicWireworld=api;
  if(typeof importScripts==='function'){const controller=api.createController(data=>root.postMessage(data));root.onmessage=e=>controller.handle(e.data);}
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const EMPTY=0,WIRE=1,HEAD=2,TAIL=3,COLORS=['#000000','#f59e0b','#2684ff','#ffffff'];
  const key=(x,y)=>x+','+y,position=value=>Number.isSafeInteger(value)&&Math.abs(value)<=1000000000;
  function validate(cells){if(!Array.isArray(cells))throw Error('电线世界图案格式不正确');const seen=new Set();for(const p of cells){if(!Array.isArray(p)||p.length!==3||!position(p[0])||!position(p[1])||!Number.isInteger(p[2])||p[2]<0||p[2]>3||seen.has(key(p[0],p[1])))throw Error('电线世界图案格式不正确');seen.add(key(p[0],p[1]));}return cells;}
  class World{
    constructor(pattern={cells:[]}){if(!pattern||typeof pattern!=='object'||Array.isArray(pattern)||!Array.isArray(pattern.cells)||pattern.kind!==undefined&&pattern.kind!=='wireworld')throw Error('请使用电线世界图案');if(pattern.version!==undefined&&pattern.version!==1)throw Error('不支持这个图案版本');this._cells=new Map();this.neighbours=new Map();this.topology=null;this.heads=new Set();this.tails=new Set();this.generation=Number.isSafeInteger(pattern.generation)&&pattern.generation>=0?pattern.generation:0;this.edit(pattern.cells);}
    get cells(){const t=this.topology;if(t?.dirty){for(let i=0;i<t.ids.length;i++)this._cells.set(t.ids[i],t.states[i]);t.dirty=false;}return this._cells;}
    get(x,y){const id=key(x,y),t=this.topology;return t?(t.states[t.index.get(id)]||EMPTY):(this._cells.get(id)||EMPTY);}
    edit(cells){
      validate(cells);if(!cells.length)return [];
      const t=this.topology;
      if(t&&cells.every(([x,y,state])=>state&&t.index.has(key(x,y)))){
        const changes=[];
        for(const [x,y,state] of cells){const id=key(x,y),index=t.index.get(id);if(t.states[index]===state)continue;t.states[index]=state;this.heads.delete(id);this.tails.delete(id);if(state===HEAD)this.heads.add(id);if(state===TAIL)this.tails.add(id);changes.push([x,y,state]);}
        t.heads=[...this.heads].map(id=>t.index.get(id));t.tails=[...this.tails].map(id=>t.index.get(id));t.dirty=true;return changes;
      }
      void this.cells;this.topology=null;if(cells.some(([x,y,state])=>this.cells.has(key(x,y))!==!!state))this.neighbours.clear();const changes=[];for(const [x,y,state] of cells){const id=key(x,y);if(this.get(x,y)===state)continue;if(state)this.cells.set(id,state);else this.cells.delete(id);this.heads.delete(id);this.tails.delete(id);if(state===HEAD)this.heads.add(id);if(state===TAIL)this.tails.add(id);changes.push([x,y,state]);}return changes;
    }
    step(collect=true){
      if(!this.topology){const ids=[...this.cells.keys()],index=new Map(ids.map((id,i)=>[id,i])),coords=ids.map(id=>id.split(',').map(Number)),states=Uint8Array.from(ids,id=>this.cells.get(id)),neighbours=new Int32Array(ids.length*8).fill(-1);for(let i=0;i<ids.length;i++){const [x,y]=coords[i];let k=i*8;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)if(dx||dy)neighbours[k++]=index.get(key(x+dx,y+dy))??-1;}this.topology={ids,index,coords,states,neighbours,counts:new Uint8Array(ids.length),heads:[...this.heads].map(id=>index.get(id)),tails:[...this.tails].map(id=>index.get(id))};}
      const t=this.topology,touched=[],next=[],changes=[],headIds=new Set(),counts=t.counts;
      for(const i of t.heads)for(let k=i*8;k<i*8+8;k++){const n=t.neighbours[k];if(n>=0&&t.states[n]===WIRE){if(!counts[n])touched.push(n);counts[n]++;}}
      const set=(i,state)=>{t.states[i]=state;if(collect)changes.push([t.coords[i][0],t.coords[i][1],state]);};
      for(const i of t.tails)set(i,WIRE);for(const i of t.heads)set(i,TAIL);for(const i of touched){if(counts[i]===1||counts[i]===2){set(i,HEAD);next.push(i);headIds.add(t.ids[i]);}counts[i]=0;}
      t.dirty=true;t.tails=t.heads;t.heads=next;this.tails=this.heads;this.heads=headIds;this.generation++;return changes;
    }
    status(){return {generation:this.generation,total:this._cells.size,heads:this.heads.size,tails:this.tails.size,wires:this._cells.size-this.heads.size-this.tails.size,stable:!this.heads.size&&!this.tails.size};}
    snapshot(){return {version:1,kind:'wireworld',generation:this.generation,cells:[...this.cells].map(([id,state])=>[...id.split(',').map(Number),state])};}
  }
  function line(x0,y0,x1,y1){if(![x0,y0,x1,y1].every(position))throw Error('导线坐标无效');const cells=[],dx=Math.abs(x1-x0),sx=x0<x1?1:-1,dy=-Math.abs(y1-y0),sy=y0<y1?1:-1;let error=dx+dy;while(true){cells.push([x0,y0]);if(x0===x1&&y0===y1)break;const e=2*error;if(e>=dy){error+=dy;x0+=sx;}if(e<=dx){error+=dx;y0+=sy;}}return cells;}
  function sample(name='signal'){
    const cells=new Map(),put=(x,y,state=WIRE)=>cells.set(key(x,y),[x,y,state]);
    if(name==='signal'){for(let x=-24;x<=24;x++)put(x,0);put(-23,0,TAIL);put(-22,0,HEAD);}
    else if(name==='branch'){for(let x=-18;x<=0;x++)put(x,0);for(let x=1;x<=18;x++){put(x,-x);put(x,x);}put(-13,0,TAIL);put(-12,0,HEAD);}
    else if(name==='loop'){const vertices=[[3,0],[14,0],[17,3],[17,10],[14,13],[3,13],[0,10],[0,3]],path=[];for(let i=0;i<vertices.length;i++){const a=vertices[i],b=vertices[(i+1)%vertices.length];path.push(...line(...a,...b).slice(0,-1));}for(const [x,y] of path)put(x-8,y-6);put(path[0][0]-8,path[0][1]-6,TAIL);put(path[1][0]-8,path[1][1]-6,HEAD);}
    else if(name!=='empty')throw Error('没有这个示例');return {version:1,kind:'wireworld',generation:0,cells:[...cells.values()]};
  }
  function toRLE(pattern){
    if(!pattern||pattern.kind!==undefined&&pattern.kind!=='wireworld')throw Error('请使用电线世界图案');validate(pattern.cells);
    const cells=pattern.cells.filter(p=>p[2]!==EMPTY).slice().sort((a,b)=>a[1]-b[1]||a[0]-b[0]);let minX=0,minY=0,maxX=-1,maxY=-1;
    if(cells.length){minX=Infinity;minY=cells[0][1];maxX=-Infinity;maxY=cells.at(-1)[1];for(const [x] of cells){minX=Math.min(minX,x);maxX=Math.max(maxX,x);}}
    const lines=[],tokens=[],symbols={1:'C',2:'A',3:'B'},add=(n,s)=>{if(n)tokens.push((n>1?n:'')+s);};let row=minY,x=minX,run=0,symbol='';
    const flush=()=>{add(run,symbol);run=0;};
    for(const [cx,cy,state] of cells){if(cy!==row){flush();add(cy-row,'$');row=cy;x=minX;}if(cx>x){flush();add(cx-x,'.');}const next=symbols[state];if(next!==symbol){flush();symbol=next;}run++;x=cx+1;}flush();tokens.push('!');let line='';for(const token of tokens){if(line.length+token.length>70){lines.push(line);line='';}line+=token;}if(line)lines.push(line);
    const generation=Number.isSafeInteger(pattern.generation)&&pattern.generation>=0?pattern.generation:0;
    return '#CXRLE Pos='+minX+','+minY+' Gen='+generation+'\n#C Exported from Logic Workshop Wireworld\nx = '+(maxX-minX+1)+', y = '+(maxY-minY+1)+', rule = WireWorld\n'+lines.join('\n')+'\n';
  }
  function createController(send,compiler){
    let world=new World(),baseline=world.snapshot(),baselineDirty=false,timer=null,fast=false,epoch=0,compiled=null,values={},outputs=[],registers=[],cycle=1,sampleAfter=0,previousClock=null,periodic=false;
    const pending=new Map(),queuedInputs=new Map();
    const stop=()=>{clearInterval(timer);timer=null;fast=false;epoch++;};
    const remember=()=>{if(baselineDirty){baseline=world.snapshot();baselineDirty=false;}};
    const invalidate=()=>{sampleAfter=world.generation+(compiled?.maxReady||0);previousClock=null;periodic=false;for(const p of [...outputs,...registers]){p.value=null;delete p.sampledAt;delete p.pending;}};
    const readPorts=()=>{outputs=compiled?compiled.outputs.map(p=>({...p,value:null})):[];registers=compiled?compiled.registers.map(p=>({...p,value:null})):[];invalidate();};
    function sample(){
      const ports=[...outputs,...registers],period=compiled.period;
      for(const p of ports)if(world.generation>=Math.max(p.ready,sampleAfter)&&world.generation%period===p.phase){p.pending=Number(world.get(p.x,p.y)===HEAD);p.sampledAt=world.generation;}

      // Publish a complete clock window together. Ports with different phases must
      // never expose a mixture of the previous and current sample to the sidebar.
      if(world.generation%period===0&&ports.every(p=>p.sampledAt>world.generation-period)){
        for(const p of ports)p.value=p.pending;
      }
      if(world.generation%period===0){
        const same=(a,b)=>a.size===b.size&&[...a].every(id=>b.has(id));
        periodic=!!previousClock&&same(world.heads,previousClock.heads)&&same(world.tails,previousClock.tails);
        previousClock={heads:new Set(world.heads),tails:new Set(world.tails)};
      }
      for(const p of compiled.feedbacks||[])if(world.generation>=p.ready&&world.generation%period===p.phase){
        const value=Number(world.get(p.x,p.y)===HEAD);
        if(values[p.source]!==value){values[p.source]=value;p.changedAt=world.generation;}
      }
    }
    const snapshot=()=>({...world.snapshot(),...(compiled?{layoutVersion:compiler.LAYOUT_VERSION||1,circuit:compiled.source,options:compiled.options||{simplify:true},inputValues:{...values},pendingInputs:Object.fromEntries(queuedInputs),cycle}: {})});
    const status=()=>({...world.status(),running:!!timer||fast,conversion:!!compiled,conversionOptions:compiled?.options||{simplify:true},physicalFeedback:!!compiled?.feedbacks?.length,cycle,settled:periodic&&registers.length>0&&registers.every(p=>p.value!==null&&p.value===values[p.source]),outputs,registers,inputs:compiled?compiled.inputs.map(({id,group,label,bit,type})=>({id,group,label,bit,type,value:queuedInputs.get(id)??values[id],appliedValue:values[id],pending:queuedInputs.has(id)})):[],logicalGates:compiled?.logicalGates||0,readyAt:sampleAfter,period:compiled?.period||1});
    const emit=(changes=[],replace=false)=>{if(replace)pending.clear();else for(const p of changes)pending.set(key(p[0],p[1]),p);send({changes:[...pending.values()],status:status(),...(replace?{pattern:snapshot()}: {})});pending.clear();};
    function install(board,nextValues,pattern){
      const normalized={};for(const p of board.inputs){const value=p.type==='constant'?1:nextValues?.[p.id]??p.value;if(value!==0&&value!==1)throw Error('电路输入必须为0或1');normalized[p.id]=value;}
      const next=new World(pattern||compiler.activate(board,normalized));stop();queuedInputs.clear();compiled=board;values=normalized;world=next;baseline=world.snapshot();baselineDirty=false;readPorts();if(pattern)sampleAfter=Math.max(compiled.maxReady,world.generation);sample();
    }
    function applyInputs(){
      if(!compiled||world.generation%compiled.period||!queuedInputs.size)return [];
      const cells=[];
      for(const [id,value] of queuedInputs){
        const input=compiled.inputs.find(p=>p.id===id);
        if(values[id]===value)continue;
        // Touch only the source ring at its original phase. Signals already in
        // flight and every feedback loop retain their cells and generation.
        for(const [x,y] of input.oscillator||[])cells.push([x,y,WIRE]);
        if(value)for(const {head,tail} of input.seeds)cells.push([...head,HEAD],[...tail,TAIL]);
        values[id]=value;
      }
      queuedInputs.clear();
      const unique=[...new Map(cells.map(p=>[key(p[0],p[1]),p])).values()];
      const changes=world.edit(unique);invalidate();return changes;
    }
    const advance=()=>{const changes=world.step();if(compiled){changes.push(...applyInputs());sample();}return changes;};
    const settled=()=>{
      if(!compiled)return world.status().stable;
      if(queuedInputs.size||[...outputs,...registers].some(p=>p.value===null))return false;
      if(!registers.length)return world.status().stable;
      // Equality of the complete head/tail field one clock apart proves a
      // periodic fixed point. Equal port values alone cannot establish this.
      return periodic&&registers.every(p=>p.value===values[p.source]);
    };
    function fastForward(target){
      stop();remember();fast=true;const token=epoch;
      const chunk=()=>{if(epoch!==token||!fast)return;const ready=queuedInputs.size?Math.ceil(world.generation/compiled.period)*compiled.period+compiled.maxReady:sampleAfter;target=Math.max(target,Math.ceil(ready/compiled.period)*compiled.period+compiled.period);const changes=new Map(),started=Date.now();let steps=0;
        while(world.generation<target&&steps<32&&Date.now()-started<12){for(const p of advance())changes.set(key(p[0],p[1]),p);steps++;}
        if(world.generation>=target)fast=false;emit([...changes.values()]);if(fast)setTimeout(chunk,0);
      };emit();setTimeout(chunk,0);
    }
    return {destroy:stop,handle(d){try{
      if(d.type==='convert'){if(!compiler)throw Error('电路转换器未载入');install(compiler.build(d.state,d.options),d.values);cycle=1;emit([],true);}
      else if(d.type==='load'){
        if(d.pattern?.circuit){if(!compiler)throw Error('电路转换器未载入');const board=compiler.build(d.pattern.circuit,d.pattern.options),migrated=d.pattern.layoutVersion!==(compiler.LAYOUT_VERSION||1);install(board,d.pattern.inputValues,migrated?undefined:d.pattern);for(const [id,value] of Object.entries(d.pattern.pendingInputs||{}))if(board.inputs.some(p=>p.id===id&&p.type==='input')&&[0,1].includes(value))queuedInputs.set(id,value);cycle=Number.isSafeInteger(d.pattern.cycle)?Math.max(1,d.pattern.cycle):1;if(migrated)send({previousPattern:d.pattern});}
        else{const next=new World(d.pattern);stop();queuedInputs.clear();compiled=null;values={};outputs=[];registers=[];world=next;baseline=world.snapshot();baselineDirty=false;cycle=1;}emit([],true);
      }
      else if(d.type==='input'){
        if(!compiled||!compiled.inputs.some(p=>p.id===d.id&&p.type==='input')||![0,1].includes(d.value))throw Error('电路输入必须为0或1');
        queuedInputs.set(d.id,d.value);invalidate();emit(applyInputs());
      }
      else if(d.type==='next'){if(!compiled||!registers.length||registers.some(p=>p.value===null))throw Error('请先运行到本轮输出');const updated={...values};for(const p of registers)updated[p.source]=p.value;install(compiled,updated);cycle++;emit([],true);}
      else if(d.type==='edit'){stop();queuedInputs.clear();const changes=world.edit(d.cells);world.generation=0;compiled=null;values={};outputs=[];registers=[];baselineDirty=true;emit(changes);}
      else if(d.type==='step'){stop();remember();emit(advance());}
      else if(d.type==='run'){
        stop();remember();if(d.value&&(compiled||!world.status().stable)){
          const speed=Math.max(1,Math.min(120,Number(d.speed)||10));let lastTick=Date.now(),lastEmit=lastTick,credit=0;
          timer=setInterval(()=>{const now=Date.now();credit=Math.min(32,credit+(now-lastTick)*speed/1000);lastTick=now;const started=Date.now();
            while(credit>=1&&Date.now()-started<8){credit--;for(const p of advance())pending.set(key(p[0],p[1]),p);if(settled()){stop();break;}}
            if(!timer||now-lastEmit>=30){emit();lastEmit=now;}
          },16);
        }emit();
      }
      else if(d.type==='settle'||d.type==='tick'){
        if(!compiled)throw Error('请先转换当前电路');
        // A pending switch is committed at the next source phase; include its
        // complete propagation window before reading the next full clock sample.
        const boundary=Math.ceil(world.generation/compiled.period)*compiled.period;
        const ready=queuedInputs.size?boundary+compiled.maxReady:sampleAfter;
        const target=Math.max((Math.floor(world.generation/compiled.period)+1)*compiled.period,(Math.ceil(ready/compiled.period)+1)*compiled.period);
        fastForward(target);
      }
      else if(d.type==='reset'){stop();queuedInputs.clear();if(compiled){world=new World(compiler.activate(compiled,values));readPorts();}else{remember();world=new World({...baseline,generation:0});}emit([],true);}
    }catch(error){stop();emit();send({error:error.message});}}};
  }
  return {EMPTY,WIRE,HEAD,TAIL,COLORS,World,line,sample,toRLE,createController};
});
