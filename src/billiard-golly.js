(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./billiard-physics'):root.LogicBilliardPhysics);if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicBilliardGolly=api;})(globalThis,function(P){
  'use strict';
  const RULE='LogicBilliard-v1';
  // C,N,NE,E,SE,S,SW,W,NW -> C'. Every wildcard is independent.
  const transitions=[];
  function transition(center,neighbors,next){const input=[center,...Array.from({length:8},(_,i)=>neighbors[i+1]??'a'+(i+1))];transitions.push([...input,next]);}
  transition(1,{},1);transition(9,{},9); // fixed mirrors and port markers
  transition(2,{1:1},5);transition(2,{},4); // mirror before north-east flight
  transition(3,{5:1},4);transition(3,{},5); // mirror before south-east flight
  transition(0,{1:3,5:2},8); // head-on pair at distance two; signal both balls
  transition(4,{1:8},7);transition(4,{},6);
  transition(5,{5:8},6);transition(5,{},7);
  transition(6,{},0);transition(7,{},0);transition(8,{},0);
  transition(0,{6:6},2);transition(0,{8:7},3); // stream one diagonal cell
  const ruleText=[`@RULE ${RULE}`,
    'Logic Workshop billiard lattice encoding, version 1. This is NOT B3/S23 or BBM-Margolus-emulated.',
    'Exact integer-time encoding of the exported synchronized eastbound hard-ball hardware.',
    'Three CA generations implement one unit of physical time: detect/reflect, resolve, stream.',
    'States 2..7 are balls; 8 is a temporary collision message, not an extra ball.',
    'At generation 0 change an input cell to state 2 for 1, or 0 for 0. Keep auxiliary balls.',
    'State 1: fixed horizontal reflector. State 9: isolated port marker. No gate-output oracle.',
    '', '@TABLE','n_states:10','neighborhood:Moore','symmetries:none',
    ...Array.from({length:8},(_,i)=>`var a${i+1}={0,1,2,3,4,5,6,7,8,9}`),
    ...transitions.map(t=>t.join(',')),
    '', '@COLORS','0 11 21 32','1 170 202 219',
    ...[2,3,4,5,6,7].map(s=>`${s} 239 216 161`),'8 67 114 153','9 102 216 163',''].join('\n');
  const clean=s=>String(s??'').replace(/[\r\n]/g,' ');
  // Evaluate the same table for independent CA tests; it has no circuit access.
  function next(neighborhood){for(const t of transitions)if(t.slice(0,9).every((s,i)=>typeof s==='string'||s===neighborhood[i]))return t[9];return neighborhood[0];}
  async function exportRLE(board,{inputs=board.inputs,delays=board.delays,saveComments=[],onProgress=()=>{},pause=()=>Promise.resolve()}={}){
    const rows=new Map(),geometries={swap:P.geometry('swap'),interaction:P.geometry('interaction')},sourceLanes=new Map(board.initial.map((p,i)=>[p.sourceId,i]));
    const row=y=>{if(!rows.has(y))rows.set(y,{parity:-1,excluded:[],points:new Map()});return rows.get(y);};
    const point=(x,y,state)=>row(y).points.set(x,state);
    const values=new Map([...inputs,...delays].map(p=>[p.sourceId,p.value]));
    board.initial.forEach((p,i)=>{row(i*16-1).parity=0;row(i*16+2).parity=1;if(values.get(p.sourceId)??p.value)point(0,i*16,2);});
    for(const p of [...inputs,...delays]){const lane=sourceLanes.get(p.sourceId);if(lane===undefined)continue;point(-2,lane*16-2,9);point(-2,lane*16+2,9);}
    for(const p of [...board.outputs,...board.delays]){point(board.endAt+2,p.lane*16-4,9);point(board.endAt+2,p.lane*16+4,9);}
    let work=0,previous=Date.now();
    for(const stage of board.stages){
      if(stage.type==='hold')continue;
      const type=stage.type==='move'?'swap':'interaction',g=geometries[type],count=stage.width/g.width;
      for(let k=0;k<count;k++){
        const x=stage.x+k*g.width,lane=type==='swap'?stage.from-k-1:0;
        for(let i=lane;i<lane+g.size;i++)for(const y of [i*16-1,i*16+2])row(y).excluded.push([x,x+g.width]);
        for(const p of g.walls)point(x+p.x,lane*16+p.y,1);
        if(++work%256===0&&Date.now()-previous>60){onProgress({phase:'geometry',progress:stage.x/board.endAt*.5});await pause();previous=Date.now();}
      }
    }
    const ys=[...rows.keys()].sort((a,b)=>a-b),minY=ys[0]??0,minX=-2,maxX=board.endAt+2,lines=[];let line='';
    const emit=(count,symbol)=>{if(!count)return;const token=(count===1?'':count)+symbol;if(line.length+token.length>72){lines.push(line);line='';}line+=token;};
    let previousY=minY;
    for(let index=0;index<ys.length;index++){
      const y=ys[index],r=rows.get(y),intervals=r.excluded.sort((a,b)=>a[0]-b[0]),merged=[];
      for(const [a,b] of intervals){const last=merged.at(-1);if(last&&a<=last[1])last[1]=Math.max(last[1],b);else merged.push([a,b]);}
      if(index)emit(y-previousY,'$');previousY=y;
      // Iterators avoid materializing the many periodic holding reflectors.
      const points=[...r.points].sort((a,b)=>a[0]-b[0]);let pi=0,mi=0,bx=r.parity<0?Infinity:r.parity,cursor=minX,runState=-1,runLength=0;
      function append(x,state){if(x>cursor){if(runLength){emit(runLength,String.fromCharCode(64+runState));runLength=0;runState=-1;}emit(x-cursor,'.');}if(state===runState)runLength++;else{if(runLength)emit(runLength,String.fromCharCode(64+runState));runState=state;runLength=1;}cursor=x+1;}
      let encoded=0;
      while(bx<board.endAt||pi<points.length){
        if(++encoded%16384===0&&Date.now()-previous>60){onProgress({phase:'encoding',progress:.5+.5*index/ys.length});await pause();previous=Date.now();}
        while(mi<merged.length&&bx>=merged[mi][1])mi++;
        if(mi<merged.length&&bx>=merged[mi][0]){bx=merged[mi][1];if(bx%2!==r.parity)bx++;continue;}
        if(bx>=board.endAt)bx=Infinity;
        const p=points[pi];
        if(p&&p[0]<=bx){append(p[0],p[1]);if(p[0]===bx)bx+=2;pi++;}
        else if(bx<board.endAt){append(bx,1);bx+=2;}
        else break;
      }
      if(runLength)emit(runLength,String.fromCharCode(64+runState));
      if(index%8===0){onProgress({phase:'encoding',progress:.5+.5*(index+1)/ys.length});await pause();}
    }
    emit(1,'!');if(line)lines.push(line);
    const generation=board.endAt*3;
    const comments=[`#CXRLE Pos=${minX},${minY} Gen=0`,...saveComments,
      '#C Logic Workshop - Billiard Ball Computer. Embedded custom RuleLoader rule.',
      '#C Open this RLE with File > Open in Golly; the embedded rule section supplies the rule.',
      '#C This is a lattice encoding of this circuit, not Conway B3/S23.',
      '#C One physical time unit = 3 CA generations. Balls are states 2..7; state 8 is a collision message.',
      `#C Read outputs at generation ${generation}. State 2 or 3 present=1; empty=0.`,
      '#C Reset to generation 0 before editing inputs. State 2 = input 1; state 0 = input 0.',
      '#C Do not remove auxiliary balls or reflectors. Garbage balls are retained.',
      '#C Green port markers do not identify auxiliary balls; port coordinates are listed below.',
      ...(delays.length?['#C Delay registers are current-state inputs and next-state outputs for ONE round, not a physical feedback loop.']:[]),
      ...inputs.map(p=>`#C INPUT ${clean(p.label)} bit ${p.bit} = ${p.value} at (0,${p.lane*16})`),
      ...delays.map(p=>`#C DELAY ${clean(p.label)} bit ${p.bit} = ${p.value} `+(sourceLanes.has(p.sourceId)?`at (0,${sourceLanes.get(p.sourceId)*16})`:'(forced constant source)')),
      ...board.outputs.map(p=>`#C OUTPUT ${clean(p.label)} bit ${p.bit} at (${board.endAt},${p.lane*16})`),
      ...board.delays.map(p=>`#C NEXT_STATE ${clean(p.label)} bit ${p.bit} at (${board.endAt},${p.lane*16})`),
      `x = ${maxX-minX+1}, y = ${(ys.at(-1)??minY)-minY+1}, rule = ${RULE}`];
    return {text:[...comments,...lines,'',ruleText].join('\n'),rule:RULE,generation,inputs:inputs.length,outputs:board.outputs.length};
  }
  function packageZIP(result,options={}){
    // Stored ZIP: compatible with Golly 4.x as well as 5.x. Golly 4.x does
    // not read inline RLE rules, so supply the .rule as an actual ZIP entry.
    const encoder=new TextEncoder(),files=options.files||[[RULE+'.rule',ruleText],['Circuit.rle',result.text],['README.txt',
      '台球计算机 → Golly\n\n在 Golly 选择 File → Open，打开这个 ZIP。规则会自动安装，再点击 Circuit.rle。\n也可解压，将 '+RULE+'.rule 放入 Golly 的 Rules 目录后打开 Circuit.rle。\n\n3 代 = 1 个台球时间单位。第 '+result.generation+' 代读取输出。\n输入、输出坐标在 RLE 注释（Pattern Info）中。重置到第 0 代后，把输入格设为状态 2 表示 1，清空表示 0。不要删除辅助球或反射器。\n延迟线表示本拍状态输入和下一状态输出，未构造物理闭环。\n']],parts=[],directory=[];let offset=0;
    function crc(bytes){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let i=0;i<8;i++)value=value>>>1^(value&1?0xedb88320:0);}return (value^0xffffffff)>>>0;}
    for(const [filename,text] of files){const name=encoder.encode(filename),bytes=encoder.encode(text),checksum=crc(bytes),header=new Uint8Array(30+name.length),h=new DataView(header.buffer);h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint32(14,checksum,true);h.setUint32(18,bytes.length,true);h.setUint32(22,bytes.length,true);h.setUint16(26,name.length,true);header.set(name,30);
      const central=new Uint8Array(46+name.length),c=new DataView(central.buffer);c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint32(16,checksum,true);c.setUint32(20,bytes.length,true);c.setUint32(24,bytes.length,true);c.setUint16(28,name.length,true);c.setUint32(42,offset,true);central.set(name,46);parts.push(header,bytes);directory.push(central);offset+=header.length+bytes.length;
    }
    const size=directory.reduce((n,p)=>n+p.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,offset,true);
    const output=new Uint8Array(offset+size+22);let cursor=0;for(const part of [...parts,...directory,end]){output.set(part,cursor);cursor+=part.length;}return output;
  }
  return {RULE,ruleText,next,exportRLE,packageZIP};
});
