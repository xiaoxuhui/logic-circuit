(function(){
  'use strict';
  const $=id=>document.getElementById(id),dialog=$('marble-dialog'),canvas=$('marble-canvas'),ctx=canvas.getContext('2d'),staticCanvas=document.createElement('canvas'),baseCtx=staticCanvas.getContext('2d'),url=new URL('./marble-worker.js',document.currentScript.src),M=window.LogicMarble,C=window.LogicCore;
  let active=false,worker=null,fallback=null,board=null,status=null,states=null,hits=null,frame=0,dirty=true,baseDirty=true,drag=null,visible=[],signature='',camera={x:0,y:0,scale:1},lastReport=0;
  const metrics={frameMs:0,visibleNodes:0};
  function message(text,error=false){$('marble-message').textContent=text;$('marble-message').classList.toggle('error',error);}
  function send(type,extra={}){const data={type,...extra};if(worker)worker.postMessage(data);else fallback?.handle(data);}
  function resize(){const rect=canvas.getBoundingClientRect(),ratio=Math.min(1.5,devicePixelRatio||1);canvas.width=staticCanvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=staticCanvas.height=Math.max(1,Math.round(rect.height*ratio));baseDirty=dirty=true;}
  function fit(){if(!board)return;const rect=canvas.getBoundingClientRect(),b=board.bounds,scale=Math.min(1.6,(rect.width-100)/(b.maxX-b.minX),(rect.height-140)/(b.maxY-b.minY));camera={scale,x:rect.width/2-(b.maxX+b.minX)/2*scale,y:(rect.height-70)/2-(b.maxY+b.minY)/2*scale};baseDirty=dirty=true;}
  function path(context,rail){const p=rail.path;context.beginPath();context.moveTo(p[0].x,p[0].y);context.bezierCurveTo(p[1].x,p[1].y,p[2].x,p[2].y,p[3].x,p[3].y);}
  function ball(x,y,r,color,rotation=0){ctx.save();ctx.translate(x,y);ctx.rotate(rotation);ctx.fillStyle='#0007';ctx.beginPath();ctx.ellipse(2,3,r*1.05,r*.75,0,0,Math.PI*2);ctx.fill();ctx.fillStyle=color;ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();if(camera.scale>.25){ctx.strokeStyle='#fff9';ctx.lineWidth=1;ctx.beginPath();ctx.arc(-r*.25,-r*.25,r*.4,Math.PI,Math.PI*1.7);ctx.stroke();ctx.strokeStyle='#14203280';ctx.beginPath();ctx.moveTo(-r*.6,0);ctx.lineTo(r*.6,0);ctx.stroke();}ctx.restore();}
  function drawBase(){
    const rect=canvas.getBoundingClientRect(),ratio=canvas.width/Math.max(1,rect.width),s=camera.scale;visible=[];
    baseCtx.setTransform(1,0,0,1,0,0);baseCtx.fillStyle='#0c1521';baseCtx.fillRect(0,0,canvas.width,canvas.height);baseCtx.setTransform(ratio*s,0,0,ratio*s,ratio*camera.x,ratio*camera.y);
    const view={x:-camera.x/s,y:-camera.y/s,w:rect.width/s,h:rect.height/s},inside=(x,y,pad=90)=>x>=view.x-pad&&x<=view.x+view.w+pad&&y>=view.y-pad&&y<=view.y+view.h+pad;
    if(!board)return;
    for(const kind of ['return','clock','data','waste'])for(const rail of board.rails)if(rail.kind===kind){
      const xs=rail.path.map(p=>p.x),ys=rail.path.map(p=>p.y);if(Math.max(...xs)<view.x-40||Math.min(...xs)>view.x+view.w+40||Math.max(...ys)<view.y-40||Math.min(...ys)>view.y+view.h+40)continue;
      path(baseCtx,rail);baseCtx.setLineDash([]);baseCtx.strokeStyle='#0c1521';baseCtx.lineWidth=Math.max(13,3/s);baseCtx.stroke();
      baseCtx.strokeStyle=kind==='clock'?'#8c7343':kind==='return'?'#658fc0':kind==='waste'?'#704f56':'#687f98';baseCtx.lineWidth=Math.max(kind==='data'?8:5,1/s);if(kind==='return')baseCtx.setLineDash([8,5]);baseCtx.stroke();baseCtx.setLineDash([]);
      if(s>.18){baseCtx.strokeStyle='#101c2c';baseCtx.lineWidth=kind==='data'?3:2;baseCtx.stroke();}
    }
    board.nodes.forEach((node,index)=>{
      if(!inside(node.x,node.y))return;visible.push(index);baseCtx.fillStyle=node.type==='source'?'#203245':node.type==='nand'?'#2f3a49':node.type==='or'?'#29433f':'#283343';baseCtx.strokeStyle='#8a9eb0';baseCtx.lineWidth=Math.max(1,1/s);
      if(s<.09){baseCtx.fillRect(node.x-4/s,node.y-2/s,8/s,4/s);return;}
      baseCtx.beginPath();baseCtx.roundRect(node.x-56,node.y-33,112,68,9);baseCtx.fill();baseCtx.stroke();
      if(s>.24){baseCtx.textAlign='center';baseCtx.font='12px sans-serif';baseCtx.fillStyle='#d8e5ee';baseCtx.fillText(node.type==='nand'?'与非机构':node.type==='or'?'合流机构':node.type==='store'?'延迟收球仓':node.type==='output'?'输出收球杯':node.label||'输入仓',node.x,node.y-13,106);
        if(node.type!=='source'){baseCtx.font='10px sans-serif';baseCtx.fillStyle='#8ba3b9';baseCtx.fillText(node.label||node.id||'',node.x,node.y+51,160);}
      }
      const branches=board.outgoing[index].filter(id=>board.rails[id].kind==='data').length;
      if(branches>1&&s>.18){baseCtx.fillStyle='#e2bb72';baseCtx.fillRect(node.x-17,node.y+29,34,11);if(s>.35){baseCtx.font='9px sans-serif';baseCtx.fillStyle='#172535';baseCtx.fillText('备球 '+branches,node.x,node.y+38);}}
      if(node.type==='nand'){baseCtx.fillStyle='#4a2830';baseCtx.beginPath();baseCtx.arc(node.x+70,node.y+70,11,0,Math.PI*2);baseCtx.fill();}
    });
    metrics.visibleNodes=visible.length;
  }
  function draw(){
    frame=0;if(!active)return;
    if(dirty){const started=performance.now();dirty=false;if(baseDirty){drawBase();baseDirty=false;}ctx.setTransform(1,0,0,1,0,0);ctx.drawImage(staticCanvas,0,0);
      const ratio=canvas.width/Math.max(1,canvas.getBoundingClientRect().width),s=camera.scale;ctx.setTransform(ratio*s,0,0,ratio*s,ratio*camera.x,ratio*camera.y);
      if(board&&states)for(const index of visible){const node=board.nodes[index],value=states[index],mask=hits[index];
        if(s<.09){if(value>=0){ctx.fillStyle=value?'#e8c077':'#667582';ctx.fillRect(node.x-2/s,node.y-1/s,4/s,2/s);}continue;}
        if(node.type==='nand'){for(let port=0;port<2;port++){const on=mask>>port&1,x=node.x+(port?25:-25);ctx.save();ctx.translate(x,node.y+1);ctx.rotate(on?(port?-.45:.45):0);ctx.fillStyle=on?'#e79578':'#90b4a1';ctx.fillRect(-17,-3,34,6);ctx.restore();}if(s>.3){ctx.font='10px monospace';ctx.fillStyle='#ddd9cc';ctx.textAlign='center';ctx.fillText(value<0?'供球 →':value?'放行 1':'阻挡 0',node.x,node.y+24);}}
        else if(node.type==='source'){if(value)ball(node.x,node.y+7,9,node.sourceType==='fixed'?'#e9c17e':'#dce8f3');else{ctx.strokeStyle='#647c93';ctx.lineWidth=1;ctx.beginPath();ctx.arc(node.x,node.y+7,9,0,Math.PI*2);ctx.stroke();}}
        else if(node.type==='or'){ctx.strokeStyle=mask?'#9ed9be':'#728799';ctx.lineWidth=5;ctx.beginPath();ctx.moveTo(node.x-22,node.y-1);ctx.lineTo(node.x,node.y+19);ctx.lineTo(node.x+22,node.y-1);ctx.stroke();}
        else{ctx.strokeStyle='#9cb1c1';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(node.x-20,node.y-2);ctx.lineTo(node.x-16,node.y+24);ctx.lineTo(node.x+16,node.y+24);ctx.lineTo(node.x+20,node.y-2);ctx.stroke();if(mask)ball(node.x,node.y+12,8,node.type==='store'?'#93c9ff':'#dfc28b');if(s>.3){ctx.font='12px monospace';ctx.textAlign='right';ctx.fillStyle='#d5e1e8';ctx.fillText(value<0?'…':String(value),node.x+44,node.y+17);}}
      }
      const interpolation=status?.running?Math.min(1,(performance.now()-lastReport)*Number($('marble-speed').value)/16):0;
      for(const particle of status?.particles||[]){const rail=board.rails[particle.rail],t=Math.max(0,Math.min(1,(status.tick+interpolation-particle.start)/(particle.end-particle.start))),p=M.point(rail,t);ball(p.x,p.y,Math.max(5,Math.min(9,3/s)),rail.kind==='clock'?'#f3ce86':rail.kind==='waste'?'#e49c93':rail.kind==='return'?'#a6d5ff':'#e4edf4',t*rail.duration*.35);}
      metrics.frameMs=performance.now()-started;
    }
    if(status?.running)dirty=true;frame=requestAnimationFrame(draw);
  }
  function renderPorts(){
    if(!status)return;const key=JSON.stringify([status.inputs,status.outputs.map(p=>p.value),status.delays]);if(key===signature)return;signature=key;
    window.LogicInputPanel.render($('marble-inputs'),status.inputs,p=>send('input',{id:p.id,value:1-p.value}));
    for(const [i,group] of window.LogicInputPanel.groups(status.inputs).entries())if(group.ports.length>1){const number=document.createElement('small'),ports=group.ports.map(p=>p.port);number.textContent='数值：'+C.formatValue(ports.slice().reverse().map(p=>p.value),board.displayFormat,ports[0].fractionBits);$('marble-inputs').children[i].append(number);}
    const rows=window.LogicInputPanel.groups(status.outputs).map(group=>{const row=document.createElement('div'),label=document.createElement('span'),value=document.createElement('b');row.className='domino-output marble-output';label.textContent=group.label;const ports=group.ports.map(p=>p.port),pending=ports.some(p=>p.value===null);row.classList.toggle('bus',ports.length>1);value.textContent=pending?'…':ports.map(p=>p.value).join('');row.dataset.value=ports.some(p=>p.value===1)?'1':'0';if(!pending&&ports.length>1){const number=document.createElement('small');number.textContent=' = '+C.formatValue(ports.slice().reverse().map(p=>p.value),board.displayFormat,ports[0].fractionBits);value.append(number);}row.append(label,value);return row;});$('marble-outputs').replaceChildren(...rows);if(!rows.length)$('marble-outputs').textContent='当前电路没有外部输出';
    $('marble-memory').textContent=status.delays.length?'延迟仓：'+status.delays.map(p=>p.label+' '+p.value+' → '+(p.next??'…')).join('，')+'。下一拍同时放行。':'';
  }
  function receive(data){
    if(!active)return;if(data.error){message(data.error,true);return;}
    if(data.board){board=data.board;states=new Int8Array(board.nodes.length).fill(-1);hits=new Uint8Array(board.nodes.length);$('marble-summary').textContent=board.counts.nand+' 个与非机构 · '+board.counts.or+' 个合流机构 · '+board.counts.delay+' 位延迟仓 · '+board.rails.length+' 段轨道 · 化简'+(board.options.simplify?'开':'关');fit();baseDirty=true;}
    if(data.status){status=data.status;lastReport=performance.now();if(data.reset){states.fill(-1);hits.fill(0);}for(const [node,value,mask] of data.changes||[]){states[node]=value;hits[node]=mask;}
      $('marble-tick').textContent='第 '+status.cycle+' 拍 · '+status.tick+' / '+status.endAt;$('marble-progress').max=status.endAt;$('marble-progress').value=status.tick;$('marble-run').textContent=status.running?'暂停':'放球运行';
      for(const id of ['marble-run','marble-step','marble-settle','marble-reset'])$(id).disabled=false;
      message(status.running?'弹珠运行中…':status.complete?'本拍完成'+(status.delays.length?'，可运行下一拍':'，输出已就绪'):'已就绪，点击放球或运行一拍');renderPorts();
    }dirty=true;
  }
  function convert(){
    worker?.terminate();worker=null;fallback?.destroy();fallback=null;board=null;status=null;signature='';$('marble-inputs').replaceChildren();$('marble-outputs').replaceChildren();$('marble-memory').textContent='';$('marble-summary').textContent='';
    for(const id of ['marble-run','marble-step','marble-settle','marble-reset'])$(id).disabled=true;
    message('正在转换弹珠轨道…');baseDirty=dirty=true;
    const state=$('marble-source').value==='adder'?window.LogicDomino.demo():window.LogicApp.getObservationState(),request={type:'build',state,options:window.LogicApp.getConversionOptions()};
    const startFallback=()=>{worker?.terminate();worker=null;fallback=M.createController(receive);fallback.handle(request);};
    try{worker=new Worker(url);worker.onmessage=event=>receive(event.data);worker.onerror=()=>{if(active&&!fallback)startFallback();};worker.postMessage(request);}catch{startFallback();}
  }
  function close(){active=false;worker?.terminate();worker=null;fallback?.destroy();fallback=null;cancelAnimationFrame(frame);frame=0;dialog.close();$('marble-open').focus();}
  $('marble-open').onclick=()=>{active=true;dialog.showModal();resize();$('marble-source').value='current';convert();frame=requestAnimationFrame(draw);};$('marble-close').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  $('marble-convert').onclick=convert;$('marble-source').onchange=convert;$('marble-fit').onclick=fit;
  $('marble-run').onclick=()=>send('run',{value:!status?.running,speed:Number($('marble-speed').value)});$('marble-step').onclick=()=>send('step');$('marble-settle').onclick=()=>send('settle');$('marble-reset').onclick=()=>send('reset');$('marble-speed').onchange=()=>send('speed',{speed:Number($('marble-speed').value)});
  canvas.addEventListener('contextmenu',event=>event.preventDefault());canvas.addEventListener('pointerdown',event=>{if(![0,2].includes(event.button))return;event.preventDefault();canvas.setPointerCapture(event.pointerId);drag={id:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,moved:false,button:event.button};});
  canvas.addEventListener('pointermove',event=>{if(drag?.id!==event.pointerId)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;drag.moved||=Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY)>4;camera.x+=dx;camera.y+=dy;drag.x=event.clientX;drag.y=event.clientY;baseDirty=dirty=true;});
  canvas.addEventListener('pointerup',event=>{if(drag?.id!==event.pointerId)return;const gesture=drag;drag=null;if(!gesture.moved&&gesture.button===0&&board){const r=canvas.getBoundingClientRect(),x=(event.clientX-r.left-camera.x)/camera.scale,y=(event.clientY-r.top-camera.y)/camera.scale,p=(status?.inputs||[]).find(p=>{const n=board.nodes[p.node??board.inputs.find(q=>q.id===p.id).node];return Math.abs(n.x-x)<=55&&Math.abs(n.y-y)<=35;});if(p)send('input',{id:p.id,value:1-p.value});}});
  canvas.addEventListener('lostpointercapture',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null);
  canvas.addEventListener('wheel',event=>{event.preventDefault();const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top,old=camera.scale,scale=Math.max(1e-7,Math.min(4,old*Math.exp(-Math.max(-100,Math.min(100,event.deltaY))*.002)));camera={scale,x:x-(x-camera.x)*scale/old,y:y-(y-camera.y)*scale/old};baseDirty=dirty=true;},{passive:false});
  dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.target.matches('input,select,textarea'))return;if(event.code==='Space'){event.preventDefault();$('marble-run').click();}});new ResizeObserver(()=>{if(active)resize();}).observe(canvas);
  window.LogicMarbleView={getStatus:()=>({active,ready:!!board,...status,counts:board?.counts,options:board?.options,camera:{...camera},rendering:{...metrics}}),getBoard:()=>board};
})();
