(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicInputPanel=api;})(globalThis,function(){
  'use strict';
  function groups(ports){
    const rows=new Map();
    ports.forEach((port,index)=>{
      const id=port.group||port.id?.replace(/:\d+$/,'')||'input-'+index;
      if(!rows.has(id))rows.set(id,{id,label:port.label.replace(/ · b\d+$/,''),ports:[]});
      rows.get(id).ports.push({port,index});
    });
    return [...rows.values()].map(row=>({...row,ports:row.ports.sort((a,b)=>(b.port.bit||0)-(a.port.bit||0))}));
  }
  function render(container,ports,onToggle,onLocate){
    const active=document.activeElement,focus=container.contains(active)?active.dataset.input:undefined;
    const rows=groups(ports).map(group=>{
      const row=document.createElement('div'),label=document.createElement(onLocate?'button':'span'),bits=document.createElement('div');
      row.className='input-bus-row';row.dataset.group=group.id;
      label.className='input-bus-label'+(onLocate?' subtle':'');label.textContent=group.label;
      if(onLocate){label.title='在画布定位';label.onclick=()=>onLocate(group.ports[0].port);}
      bits.className='input-bus-bits';
      for(const {port,index} of group.ports){
        const button=document.createElement('button');button.type='button';button.className='signal-switch';
        button.dataset.input=port.id||String(index);button.dataset.bit=port.bit||0;
        button.setAttribute('aria-label',port.label+'，当前 '+port.value);button.setAttribute('aria-pressed',String(port.value===1));
        button.classList.toggle('on',port.value===1);button.textContent=port.value;
        button.title=port.bit===undefined?port.label:'b'+port.bit;
        button.disabled=port.type==='constant'||port.editable===false;
        button.onclick=()=>onToggle(port,index);bits.append(button);
      }
      row.append(label,bits);return row;
    });
    container.replaceChildren(...rows);
    if(!rows.length)container.textContent='无外部输入';
    if(focus!==undefined)[...container.querySelectorAll('[data-input]')].find(button=>button.dataset.input===focus)?.focus({preventScroll:true});
  }
  return {groups,render};
});
