(function(){
  'use strict';
  const $=id=>document.getElementById(id),dialog=$('marble-dialog'),canvas=$('marble-canvas'),ctx=canvas.getContext('2d'),url=new URL('./marble-worker.js',document.currentScript.src),M=window.LogicMarble,P=window.LogicBilliardPhysics,C=window.LogicCore;
  let active=false,worker=null,fallback=null,board=null,status=null,frame=0,dirty=true,drag=null,signature='',viewKey='',follow=true,camera={x:0,y:0,scale:7};
  let conversionSource=null,exportWorker=null,exportToken=0,exporting=false;
  const exportURL=new URL('./billiard-golly-worker.js',document.currentScript.src);
  const metrics={frameMs:0,visibleNodes:0,visibleTracks:0,structure:'geometry'};
  function message(text,error=false){$('marble-message').textContent=text;$('marble-message').classList.toggle('error',error);}
  function send(type,extra={}){const data={type,...extra};if(worker)worker.postMessage(data);else fallback?.handle(data);}
  function exportFeedback(text,error=false){$('marble-golly-feedback').textContent=text;$('marble-golly-feedback').classList.toggle('error',error);}
  function stopExport(){exportToken++;exportWorker?.terminate();exportWorker=null;exporting=false;$('marble-golly-export').textContent='导入到 Golly';$('marble-golly-export').disabled=!board;}
  async function exportGolly(){
    if(exporting){stopExport();exportFeedback('已取消导出');return;}if(!board||!status)return;
    let name=$('marble-golly-name').value.trim().replace(/\.(?:rle|zip)$/i,'').trim()||'台球计算机';
    if(/[<>:"/\\|?*\x00-\x1f]|\.$/.test(name)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)){exportFeedback('文件名包含系统保留的字符或名称',true);return;}
    const source=C.clone(conversionSource),ports=status.inputs.map(p=>({...p})),delays=status.delays.map(p=>({...p}));
    for(const node of source.nodes)if(node.type==='input'){const bits=ports.filter(p=>p.group==='root/'+node.id);if(bits.length){const value=C.bitArray(node.value,node.bits||1);for(const p of bits)value[p.bit]=p.value;node.value=C.packBits(value);}}
    for(const group of new Set(delays.map(p=>p.group))){const bits=delays.filter(p=>p.group===group),value=C.bitArray(source.delayState?.[group]||0,Math.max(...bits.map(p=>p.bit))+1);for(const p of bits)value[p.bit]=p.value;(source.delayState??={})[group]=C.packBits(value);}
    const request={board,options:{inputs:ports,delays,saveComments:window.LogicConwayExchange.gollySaveComments(source)}},token=++exportToken;
    exporting=true;$('marble-golly-export').textContent='取消导出';exportFeedback('正在编码台球格子，可点击取消导出…');
    const receiveExport=async data=>{
      if(!active||token!==exportToken)return;
      if(data.progress){exportFeedback('正在编码台球格子 '+Math.floor(data.progress.progress*100)+'%，可取消…');return;}
      if(data.error){stopExport();exportFeedback(data.error,true);return;}
      if(!data.result)return;
      try{
        const key='logic-workshop-export-names-v1-zip';let used=[];try{used=JSON.parse(localStorage.getItem(key)||'[]');if(!Array.isArray(used))used=[];}catch{}
        const names=new Set(used.map(p=>String(p).toUpperCase())),base=C.uniqueName(name,names,96),filename=base+'.zip',blob=new Blob([data.result.archive||window.LogicBilliardGolly.packageZIP(data.result)],{type:'application/zip'}),href=URL.createObjectURL(blob),a=document.createElement('a');
        try{a.href=href;a.download=filename;document.body.append(a);a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(href),60000);}
        try{localStorage.setItem(key,JSON.stringify([...names]));}catch{}
        const generation=data.result.generation;stopExport();exportFeedback('已导出「'+filename+'」。在 Golly 选择 File → Open 打开 ZIP，再点 Circuit.rle；规则会自动安装。在第 '+generation+' 代读取输出（有球为 1）。');
      }catch(error){stopExport();exportFeedback(error.message,true);}
    };
    const startFallback=()=>{exportWorker?.terminate();exportWorker=null;window.LogicBilliardGolly.exportRLE(request.board,{...request.options,onProgress:progress=>receiveExport({progress}),pause:()=>new Promise((resolve,reject)=>setTimeout(()=>token===exportToken?resolve():reject(Error('已取消导出')),0))}).then(result=>receiveExport({result}),error=>receiveExport({error:error.message}));};
    try{exportWorker=new Worker(exportURL);exportWorker.onmessage=({data})=>receiveExport(data);exportWorker.onerror=startFallback;exportWorker.postMessage(request);}catch{startFallback();}
  }
  function resize(){const rect=canvas.getBoundingClientRect(),ratio=Math.min(1.5,devicePixelRatio||1);canvas.width=Math.max(1,Math.round(rect.width*ratio));canvas.height=Math.max(1,Math.round(rect.height*ratio));dirty=true;}
  function setFollow(value){follow=value;$('marble-follow').textContent='跟随球：'+(follow?'开':'关');$('marble-follow').setAttribute('aria-pressed',String(follow));dirty=true;}
  function fit(){if(!board)return;setFollow(false);const r=canvas.getBoundingClientRect(),b=board.bounds,scale=Math.min(9,(r.width-70)/(b.maxX-b.minX),(r.height-130)/(b.maxY-b.minY));camera={scale,x:r.width/2-(b.maxX+b.minX)/2*scale,y:(r.height-70)/2-(b.maxY+b.minY)/2*scale};dirty=true;}
  function label(text,x,y,color='#acbdca'){ctx.fillStyle=color;ctx.font=(12/camera.scale)+'px sans-serif';ctx.textAlign='left';ctx.fillText(text,x,y);}
  function trajectory(cell){
    ctx.strokeStyle=camera.scale>1?'#69829b55':'#99bcd8bb';ctx.lineWidth=.8/camera.scale;
    for(const mask of cell.type==='swap'?[1,2,3]:[2,4,6]){const template=P.cell(cell.type,mask),last=P.sample(template,template.width);for(const ball of template.trace[0].balls){ctx.beginPath();ctx.moveTo(cell.x,cell.lane*16+ball.y);for(const state of template.trace.slice(1)){const p=state.balls.find(p=>p.id===ball.id);ctx.lineTo(cell.x+p.x,cell.lane*16+p.y);}const p=last.balls.find(p=>p.id===ball.id);ctx.lineTo(cell.x+p.x,cell.lane*16+p.y);ctx.stroke();}}
  }
  function overview(minX,maxX,start,end){
    const s=camera.scale,seen=new Set();metrics.visibleNodes=0;
    // Holding mirrors become continuous strokes only when their spacing is subpixel.
    ctx.strokeStyle='#c8dde64d';ctx.lineWidth=.7/s;ctx.beginPath();
    const rowStep=Math.max(1,Math.floor(1/(16*s)));
    for(let lane=start;lane<end;lane+=rowStep)for(const offset of [-1,2]){ctx.moveTo(Math.max(0,minX),lane*16+offset);ctx.lineTo(Math.min(board.endAt,maxX),lane*16+offset);}ctx.stroke();
    let lo=0,hi=board.stages.length;while(lo<hi){const mid=(lo+hi)>>1,t=board.stages[mid];if(t.x+t.width<minX)lo=mid+1;else hi=mid;}
    for(let i=lo;i<board.stages.length;i++){
      const t=board.stages[i];if(t.x>maxX)break;
      if(t.type==='hold')continue;
      if(t.type==='move'&&18*s<1){
        // Adjacent crossover cells form a diagonal. Draw that complete route at
        // overview scale instead of enumerating billions of subpixel mirrors.
        const a=Math.max(0,Math.floor((minX-t.x)/18),t.from-end),b=Math.min(t.from-t.to,Math.ceil((maxX-t.x)/18),t.from-start+1);if(a>=b)continue;
        const key=[t.x+a*18,(t.from-a)*16,t.x+b*18,(t.from-b)*16].map(v=>Math.floor(v*s)).join(':');if(seen.has(key))continue;seen.add(key);
        ctx.strokeStyle='#99bcd8bb';ctx.lineWidth=1/s;ctx.beginPath();ctx.moveTo(t.x+a*18,(t.from-a)*16);ctx.lineTo(t.x+b*18,(t.from-b)*16);ctx.stroke();metrics.visibleNodes+=b-a;continue;
      }
      const width=t.type==='move'?18:40,k0=t.type==='move'?Math.max(0,Math.floor((minX-t.x)/width),t.from-end):0,k1=t.type==='move'?Math.min(t.from-t.to,Math.ceil((maxX-t.x)/width),t.from-start+1):1;
      for(let k=k0;k<k1;k++){
        const cell={x:t.x+k*width,lane:t.type==='move'?t.from-k-1:0,type:t.type==='move'?'swap':'interaction'};if(cell.lane>=end||cell.lane+(cell.type==='swap'?2:4)<=start)continue;
        const key=Math.floor(cell.x*s)+':'+Math.floor(cell.lane*16*s)+':'+cell.type;if(seen.has(key))continue;seen.add(key);trajectory(cell);metrics.visibleNodes++;
        ctx.strokeStyle='#c8dde6';ctx.lineWidth=1/s;ctx.lineCap='round';ctx.beginPath();for(const p of P.geometry(cell.type).walls){ctx.moveTo(cell.x+p.x-.35,cell.lane*16+p.y);ctx.lineTo(cell.x+p.x+.35,cell.lane*16+p.y);}ctx.stroke();
      }
    }
  }
  function draw(){
    frame=0;if(!active)return;
    if(dirty){const started=performance.now();dirty=false;const r=canvas.getBoundingClientRect(),s=camera.scale,ratio=canvas.width/Math.max(1,r.width);
      if(board&&status&&follow){camera.x=r.width*.32-status.tick*s;const lane=status.complete?0:status.active?.lane||0;camera.y=r.height*.3-lane*16*s;}
      ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#0b1520';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.setTransform(ratio*s,0,0,ratio*s,ratio*camera.x,ratio*camera.y);
      if(board){
        const minX=-camera.x/s,maxX=(r.width-camera.x)/s,minY=-camera.y/s,start=Math.max(0,Math.floor(minY/16)-1),count=Math.max(1,Math.ceil(r.height/s/16)+3),end=Math.min(board.tracks,start+count);metrics.visibleTracks=Math.max(0,end-start);
        ctx.strokeStyle='#263a4b';ctx.lineWidth=1/s;
        for(let lane=start;lane<end;lane+=Math.max(1,Math.floor(1/(16*s)))){ctx.beginPath();ctx.moveTo(Math.max(0,minX),lane*16);ctx.lineTo(Math.min(board.endAt,maxX),lane*16);ctx.stroke();}
        const detailed=(maxX-minX)*count<18000&&s>.7;
        if(detailed){const layout=M.layout(board,{minX:minX-2,maxX:maxX+2,start,count});metrics.visibleNodes=layout.cells.length;
          for(const cell of layout.cells){trajectory(cell);if(s>2){label(cell.label,cell.x+1,cell.lane*16-3,'#819ab0');}}
          ctx.strokeStyle='#c8dde6';ctx.lineWidth=Math.max(.3,1.6/s);ctx.lineCap='round';ctx.beginPath();for(const wall of layout.walls){ctx.moveTo(wall.x-.35,wall.y);ctx.lineTo(wall.x+.35,wall.y);}ctx.stroke();
        }else overview(minX,maxX,start,end);
        if(minX<3)for(const p of board.inputs)if(p.lane>=start&&p.lane<end)label(p.label+(p.bit?' ['+p.bit+']':''),-12/s,p.lane*16-5/s,'#a5d7f5');
        if(maxX>=board.endAt)for(const p of [...board.outputs,...board.delays])if(p.lane>=start&&p.lane<end){ctx.strokeStyle='#85dbad';ctx.lineWidth=1.5/s;ctx.beginPath();ctx.moveTo(board.endAt,p.lane*16-3);ctx.lineTo(board.endAt,p.lane*16+3);ctx.stroke();label((p.sourceId?'下一状态 · ':'输出 · ')+p.label,board.endAt+8/s,p.lane*16+4/s,'#a0e9c1');}
        for(const p of status?.particles||[]){ctx.fillStyle='#efd8a1';ctx.beginPath();ctx.arc(p.x,p.y,Math.max(1,2/s),0,Math.PI*2);ctx.fill();if(s>3){ctx.strokeStyle='#f7f3dd';ctx.lineWidth=.8/s;ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(p.x+p.vx*1.8,p.y+p.vy*1.8);ctx.stroke();}}
        const resolution=Math.ceil(r.height),key=start+':'+count+':'+resolution;if(key!==viewKey){viewKey=key;send('view',{view:{start,count,resolution}});}
      }
      metrics.frameMs=performance.now()-started;
    }
    frame=requestAnimationFrame(draw);
  }
  function renderPorts(){
    if(!status)return;const key=JSON.stringify([status.inputs,status.outputs.map(p=>p.value),status.delays]);if(key===signature)return;signature=key;
    window.LogicInputPanel.render($('marble-inputs'),status.inputs,p=>send('input',{id:p.id,value:1-p.value}));
    for(const [i,group] of window.LogicInputPanel.groups(status.inputs).entries())if(group.ports.length>1){const number=document.createElement('small'),ports=group.ports.map(p=>p.port);number.textContent='数值：'+C.formatValue(ports.slice().reverse().map(p=>p.value),board.displayFormat,ports[0].fractionBits);$('marble-inputs').children[i].append(number);}
    const rows=window.LogicInputPanel.groups(status.outputs).map(group=>{const row=document.createElement('div'),name=document.createElement('span'),value=document.createElement('b');row.className='domino-output marble-output';name.textContent=group.label;const ports=group.ports.map(p=>p.port),pending=ports.some(p=>p.value===null);row.classList.toggle('bus',ports.length>1);value.textContent=pending?'…':ports.map(p=>p.value).join('');row.dataset.value=ports.some(p=>p.value===1)?'1':'0';if(!pending&&ports.length>1){const number=document.createElement('small');number.textContent=' = '+C.formatValue(ports.slice().reverse().map(p=>p.value),board.displayFormat,ports[0].fractionBits);value.append(number);}row.append(name,value);return row;});$('marble-outputs').replaceChildren(...rows);if(!rows.length)$('marble-outputs').textContent='当前电路没有外部输出';
    $('marble-memory').textContent=status.delays.length?'逐拍实验（非物理回环）：'+status.delays.map(p=>p.label+' '+p.value+' → '+(p.next??'…')).join('，')+'。下一拍重新布置初态。':'';
  }
  function receive(data){
    if(!active)return;if(data.error){message(data.error,true);return;}
    if(data.board){board=data.board;$('marble-golly-export').disabled=false;camera={x:80,y:100,scale:7};setFollow(true);$('marble-summary').textContent=board.counts.interactions+' 个碰撞单元 · '+board.counts.crossovers+' 个交叉单元 · '+board.tracks+' 条物理轨道 · 化简'+(board.options.simplify?'开':'关');}
    if(data.status){status=data.status;$('marble-tick').textContent='第 '+status.cycle+' 拍 · '+Math.floor(status.tick)+' / '+status.endAt;$('marble-progress').max=status.endAt;$('marble-progress').value=status.tick;$('marble-run').textContent=status.running?'暂停':'放球运行';
      $('marble-conservation').textContent='球数 '+status.currentBalls+' / '+status.ballCount+' · 动能 '+status.energy+' · 球碰撞 '+status.ballCollisions+' 次';
      for(const id of ['marble-run','marble-step','marble-settle','marble-reset'])$(id).disabled=false;
      message(status.running?'硬球弹性碰撞运行中…':status.complete?'本拍完成，球数与动能守恒':'固定反射器已布置，点击放球或运行一拍');renderPorts();
    }dirty=true;
  }
  function convert(){
    stopExport();$('marble-golly-export').disabled=true;exportFeedback('');
    worker?.terminate();worker=null;fallback?.destroy();fallback=null;board=null;status=null;signature=viewKey='';$('marble-inputs').replaceChildren();$('marble-outputs').replaceChildren();$('marble-memory').textContent='';$('marble-summary').textContent='';$('marble-conservation').textContent='';
    for(const id of ['marble-run','marble-step','marble-settle','marble-reset'])$(id).disabled=true;
    message('正在布置台球与固定反射器…');dirty=true;
    const state=$('marble-source').value==='adder'?window.LogicDomino.demo():window.LogicApp.getObservationState(),request={type:'build',state,options:window.LogicApp.getConversionOptions()};
    conversionSource=C.clone(state);
    const startFallback=()=>{worker?.terminate();worker=null;fallback=M.createController(receive);fallback.handle(request);};
    try{worker=new Worker(url);worker.onmessage=event=>receive(event.data);worker.onerror=()=>{if(active&&!fallback)startFallback();};worker.postMessage(request);}catch{startFallback();}
  }
  function close(){active=false;stopExport();worker?.terminate();worker=null;fallback?.destroy();fallback=null;cancelAnimationFrame(frame);frame=0;dialog.close();$('marble-open').focus();}
  $('marble-open').onclick=()=>{active=true;dialog.showModal();resize();$('marble-source').value='current';convert();frame=requestAnimationFrame(draw);};$('marble-close').onclick=close;dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  $('marble-convert').onclick=convert;$('marble-source').onchange=convert;$('marble-fit').onclick=fit;$('marble-follow').onclick=()=>setFollow(!follow);
  $('marble-golly-export').onclick=()=>exportGolly().catch(error=>{stopExport();exportFeedback(error.message,true);});$('marble-golly-open').onclick=()=>{window.open('https://golly.sourceforge.io/webapp/golly.html','_blank','noopener,noreferrer');exportFeedback('在 Golly 选择 File → Open，载入下载的 ZIP，再点 Circuit.rle。包内包含台球专用规则。');};
  $('marble-run').onclick=()=>send('run',{value:!status?.running,speed:Number($('marble-speed').value)});$('marble-step').onclick=()=>send('step');$('marble-settle').onclick=()=>send('settle');$('marble-reset').onclick=()=>send('reset');$('marble-speed').onchange=()=>send('speed',{speed:Number($('marble-speed').value)});
  canvas.addEventListener('contextmenu',event=>event.preventDefault());canvas.addEventListener('pointerdown',event=>{if(![0,2].includes(event.button))return;event.preventDefault();canvas.setPointerCapture(event.pointerId);setFollow(false);drag={id:event.pointerId,x:event.clientX,y:event.clientY};});
  canvas.addEventListener('pointermove',event=>{if(drag?.id!==event.pointerId)return;camera.x+=event.clientX-drag.x;camera.y+=event.clientY-drag.y;drag.x=event.clientX;drag.y=event.clientY;dirty=true;});
  canvas.addEventListener('pointerup',()=>drag=null);canvas.addEventListener('lostpointercapture',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null);
  canvas.addEventListener('wheel',event=>{event.preventDefault();setFollow(false);const r=canvas.getBoundingClientRect(),x=event.clientX-r.left,y=event.clientY-r.top,old=camera.scale,scale=Math.max(1e-12,Math.min(32,old*Math.exp(-Math.max(-100,Math.min(100,event.deltaY))*.002)));camera={scale,x:x-(x-camera.x)*scale/old,y:y-(y-camera.y)*scale/old};dirty=true;},{passive:false});
  dialog.addEventListener('keydown',event=>{event.stopPropagation();if(event.target.matches('input,select,textarea'))return;if(event.code==='Space'){event.preventDefault();$('marble-run').click();}});new ResizeObserver(()=>{if(active)resize();}).observe(canvas);
  window.LogicMarbleView={getStatus:()=>({active,ready:!!board,...status,counts:board?.counts,options:board?.options,camera:{...camera},follow,rendering:{...metrics}}),getBoard:()=>board};
})();
