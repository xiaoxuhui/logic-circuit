(() => {
  'use strict';
  const C=window.LogicCore,$=id=>document.getElementById(id),svg=$('canvas'),simulate=C.createSimulator(),countComponents=C.createComponentCounter();
  const conversionPreference='logic-workshop-conversion-simplify';
  let conversionSimplify=true;try{conversionSimplify=localStorage.getItem(conversionPreference)!=='false';}catch{}
  const getConversionOptions=()=>({simplify:conversionSimplify});
  function showConversionPreference(){const button=$('conversion-simplify');button.textContent='自动化简：'+(conversionSimplify?'开':'关');button.setAttribute('aria-pressed',String(conversionSimplify));}
  showConversionPreference();
  $('conversion-simplify').onclick=()=>{conversionSimplify=!conversionSimplify;showConversionPreference();try{localStorage.setItem(conversionPreference,String(conversionSimplify));}catch{}toast(conversionSimplify?'进入其他模式时自动化简电路':'进入其他模式时保留冗余逻辑门');};
  const names={nand:'与非门',delay:'延迟线',input:'输入开关',output:'输出指示灯',hub:'集线器',splitter:'分线器'};
  const formatNames={unsigned:'无符号十进制',signed:'有符号十进制',hex:'十六进制'};
  const subtitles={nand:'NAND',delay:'ONE STEP DELAY',input:'SIGNAL INPUT',output:'SIGNAL OUTPUT',hub:'BUS PACK',splitter:'BUS UNPACK'};
  const desc={delay:'先接收输入，下一步运行时才输出。点击“全部清零”后，所有延迟线输出为 0。',nand:'两个输入都是 1 时，输出为 0。',input:'点击开关设置输入。自动运行时下一刻生效。',output:'实时显示输入端的信号。',hub:'顶部为最低位 b0，按位打包为总线。',splitter:'将总线拆为单比特，顶部为最低位 b0；输入不足时高位补零，超出时丢弃高位。',custom:'你封装的电路，拥有独立的内部逻辑。'};
  let counter=0;const uid=prefix=>prefix+Date.now().toString(36)+(counter++).toString(36);
  const initial=()=>({version:1,nodes:[{id:uid('n'),type:'nand',x:0,y:0}],wires:[],definitions:{}});
  let state=initial(),camera={x:0,y:0,scale:1},selected=null,mode='wire',space=false,gesture=null,sim,saveTimer,toastTimer,unreadableSave=null;
  let past=[],future=[],placement=null,busEdit=null,expanded=null,gateEditor=null,pastePreview=null,lastPointer=null,storageReadFailed=false,recoveryPending=false,wireInspectorTarget=null,delayInspectorTarget=null;
  let delayPageSize=0;
  let packageWireId=null,pickingPackageWire=false;
  const pendingInputs=new Map(),pendingWires=new Map();
  const inputValue=n=>pendingInputs.get(n.id)?.node===n?pendingInputs.get(n.id).value:n.value||0;
  function pendingInputCount(){return [...pendingInputs.values()].filter(p=>state.nodes.includes(p.node)).length+[...pendingWires.values()].filter(p=>p.owner===state).length;}
  const pasteLayer=document.createElementNS('http://www.w3.org/2000/svg','g');pasteLayer.setAttribute('class','paste-preview');pasteLayer.setAttribute('data-paste-preview','');pasteLayer.style.display='none';$('world').append(pasteLayer);
  const placementPreview=document.createElement('div');placementPreview.className='placement-preview';placementPreview.hidden=true;placementPreview.setAttribute('aria-hidden','true');document.body.append(placementPreview);
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const title=n=>n.type==='custom'?C.gateDisplayName(n,state,sim||{}):n.label||(n.constant?'常数':names[n.type]);
  const snapshot=()=>C.clone({version:1,nodes:state.nodes,wires:state.wires,definitions:state.definitions,delayState:state.delayState||{},displayFormat:state.displayFormat||'unsigned',fractionBits:state.fractionBits||0,wireOverrides:state.wireOverrides||{},scopedWireOverrides:state.scopedWireOverrides||{},...(gateEditor?{editorRoot:gateEditor.root}:{})});
  function toast(msg){$('toast').textContent=msg;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4200);}
  const backupKey='logic-workshop-refresh-backups-v1';
  const saveText=()=>unreadableSave??JSON.stringify({...storedSnapshot(),camera:gateEditor?gateEditor.camera:expanded?expanded.camera:camera});
  function readBackups(){try{const items=JSON.parse(localStorage.getItem(backupKey)||'[]');return Array.isArray(items)?items.filter(item=>typeof item?.text==='string'&&typeof item.time==='string').slice(0,10):[];}catch{return [];}}
  function writeStored(key,text){try{localStorage.setItem(key,text);return localStorage.getItem(key)===text;}catch{return false;}}
  function backupText(text,reason,recoverFrom){
    if(!text)return false;
    try{let items=readBackups();if(items[0]?.text===text&&items[0].reason===reason&&items[0].recoverFrom===recoverFrom)return true;items=[{time:new Date().toISOString(),reason,text,...(recoverFrom===undefined?{}:{recoverFrom})},...items.filter(item=>item.text!==text)].slice(0,10);
      while(items.length){if(writeStored(backupKey,JSON.stringify(items)))return true;items.pop();}
    }catch{}return false;
  }
  function checkpoint(reason,backupOnSuccess=true){
    clearTimeout(saveTimer);
    try{
      if(storageReadFailed)throw Error('原存档读取失败');
      const text=saveText();let previous;try{previous=localStorage.getItem('logic-workshop-v1');}catch{}
      const saved=unreadableSave===null?writeStored('logic-workshop-v1',text):previous===text;
      const backed=(backupOnSuccess||!saved||recoveryPending)&&backupText(text,saved?reason:'自动恢复备份',saved?undefined:previous);
      if(backed)recoveryPending=!saved;
      $('save-status').textContent=saved?'已保存到此浏览器':backed?'主存档保存失败，已自动备份':'保存和备份失败，请先导出存档';
      return saved||backed;
    }catch{$('save-status').textContent='保存失败，请留在本页并导出存档';return false;}
  }
  function preserveBeforeLeave(e){if(checkpoint('刷新或关闭前'))return;if(e?.type==='beforeunload'){e.preventDefault();e.returnValue='';}toast('保存和备份未成功，请取消刷新，先全部导出存档');}
  window.addEventListener('beforeunload',preserveBeforeLeave);window.addEventListener('pagehide',preserveBeforeLeave);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')checkpoint('切换页面前');});
  function showBackups(){const items=readBackups();$('backup-list').innerHTML=items.length?items.map((item,i)=>{let detail='原始存档';try{const data=JSON.parse(item.text);detail=(data.nodes?.length||0)+' 个元件 · '+(data.wires?.length||0)+' 根导线 · '+Object.keys(data.definitions||{}).length+' 个自定义门';}catch{}return '<div class="backup-entry"><div><strong>'+escape(new Date(item.time).toLocaleString('zh-CN',{hour12:false}))+'</strong><small>'+escape(detail+' · '+item.reason)+'</small></div><button class="subtle" data-restore-backup="'+i+'">恢复</button></div>';}).join(''):'<p>还没有备份。刷新、关闭或删除时会自动备份。</p>';$('backup-error').textContent='';$('backup-dialog').showModal();}
  $('backups').onclick=showBackups;
  $('backup-list').onclick=e=>{const button=e.target.closest('[data-restore-backup]');if(!button)return;const item=readBackups()[Number(button.dataset.restoreBackup)];if(!item)return;try{C.validate(JSON.parse(item.text));backupText(saveText(),'恢复其他备份前');if(gesture||placement)throw Error('请先结束当前拖动操作');if(gateEditor){if(expanded?.libraryView)setGateMode('edit');finishGateEditing();}else while(expanded)returnToCircuit();importAllText(item.text);$('backup-dialog').close();}catch(error){$('backup-error').textContent=error.message;}};
  function save(){if(unreadableSave!==null||storageReadFailed){$('save-status').textContent='原存档已保留，请先导出备份';return;}clearTimeout(saveTimer);saveTimer=setTimeout(()=>checkpoint('自动保存恢复点',false),200);}
  function commit(before){
    const missing=(a,b)=>{const ids=new Set(b.map(item=>item.id));return a.some(item=>!ids.has(item.id));};
    const removed=missing(before.nodes,state.nodes)||missing(before.wires,state.wires)||Object.keys(before.definitions).some(id=>!state.definitions[id]||(!before.definitions[id].hidden&&state.definitions[id].hidden));
    if(removed){const original=C.clone(before.editorRoot||before);delete original.editorRoot;delete original.wireOverrides;delete original.scopedWireOverrides;backupText(JSON.stringify({...original,camera:gateEditor?gateEditor.camera:camera}),'删除前');}
    if(gateEditor){try{gateEditor.root=C.updateDefinition({...gateEditor.root,definitions:state.definitions,displayFormat:state.displayFormat||'unsigned',fractionBits:state.fractionBits||0},gateEditor.id,state);state.definitions=gateEditor.root.definitions;}catch(error){state=C.clone(before);if(before.editorRoot){gateEditor.root=C.clone(before.editorRoot);state.definitions=gateEditor.root.definitions;}toast(error.message);render();return;}}state.definitions=C.pruneDefinitions(gateEditor?gateEditor.root:state);if(gateEditor)gateEditor.root.definitions=state.definitions;if(JSON.stringify(before)!==JSON.stringify(snapshot())){past.push(before);if(past.length>60)past.shift();future=[];}if(removed)backupText(saveText(),'删除后');render();save();}
  function change(fn){if(unreadableSave!==null||storageReadFailed){toast('原存档读取失败，已保留；请先全部导出备份，再导入恢复');return;}if(expanded){toast(expanded.libraryView?'切换到编辑模式后可修改':'全部收回后即可继续编辑电路');return;}cancelPaste();const before=snapshot();fn();commit(before);}
  function restore(s){stopRunning();pendingInputs.clear();pendingWires.clear();state=C.clone(s);if(gateEditor&&s.editorRoot){gateEditor.root=C.clone(s.editorRoot);state.definitions=gateEditor.root.definitions;delete state.editorRoot;}selected=null;render();save();}
  function undo(){if(!past.length)return;future.push(snapshot());restore(past.pop());}
  function redo(){if(!future.length)return;past.push(snapshot());restore(future.pop());}
  function localPoint(e){const b=svg.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top};}
  function worldPoint(e){const p=localPoint(e);return {x:(p.x-camera.x)/camera.scale,y:(p.y-camera.y)/camera.scale};}
  let cameraMotionUntil=0,cameraFrame=null;
  function syncSvgCamera(){
    $('world').setAttribute('transform',`translate(${camera.x} ${camera.y}) scale(${camera.scale})`);
    $('grid').setAttribute('patternTransform',`translate(${camera.x} ${camera.y}) scale(${camera.scale})`);
    $('zoom-label').textContent=Math.round(camera.scale*100)+'%';
  }
  function setCamera(moving=false){
    if(moving&&expanded?.view.compact){cameraMotionUntil=performance.now()+100;if(cameraFrame===null)cameraFrame=requestAnimationFrame(()=>{cameraFrame=null;if(!showPanImage())syncSvgCamera();});scheduleViewportDraw();return;}
    if(cameraFrame!==null){cancelAnimationFrame(cameraFrame);cameraFrame=null;}syncSvgCamera();
    if(expanded?.view.compact)drawExpanded();
  }
  function zoom(factor,p={x:svg.clientWidth/2,y:svg.clientHeight/2},moving=false){const scale=Math.max(expanded?.025:.2,Math.min(2.5,camera.scale*factor)),ratio=scale/camera.scale;camera.x=p.x-(p.x-camera.x)*ratio;camera.y=p.y-(p.y-camera.y)*ratio;camera.scale=scale;if(gesture&&['pan','instance-node','wire-select','delay-inspect'].includes(gesture.type)){gesture.camera={...camera};gesture.start={...p};gesture.moved=true;}setCamera(moving);save();}
  function fit(initialView=false){
    if(expanded){const view=expanded.view,top=expanded.instanceView?180:100,bottom=expanded.instanceView?140:80,fitted=Math.max(.025,Math.min(1,(svg.clientWidth-80)/view.w,(svg.clientHeight-top-bottom)/view.h)),scale=initialView?Math.max(.8,fitted):fitted;camera={x:initialView?40:(svg.clientWidth-view.w*scale)/2,y:initialView?140:top+(svg.clientHeight-top-bottom-view.h*scale)/2,scale};setCamera();save();return;}
    if(!state.nodes.length){camera={x:svg.clientWidth/2,y:svg.clientHeight/2,scale:1};setCamera();return;}
    const boxes=state.nodes.map(n=>({...n,...C.size(n,state.definitions)})),ps=state.wires.flatMap(w=>C.points(w,state));
    const minX=Math.min(...boxes.map(b=>b.x),...ps.map(p=>p.x)),maxX=Math.max(...boxes.map(b=>b.x+b.w),...ps.map(p=>p.x));
    const minY=Math.min(...boxes.map(b=>b.y),...ps.map(p=>p.y)),maxY=Math.max(...boxes.map(b=>b.y+b.h),...ps.map(p=>p.y));
    const scale=initialView?Math.min(1,svg.clientWidth/320):Math.max(.2,Math.min(1.25,(svg.clientWidth-90)/(maxX-minX||1),(svg.clientHeight-190)/(maxY-minY||1)));
    camera={x:svg.clientWidth*(initialView&&svg.clientWidth>500?.68:.5)-(minX+maxX)/2*scale,y:svg.clientHeight*(initialView?.34:.49)-(minY+maxY)/2*scale,scale};setCamera();if(selected)renderInspector();save();
  }
  function signalClass(bits){return bits?.some(x=>x===1)?'high':'low';}
  function signalText(bits){return !bits?'0':bits.length===1?String(bits[0]||0):bits.slice().reverse().map(x=>x||0).join('');}
  const binary=n=>C.bitArray(n.value||0,n.bits||1).reverse().join('');
  function bitSwitches(n,canvas=false){const bits=n.bits||1,cell=24,center=C.baseSize(n,state.definitions).w/2;return binary(n).split('').map((value,index)=>{const bit=bits-index-1,attrs=`data-bit-toggle="${n.id}" data-bit="${bit}" aria-label="切换 b${bit}" aria-pressed="${value==='1'}"`;return canvas?`<g class="bit-switch ${value==='1'?'high':'low'}" ${attrs} role="button" tabindex="0" transform="translate(${center-bits*cell/2+index*cell} 33)"><title>b${bit} · 点击切换 0/1</title><rect width="${cell-2}" height="31" rx="4"/><text x="${(cell-2)/2}" y="21" text-anchor="middle" style="font-size:14px">${value}</text></g>`:`<button type="button" class="bit-switch ${value==='1'?'high':'low'}" ${attrs} title="b${bit} · 点击切换 0/1">${value}</button>`;}).join('');}
  const decimal=(bits,n)=>C.formatValue(bits||[0],'unsigned',C.nodeFractionBits(n,state));
  function digitCells(text,center){return [...String(text)].map((digit,i)=>`<g class="digit-cell" transform="translate(${center-text.length*12+i*24} 33)"><rect width="22" height="31" rx="4"/><text x="11" y="21" text-anchor="middle">${digit}</text></g>`).join('');}
  const path=ps=>ps.map((p,i)=>(i?'L':'M')+p.x+','+p.y).join(' ');
  function renderWires(target=$('wire-layer')){
    const wireNet=sim.forcedWires.length?C.nets(state):null;
    target.innerHTML=state.wires.map(w=>{const ps=C.points(w,state),bits=sim.wires[w.id],isBus=bits.length>1,mid=ps[Math.floor(ps.length/2)];return `<g class="wire ${selected?.id===w.id?'selected':''}" data-wire="${w.id}" data-forced="${sim.forcedWires.includes(w.id)}"><path class="wire-hit" d="${path(ps)}"/><path class="wire-line ${signalClass(bits)} ${isBus?'bus':''}" d="${path(ps)}"/>${gateEditor&&state.definitions[gateEditor.id].nameWire===w.id?`<text class="bus-label" x="${mid.x+8}" y="${mid.y-9}">自定义导线</text>`:isBus?`<text class="bus-label" x="${mid.x+8}" y="${mid.y-9}">${bits.length}b · ${signalText(bits)}</text>`:''}${sim.forcedWires.includes(w.id)?`<text class="forced-wire-label" x="${mid.x+8}" y="${mid.y+18}">临时 ${C.formatValue(bits,state.displayFormat,C.wireFractionBits(state,w.id,wireNet))}</text>`:''}${[w.a,w.b].filter(e=>!e.node).map(e=>`<circle class="junction" cx="${e.x}" cy="${e.y}" r="3.3"/>`).join('')}</g>`;}).join('');
  }
  function renderNodes(target=$('node-layer')){
    target.innerHTML=state.nodes.map(n=>{const z=C.baseSize(n,state.definitions),ps=C.ports({...n,rotation:0},state.definitions),value=n.type==='input'?C.bitArray(n.value||0,n.bits||1):sim.outputs[n.id];const t=title(n),short=n.type==='custom'?t:t.length>12?t.slice(0,11)+'…':t;
      let symbol='';
      if(n.type==='nand')symbol='<text class="node-glyph" x="76" y="66" text-anchor="middle">⊼</text>';
      else if(n.type==='input')symbol=(n.bits||1)>1?bitSwitches(n,true):`<g class="toggle ${signalClass(value)}" data-toggle="${n.id}" role="button" tabindex="0" aria-label="切换${escape(t)}" aria-pressed="${!!n.value}"><rect x="51" y="32" width="50" height="32" rx="6"/><text x="${z.w/2}" y="54" text-anchor="middle">${signalText(value)}</text></g>`;
      else if(n.type==='output'){const color=signalClass(value)==='high'?'#91e6be':'#7793a8';symbol=value.length>1?`<g class="numeric-display" style="--digit-color:${color}">${digitCells(signalText(value),z.w/2)}</g>`:`<g class="single-indicator"><circle cx="${z.w/2}" cy="49" r="15" fill="${color}18" stroke="${color}"/><text x="${z.w/2}" y="54" text-anchor="middle" fill="${color}" font-family="monospace" font-size="13">${signalText(value)}</text></g>`;}
      else if(n.type==='delay')symbol=`<text class="node-glyph" x="${z.w/2}" y="62" text-anchor="middle" style="font-size:24px">▸▏ ${decimal(sim.values[n.id][0],n)}</text>`;
      else if(n.type==='custom')symbol=`<text x="${z.w/2}" y="${z.h/2+10}" text-anchor="middle" fill="#bca6dd" font-size="23">◇</text>`;
      else symbol=`<path d="M 65 38 L ${n.type==='hub'?87:65} ${z.h/2} L ${n.type==='hub'?65:87} ${z.h-20}" fill="none" stroke="#7dabc4" stroke-width="2"/>`;
      const multiIO=['input','output'].includes(n.type)&&(n.bits||1)>1;if(multiIO)symbol+=`<text class="decimal-summary" x="${z.w/2}" y="${z.h+17}" text-anchor="middle" aria-label="${formatNames[state.displayFormat||'unsigned']}">${C.formatValue(value,state.displayFormat,C.nodeFractionBits(n,state))}</text>`;
      return `<g class="node ${(selected?.type==='nodes'?selected.ids.includes(n.id):selected?.id===n.id)?'selected':''}" data-node="${n.id}" transform="translate(${n.x} ${n.y})"><g transform="${C.rotationTransform(n,state.definitions)}"><title>${escape(t)} · ${escape(desc[n.type])}</title><rect class="body" width="${z.w}" height="${z.h}" rx="9"/><text class="node-title" x="${z.w/2}" y="20" text-anchor="middle">${escape(short)}</text>${symbol}${ps.map(p=>{const bits=sim.portValues[C.key(p)],color=signalClass(bits)==='high'?'#91e6be':'#7c99ac';return `<g class="port" data-port="${p.port}" data-dir="${p.dir}" transform="translate(${p.x-n.x} ${p.y-n.y})"><title>${escape(p.label)} · ${p.width} 位 · ${signalText(bits)}</title><circle r="10" opacity="0"/><circle r="${p.width>1?5.5:4.5}" style="stroke:${color};fill:${signalClass(bits)==='high'?'#91e6be':'#17252e'}"/><text x="${p.dir==='in'?11:-11}" y="3" text-anchor="${p.dir==='in'?'start':'end'}">${escape(p.label.slice(0,9))}</text></g>`;}).join('')}<text class="node-subtitle" x="${z.w/2}" y="${z.h+(multiIO?35:15)}" text-anchor="middle">${escape(n.type==='custom'?(sim.definitionModes[n.def]==='状态真值表'?'STATE TABLE':sim.definitionModes[n.def]==='真值表'?'TRUTH TABLE':'CUSTOM CIRCUIT'):n.constant?'CONSTANT':subtitles[n.type])}</text></g></g>`;
    }).join('');
  }
  function scopedCircuit(scope){
    let local=state,result=simulate(state),path='root';
    for(const id of scope.split('/').slice(1)){
      const n=local.nodes.find(n=>n.id===id);if(n?.type!=='custom')throw Error('导线所属实例已不存在');
      const d=state.definitions[n.def],inputs=Object.fromEntries(d.inputs.map((p,i)=>[p.id,result.portValues[C.key({node:id,dir:'in',port:i})]]));
      path+='/'+id;local={nodes:d.nodes,wires:d.wires,definitions:state.definitions};
      result=C.simulate(local,inputs,1,{memory:state.delayState||{},scope:path,scopedOverrides:state.scopedWireOverrides||{}});
    }
    return {local,result};
  }
  function hasWireForces(){return Object.keys(state.wireOverrides||{}).length>0||Object.values(state.scopedWireOverrides||{}).some(ws=>Object.keys(ws).length);}
  let expansionWorker=null,expansionJob=null,pendingExpansion=null,expansionSequence=0;
  const layerViews=new Map(),layerCacheStats={hits:0,misses:0,invalidations:0},layerCacheLimit=32*1024*1024;let layerSourceKey=null,layerCacheBytes=0;
  const layerKey=frame=>JSON.stringify([frame.maxLayers??null,frame.debugNode??null,!!frame.libraryView]);
  function expansionSourceKey(source){const key=JSON.stringify(source);if(key!==layerSourceKey){if(layerSourceKey!==null)layerCacheStats.invalidations++;layerSourceKey=key;layerViews.clear();layerCacheBytes=0;}return key;}
  function cachedExpansion(frame){const key=layerKey(frame),entry=layerViews.get(key);if(!entry){layerCacheStats.misses++;return null;}layerViews.delete(key);layerViews.set(key,entry);layerCacheStats.hits++;return entry;}
  function rememberExpansion(frame,key,view,stats){
    if(key!==layerSourceKey||view.pending)return;
    const bytes=(view.count||view.leaves.length)*512+2*(view.svg.length+(view.sceneSvg?.length||0)+(view.symbols||[]).reduce((sum,s)=>sum+s.svg.length,0));if(bytes>layerCacheLimit)return;
    const id=layerKey(frame),old=layerViews.get(id);if(old?.view===view){layerViews.delete(id);layerViews.set(id,old);return;}if(old){layerCacheBytes-=old.bytes;layerViews.delete(id);}
    while(layerViews.size>=3||layerCacheBytes+bytes>layerCacheLimit){const first=layerViews.keys().next().value;layerCacheBytes-=layerViews.get(first).bytes;layerViews.delete(first);}
    layerViews.set(id,{view,stats,bytes});layerCacheBytes+=bytes;
  }
  function rememberPresentation(view){for(const entry of layerViews.values())if(entry.view===view&&(drawnRegion?.view===view||!view.compact&&drawnExpandedSvg===view.svg)){entry.presentation={nodes:[...$('node-layer').childNodes],markup:drawnExpandedSvg,region:drawnRegion};break;}}
  function restorePresentation(view){const entry=[...layerViews.values()].find(e=>e.view===view),p=entry?.presentation;if(!p)return;clearPanImage();$('node-layer').replaceChildren(...p.nodes);drawnExpandedSvg=p.markup;drawnRegion=p.region;if(p.region)preparePanImage(p.markup,p.region);}
  function buildCachedExpansion(frame,source){const key=expansionSourceKey(source),cached=cachedExpansion(frame);if(cached){frame.renderStats={...cached.stats,circuitsBuilt:0};return cached.view;}const view=window.LogicExpanded.build(source,{debugNode:frame.debugNode,readOnly:!!frame.libraryView,maxLayers:frame.maxLayers}),stats=window.LogicExpanded.getCacheStats();rememberExpansion(frame,key,view,stats);frame.renderStats=stats;return view;}
  const largeExpansion=source=>window.LogicExpanded.shouldCompact(source);
  const pendingView=()=>({compact:true,pending:true,svg:'',w:200,h:120,leaves:[],frames:[],layouts:[]});
  function positionExpansion(frame,view){const transition=frame.viewportAnchor;if(!transition)return false;delete frame.viewportAnchor;if(JSON.stringify(camera)!==JSON.stringify(transition.camera))return false;const point=window.LogicExpanded.resolveAnchor(view,transition.anchor);camera={x:svg.clientWidth/2-point.x*transition.camera.scale,y:svg.clientHeight/2-point.y*transition.camera.scale,scale:transition.camera.scale};return true;}
  function applyExpansionReady(){if(!expanded?.readyView||gesture||activePointers.size)return;if(performance.now()<cameraMotionUntil){scheduleViewportDraw();return;}const {view,stats,initial,initialCamera,sourceKey}=expanded.readyView;delete expanded.readyView;if(sourceKey!==expanded.workerKey)return;rememberPresentation(expanded.view);rememberExpansion(expanded,sourceKey,view,stats);expanded.view=view;expanded.transitionPending=false;expanded.displayedMaxLayers=expanded.maxLayers;expanded.renderStats=stats;const anchored=positionExpansion(expanded,view);restorePresentation(view);render();if(initial&&!anchored&&JSON.stringify(camera)===JSON.stringify(initialCamera))fit(true);}
  function pumpExpansion(){if(expansionJob||!pendingExpansion)return;if(pendingExpansion.frame!==expanded){pendingExpansion=null;return;}if(!expansionWorker){expansionWorker=new Worker('./src/expanded.js');expansionWorker.onmessage=e=>{const job=expansionJob;expansionJob=null;if(job?.frame===expanded&&job.sourceKey===expanded.workerKey){if(e.data.error){expanded.transitionPending=false;expanded.maxLayers=expanded.displayedMaxLayers;expanded.view.pending=false;delete expanded.viewportAnchor;render();toast(e.data.error);}else{expanded.readyView={view:e.data.view,stats:e.data.stats,initial:job.initial,initialCamera:job.initialCamera,sourceKey:job.sourceKey};applyExpansionReady();}}pumpExpansion();};expansionWorker.onerror=()=>{expansionJob=null;pendingExpansion=null;expansionWorker.terminate();expansionWorker=null;if(expanded){expanded.transitionPending=false;expanded.maxLayers=expanded.displayedMaxLayers;delete expanded.viewportAnchor;render();}toast('展开后台计算失败，请收回后重试');};}expansionJob=pendingExpansion;pendingExpansion=null;expansionWorker.postMessage({id:expansionJob.id,source:expansionJob.source,options:{debugNode:expansionJob.frame.debugNode,readOnly:!!expansionJob.frame.libraryView,maxLayers:expansionJob.frame.maxLayers}});}
  function requestExpansion(frame,source,initial=false){const key=expansionSourceKey(source);if(frame.workerKey===key)return;frame.workerKey=key;const cached=cachedExpansion(frame);if(cached){frame.readyView={view:cached.view,stats:{...cached.stats,circuitsBuilt:0},initial,initialCamera:{...camera},sourceKey:key};applyExpansionReady();return;}pendingExpansion={id:++expansionSequence,frame,source,sourceKey:key,initial,initialCamera:{...camera}};pumpExpansion();}
  function refreshExpanded(){
    if(!expanded)return;
    if(expanded.instanceView){let source=snapshot(),scope='root';for(const frame of [...expanded.parents,expanded]){frame.target=source.nodes.find(n=>n.id===frame.debugNode);scope+='/'+frame.debugNode;frame.scope=scope;frame.view=window.LogicExpanded.focus(source,frame.debugNode);source=frame.view.source;}}
    else if(expanded.view.compact)requestExpansion(expanded,snapshot());else expanded.view=buildCachedExpansion(expanded,snapshot());
  }
  function renderDelayInspector(){
    const target=delayInspectorTarget;if(!target)return;
    const local=target.ownerId?state.definitions[target.ownerId]:state,node=local?.nodes.find(n=>n.id===target.id);if(!node){delayInspectorTarget=null;return;}
    const pageSize=delayPageSize,format=state.displayFormat||'unsigned';let data=C.delayRegisters(state,target.scope,target.page*pageSize,pageSize);
    if(pageSize&&target.page>=Math.ceil(data.total/pageSize)){target.page=Math.max(0,Math.ceil(data.total/pageSize)-1);data=C.delayRegisters(state,target.scope,target.page*pageSize,pageSize);}
    const nodeSpec=C.spec(node,state.definitions),defaultBits=node.bits||nodeSpec.inputs[0]||nodeSpec.outputs[0]||1,canResize=['input','output','delay','hub','splitter'].includes(node.type);
    const choices=[...['delay','nand','input','output','hub','splitter'].map(type=>({value:type,label:names[type],gate:{type,...(type==='nand'?{}:{bits:Math.max(defaultBits,['hub','splitter'].includes(type)?2:1)})}})),...Object.entries(state.definitions).filter(([,d])=>!d.hidden).map(([id,d])=>({value:'custom:'+id,label:d.name,gate:{type:'custom',def:id}}))].filter(choice=>{if(node.type===choice.gate.type&&(node.type!=='custom'||choice.gate.def===node.def))return false;try{C.gateReplacementInfo(state,target.ownerId,target.id,choice.gate);return true;}catch{return false;}}),replaceable=true;
    document.querySelector('.inspector').classList.add('has-selection');
    $('selection-panel').innerHTML='<div class="selection-eyebrow">'+escape(title(node))+' · '+data.total+' 条延迟线</div><div class="selected-name">延迟状态 <button id="close-delay-inspector" class="subtle" aria-label="关闭延迟状态">×</button></div>'+(canResize?numberFields(node,'component'):'')+(target.internal?'':'<button id="context-delete" class="subtle">删除元件</button>')+(replaceable?'<div class="gate-replacement"><label>替换元件 <select id="replace-gate" '+(choices.length?'':'disabled')+'>'+choices.map(choice=>'<option value="'+escape(choice.value)+'">'+escape(choice.label)+'</option>').join('')+'</select></label><label id="replace-width">带宽 <input id="replace-bits" type="number" min="1" max="256" value="1" aria-label="替换元件带宽"></label><p id="replace-description" class="selection-description"></p><button id="apply-replacement" class="subtle" '+(choices.length?'':'disabled')+'>替换</button></div>':'')+'<p class="selection-description">修改当前存储值，输出立即更新。仅作用于当前实例。</p><button id="clear-delay-states" class="subtle" title="清零当前元件内所有延迟状态，包括其它页" '+(data.total?'':'disabled')+'>全部清零</button><div class="delay-list-settings"><label><input type="checkbox" id="delay-all" '+(!pageSize?'checked':'')+'>全部显示</label><label>每页 <input id="delay-page-size" type="number" min="1" max="1000000" value="'+(pageSize||100)+'" '+(!pageSize?'disabled':'')+' aria-label="每页延迟线数量"></label></div><div class="delay-state-list">'+data.items.map(item=>{const value=C.bitArray(item.value,item.width);return '<div class="delay-state-entry" data-delay-path="'+escape(item.path)+'"><div class="delay-state-label" title="'+escape(item.label)+'">'+escape(item.label)+'</div><small>'+item.width+' 位 · '+formatNames[format]+'</small>'+(item.width===1?'<button class="signal-switch '+(value[0]?'on':'')+'" data-delay-toggle="'+escape(item.path)+'" aria-label="切换延迟状态">'+value[0]+' ⇄</button>':'<form data-delay-form="'+escape(item.path)+'"><input data-delay-value aria-label="延迟线数值" maxlength="260" value="'+C.formatValue(value,format,item.fractionBits)+'"><button type="submit" class="subtle">应用</button></form>')+'</div>';}).join('')+'</div>'+(data.total?'':'<p class="selection-description">这个元件内没有延迟线。</p>')+(pageSize&&data.total>pageSize?'<div class="delay-state-pages"><button id="delay-prev" class="subtle" '+(target.page?'':'disabled')+'>上一页</button><label>第 <input id="delay-page" type="number" min="1" max="'+Math.ceil(data.total/pageSize)+'" value="'+(target.page+1)+'" aria-label="延迟状态页码"> / '+Math.ceil(data.total/pageSize)+' 页</label><button id="delay-next" class="subtle" '+((target.page+1)*pageSize<data.total?'':'disabled')+'>下一页</button></div>':'')+'<p id="delay-edit-error" class="error" role="alert"></p>';
    $('selection-status').textContent='实例内部延迟状态 · '+data.total+' 条';
    $('selection-panel').querySelector('.delay-state-list').scrollTop=target.scrollTop||0;
    renderConstantField(node,target.ownerId);
    $('close-delay-inspector').onclick=()=>{delayInspectorTarget=null;render();};
    if(canResize)bindNumberFields(node,'component',(integer,fraction)=>{const next=C.configureNumberBits(state,target.ownerId,target.id,integer,fraction),before=snapshot();stopRunning();state=next;refreshExpanded();commit(before);});
    $('clear-delay-states').onclick=()=>{try{const before=snapshot(),prefix=target.scope+'/';stopRunning();state.delayState=Object.fromEntries(Object.entries(state.delayState||{}).filter(([path])=>path!==target.scope&&!path.startsWith(prefix)));refreshExpanded();commit(before);}catch(error){$('delay-edit-error').textContent=error.message;}};
    const apply=(item,bits)=>{try{const before=snapshot(),next=C.setDelayValue(state,item.path,bits);stopRunning();state.delayState=next;refreshExpanded();commit(before);}catch(error){$('delay-edit-error').textContent=error.message;}};
    const rows=new Map([...$('selection-panel').querySelectorAll('[data-delay-path]')].map(row=>[row.dataset.delayPath,row]));
    for(const item of data.items){const row=rows.get(item.path);if(item.width===1)row.querySelector('[data-delay-toggle]').onclick=()=>apply(item,[1-C.bitArray(state.delayState?.[item.path]||0,1)[0]]);else row.querySelector('form').onsubmit=e=>{e.preventDefault();try{apply(item,C.parseSignal(row.querySelector('[data-delay-value]').value,item.width,format,item.fractionBits));}catch(error){$('delay-edit-error').textContent=error.message;}};}
    if($('delay-prev'))$('delay-prev').onclick=()=>{target.page--;target.scrollTop=0;renderDelayInspector();};if($('delay-next'))$('delay-next').onclick=()=>{target.page++;target.scrollTop=0;renderDelayInspector();};
    $('delay-all').onchange=e=>{delayPageSize=e.target.checked?0:Number($('delay-page-size').value)||100;target.page=0;target.scrollTop=0;renderDelayInspector();};
    $('delay-page-size').onchange=e=>{const value=Number(e.target.value);if(Number.isInteger(value)&&value>0&&value<=1000000){delayPageSize=value;target.page=0;target.scrollTop=0;renderDelayInspector();}};
    if($('delay-page'))$('delay-page').onchange=e=>{const value=Number(e.target.value);if(Number.isInteger(value)&&value>=1&&value<=Math.ceil(data.total/pageSize)){target.page=value-1;target.scrollTop=0;renderDelayInspector();}};
    if($('context-delete'))$('context-delete').onclick=()=>{delayInspectorTarget=null;remove({type:'node',id:target.id});};
    if(replaceable&&choices.length){const chosen=()=>choices.find(choice=>choice.value===$('replace-gate').value),replacement=()=>({...chosen().gate,...(chosen().gate.bits!==undefined?{bits:Number($('replace-bits').value)}:{})}),describe=()=>{try{const info=C.gateReplacementInfo(state,target.ownerId,target.id,replacement());$('apply-replacement').disabled=false;$('replace-description').textContent=info.inputs.length+' 个输入，'+info.outputs.length+' 个输出。'+(info.detachedWires.length?'保留全部连线；'+info.detachedWires.length+' 根线缺少对应端口，保留为未连接线头。':'保留全部输入、输出连线。')+(target.ownerId?'会同步更新所有引用此门的电路。':'');}catch(error){$('apply-replacement').disabled=true;$('replace-description').textContent=error.message;}},select=()=>{const gate=chosen().gate;$('replace-width').hidden=gate.bits===undefined;$('replace-bits').min=1;$('replace-bits').value=gate.bits||1;describe();};$('replace-gate').onchange=select;$('replace-bits').oninput=describe;select();$('apply-replacement').onclick=()=>{try{const before=snapshot();stopRunning();state=C.replaceGate(state,target.ownerId,target.id,replacement());target.page=0;target.scrollTop=0;refreshExpanded();commit(before);}catch(error){$('delay-edit-error').textContent=error.message;}};}
  }
  function openDelayInspector(id){stopRunning();wireInspectorTarget=null;delayInspectorTarget={id,ownerId:expanded?.instanceView?expanded.target.def:null,scope:(expanded?.instanceView?expanded.scope:'root')+'/'+id,page:0,internal:!!expanded?.instanceView};renderDelayInspector();}
  function setWireTemporary(target,value){
    const {local}=scopedCircuit(target.scope),wire=local.wires.find(w=>w.id===target.id);if(!wire)return;
    const net=C.nets(local),group=net.wireNet.get(wire.id);
    if(runTimer){pendingWires.set(target.scope+'/'+group,{owner:state,target:{...target},wire,value});wireInspectorTarget=target;render();toast('临时输入已排队，下一刻开始时生效');return;}
    pendingWires.delete(target.scope+'/'+group);applyWireTemporary(target,value,local,net,group);
  }
  function applyWireTemporary(target,value,local,net,group){
    const before=snapshot(),wire=local.wires.find(w=>w.id===target.id);if(!wire)return;
    writeWireTemporary(target,value,net,group);
    past.push(before);if(past.length>60)past.shift();future=[];wireInspectorTarget=target;refreshExpanded();render();save();
  }
  function writeWireTemporary(target,value,net,group){
    let values;if(target.scope==='root')values=state.wireOverrides=state.wireOverrides||{};else{state.scopedWireOverrides=state.scopedWireOverrides||{};values=state.scopedWireOverrides[target.scope]=state.scopedWireOverrides[target.scope]||{};}
    for(const id of Object.keys(values))if(net.wireNet.get(id)===group)delete values[id];values[target.id]=value;
  }
  function activateWire(target){
    const bits=scopedCircuit(target.scope).result.wires[target.id];if(!bits)return;
    delayInspectorTarget=null;wireInspectorTarget=target;
    const {local}=scopedCircuit(target.scope),group=C.nets(local).wireNet.get(target.id),pending=pendingWires.get(target.scope+'/'+group);
    if(bits.length===1)setWireTemporary(target,[1-((pending?.owner===state?pending.value:bits)[0]||0)]);else if(!expanded&&target.scope==='root')renderSelection();else renderWireInspector(target);
  }
  function renderWireInspector(target={scope:'root',id:selected?.id}){
    const {local,result}=scopedCircuit(target.scope),wire=local.wires.find(w=>w.id===target.id);if(!wire)return;
    const fraction=C.wireFractionBits(local,wire.id),bits=result.wires[wire.id],forced=result.forcedWires.includes(wire.id);document.querySelector('.inspector').classList.add('has-selection');
    $('selection-panel').innerHTML='<div class="selection-eyebrow">已选中导线 · '+bits.length+' 位</div><div class="selected-name">'+(forced?'临时输入已生效':'导线临时输入')+'</div><p class="selection-description">'+(bits.length===1?'左键点击导线切换 0 / 1。':'输入临时数值，覆盖原输入与当前驱动。')+'下一步先采样，再清除临时值。</p>'+(bits.length===1?'<div class="port-reading"><span>当前值</span><code>'+bits[0]+'</code></div>':'<form id="wire-force-form"><label class="property-row">'+formatNames[state.displayFormat||'unsigned']+'<input id="wire-force-value" type="text" maxlength="260" aria-label="导线临时数值" value="'+C.formatValue(bits,state.displayFormat,fraction)+'"></label><button class="primary" type="submit" style="margin-top:12px">应用临时输入</button><p id="wire-force-error" class="error" role="alert"></p></form>');
    $('selection-status').textContent=forced?'临时输入 · 下一步运行后清除':'已选中导线';
    if(bits.length===1)return;
    $('wire-force-form').onsubmit=e=>{e.preventDefault();try{setWireTemporary(target,C.parseSignal($('wire-force-value').value,bits.length,state.displayFormat,fraction));}catch(error){if($('wire-force-error'))$('wire-force-error').textContent=error.message;else toast(error.message);}};
  }
  function renderConstantField(node,ownerId=null){
    if(!node.constant)return;const fraction=C.nodeFractionBits(node,state),form=document.createElement('form');form.id='constant-value-form';form.innerHTML='<label class="property-row">常数值<input id="constant-value" type="text" maxlength="260" value="'+C.formatValue(C.bitArray(node.value||0,node.bits||1),state.displayFormat,fraction)+'" aria-label="常数值"></label><p class="selection-description">封装时不占用外部输入端口。</p><button type="submit" class="subtle">应用常数</button><p id="constant-error" class="error" role="alert"></p>';
    const fields=$('component-fraction-bits')||$('prop-fraction-bits');if(fields)fields.parentElement.after(form);else $('selection-panel').append(form);
    form.onsubmit=e=>{e.preventDefault();try{const next=C.setConstantValue(state,ownerId,node.id,C.parseSignal($('constant-value').value,node.bits||1,state.displayFormat,fraction)),before=snapshot();state=next;refreshExpanded();commit(before);}catch(error){$('constant-error').textContent=error.message;}};
  }
  function numberFields(n,prefix){const f=C.nodeFractionBits(n,state);return '<label class="property-row">整数位<input id="'+prefix+'-integer-bits" type="number" min="1" max="256" step="1" value="'+((n.bits||1)-f)+'" aria-label="整数位"></label><label class="property-row">小数位<input id="'+prefix+'-fraction-bits" type="number" min="0" max="255" step="1" value="'+f+'" aria-label="小数位"></label>';}
  function bindNumberFields(n,prefix,apply){for(const part of ['integer','fraction']){const field=$(prefix+'-'+part+'-bits');if(!field)continue;field.onchange=()=>{try{const a=$(prefix+'-integer-bits').value,b=$(prefix+'-fraction-bits').value;if(!/^\d+$/.test(a)||!/^\d+$/.test(b))throw Error('请输入整数位和小数位的数量');apply(Number(a),Number(b));}catch(error){toast(error.message);render();}};field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();field.blur();}};}}
  function renderInspector(){
    const n=selected?.type==='node'?state.nodes.find(n=>n.id===selected.id):null;
    document.querySelector('.inspector').classList.toggle('has-selection',!!selected);
    if(selected?.type==='nodes'){const count=selected.ids.length;$('selection-panel').innerHTML=`<div class="selection-eyebrow">多选元件</div><div class="selected-name">已选中 ${count} 个元件</div><p class="selection-description">拖动所选元件主体可整体移动。<br>Backspace / Delete 删除元件和关联导线。<br>Esc 取消选择，Ctrl+Z 撤销删除。</p>`;$('selection-status').textContent='已选中 '+count+' 个元件';return;}
    if(selected?.type==='wire'){renderWireInspector();return;}
    if(!n){$('selection-panel').innerHTML=selected?'<div class="selection-eyebrow">已选中导线</div><div class="selected-name">电路连接</div><p class="selection-description">按 Delete 删除，或继续从导线分出一条支路。</p>':'<div class="selection-eyebrow">元件属性</div><div class="selected-name">等待你的选择 <span class="micro">↖</span></div><p class="selection-description">点击画布上的元件，<br>查看信号与调整参数。</p>';$('selection-status').textContent=selected?'已选中导线':'选中元件以查看属性';return;}
    $('selection-status').textContent=title(n)+' · X '+Math.round(n.x)+' / Y '+Math.round(n.y);
    const canBits=['input','output','hub','splitter','delay'].includes(n.type),bits=n.bits||1;
    $('selection-panel').innerHTML=`<div class="selection-eyebrow">已选中元件</div><div class="selected-name">${escape(title(n))}<span class="micro">${escape(subtitles[n.type]||'CUSTOM')}</span></div><div class="selection-description">${desc[n.type]}</div><label class="property-row">名称<input id="prop-name" maxlength="24" value="${escape(n.label||'')}" placeholder="${escape(names[n.type]||title(n))}"></label>${canBits?numberFields(n,'prop'):''}${n.type==='input'?`<div class="property-row">输入值 ${bits===1?`<button id="prop-toggle" class="signal-switch ${n.value?'on':''}">${n.value||0} ⇄</button>`:`<div class="bit-switches" aria-label="二进制输入">${bitSwitches(n)}</div>`}</div>`:''}<div style="margin-top:15px">${C.ports(n,state.definitions).map(p=>`<div class="port-reading"><span>${p.dir==='in'?'输入':'输出'} ${escape(p.label)} · ${p.width} 位</span><code>${signalText(sim.portValues[C.key(p)])}</code></div>`).join('')}</div>`;

    if(['input','output'].includes(n.type)&&bits>1){const row=document.createElement('div');row.className='property-row';row.innerHTML='<span>'+formatNames[state.displayFormat||'unsigned']+'</span><code class="decimal-value">'+C.formatValue(n.type==='input'?C.bitArray(n.value||0,bits):sim.outputs[n.id],state.displayFormat,C.nodeFractionBits(n,state))+'</code>';$('selection-panel').append(row);}
    renderConstantField(n);
    $('prop-name').onchange=e=>change(()=>n.label=e.target.value.trim());
    if(canBits)bindNumberFields(n,'prop',(integer,fraction)=>{const next=C.configureNumberBits(state,null,n.id,integer,fraction);change(()=>state=next);});
    if($('prop-toggle'))$('prop-toggle').onclick=()=>toggle(n.id);

    if(window.innerWidth<=980){
      const panel=document.querySelector('.inspector'),close=document.createElement('button');close.className='inspector-close';close.textContent='×';close.title='关闭属性';close.onclick=()=>{selected=null;render();};panel.prepend(close);panel.querySelectorAll('.inspector-close').forEach((b,i)=>{if(i)b.remove();});
      const r=panel.getBoundingClientRect(),b=svg.getBoundingClientRect(),z=C.size(n,state.definitions),left=b.x+camera.x+n.x*camera.scale,top=b.y+camera.y+n.y*camera.scale;
      if(left+z.w*camera.scale>r.left-12&&left<r.right&&top+z.h*camera.scale>r.top-15&&top<r.bottom){camera.y-=Math.min(top+z.h*camera.scale-r.top+20,Math.max(0,top-b.top-110));setCamera();}
    }
  }
  function renderLibrary(){
    const ids=Object.keys(state.definitions).filter(id=>!state.definitions[id].hidden);$('custom-count').textContent=String(ids.length).padStart(2,'0');$('custom-empty').style.display=ids.length?'none':'';
    $('custom-library').innerHTML=ids.map(id=>{const d=state.definitions[id];return `<div class="custom-entry"><button class="component" data-custom="${id}" title="拖出 ${escape(d.name)}；右键编辑内部电路"><span class="component-symbol" style="color:#bca6dd">◇</span><span><b>${escape(d.name)}</b><small>${d.inputs.length} 输入 / ${d.outputs.length} 输出 · ${escape(sim.definitionModes[id]||'电路模拟')}</small></span></button><button class="delete-custom" data-delete-custom="${id}" title="删除 ${escape(d.name)}" aria-label="删除保存的逻辑门 ${escape(d.name)}"><span aria-hidden="true">×</span><span class="mobile-delete-label">删除</span></button></div>`;}).join('');
  }
  function deleteSavedGate(id){if(expanded||gateEditor||placement||!Object.hasOwn(state.definitions,id))return;const name=state.definitions[id].name;change(()=>{state=C.deleteDefinition(state,id);});toast('已从“我的逻辑门”删除「'+name+'」，可撤销恢复。');}
  $('custom-library').addEventListener('click',e=>{const b=e.target.closest('[data-delete-custom]');if(b){e.stopPropagation();deleteSavedGate(b.dataset.deleteCustom);}});
  $('custom-library').addEventListener('contextmenu',e=>{const b=e.target.closest('[data-custom],[data-delete-custom]');if(b){e.preventDefault();if(b.dataset.custom)debugSavedGate(b.dataset.custom);else deleteSavedGate(b.dataset.deleteCustom);}});
  const storedSnapshot=()=>{const result=gateEditor?C.clone(gateEditor.root):expanded?.original?C.clone(expanded.original):snapshot();delete result.wireOverrides;delete result.scopedWireOverrides;return result;};
  function editingWouldRecurse(id,seen=new Set()){if(!gateEditor)return false;if(id===gateEditor.id)return true;if(seen.has(id))return false;seen.add(id);return state.definitions[id]?.nodes.some(n=>n.type==='custom'&&editingWouldRecurse(n.def,seen))||false;}
  function debugSavedGate(id){if(expanded||gateEditor||placement||gesture)return;const d=state.definitions[id];if(!d)return;stopRunning();cancelPaste();const root=snapshot();gateEditor={id,root,before:C.clone(root),camera:{...camera},mode,past,future};state={version:1,nodes:C.clone(d.nodes),wires:C.clone(d.wires),definitions:root.definitions,displayFormat:root.displayFormat,fractionBits:root.fractionBits||0};past=[];future=[];selected=null;setMode('wire');const before=snapshot();if(repairWirePaths(true))commit(before);else render();fit(true);toast('正在编辑「'+d.name+'」，修改会同步更新所有引用');}
  function setGateMode(nextMode){if(!gateEditor||gesture||placement)return;cancelPaste();stopRunning();if(nextMode==='view'&&!expanded){const view=window.LogicExpanded.build(snapshot(),{readOnly:true});expanded={libraryView:true,view,camera:{...camera},mode};selected=null;setMode('pan');render();fit();}else if(nextMode==='edit'&&expanded?.libraryView){const previous=expanded;expanded=null;camera={...previous.camera};setMode(previous.mode);selected=null;render();}}
  function definitionNames(excludeId){return new Set(Object.entries(state.definitions).filter(([id])=>id!==excludeId).map(([,d])=>d.name.toUpperCase()));}
  $('gate-definition-name').onchange=e=>{
    if(!gateEditor||expanded||gesture||placement)return;
    const name=e.target.value.trim(),old=state.definitions[gateEditor.id].name;
    if(!name||name.length>24){e.target.value=old;toast('名称请输入 1–24 个字');return;}
    const resolved=C.uniqueName(name,definitionNames(gateEditor.id));
    if(resolved!==old)change(()=>state.definitions[gateEditor.id].name=resolved);
    e.target.value=state.definitions[gateEditor.id].name;
  };
  $('gate-definition-name').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.target.blur();}};
  $('gate-mode-edit').onclick=()=>{if(gateEditor)gateEditor.wireNames=false;setGateMode('edit');render();};$('gate-mode-view').onclick=()=>{if(gateEditor)gateEditor.wireNames=false;setGateMode('view');render();};
  $('gate-mode-wire').onclick=()=>{if(!gateEditor)return;setGateMode('edit');gateEditor.wireNames=!gateEditor.wireNames;render();toast('右键选择内部导线，名称显示为：逻辑门名称_导线当前值');};
  function finishGateEditing(){if(!gateEditor||gesture||placement)return;stopRunning();cancelPaste();const previous=gateEditor;gateEditor=null;state=previous.root;past=previous.past;future=previous.future;camera={...previous.camera};setMode(previous.mode);selected=null;commit(previous.before);}
  let runTimer=null,runGeneration=0;const activePointers=new Set();
  document.addEventListener('pointerdown',e=>activePointers.add(e.pointerId),true);
  window.addEventListener('pointerup',e=>{activePointers.delete(e.pointerId);requestAnimationFrame(applyExpansionReady);},true);window.addEventListener('pointercancel',e=>activePointers.delete(e.pointerId),true);window.addEventListener('blur',()=>activePointers.clear());
  function stopRunning(){runGeneration++;clearTimeout(runTimer);runTimer=null;$('auto-run').textContent='自动运行';$('auto-run').setAttribute('aria-pressed','false');}
  function advance(manual=false){
    if(expanded?.libraryView&&!hasWireForces()||gesture||placement||!manual&&activePointers.size||document.querySelector('dialog[open]'))return;
    const record=manual||!!gateEditor&&(pendingInputs.size>0),before=record?snapshot():null;
    for(const pending of pendingInputs.values())if(state.nodes.includes(pending.node))pending.node.value=C.packBits(C.bitArray(pending.value,pending.node.bits||1));
    pendingInputs.clear();
    for(const pending of pendingWires.values())if(pending.owner===state){try{const {local}=scopedCircuit(pending.target.scope);if(!local.wires.includes(pending.wire))continue;const net=C.nets(local);writeWireTemporary(pending.target,pending.value,net,net.wireNet.get(pending.target.id));}catch{}}
    pendingWires.clear();
    state.delayState=C.step(state);state.wireOverrides={};state.scopedWireOverrides={};
    if(expanded)refreshExpanded();
    if(record&&!expanded?.libraryId)commit(before);else{render();save();}
  }
  function startRunning(){stopRunning();const speed=Math.max(.1,Math.min(60,Number($('run-speed').value)||1));$('run-speed').value=speed;const generation=runGeneration,tick=()=>{if(generation!==runGeneration)return;const start=performance.now();advance();if(generation===runGeneration)runTimer=setTimeout(tick,Math.max(16,1000/speed-(performance.now()-start)));};runTimer=setTimeout(tick,1000/speed);$('auto-run').textContent='暂停';$('auto-run').setAttribute('aria-pressed','true');}
  $('next-step').onclick=()=>{stopRunning();advance(true);};
  $('auto-run').onclick=()=>runTimer?stopRunning():startRunning();
  $('run-speed').onchange=()=>{const running=!!runTimer;$('run-speed').value=Math.max(.1,Math.min(60,Number($('run-speed').value)||1));if(running)startRunning();};
  function resetSimulation(mode){if(expanded?.libraryView)return;stopRunning();const before=snapshot(),visible=expanded?.instanceView?expanded.view.source.nodes.map(n=>({...n,scope:expanded.scope})):expanded?.view.leaves;state.delayState=C.resetDelays(state,mode,visible);if(expanded)refreshExpanded();if(expanded?.libraryId){render();save();}else commit(before);}
  $('reset-simulation').onclick=()=>resetSimulation('all');$('reset-partial').onclick=()=>resetSimulation('partial');
  function renderSelection(){
    const ids=new Set(selected?.type==='nodes'?selected.ids:selected?.type==='node'?[selected.id]:[]);
    svg.querySelectorAll('[data-node]').forEach(el=>el.classList.toggle('selected',ids.has(el.dataset.node)));
    svg.querySelectorAll('[data-wire]').forEach(el=>el.classList.toggle('selected',selected?.type==='wire'&&selected.id===el.dataset.wire));
    renderInspector();$('delete').disabled=!selected;$('rotate').disabled=!['node','nodes'].includes(selected?.type);$('debug').disabled=selected?.type!=='node'||!['nand','custom'].includes(state.nodes.find(n=>n.id===selected?.id)?.type);
  }
  let drawnExpandedSvg=null,drawnRegion=null,viewportTimer=null,panImageUrl=null,panImageRegion=null,requestedPanRegion=null,panImageSequence=0,panImageCss=null;
  let panImageActive=false;
  const panImageLayer=document.createElement('div');panImageLayer.id='pan-image-layer';panImageLayer.className='pan-image-surface';panImageLayer.setAttribute('aria-hidden','true');panImageLayer.style.visibility='hidden';svg.after(panImageLayer);
  function hidePanImage(){if(panImageActive)syncSvgCamera();panImageActive=false;panImageLayer.style.visibility='hidden';$('world').style.visibility='';$('grid-bg').style.visibility='';$('node-layer').style.visibility='';}
  function showPanImage(){if(!panImageUrl||panImageRegion!==drawnRegion||expanded?.view!==panImageRegion.view)return false;const region=panImageRegion;panImageLayer.firstChild.style.transform=`translate3d(${camera.x+region.x*camera.scale}px,${camera.y+region.y*camera.scale}px,0) scale(${camera.scale/region.scale})`;if(!panImageActive){panImageActive=true;panImageLayer.style.visibility='visible';$('world').style.visibility='hidden';$('grid-bg').style.visibility='hidden';$('node-layer').style.visibility='hidden';}$('zoom-label').textContent=Math.round(camera.scale*100)+'%';return true;}
  function clearPanImage(){panImageSequence++;hidePanImage();panImageLayer.replaceChildren();if(panImageUrl)URL.revokeObjectURL(panImageUrl);panImageUrl=null;panImageRegion=null;requestedPanRegion=null;}
  async function preparePanImage(markup,region){
    requestedPanRegion=region;const sequence=++panImageSequence;let svgUrl=null,pngUrl=null;
    try{if(panImageCss===null)panImageCss=[...document.styleSheets].flatMap(sheet=>{try{return [...sheet.cssRules].map(rule=>rule.cssText);}catch{return [];}}).join('\n');
      let factor=Math.min(window.devicePixelRatio||1,1.5,3072/(region.w*region.scale),3072/(region.h*region.scale));const area=region.w*region.h*region.scale*region.scale*factor*factor;if(area>6000000)factor*=Math.sqrt(6000000/area);const width=Math.max(1,Math.round(region.w*region.scale*factor)),height=Math.max(1,Math.round(region.h*region.scale*factor));
      const source='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+region.x+' '+region.y+' '+region.w+' '+region.h+'"><style>'+panImageCss+'</style><defs><pattern id="pan-grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#3b4850"/></pattern></defs><rect x="'+region.x+'" y="'+region.y+'" width="'+region.w+'" height="'+region.h+'" fill="#10181e"/><rect x="'+region.x+'" y="'+region.y+'" width="'+region.w+'" height="'+region.h+'" fill="url(#pan-grid)"/>'+markup+'</svg>';svgUrl=URL.createObjectURL(new Blob([source],{type:'image/svg+xml'}));const image=new Image();image.src=svgUrl;await image.decode();
      while(sequence===panImageSequence&&(activePointers.size||performance.now()<cameraMotionUntil))await new Promise(resolve=>setTimeout(resolve,120));if(sequence!==panImageSequence)return;
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;canvas.getContext('2d').drawImage(image,0,0);const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));canvas.width=canvas.height=1;if(!blob)throw Error('No raster');pngUrl=URL.createObjectURL(blob);
      const node=new Image();node.alt='';node.draggable=false;node.src=pngUrl;node.style.width=region.w*region.scale+'px';node.style.height=region.h*region.scale+'px';node.setAttribute('data-pan-background','true');await node.decode();if(sequence!==panImageSequence||region!==drawnRegion||expanded?.view!==region.view)return;const old=panImageUrl;panImageLayer.replaceChildren(node);panImageUrl=pngUrl;pngUrl=null;panImageRegion=region;if(old)URL.revokeObjectURL(old);if(performance.now()<cameraMotionUntil)showPanImage();
    }catch{}finally{if(svgUrl)URL.revokeObjectURL(svgUrl);if(pngUrl)URL.revokeObjectURL(pngUrl);}
  }
  function scheduleViewportDraw(){clearTimeout(viewportTimer);viewportTimer=setTimeout(()=>{applyExpansionReady();drawExpanded();},110);}
  function drawExpanded(){if(!expanded)return;const moving=performance.now()<cameraMotionUntil||panImageActive&&gesture?.type==='pan';if(!moving)hidePanImage();const view=expanded.view;if(view.compact&&moving){scheduleViewportDraw();return;}let markup=view.svg;
    if(view.compact){const rect={x:-camera.x/camera.scale,y:-camera.y/camera.scale,w:svg.clientWidth/camera.scale,h:svg.clientHeight/camera.scale},r=drawnRegion;
      if(r?.view===view&&rect.x>=r.x&&rect.y>=r.y&&rect.x+rect.w<=r.x+r.w&&rect.y+rect.h<=r.y+r.h&&camera.scale>=r.scale*.8&&camera.scale<=r.scale*1.25)return;
      const padX=rect.w*.35,padY=rect.h*.35;drawnRegion={view,x:rect.x-padX,y:rect.y-padY,w:rect.w+2*padX,h:rect.h+2*padY,scale:camera.scale};markup=window.LogicExpanded.viewportSvg(view,drawnRegion,camera.scale);
    }else drawnRegion=null;
    if(drawnExpandedSvg!==markup){$('node-layer').innerHTML=markup;drawnExpandedSvg=markup;}if(view.compact&&markup&&view.sceneSvg&&requestedPanRegion!==drawnRegion)preparePanImage(markup,drawnRegion);
  }
  function render(){
    if(delayInspectorTarget){const list=$('selection-panel').querySelector('.delay-state-list');if(list)delayInspectorTarget.scrollTop=list.scrollTop;}
    $('number-format').value=state.displayFormat||'unsigned';
    sim=simulate(state);if(expanded){$('wire-layer').innerHTML='';drawExpanded();$('draft-layer').innerHTML='';document.querySelector('.inspector').classList.remove('has-selection');const target=expanded.instanceView?expanded.target:gateEditor?{type:'custom',def:gateEditor.id}:expanded.libraryId?{type:'custom',def:expanded.libraryId}:state.nodes.find(n=>n.id===expanded.debugNode),sources=expanded.libraryView||expanded.instanceView?[]:state.nodes.filter(n=>n.type==='input');$('selection-panel').innerHTML='<div class="selection-eyebrow">'+(expanded.instanceView?'状态查看':expanded.libraryView?'查看模式 · 只读':target?'逻辑门调试':'已全部展开')+'</div><div class="selected-name">'+escape(target?(expanded.libraryView||expanded.instanceView?'查看：':'调试：')+title(target):'实时调试电路')+'</div><p class="selection-description">'+(expanded.instanceView?'当前实例的输入和延迟状态已带入内部，保持原值。<br>左键点击内部自定义门继续进入；右键元件修改延迟状态或替换逻辑门。<br>点击导线设置临时值。<br>点击“退出”返回上一层。':expanded.libraryView?'查看内部结构，可平移、缩放；点击导线设置临时输入。<br>切换到编辑模式可修改原层级电路。':'点击输入位可实时切换，返回后保留。<br>输入组、输出组保持各自原来的相对位置。<br>点击导线设置临时输入，点击“返回原电路”恢复画布。')+'</p><div class="debug-sources">'+sources.map(n=>'<div class="debug-source"><span>'+escape(title(n))+'</span><div class="bit-switches">'+bitSwitches(n)+'</div></div>').join('')+'</div>';$('selection-status').textContent=(expanded.instanceView?'状态查看 · 第 '+(expanded.parents.length+1)+' 层 · ':expanded.libraryView?'查看模式 · ':'实时调试 · ')+expanded.view.leaves.length+' 个原始元件';}else{drawnExpandedSvg=null;drawnRegion=null;if(panImageUrl||panImageRegion)clearPanImage();renderWires();renderNodes();renderInspector();}renderLibrary();setCamera();
    $('undo').disabled=!!expanded||!past.length;$('redo').disabled=!!expanded||!future.length;$('delete').disabled=!!expanded||!selected;$('rotate').disabled=!!expanded||!['node','nodes'].includes(selected?.type);$('debug').disabled=!!expanded||selected?.type!=='node'||!['nand','custom'].includes(state.nodes.find(n=>n.id===selected?.id)?.type);$('exit-gate').hidden=!expanded?.instanceView;$('back-to-circuit').hidden=!!expanded?.instanceView||!(expanded||gateEditor);$('back-to-circuit').textContent=gateEditor&&!expanded?.libraryView?'保存并返回原电路':'返回原电路';
    for(const id of ['package','import','new','wire-mode','export-clear'])$(id).disabled=!!expanded;document.querySelectorAll('.library button:not(#minecraft-open):not(#domino-open)').forEach(b=>b.disabled=!!expanded||!!(gateEditor&&(b.dataset.deleteCustom||b.dataset.custom&&editingWouldRecurse(b.dataset.custom))));if(gateEditor)for(const id of ['import','new','export-clear'])$(id).disabled=true;
    $('node-layer').classList.toggle('read-only-view',!!expanded?.libraryView||!!expanded?.instanceView);
    $('gate-view-modes').hidden=!gateEditor;$('gate-definition-name').disabled=!gateEditor||!!expanded;if(document.activeElement!==$('gate-definition-name'))$('gate-definition-name').value=gateEditor?state.definitions[gateEditor.id].name:'';$('gate-mode-edit').setAttribute('aria-pressed',String(!!gateEditor&&!expanded&&!gateEditor.wireNames));$('gate-mode-wire').setAttribute('aria-pressed',String(!!gateEditor?.wireNames));$('gate-mode-view').setAttribute('aria-pressed',String(!!expanded?.libraryView));$('expand').hidden=!!gateEditor||!!expanded?.instanceView;$('expand-layers').hidden=$('expand').hidden;for(const id of ['next-step','auto-run','reset-simulation','reset-partial'])$(id).disabled=!!expanded?.libraryView&&(id!=='next-step'||!hasWireForces());
    $('expand').disabled=!!gateEditor||!expanded&&!state.nodes.some(n=>n.type==='custom');$('expand-layers').disabled=$('expand').disabled;$('expand-layers').textContent=expanded?.maxLayers?'展开多少层 · 当前 '+expanded.maxLayers+' 层':'展开多少层';$('expand').textContent=expanded?'全部收回':'全部展开';$('expand').setAttribute('aria-pressed',String(!!expanded));
    $('onboarding').hidden=!!gateEditor||!!expanded||!(state.nodes.length===1&&state.nodes[0].type==='nand'&&!state.wires.length);
    $('node-count').textContent=gateEditor?(expanded?.libraryView?'查看：':'编辑：')+state.definitions[gateEditor.id].name+' · '+state.nodes.length+' 个元件':expanded?(expanded.transitionPending?'正在切换层数，保留当前画面…':expanded.view.pending?'正在后台展开…':expanded.view.leaves.length+' 个原始元件 · 调试'):state.nodes.length+' 个元件 · '+state.wires.length+' 根导线';
    const counts=countComponents(state);$('nand-count').textContent=counts.nand;$('delay-count').textContent=counts.delay;$('hub-count').textContent=counts.hub;$('splitter-count').textContent=counts.splitter;$('component-counts').title=(gateEditor?'当前门':'当前电路')+'，含自定义门内部元件；同一门每放置一次都会累加，不按类型去重';
    if(expanded&&wireInspectorTarget)try{renderWireInspector(wireInspectorTarget);}catch{wireInspectorTarget=null;}
    if(delayInspectorTarget)try{renderDelayInspector();}catch(error){delayInspectorTarget=null;toast(error.message);}
    $('sim-status').textContent=sim.issues.length?'检查连接':'信号已稳定';
    $('sim-dot').style.background=sim.issues.length?'#e5b978':'#91e6be';
    const waiting=pendingInputCount();$('sim-detail').textContent=waiting?waiting+' 个输入等待下一刻开始时生效。':sim.issues[0]||(!state.wires.length?'未接线输入默认为 0（低电平）。':'电路正在实时响应输入变化。');
  }
  function returnToCircuit(){wireInspectorTarget=null;delayInspectorTarget=null;if(gateEditor){if(expanded?.libraryView)setGateMode('edit');finishGateEditing();return;}if(!expanded||gesture||placement)return;if(!expanded.instanceView)stopRunning();if(expanded.instanceView&&expanded.parents.length){const parent=expanded.parents.pop();Object.assign(expanded,{view:parent.view,target:parent.target,debugNode:parent.debugNode,scope:parent.scope});camera={...parent.camera};refreshExpanded();render();save();return;}const previous=expanded;rememberPresentation(previous.view);expanded=null;if(previous.original)state=previous.original;camera={...previous.camera};setMode(previous.mode);selected=null;if(previous.before)commit(previous.before);else{render();save();}}
  function enterExpanded(debugNode=null,maxLayers,viewportAnchor=null){if(gateEditor||expanded||gesture||placement||document.querySelector('dialog[open]'))return;if(!debugNode&&!state.nodes.some(n=>n.type==='custom')){toast('先在画布上放置一个自定义门');return;}try{wireInspectorTarget=null;delayInspectorTarget=null;const source=snapshot(),background=largeExpansion(source),frame={debugNode,maxLayers},view=background?pendingView():buildCachedExpansion(frame,source);expanded={view,debugNode,maxLayers,renderStats:frame.renderStats,displayedMaxLayers:maxLayers,camera:{...camera},mode,viewportAnchor};if(viewportAnchor)camera={...viewportAnchor.camera};selected=null;setMode('pan');const anchored=!background&&positionExpansion(expanded,view);if(!background)restorePresentation(view);render();if(background)requestExpansion(expanded,source,true);else if(!anchored)fit(true);}catch(error){toast(error.message);}}
  function changeExpansionLayers(maxLayers,viewportAnchor){
    if(!expanded){enterExpanded(null,maxLayers);return;}const previous=expanded;
    try{wireInspectorTarget=null;delayInspectorTarget=null;const source=snapshot();expanded={view:previous.view,debugNode:previous.debugNode,maxLayers,displayedMaxLayers:previous.displayedMaxLayers,camera:previous.camera,mode:previous.mode,viewportAnchor,transitionPending:true,renderStats:previous.renderStats};
      if(largeExpansion(source)){render();requestExpansion(expanded,source);}else{rememberPresentation(previous.view);expanded.view=buildCachedExpansion(expanded,source);expanded.transitionPending=false;expanded.displayedMaxLayers=maxLayers;positionExpansion(expanded,expanded.view);restorePresentation(expanded.view);render();}
    }catch(error){expanded=previous;render();toast(error.message);}
  }
  function toggleExpanded(){if(expanded)returnToCircuit();else enterExpanded();}
  function enterGateView(id){
    if((expanded&&!expanded.instanceView)||gateEditor||gesture||placement)return;
    try{
      wireInspectorTarget=null;delayInspectorTarget=null;const scope=expanded?expanded.scope+'/'+id:'root/'+id,source=expanded?expanded.view.source:snapshot(),target=source.nodes.find(n=>n.id===id),view=window.LogicExpanded.focus(source,id);
      if(expanded){expanded.parents.push({view:expanded.view,target:expanded.target,debugNode:expanded.debugNode,scope:expanded.scope,camera:{...camera}});Object.assign(expanded,{view,target,debugNode:id,scope});}
      else expanded={view,target,parents:[],debugNode:id,scope,instanceView:true,camera:{...camera},mode};
      selected=null;setMode('pan');render();fit();
    }catch(error){toast(error.message);}
  }
  function placementNode(type,def){const n={id:uid('n'),type:type==='constant'?'input':type,x:0,y:0};if(type==='constant'){n.constant=true;n.value=0;n.fractionBits=0;}if(type==='input')n.value=0;if(['input','output','hub','splitter','delay'].includes(type))n.fractionBits=0;if(type==='hub'||type==='splitter')n.bits=2;if(type==='custom')n.def=def;return n;}
  function previewPlacement(e){
    if(!placement)return;const g=placement,n=g.node,z=C.size(n,state.definitions),r=svg.getBoundingClientRect(),hit=document.elementFromPoint(e.clientX,e.clientY),inside=e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom&&(hit===svg||svg.contains(hit)),scale=inside?camera.scale:1;
    g.inside=inside;g.point={clientX:e.clientX,clientY:e.clientY};g.moved=g.moved||Math.hypot(e.clientX-g.start.x,e.clientY-g.start.y)>5;
    placementPreview.style.left=(e.clientX-(z.w/2+8)*scale)+'px';placementPreview.style.top=(e.clientY-(z.h/2+8)*scale)+'px';placementPreview.style.width=(z.w+16)*scale+'px';placementPreview.style.height=(z.h+16)*scale+'px';placementPreview.classList.toggle('can-drop',inside);
    placementPreview.innerHTML=`<svg viewBox="-8 -8 ${z.w+16} ${z.h+16}" width="100%" height="100%"><g class="node selected"><rect class="body" width="${z.w}" height="${z.h}" rx="9"/><text class="node-title" x="${z.w/2}" y="20" text-anchor="middle">${escape(title(n))}</text><text x="${z.w/2}" y="${z.h/2+15}" text-anchor="middle" fill="#91e6be" font-size="30">${({nand:'⊼',delay:'▸▏',input:'01',output:'◉',hub:'⇥',splitter:'⇤',custom:'◇'})[n.type]}</text>${C.ports(n,state.definitions).map(p=>`<circle cx="${p.x}" cy="${p.y}" r="5" fill="#17252e" stroke="#91e6be"/>`).join('')}</g></svg>`;
  }
  function endPlacement(e,cancel=false){
    if(!placement)return;const g=placement;if(e&&e.pointerId!==undefined&&e.pointerId!==g.pointerId)return;if(e&&!cancel)previewPlacement(e);placement=null;placementPreview.hidden=true;document.body.classList.remove('placing-component');g.source.classList.remove('being-dragged');if(g.source.hasPointerCapture(g.pointerId))g.source.releasePointerCapture(g.pointerId);
    if(cancel||!g.moved||!g.inside)return;
    const p=worldPoint(g.point);if(['hub','splitter'].includes(g.node.type)){openBusDialog(g.node,p);return;}const z=C.size(g.node,state.definitions);g.node.x=Math.round((p.x-z.w/2)/12)*12;g.node.y=Math.round((p.y-z.h/2)/12)*12;
    change(()=>{state.nodes.push(g.node);selected={type:'node',id:g.node.id};});
  }
  document.querySelector('.library').addEventListener('pointerdown',e=>{
    const source=e.target.closest('[data-add],[data-custom]');if(!source||source.disabled||e.button!==0||gesture||placement||expanded)return;if(state.nodes.length>=500)return toast('当前画布已达 500 个元件');
    placement={node:placementNode(source.dataset.add||'custom',source.dataset.custom),source,pointerId:e.pointerId,start:{x:e.clientX,y:e.clientY},moved:false};source.setPointerCapture(e.pointerId);source.classList.add('being-dragged');document.body.classList.add('placing-component');placementPreview.hidden=false;previewPlacement(e);e.preventDefault();
  });
  document.addEventListener('pointermove',e=>{if(placement&&e.pointerId===placement.pointerId){previewPlacement(e);e.preventDefault();}},{passive:false});
  document.addEventListener('pointerup',e=>endPlacement(e));document.addEventListener('pointercancel',e=>endPlacement(e,true));
  document.addEventListener('lostpointercapture',e=>{if(placement&&e.pointerId===placement.pointerId)endPlacement(e,true);});
  function rerouteWires(){for(const w of state.wires)if(w.autoRoute){const routed=C.route(w.a,w.b,state,w.id);if(routed)w.via=routed.slice(1,-1);}}
  function repairWirePaths(automaticOnly=false){
    const freeEnds=state.wires.flatMap(w=>[w.a,w.b]).filter(p=>!p.node),touchesFree=ps=>freeEnds.some(p=>ps.slice(1).some((q,i)=>C.distance(p,C.project(p,ps[i],q))<.05));let changed=false;
    for(const w of state.wires){if(automaticOnly&&!w.autoRoute||!w.a.node||!w.b.node||touchesFree(C.points(w,state)))continue;const candidate=w.autoRoute&&w.via?.length?C.route(w.a,w.b,state,w.id,'short'):null,length=ps=>ps.slice(1).reduce((sum,q,i)=>sum+C.distance(ps[i],q),0),direct=candidate&&length(candidate)<length(C.points(w,state))-1e-6?candidate:null;if(!direct&&!C.wireOverlaps(w,state)&&!C.wireHitsGate(w,state)&&!C.wireNearPort(w,state))continue;const routed=direct||C.route(w.a,w.b,state,w.id);if(!routed||touchesFree(routed))continue;const via=routed.slice(1,-1);if(JSON.stringify(w.via)!==JSON.stringify(via)||!w.autoRoute){w.via=via;w.autoRoute=true;changed=true;}}
    return changed;
  }
  function rotateSelected(){if(expanded||gesture||placement)return;const ids=selected?.type==='nodes'?selected.ids:selected?.type==='node'?[selected.id]:[];if(!ids.length)return;change(()=>{for(const n of state.nodes.filter(n=>ids.includes(n.id))){const before=C.size(n,state.definitions);n.rotation=((n.rotation||0)+90)%360;const after=C.size(n,state.definitions);n.x+=(before.w-after.w)/2;n.y+=(before.h-after.h)/2;}rerouteWires();});}
  function setInputValue(n,value){if(expanded?.libraryView||expanded?.instanceView)return;if(n.type!=='input'||inputValue(n)===value)return;if(runTimer){pendingInputs.set(n.id,{node:n,value});render();toast('输入已排队，下一刻开始时生效');return;}pendingInputs.delete(n.id);const before=snapshot();n.value=value;if(expanded?.libraryId){const saved=state.definitions[expanded.libraryId].nodes.find(p=>p.id===n.id);if(saved)saved.value=value;expanded.view=window.LogicExpanded.build(snapshot());render();save();return;}if(expanded){refreshExpanded();selected=null;}else selected={type:'node',id:n.id};commit(before);}
  $('number-format').onchange=e=>{const format=e.target.value;if(!C.DISPLAY_FORMATS.includes(format))return;const before=snapshot();state.displayFormat=format;if(expanded?.original)expanded.original.displayFormat=format;if(expanded)refreshExpanded();if(expanded?.libraryId){render();save();}else commit(before);};
  function toggle(id){const n=state.nodes.find(n=>n.id===id);if(n){const values=C.bitArray(inputValue(n),n.bits||1);for(let bit=0;bit<values.length;bit++){values[bit]=1-values[bit];if(values[bit])break;}setInputValue(n,C.packBits(values));}}
  function toggleBit(id,bit){const n=state.nodes.find(n=>n.id===id);if(!n||n.type!=='input'||!Number.isInteger(bit)||bit<0||bit>=(n.bits||1))return;const values=C.bitArray(inputValue(n),n.bits||1);values[bit]=1-values[bit];setInputValue(n,C.packBits(values));}
  function activateBit(target){const id=target.dataset.bitToggle,bit=Number(target.dataset.bit),panel=target.closest('#selection-panel'),focused=document.activeElement===target;toggleBit(id,bit);if(focused)(panel?$('selection-panel'):svg).querySelector(`[data-bit-toggle="${id}"][data-bit="${bit}"]`)?.focus({preventScroll:true});}
  document.addEventListener('click',e=>{const t=e.target.closest('[data-bit-toggle]');if(t)activateBit(t);});
  document.addEventListener('keydown',e=>{const t=e.target.closest('[data-bit-toggle]');if(t&&['Enter',' '].includes(e.key)&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();e.stopPropagation();activateBit(t);}},true);
  function updateBusSummary(){if(!busEdit)return;const i=Number($('bus-count').value),f=Number($('bus-fraction-count').value);$('bus-summary').textContent=i+' 位整数 + '+f+' 位小数 = '+(i+f)+' 位总线；'+(busEdit.node.type==='hub'?'按位合并':'按位拆分')+'，小数低位在前。';}
  function openBusDialog(node,center=null){busEdit={node,center};const f=C.nodeFractionBits(node,state);$('bus-heading').textContent='设置'+names[node.type];$('bus-count').value=(node.bits||2)-f;$('bus-fraction-count').value=f;$('bus-error').textContent='';$('bus-confirm').textContent=center?'放置元件':'应用';updateBusSummary();$('bus-dialog').showModal();$('bus-count').focus();$('bus-count').select();}
  for(const id of ['bus-count','bus-fraction-count'])$(id).oninput=()=>{updateBusSummary();$('bus-error').textContent='';};
  $('bus-dialog').addEventListener('close',()=>{if(!$('bus-dialog').open)busEdit=null;});
  $('bus-form').onsubmit=e=>{e.preventDefault();if(!busEdit)return;try{const a=$('bus-count').value,b=$('bus-fraction-count').value,i=Number(a),f=Number(b);if(!/^\d+$/.test(a)||!/^\d+$/.test(b)||i<1||f<0||i+f>C.MAX_BITS)throw Error('整数位至少 1，小数位至少 0，总位宽不超过 256');const {node,center}=busEdit;if(center){node.bits=i+f;node.fractionBits=f;const z=C.size(node,state.definitions);node.x=Math.round((center.x-z.w/2)/12)*12;node.y=Math.round((center.y-z.h/2)/12)*12;change(()=>{state.nodes.push(node);selected={type:'node',id:node.id};});}else{const next=C.configureNumberBits(state,null,node.id,i,f);change(()=>{state=next;selected={type:'node',id:node.id};});}busEdit=null;$('bus-dialog').close();}catch(error){$('bus-error').textContent=error.message;}};
  function remove(target=selected){if(!target)return;change(()=>{if(target.type==='node'||target.type==='nodes'){const ids=new Set(target.type==='nodes'?target.ids:[target.id]);state.nodes=state.nodes.filter(n=>!ids.has(n.id));state.wires=state.wires.filter(w=>!ids.has(w.a.node)&&!ids.has(w.b.node));}else state.wires=state.wires.filter(w=>w.id!==target.id);selected=null;});}
  let circuitClipboard=null,suppressCanvasClickUntil=0;
  function selectionIds(){return selected?.type==='nodes'?selected.ids:selected?.type==='node'?[selected.id]:[];}
  function copySelection(){
    const ids=new Set(selectionIds());if(!ids.size)return;
    const nodes=state.nodes.filter(n=>ids.has(n.id)),net=C.nets(state),internal=new Set([...net.groups.values()].filter(g=>[...g.ports.values()].filter(p=>ids.has(p.node)).length>=2).map(g=>g.id));
    const wires=state.wires.filter(w=>internal.has(net.wireNet.get(w.id))&&[w.a,w.b].every(e=>!e.node||ids.has(e.node))),definitions={};
    function collect(id){if(definitions[id])return;definitions[id]=C.clone(state.definitions[id]);for(const n of definitions[id].nodes)if(n.type==='custom')collect(n.def);}
    for(const n of nodes)if(n.type==='custom')collect(n.def);
    circuitClipboard={nodes:C.clone(nodes),wires:C.clone(wires),definitions,pastes:0};toast('已复制 '+nodes.length+' 个元件，Ctrl+V 粘贴');
  }
  function pasteSelection(){
    if(!circuitClipboard)return;const clip=circuitClipboard;
    if(state.nodes.length+clip.nodes.length>500||state.wires.length+clip.wires.length>1500){toast('粘贴后将超过元件或导线数量上限');return;}
    const defIds={},defCopies={},usedNames=definitionNames();
    function mapDefinition(id){
      if(defIds[id])return defIds[id];
      const d=C.clone(clip.definitions[id]);
      for(const n of d.nodes)if(n.type==='custom')n.def=mapDefinition(n.def);
      const mapped=JSON.stringify(state.definitions[id])===JSON.stringify(d)?id:uid('g');
      if(mapped!==id)d.name=C.uniqueName(d.name,usedNames);
      defIds[id]=mapped;defCopies[mapped]=d;return mapped;
    }
    Object.keys(clip.definitions).forEach(mapDefinition);
    if(Object.keys(state.definitions).length+Object.values(defIds).filter(id=>!state.definitions[id]).length>80){toast('自定义门数量已达上限');return;}
    const nodeIds=Object.fromEntries(clip.nodes.map(n=>[n.id,uid('n')])),end=p=>p.node?{...p,node:nodeIds[p.node]}:{...p};
    const nodes=C.clone(clip.nodes).map(n=>({...n,id:nodeIds[n.id],...(n.type==='custom'?{def:defIds[n.def]}:{})})),wires=C.clone(clip.wires).map(w=>({...w,id:uid('w'),a:end(w.a),b:end(w.b)}));
    const definitions={...state.definitions,...defCopies},boxes=nodes.map(n=>({...n,...C.size(n,definitions)})),minX=Math.min(...boxes.map(n=>n.x)),minY=Math.min(...boxes.map(n=>n.y)),maxX=Math.max(...boxes.map(n=>n.x+n.w)),maxY=Math.max(...boxes.map(n=>n.y+n.h));
    const original={state,sim,selected};
    try{state={version:1,nodes,wires,definitions,displayFormat:original.state.displayFormat||'unsigned',fractionBits:original.state.fractionBits||0};sim=simulate(state);selected={type:'nodes',ids:nodes.map(n=>n.id)};const wireGroup=document.createElementNS(svg.namespaceURI,'g'),nodeGroup=document.createElementNS(svg.namespaceURI,'g');renderWires(wireGroup);renderNodes(nodeGroup);pasteLayer.replaceChildren(wireGroup,nodeGroup);}finally{state=original.state;sim=original.sim;selected=original.selected;}
    stopRunning();pastePreview={nodes,wires,defCopies,center:{x:(minX+maxX)/2,y:(minY+maxY)/2},offset:{x:0,y:0}};pasteLayer.style.display='';
    const rect=svg.getBoundingClientRect();movePaste(lastPointer||{clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2});toast('移动鼠标选择位置，左键放下，Esc 取消');
  }
  function cancelPaste(){if(!pastePreview)return;pastePreview=null;pasteLayer.replaceChildren();pasteLayer.style.display='none';}
  function movePaste(e){if(!pastePreview)return;const p=worldPoint(e);pastePreview.offset={x:Math.round((p.x-pastePreview.center.x)/12)*12,y:Math.round((p.y-pastePreview.center.y)/12)*12};pasteLayer.setAttribute('transform',`translate(${pastePreview.offset.x} ${pastePreview.offset.y})`);}
  function placePaste(e){movePaste(e);const preview=pastePreview;cancelPaste();const shift=p=>({...p,x:p.x+preview.offset.x,y:p.y+preview.offset.y}),end=p=>p.node?p:shift(p);change(()=>{for(const [id,d] of Object.entries(preview.defCopies))if(!state.definitions[id])state.definitions[id]=d;state.nodes.push(...preview.nodes.map(shift));state.wires.push(...preview.wires.map(w=>({...w,a:end(w.a),b:end(w.b),...(w.via?{via:w.via.map(shift)}:{})})));selected={type:'nodes',ids:preview.nodes.map(n=>n.id)};});suppressCanvasClickUntil=Date.now()+100;}
  document.addEventListener('pointermove',e=>{lastPointer={clientX:e.clientX,clientY:e.clientY};if(pastePreview)movePaste(e);});
  document.addEventListener('pointerdown',e=>{if(pastePreview&&!svg.contains(e.target))cancelPaste();},true);
  function updateMarquee(p){const g=gesture,x=Math.min(g.start.x,p.x),y=Math.min(g.start.y,p.y),w=Math.abs(p.x-g.start.x),h=Math.abs(p.y-g.start.y);g.current=p;const ids=state.nodes.filter(n=>{const z=C.size(n,state.definitions);return n.x<=x+w&&n.x+z.w>=x&&n.y<=y+h&&n.y+z.h>=y;}).map(n=>n.id);selected=ids.length?{type:'nodes',ids}:null;renderNodes();$('selection-status').textContent='框选 '+ids.length+' 个元件';$('delete').disabled=!selected;$('draft-layer').innerHTML=`<rect class="selection-marquee" x="${x}" y="${y}" width="${w}" height="${h}"/>`;}
  function beginGroupMove(p,pointerId){const before=snapshot(),ids=new Set(selected.ids),net=C.nets(before),internal=new Set([...net.groups.values()].filter(g=>g.ports.size&&[...g.ports.values()].every(p=>ids.has(p.node))).map(g=>g.id));gesture={type:'nodes',pointerId,start:p,before,ids,moved:false,internalWires:new Set(before.wires.filter(w=>internal.has(net.wireNet.get(w.id))||(ids.has(w.a.node)&&ids.has(w.b.node))).map(w=>w.id))};}
  function moveGroup(p){const g=gesture;g.moved=g.moved||C.distance(p,g.start)*camera.scale>5;if(!g.moved)return;const dx=Math.round((p.x-g.start.x)/12)*12,dy=Math.round((p.y-g.start.y)/12)*12,shift=p=>({...p,x:p.x+dx,y:p.y+dy}),end=p=>p.node?p:shift(p);for(const original of g.before.nodes)if(g.ids.has(original.id)){const n=state.nodes.find(n=>n.id===original.id);if(n){n.x=original.x+dx;n.y=original.y+dy;}}for(const original of g.before.wires)if(g.internalWires.has(original.id)){const w=state.wires.find(w=>w.id===original.id);if(w){w.a=end(original.a);w.b=end(original.b);if(original.via)w.via=original.via.map(shift);}}rerouteWires();sim=simulate(state);renderWires();renderNodes();}
  function endpoint(p){return p.node?{node:p.node,dir:p.dir,port:p.port}:{x:p.x,y:p.y};}
  function snap(p){
    p={x:Math.abs(p.x-Math.round(p.x))<0.001?Math.round(p.x):p.x,y:Math.abs(p.y-Math.round(p.y))<0.001?Math.round(p.y):p.y};
    const threshold=14/camera.scale;let closest=null,dist=threshold;
    for(const n of state.nodes)for(const q of C.ports(n,state.definitions)){const d=C.distance(p,q);if(d<dist){closest=q;dist=d;}}
    if(closest)return {anchor:endpoint(closest),point:closest,snapped:true};
    for(const w of state.wires){const ps=C.points(w,state);for(let i=1;i<ps.length;i++){const q=C.project(p,ps[i-1],ps[i]),d=C.distance(p,q);if(d<dist){closest=q;dist=d;}}}
    const point=closest||{x:Math.round(p.x/12)*12,y:Math.round(p.y/12)*12};return {anchor:endpoint(point),point,snapped:!!closest};
  }
  function setMode(next){mode=next;$('wire-mode').classList.toggle('active',mode==='wire');$('pan-mode').classList.toggle('active',mode==='pan');svg.classList.toggle('panning',mode==='pan'||space);}
  svg.addEventListener('click',e=>{if(Date.now()<suppressCanvasClickUntil&&!e.target.closest('[data-expanded-net]')){e.preventDefault();e.stopImmediatePropagation();}},true);
  svg.addEventListener('contextmenu',e=>e.preventDefault());
  svg.addEventListener('pointerdown',e=>{
    if(pastePreview){if(e.button===0){placePaste(e);svg.focus({preventScroll:true});}e.preventDefault();return;}
    if(![0,1,2].includes(e.button)||gesture||placement)return;if(expanded&&e.button===0&&(e.target.closest('[data-expanded-net],[data-bit-toggle]')||expanded.view.compact&&window.LogicExpanded.hitTest(expanded.view,worldPoint(e),6/camera.scale)))return;
    const p=worldPoint(e),nodeEl=e.target.closest('[data-node]'),port=e.target.closest('[data-port]'),wire=e.target.closest('[data-wire]'),toggleEl=e.target.closest('[data-toggle]');
    if(pickingPackageWire&&e.button===0){e.preventDefault();return;}
    if(e.button===0&&!expanded)delayInspectorTarget=null;
    if(pickingPackageWire){gesture={type:'pan',start:localPoint(e),camera:{...camera}};svg.classList.add('dragging');}
    else if(e.button===0&&!space&&expanded?.instanceView&&e.target.closest('[data-expanded-type=custom][data-expanded-node]')){gesture={type:'instance-node',id:e.target.closest('[data-expanded-node]').dataset.expandedNode,start:localPoint(e),camera:{...camera},moved:false};}
    else if(e.button===2&&expanded?.instanceView&&e.target.closest('[data-expanded-node]')){gesture={type:'delay-inspect',id:e.target.closest('[data-expanded-node]').dataset.expandedNode,start:localPoint(e),camera:{...camera},moved:false};}
    else if(e.button===0&&e.shiftKey&&!expanded){gesture={type:'marquee',start:p,current:p,beforeSelection:C.clone(selected)};updateMarquee(p);}
    else if(e.button===2&&nodeEl){gesture={type:'delay-inspect',id:nodeEl.dataset.node,start:localPoint(e),camera:{...camera},moved:false};}
    else if(e.button===2&&wire){gesture={type:gateEditor?.wireNames?'right-name':'right-delete',target:{type:'wire',id:wire.dataset.wire},start:localPoint(e),moved:false,pointerId:e.pointerId};}
    else if(e.button===0&&wire&&mode==='pan'&&!space){gesture={type:'wire-select',wire:wire.dataset.wire,start:localPoint(e),camera:{...camera},moved:false};}
    else if(e.button===2||e.button===1||space||mode==='pan'){gesture={type:'pan',start:localPoint(e),camera:{...camera}};svg.classList.add('dragging');}
    else if(e.target.matches('input'))return;
    else if(toggleEl||e.target.closest('[data-bit-toggle]'))return;
    else if(port){const n=state.nodes.find(n=>n.id===nodeEl.dataset.node),q=C.ports(n,state.definitions).find(q=>q.dir===port.dataset.dir&&q.port===Number(port.dataset.port));gesture={type:'wire',start:q,a:endpoint(q),current:q,moved:false};}
    else if(nodeEl){const n=state.nodes.find(n=>n.id===nodeEl.dataset.node);if(selected?.type==='nodes'&&selected.ids.includes(n.id))beginGroupMove(p,e.pointerId);else{selected={type:'node',id:n.id};gesture={type:'node',id:n.id,start:p,x:n.x,y:n.y,before:null,moved:false};}renderSelection();}
    else {const s=snap(p);gesture={type:'wire',start:s.point,a:s.anchor,current:s.point,moved:false,wire:wire?.dataset.wire};}
    if(gesture){gesture.pointerId=e.pointerId;if(gesture.type==='wire')gesture.lastPointer=localPoint(e);svg.setPointerCapture(e.pointerId);svg.focus({preventScroll:true});e.preventDefault();}
  });
  svg.addEventListener('pointermove',e=>{
    // A mouse chord reports intermediate button presses/releases as pointermove.
    if(gesture&&e.pointerType==='mouse'&&e.pointerId===gesture.pointerId){
      const q=localPoint(e);
      if(gesture.type==='pan'&&e.buttons===3&&!expanded&&!pickingPackageWire&&mode==='wire'){
        const s=snap(worldPoint(e));gesture={type:'wire',start:s.point,a:s.anchor,current:s.point,moved:false,pointerId:e.pointerId,lastPointer:q};
      }
      if(gesture.type==='wire'){
        if(!(e.buttons&1)){
          finish(e);
          if(e.buttons&2){gesture={type:'pan',start:q,camera:{...camera},pointerId:e.pointerId};svg.setPointerCapture(e.pointerId);svg.classList.add('dragging');}
          return;
        }
        if(e.buttons&2){camera.x+=q.x-gesture.lastPointer.x;camera.y+=q.y-gesture.lastPointer.y;setCamera();}
        gesture.lastPointer=q;svg.classList.toggle('dragging',!!(e.buttons&2));
      }
    }
    const p=worldPoint(e);$('coords').textContent='X '+Math.round(p.x)+' · Y '+Math.round(p.y);if(!gesture)return;
    if(gesture.type==='marquee'){updateMarquee(p);}
    else if(['right-delete','right-name'].includes(gesture.type)){gesture.moved=gesture.moved||C.distance(localPoint(e),gesture.start)>6;}
    else if(gesture.type==='pan'||gesture.type==='instance-node'||gesture.type==='wire-select'||gesture.type==='delay-inspect'){const q=localPoint(e);if(gesture.type==='instance-node'||gesture.type==='wire-select'||gesture.type==='delay-inspect')gesture.moved=gesture.moved||C.distance(q,gesture.start)>5;camera.x=gesture.camera.x+q.x-gesture.start.x;camera.y=gesture.camera.y+q.y-gesture.start.y;setCamera(true);}
    else if(gesture.type==='nodes'){moveGroup(p);}
    else if(gesture.type==='node'){const n=state.nodes.find(n=>n.id===gesture.id);if(!n)return;gesture.moved=gesture.moved||C.distance(p,gesture.start)*camera.scale>5;if(!gesture.moved)return;if(!gesture.before)gesture.before=snapshot();n.x=Math.round((gesture.x+p.x-gesture.start.x)/12)*12;n.y=Math.round((gesture.y+p.y-gesture.start.y)/12)*12;rerouteWires();sim=simulate(state);renderWires();renderNodes();}
    else {const s=snap(p);gesture.current=s.point;gesture.b=s.anchor;gesture.moved=C.distance(gesture.start,p)*camera.scale>6;const routed=C.route(gesture.a,s.anchor,state);$('draft-layer').innerHTML=routed?`<path class="draft" d="${path(routed)}"/>${s.snapped?`<circle class="snap-ring" cx="${s.point.x}" cy="${s.point.y}" r="10"/>`:''}`:'';}
  });
  function finish(e,cancel=false){
    if(!gesture)return;const g=gesture;gesture=null;svg.classList.remove('dragging');$('draft-layer').innerHTML='';if(svg.hasPointerCapture(e.pointerId))svg.releasePointerCapture(e.pointerId);
    if(g.type==='marquee'){suppressCanvasClickUntil=Date.now()+100;if(cancel)selected=g.beforeSelection;render();return;}
    if(g.type==='right-name'){if(cancel||g.moved||C.distance(localPoint(e),g.start)>6||!gateEditor)return;change(()=>{state.definitions[gateEditor.id].nameWire=g.target.id;selected={type:'wire',id:g.target.id};});toast('已选择名称所用导线');return;}
    if(g.type==='right-delete'){if(cancel||g.moved||C.distance(localPoint(e),g.start)>6)return;const hit=document.elementFromPoint(e.clientX,e.clientY),target=hit?.closest(g.target.type==='node'?'[data-node]':'[data-wire]');if(target&&(g.target.type==='node'?target.dataset.node:target.dataset.wire)===g.target.id){const n=state.nodes.find(n=>n.id===g.target.id);remove(g.target);}return;}
    if(g.type==='instance-node'){suppressCanvasClickUntil=Date.now()+100;if(cancel){camera={...g.camera};setCamera();}else if(!g.moved)enterGateView(g.id);save();return;}
    if(g.type==='delay-inspect'){if(cancel){camera={...g.camera};setCamera();}else if(!g.moved)openDelayInspector(g.id);save();return;}
    if(g.type==='wire-select'){if(!cancel&&!g.moved){selected={type:'wire',id:g.wire};activateWire({scope:'root',id:g.wire});}save();return;}
    if(g.type==='pan'){save();return;}
    if(g.type==='nodes'){if(cancel)state=g.before;else if(g.moved){suppressCanvasClickUntil=Date.now()+100;commit(g.before);}render();return;}
    if(g.type==='node'){if(g.moved){if(cancel)state=g.before;else commit(g.before);render();}else renderSelection();const n=state.nodes.find(n=>n.id===g.id);if(!cancel&&!g.moved&&n?.type==='custom'&&!gateEditor){suppressCanvasClickUntil=Date.now()+100;enterGateView(n.id);}else if(!cancel&&!g.moved&&n&&['hub','splitter'].includes(n.type))openBusDialog(n);return;}
    if(cancel)return;
    if(g.moved){if(state.wires.length>=1500)return toast('当前画布已达 1500 根导线');const b=g.b||snap(worldPoint(e)).anchor;if(JSON.stringify(g.a)===JSON.stringify(b))return;const routed=C.route(g.a,b,state);if(!routed)return toast('找不到避开逻辑门的路径，请调整元件位置');change(()=>{const w={id:uid('w'),a:g.a,b,via:routed.slice(1,-1),autoRoute:true};state.wires.push(w);selected={type:'wire',id:w.id};});if(sim.issues.length)toast(sim.issues[0]);}
    else {selected=g.wire?{type:'wire',id:g.wire}:null;if(g.wire)activateWire({scope:'root',id:g.wire});else renderSelection();}
  }
  svg.addEventListener('pointerup',e=>finish(e));svg.addEventListener('pointercancel',e=>finish(e,true));
  svg.addEventListener('click',e=>{
    if(!pickingPackageWire)return;
    e.preventDefault();e.stopImmediatePropagation();
    const wire=e.target.closest('[data-wire]');
    if(wire){packageWireId=wire.dataset.wire;returnToPackageDialog();}
  },true);
  function highlightExpanded(target){
    const net=target.closest('[data-expanded-net]');svg.querySelectorAll('[data-expanded-net]').forEach(el=>{el.classList.toggle('is-focused',!!net&&el===net);el.classList.toggle('is-muted',!!net&&el!==net);});
    if(net?.dataset.expandedWire){const scope=expanded.instanceView?expanded.scope+(net.dataset.expandedScope||'root').slice(4):(net.dataset.expandedScope||'root');wireInspectorTarget={scope,id:net.dataset.expandedWire};try{activateWire(wireInspectorTarget);const current=svg.querySelector('[data-expanded-net="'+net.dataset.expandedNet+'"]');svg.querySelectorAll('[data-expanded-net]').forEach(el=>{el.classList.toggle('is-focused',el===current);el.classList.toggle('is-muted',el!==current);});}catch(error){toast(error.message);}}
    const live=net&&svg.querySelector('[data-expanded-net="'+net.dataset.expandedNet+'"]');$('selection-status').textContent=live?.dataset.description||net?.dataset.description||'实时调试 · 点击导线设置临时输入';
  }
  svg.addEventListener('click',e=>{if(expanded){if(expanded.view.compact&&e.target.closest('[data-expanded-scene]')){const hit=window.LogicExpanded.hitTest(expanded.view,worldPoint(e),6/camera.scale);if(hit)try{activateWire(hit);}catch(error){toast(error.message);}}else highlightExpanded(e.target);return;}const t=e.target.closest('[data-toggle]');if(t)toggle(t.dataset.toggle);});
  svg.addEventListener('keydown',e=>{if(expanded&&['Enter',' '].includes(e.key)&&e.target.closest('[data-expanded-net]')){e.preventDefault();e.stopPropagation();highlightExpanded(e.target);}});
  svg.addEventListener('keydown',e=>{const t=e.target.closest('[data-toggle]');if(t&&['Enter',' '].includes(e.key)){e.preventDefault();toggle(t.dataset.toggle);}});
  svg.addEventListener('wheel',e=>{e.preventDefault();zoom(Math.exp(-e.deltaY*.0013),localPoint(e),true);},{passive:false});
  document.addEventListener('keydown',e=>{
    if($('marble-dialog')?.open||$('minecraft-dialog').open||$('wireworld-dialog')?.open||$('life-dialog')?.open)return;
    if(pickingPackageWire){if(e.key==='Escape'){e.preventDefault();returnToPackageDialog();}return;}
    if(pastePreview){if(e.key==='Escape'){e.preventDefault();cancelPaste();}else if(!e.target.matches('input,select,textarea'))e.preventDefault();return;}
    if(e.key==='Escape'&&placement){e.preventDefault();endPlacement(null,true);return;}
    if(e.target.matches('input,select,textarea')||e.target.isContentEditable||document.querySelector('dialog[open]')||placement)return;
    if(expanded){if(e.key==='Escape'){e.preventDefault();if(expanded.libraryView)setGateMode('edit');else toggleExpanded();}else if(['Backspace','Delete'].includes(e.key)||e.ctrlKey||e.metaKey)e.preventDefault();return;}
    if((e.ctrlKey||e.metaKey)&&['c','v'].includes(e.key.toLowerCase())){e.preventDefault();if(!gesture&&!e.repeat){if(e.key.toLowerCase()==='c')copySelection();else pasteSelection();}return;}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){e.preventDefault();if(gesture)return;selected=state.nodes.length?{type:'nodes',ids:state.nodes.map(n=>n.id)}:null;window.getSelection()?.removeAllRanges();render();return;}
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)rotateSelected();return;}
    if(e.key==='Escape'){if(gesture){if(['node','nodes'].includes(gesture.type)&&gesture.before)state=gesture.before;const pointerId=gesture.pointerId;gesture=null;svg.classList.remove('dragging');if(pointerId!==undefined&&svg.hasPointerCapture(pointerId))svg.releasePointerCapture(pointerId);$('draft-layer').innerHTML='';}selected=null;render();}
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();remove();}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();if(e.shiftKey)redo();else undo();}
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
    if(!e.ctrlKey&&!e.metaKey){if(e.key.toLowerCase()==='h')setMode('pan');if(e.key.toLowerCase()==='w')setMode('wire');}
  });
  document.addEventListener('keyup',e=>{if(e.code==='Space'){space=false;setMode(mode);}});
  window.addEventListener('blur',()=>{endPlacement(null,true);if(gesture?.type==='right-delete'){const id=gesture.pointerId;gesture=null;if(svg.hasPointerCapture(id))svg.releasePointerCapture(id);}space=false;setMode(mode);});
  $('wire-mode').onclick=()=>setMode('wire');$('pan-mode').onclick=()=>setMode('pan');$('undo').onclick=undo;$('redo').onclick=redo;$('delete').onclick=()=>remove();
  $('zoom-in').onclick=()=>zoom(1.2);$('zoom-out').onclick=()=>zoom(1/1.2);$('fit').onclick=()=>fit();
  $('expand').onclick=toggleExpanded;
  $('expand-layers').onclick=()=>{if(gateEditor||expanded?.instanceView||gesture||placement)return;$('layers-count').value=String(expanded?.maxLayers||1);$('layers-error').textContent='';$('layers-dialog').showModal();$('layers-count').focus();$('layers-count').select();};
  $('layers-form').onsubmit=e=>{e.preventDefault();const text=$('layers-count').value.trim(),layers=Number(text);if(!/^[0-9]+$/.test(text)||!Number.isInteger(layers)||layers<1||layers>C.MAX_DEPTH){$('layers-error').textContent='请输入 1–'+C.MAX_DEPTH+' 之间的整数';return;}const viewportAnchor=expanded&&!expanded.view.pending?{camera:{...camera},anchor:window.LogicExpanded.captureAnchor(expanded.view,{x:(svg.clientWidth/2-camera.x)/camera.scale,y:(svg.clientHeight/2-camera.y)/camera.scale})}:null;$('layers-dialog').close();if(expanded?.maxLayers===layers)return;stopRunning();changeExpansionLayers(layers,viewportAnchor);};$('rotate').onclick=rotateSelected;$('back-to-circuit').onclick=returnToCircuit;$('exit-gate').onclick=returnToCircuit;$('debug').onclick=()=>enterExpanded(selected?.id);
  $('help').onclick=()=>$('help-dialog').showModal();document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
  function updatePackageWire(){
    const index=state.wires.findIndex(wire=>wire.id===packageWireId);
    $('package-wire-status').textContent=index<0?'自定义导线（可选）。选线后，门名会显示为「名称_导线当前值」。':'自定义导线已选定（第 '+(index+1)+' 根）。门名会显示为「名称_导线当前值」。';
    $('package-wire-pick').disabled=!state.wires.length;
    $('package-wire-clear').hidden=index<0;
  }
  function setPackageWirePicking(active){
    pickingPackageWire=active;
    $('package').hidden=active;
    $('package-wire-return').hidden=!active;
  }
  function returnToPackageDialog(){
    setPackageWirePicking(false);
    $('toast').hidden=true;
    updatePackageWire();
    $('package-dialog').showModal();
    $('gate-name').focus();
  }
  $('package-wire-pick').onclick=()=>{
    $('package-dialog').close();
    setPackageWirePicking(true);
    svg.focus({preventScroll:true});
    toast('在画布上左键点选一根导线，按 Esc 返回封装。');
  };
  $('package-wire-return').onclick=returnToPackageDialog;
  $('package-wire-clear').onclick=()=>{packageWireId=null;updatePackageWire();};
  $('package').onclick=()=>{
    try{
      const d=C.makeDefinition(state,'新逻辑门');
      packageWireId=null;
      $('package-summary').textContent=d.inputs.length+' 个输入 · '+d.outputs.length+' 个输出 · '+state.nodes.length+' 个元件';
      $('package-error').textContent='';
      returnToPackageDialog();
    }catch(e){toast(e.message);}
  };
  $('package-form').onsubmit=e=>{
    e.preventDefault();
    try{
      if(Object.keys(state.definitions).length>=80)throw Error('自定义门数量已达 80 个');
      const d=C.makeDefinition(state,$('gate-name').value);
      if(d.wires.some(wire=>wire.id===packageWireId))d.nameWire=packageWireId;
      d.name=C.uniqueName(d.name,definitionNames());
      change(()=>state.definitions[uid('g')]=d);
      $('package-dialog').close();$('gate-name').value='';
      toast('已封装「'+d.name+'」，可以在左侧元件库找到它。');
    }catch(e){$('package-error').textContent=e.message;}
  };
  $('new').onclick=()=>$('new-dialog').showModal();$('confirm-new').onclick=()=>{stopRunning();change(()=>{state={...initial(),definitions:state.definitions};selected=null;});fit(true);$('new-dialog').close();};
  function downloadSave(filename,text,type='application/json'){
    if(typeof window.GameHubBridge?.saveFile==='function'){
      if(!window.GameHubBridge.saveFile(filename,text))throw Error('宿主未受理导出');
      return;
    }
    const blob=new Blob([text],{type}),url=URL.createObjectURL(blob),link=document.createElement('a');
    try{link.href=url;link.download=filename;document.body.append(link);link.click();}
    finally{link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);}
  }
  const exportNamesKey='logic-workshop-export-names-v1',exportNamesByFormat=new Map();
  function readExportName(field,extension=/\.json$/i){
    const name=field.value.trim().replace(extension,'').trim();
    if(/[<>:"/\\|?*\x00-\x1f]|\.$/.test(name)||/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)){
      field.focus();throw Error('此文件名含有系统保留的字符或名称，请换一个');
    }
    return name;
  }
  function downloadNamedSave(name,format,text,type){
    const key=format==='json'?exportNamesKey:exportNamesKey+'-'+format;
    if(!exportNamesByFormat.has(format))exportNamesByFormat.set(format,new Set());
    const usedNames=exportNamesByFormat.get(format);
    try{
      const saved=JSON.parse(localStorage.getItem(key)||'[]');
      if(Array.isArray(saved))for(const name of saved)if(typeof name==='string')usedNames.add(name);
    }catch{}
    const base=C.uniqueName(name,usedNames,96),filename=base+'.'+format;
    try{downloadSave(filename,text,type);}catch(error){usedNames.delete(base.toUpperCase());throw error;}
    writeStored(key,JSON.stringify([...usedNames]));
    return filename;
  }
  function exportAll(name='逻辑工坊-全部存档'){
    const text=unreadableSave??JSON.stringify({...storedSnapshot(),camera:gateEditor?gateEditor.camera:expanded?expanded.camera:camera},null,2);
    return downloadNamedSave(name,'json',text);
  }
  const conwayExportName=()=>readExportName($('conway-export-name'),/\.(?:rle|lua|json)$/i);
  let conwayLibrary=null,conwayRead=0;
  const gollyWorkerURL=new URL('golly-export.js',document.currentScript.src);
  let gollyWorker=null;
  function conwayFeedback(message,error=false){
    const field=$('conway-feedback');
    field.textContent=message;
    field.classList.toggle('error',error);
  }
  $('conway-exchange').onclick=()=>{
    conwayRead++;
    conwayLibrary=null;
    $('conway-import-form').hidden=true;
    conwayFeedback('');
    $('conway-dialog').showModal();
  };
  function stopGollyExport(){
    gollyWorker?.terminate();
    gollyWorker=null;
    $('conway-golly-export').disabled=false;
    $('conway-golly-loop').disabled=false;
  }
  $('conway-dialog').addEventListener('close',stopGollyExport);
  function startGollyExport(requested){
    try{
      const customName=conwayExportName();
      const source=window.LogicApp.getObservationState();
      const worker=new Worker(gollyWorkerURL);
      gollyWorker=worker;
      $('conway-golly-export').disabled=true;
      $('conway-golly-loop').disabled=true;
      conwayFeedback('正在布置信号线路。关闭窗口可取消。');
      worker.onmessage=({data})=>{
        if(gollyWorker!==worker||!$('conway-dialog').open)return;
        stopGollyExport();
        try{
          if(data.error)throw Error(data.error);
          const {format}=data,name=customName||(format==='lua'?'逻辑工坊-Golly循环':'逻辑工坊-康威电路');
          const filename=downloadNamedSave(name,format,data.text,'text/plain;charset=utf-8');
          const saved='已导出「'+filename+'」。';
          if(format==='lua')conwayFeedback(saved+'在桌面版 Golly 选择 File → Run Script，按 Esc 停止。');
          else if(data.period)conwayFeedback(saved+'已同步 '+data.registers+' 路回接，从第 0 代开始每 '+data.period+' 代读一拍，输出处有轻型飞船代表 1。');
          else if(data.feedback==='hold')conwayFeedback(saved+'沿固定箭头可找到四方块标记的回接输入，延迟线保持各自的初始值。');
          else if(data.feedback==='invert')conwayFeedback(saved+'沿固定箭头可找到四方块标记的回接输入，延迟线会交替输出。');
          else if(data.registers)conwayFeedback(saved+'这份图案仅显示延迟线的下一拍输出，反馈线路尚未闭合。');
          else conwayFeedback(saved+'已生成 '+data.outputs+' 路输出，建议在约 '+data.generation+' 代后查看。');
        }catch(error){conwayFeedback(error.message,true);}
      };
      worker.onerror=()=>{
        if(gollyWorker!==worker)return;
        stopGollyExport();
        conwayFeedback('无法启动转换，请通过本地服务打开逻辑工坊。',true);
      };
      worker.postMessage({source,format:requested,options:getConversionOptions()});
    }catch(error){stopGollyExport();conwayFeedback(error.message,true);}
  }
  $('conway-golly-export').onclick=()=>startGollyExport('rle');
  $('conway-golly-loop').onclick=()=>startGollyExport('lua');
  $('conway-golly-open').onclick=()=>window.open('https://golly.sourceforge.io/webapp/golly.html','_blank','noopener,noreferrer');
  $('conway-export').onclick=()=>{
    try{
      const name=conwayExportName()||'逻辑工坊-康威函数库';
      const exchange=window.LogicConwayExchange;
      const library=exchange.exportFunctions(window.LogicApp.getObservationState());
      const filename=downloadNamedSave(name,'json',exchange.serializeLibrary(library,{pretty:true}));
      conwayFeedback('已导出「'+filename+'」，包含 '+library.functions.length+' 个函数。');
    }catch(error){conwayFeedback(error.message,true);}
  };
  $('conway-pick-file').onclick=()=>$('conway-file').click();
  $('conway-file').onchange=async e=>{
    const file=e.target.files[0];
    e.target.value='';
    if(!file)return;
    const request=++conwayRead;
    conwayLibrary=null;
    $('conway-import-form').hidden=true;
    try{
      if(file.size>window.LogicFunctionLibrary.MAX_LIBRARY_BYTES)throw Error('函数库文件超过康威游戏的大小上限');
      const library=window.LogicConwayExchange.parseLibrary(await file.text());
      if(request!==conwayRead||!$('conway-dialog').open)return;
      if(!library.functions.length)throw Error('文件中没有可导入的函数');
      conwayLibrary=library;
      const select=$('conway-function');
      select.replaceChildren(new Option('全部函数（'+library.functions.length+' 项）',''));
      for(const item of library.functions)select.add(new Option(item.name,item.id));
      $('conway-import-form').hidden=false;
      conwayFeedback('已读取 '+library.functions.length+' 个函数，请选择要导入的内容。');
    }catch(error){if(request===conwayRead)conwayFeedback(error.message,true);}
  };
  $('conway-import-form').onsubmit=e=>{
    e.preventDefault();
    try{
      if(!conwayLibrary)return;
      if(gateEditor||expanded||gesture||placement)throw Error('请先返回主电路，再导入函数');
      if(unreadableSave!==null||storageReadFailed)throw Error('请先恢复当前存档，再导入函数');
      const selectedId=$('conway-function').value;
      const ids=selectedId?[selectedId]:conwayLibrary.functions.map(item=>item.id);
      const existing=Object.values(state.definitions);
      if(existing.length+ids.length>80)throw Error('自定义门最多保存 80 个，请选择部分函数导入');
      const imported=window.LogicConwayExchange.importFunctions(conwayLibrary,ids,existing.map(d=>d.name));
      const definitions={...state.definitions};
      for(const definition of imported)definitions[uid('g')]=definition;
      C.validate({...state,definitions});
      change(()=>{state.definitions=definitions;});
      conwayLibrary=null;
      $('conway-import-form').hidden=true;
      conwayFeedback('已添加 '+imported.length+' 个自定义门，可从「我的逻辑门」拖到画布。');
    }catch(error){conwayFeedback(error.message,true);}
  };
  $('export').onclick=()=>{$('export-form').reset();$('export-dialog').showModal();};
  $('export-clear').onclick=()=>{if(expanded||gesture||placement)return;$('export-clear-form').reset();$('export-clear-summary').textContent=state.nodes.length+' 个元件 · '+state.wires.length+' 根导线 · '+Object.values(state.definitions).filter(d=>!d.hidden).length+' 个自定义门';$('export-clear-dialog').showModal();};
  function submitExport(e,clear=false){
    e.preventDefault();if(clear&&expanded)return;
    const form=e.currentTarget;
    let name;
    try{name=readExportName(form.elements.filename);}catch(error){toast(error.message);return;}
    let filename;
    try{filename=exportAll(name||undefined);}catch{toast('导出失败，原内容已保留，请重试');return;}
    form.closest('dialog').close();
    if(clear&&unreadableSave===null&&!storageReadFailed){
      stopRunning();change(()=>{state={version:1,nodes:[],wires:[],definitions:{}};selected=null;});
      toast('已导出「'+filename+'」并清空，可按 Ctrl+Z 恢复。');
    }else toast('已导出「'+filename+'」');
  }
  $('export-form').onsubmit=submitExport;
  $('export-clear-form').onsubmit=e=>submitExport(e,true);
  function readSave(text){const next=C.validate(JSON.parse(text));C.deduplicateDefinitionNames(next.definitions);return next;}
  const saveByteLimit=2*1024*1024;
  function importAllText(text){
    if(/^\s*(?:#|x\s*=)/i.test(text))text=window.LogicConwayExchange.readGollySave(text);
    if(new TextEncoder().encode(text).length>saveByteLimit)throw Error('存档过大，请使用 2MB 以内的内容');
    const next=readSave(text);if(expanded)throw Error('全部收回后即可导入');stopRunning();pendingInputs.clear();pendingWires.clear();unreadableSave=null;storageReadFailed=false;change(()=>{state=next;selected=null;});if(next.camera){camera=next.camera;setCamera();}else fit();toast('全部内容已导入，可以撤销恢复');
  }
  function describeDefaultSave(){const p=window.LogicPresets.list.find(p=>p.id===$('default-save-select').value);$('default-save-description').textContent=p?.description||'';}
  for(const p of window.LogicPresets.list){const option=document.createElement('option');option.value=p.id;option.textContent=p.name;$('default-save-select').append(option);}
  $('default-saves').onclick=()=>{if(gateEditor||expanded||gesture||placement){toast('请先返回主电路并结束拖动，再载入默认存档');return;}$('default-save-error').textContent='';describeDefaultSave();$('default-save-dialog').showModal();};
  $('default-save-select').onchange=describeDefaultSave;
  $('default-save-form').onsubmit=e=>{e.preventDefault();try{if(gateEditor||expanded||gesture||placement)throw Error('请先返回主电路并结束拖动');const id=$('default-save-select').value,next=C.validate(window.LogicPresets.load(id)),previous=saveText();if(!backupText(previous,'载入默认存档前'))throw Error('当前电路备份失败，请先全部导出存档');exportAll();importAllText(JSON.stringify(next));backupText(previous,'载入默认存档前');$('default-save-dialog').close();toast('已载入默认存档「'+window.LogicPresets.list.find(p=>p.id===id).name+'」，可按 Ctrl+Z 恢复原电路');}catch(error){$('default-save-error').textContent=error.message;}};
  $('import').onclick=()=>{$('import-text').value='';$('import-error').textContent='';$('import-dialog').showModal();$('import-text').focus();};
  $('import-file').onclick=()=>$('file-input').click();
  $('import-form').onsubmit=e=>{e.preventDefault();try{importAllText($('import-text').value);$('import-dialog').close();}catch(error){$('import-error').textContent=error instanceof SyntaxError?'存档不是有效 JSON，请粘贴完整文字':error.message;}};
  $('copy-save').onclick=async()=>{const field=$('import-text'),text=unreadableSave??JSON.stringify({...storedSnapshot(),camera:expanded?expanded.camera:camera},null,2);field.value=text;field.focus();field.select();$('import-error').textContent='';try{await navigator.clipboard.writeText(text);toast('完整存档文字已复制，粘贴到“全部导入”即可恢复');}catch{toast('存档文字已选中，请按 Ctrl+C 复制');}};
  $('file-input').onchange=async e=>{
    const f=e.target.files[0];if(!f)return;
    try{
      const rle=/\.rle$/i.test(f.name);
      if(!rle&&f.size>saveByteLimit)throw Error('存档过大，请使用 2MB 以内的内容');
      // The source archive precedes the pattern. Avoid reading a potentially large grid on import.
      importAllText(await (rle?f.slice(0,2*saveByteLimit):f).text());$('import-dialog').close();
    }catch(error){toast(error instanceof SyntaxError?'文件不是有效存档':error.message);}
    e.target.value='';
  };
  // Activate touch controls directly on release. Some mobile browsers suppress
  // compatibility clicks after a captured SVG drag. Guard the later native
  // click so that a single tap never invokes a control twice.
  let touchButton=null,lastTouch=null;
  document.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'){const button=e.target.closest('button,[data-toggle],[data-bit-toggle]');touchButton=button?{button,x:e.clientX,y:e.clientY,id:e.pointerId}:null;}},true);
  document.addEventListener('pointercancel',()=>{touchButton=null;},true);
  document.addEventListener('pointerup',e=>{const t=touchButton;touchButton=null;if(e.pointerType!=='touch'||!t||t.id!==e.pointerId||t.button!==e.target.closest('button,[data-toggle],[data-bit-toggle]')||t.button.disabled||Math.hypot(e.clientX-t.x,e.clientY-t.y)>12)return;lastTouch={button:t.button,time:Date.now(),x:e.clientX,y:e.clientY};e.preventDefault();if(t.button.dataset.toggle)toggle(t.button.dataset.toggle);else if(t.button.dataset.bitToggle)activateBit(t.button);else t.button.click();},true);
  document.addEventListener('click',e=>{if(!e.isTrusted||!lastTouch||Date.now()-lastTouch.time>=700)return;const hit=e.target.closest('button,[data-toggle],[data-bit-toggle]'),sameButton=hit===lastTouch.button||(lastTouch.button.dataset.bitToggle&&hit?.dataset.bitToggle===lastTouch.button.dataset.bitToggle&&hit.dataset.bit===lastTouch.button.dataset.bit)||(lastTouch.button.dataset.toggle&&hit?.dataset.toggle===lastTouch.button.dataset.toggle),deletedRowClick=lastTouch.button.dataset.deleteCustom&&(e.pointerType==='touch'||e.sourceCapabilities?.firesTouchEvents)&&Math.hypot(e.clientX-lastTouch.x,e.clientY-lastTouch.y)<=12;if(sameButton||deletedRowClick){e.preventDefault();e.stopImmediatePropagation();}},true);
  let restored=false,recoveredBackup=false;
  try{let raw=localStorage.getItem('logic-workshop-v1');const pending=readBackups()[0];if(pending?.reason==='自动恢复备份'&&Object.hasOwn(pending,'recoverFrom')&&pending.recoverFrom===raw){try{C.validate(JSON.parse(pending.text));raw=pending.text;recoveredBackup=true;}catch{}}if(raw){backupText(raw,'加载前');unreadableSave=raw;state=readSave(raw);unreadableSave=null;if(state.camera){camera=state.camera;restored=true;}}}catch{storageReadFailed=unreadableSave===null;toast('上次存档无法读取，原记录已保留；请先全部导出备份。');}
  const oldRouting=snapshot();if(repairWirePaths()){past.push(oldRouting);save();}
  render();if(!restored)fit(true);if(recoveredBackup)checkpoint('恢复刷新备份后');
  let oldWidth=svg.clientWidth,oldHeight=svg.clientHeight;new ResizeObserver(()=>{const w=svg.clientWidth,h=svg.clientHeight;camera.x+=(w-oldWidth)/2;camera.y+=(h-oldHeight)/2;oldWidth=w;oldHeight=h;setCamera();}).observe(svg);
  window.LogicApp={getConversionOptions,getObservationState:()=>C.clone({version:1,...(expanded?.instanceView?expanded.view.source:state)}),getState:()=>C.clone({...storedSnapshot(),camera:expanded?expanded.camera:camera}),getSimulation:()=>C.clone(sim),getPerformance:()=>({layerCache:{...layerCacheStats,entries:layerViews.size,bytes:layerCacheBytes,maxEntries:3,maxBytes:layerCacheLimit},expansion:expanded?.renderStats||window.LogicExpanded.getCacheStats(),simulation:{...simulate.stats},counts:{...countComponents.stats}}),getView:()=>({editingGate:gateEditor?.id||null,gateMode:gateEditor?(expanded?.libraryView?'view':'edit'):null,expanded:!!expanded,instanceView:!!expanded?.instanceView,depth:expanded?.instanceView?expanded.parents.length+1:0,debugNode:expanded?.debugNode||null,leafCount:expanded?.view.leaves.length||0,maxLayers:expanded?.maxLayers??null,pending:!!(expanded?.view.pending||expanded?.transitionPending),compact:!!expanded?.view.compact,camera:{...camera}})};
})();
