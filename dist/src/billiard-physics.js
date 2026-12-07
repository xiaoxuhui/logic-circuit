(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicBilliardPhysics=api;})(globalThis,function(){
  'use strict';
  // Uniform scaling of Fredkin–Toffoli (1982): r=1 and v=(1,±1).
  // Units in the paper have r=1/sqrt(2) and speed 1. No gravity or drag.
  const EPS=1e-8,RADIUS=1;
  class World{
    constructor(balls,walls){this.balls=balls.map(p=>({...p}));this.walls=walls;this.time=0;this.ballCollisions=0;this.reflections=0;this.trace=[this.snapshot()];}
    snapshot(){return {time:this.time,balls:this.balls.map(p=>({...p})),ballCollisions:this.ballCollisions,reflections:this.reflections};}
    energy(){return this.balls.reduce((sum,p)=>sum+(p.vx*p.vx+p.vy*p.vy)/2,0);}
    advance(duration){
      const end=this.time+duration;
      while(this.time<end-EPS){
        let next=end-this.time,event=null;
        const offer=(t,e)=>{if(t>=-EPS&&t<=next+EPS){next=Math.max(0,t);event=e;}};
        const circle=(dx,dy,vx,vy,r)=>{const a=vx*vx+vy*vy,b=dx*vx+dy*vy,c=dx*dx+dy*dy-r*r;if(a<EPS||b>=-EPS)return Infinity;const det=b*b-a*c;if(det<-EPS)return Infinity;return (-b-Math.sqrt(Math.max(0,det)))/a;};
        for(let i=0;i<this.balls.length;i++){
          const p=this.balls[i];
          for(let j=i+1;j<this.balls.length;j++){const q=this.balls[j],t=circle(p.x-q.x,p.y-q.y,p.vx-q.vx,p.vy-q.vy,2*RADIUS);offer(t,{kind:'ball',i,j});}
          for(const wall of this.walls){
            if(Math.abs(p.vy)>EPS){const t=(wall.y-Math.sign(p.vy)*RADIUS-p.y)/p.vy,x=p.x+p.vx*t;if(x>=wall.x-.35-EPS&&x<=wall.x+.35+EPS)offer(t,{kind:'wall',i,nx:0,ny:-Math.sign(p.vy)});}
            for(const x of [wall.x-.35,wall.x+.35]){const t=circle(p.x-x,p.y-wall.y,p.vx,p.vy,RADIUS);if(Number.isFinite(t)){const dx=p.x+p.vx*t-x,dy=p.y+p.vy*t-wall.y,len=Math.hypot(dx,dy);offer(t,{kind:'wall',i,nx:dx/len,ny:dy/len});}}
          }
        }
        for(const p of this.balls){p.x+=p.vx*next;p.y+=p.vy*next;}this.time+=next;
        if(event){const p=this.balls[event.i];
          if(event.kind==='ball'){const q=this.balls[event.j],length=Math.hypot(q.x-p.x,q.y-p.y),nx=(q.x-p.x)/length,ny=(q.y-p.y)/length,impulse=(p.vx-q.vx)*nx+(p.vy-q.vy)*ny;p.vx-=impulse*nx;p.vy-=impulse*ny;q.vx+=impulse*nx;q.vy+=impulse*ny;this.ballCollisions++;}
          else{const dot=p.vx*event.nx+p.vy*event.ny;p.vx-=2*dot*event.nx;p.vy-=2*dot*event.ny;this.reflections++;}
          this.trace.push(this.snapshot());
        }else break;
      }
      this.time=end;return this.snapshot();
    }
  }
  const cache=new Map();
  function holding(walls,start,end,y,vy){
    if(vy<0)walls.push({x:start,y:y-1});
    for(let x=start+1;x<end;x++)walls.push({x,y:y+((x-start)%2?2:-1)});
  }
  function geometry(type){
    const walls=[],width=type==='swap'?18:40,size=type==='swap'?2:4;
    if(type==='swap'){
      // Fig. 15d: a mirror above/below the crossing makes a true crossover.
      walls.push({x:0,y:-1},{x:8,y:5},{x:8,y:11});
      holding(walls,16,18,0,-1);holding(walls,16,18,16,1);
    }else{
      // Fig. 14 interaction, separated output rails and Fig. 15b steering.
      walls.push({x:0,y:15},{x:10,y:19},{x:10,y:29});
      holding(walls,32,40,0,-1);holding(walls,20,40,16,-1);holding(walls,20,40,32,1);holding(walls,32,40,48,1);
    }
    return {width,size,walls};
  }
  function cell(type,mask){
    const key=type+':'+mask;if(cache.has(key))return cache.get(key);
    const g=geometry(type),balls=Array.from({length:g.size},(_,i)=>({id:i,x:0,y:i*16,vx:1,vy:-1})).filter((_,i)=>mask>>i&1),world=new World(balls,g.walls),energy=world.energy();world.advance(g.width);
    let output=0;
    for(const p of world.balls){const lane=Math.round(p.y/16);if(Math.abs(p.y-lane*16)>1e-6||Math.abs(p.x-g.width)>1e-6||Math.abs(p.vx-1)>1e-6||Math.abs(p.vy+1)>1e-6)throw Error('台球反射器间距未通过物理验证');output|=1<<lane;}
    if(Math.abs(world.energy()-energy)>1e-7)throw Error('台球动能未守恒');
    const result={...g,mask,output,trace:world.trace,ballCollisions:world.ballCollisions,reflections:world.reflections};cache.set(key,result);return result;
  }
  function sample(cell,time){let left=0,right=cell.trace.length;while(left+1<right){const mid=(left+right)>>1;if(cell.trace[mid].time<=time+EPS)left=mid;else right=mid;}const state=cell.trace[left],dt=time-state.time;return {balls:state.balls.map(p=>({...p,x:p.x+p.vx*dt,y:p.y+p.vy*dt})),ballCollisions:state.ballCollisions,reflections:state.reflections};}
  return {World,RADIUS,geometry,cell,sample};
});
