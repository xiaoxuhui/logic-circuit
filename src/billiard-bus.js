(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.LogicBilliardBus=api;})(globalThis,function(){
  'use strict';
  // An implicit treap stores physical rail occupancy, not gate truth tables.
  const size=n=>n?n.size:0,sum=n=>n?n.sum:0;
  let seed=1;
  function node(value,id){seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return {value,id,priority:seed>>>0,size:1,sum:value,left:null,right:null,parent:null};}
  function update(n){if(n){n.size=1+size(n.left)+size(n.right);n.sum=n.value+sum(n.left)+sum(n.right);if(n.left)n.left.parent=n;if(n.right)n.right.parent=n;}return n;}
  function merge(a,b){if(!a){if(b)b.parent=null;return b;}if(!b){a.parent=null;return a;}let n;if(a.priority<b.priority){a.right=merge(a.right,b);n=update(a);}else{b.left=merge(a,b.left);n=update(b);}n.parent=null;return n;}
  function split(n,k){if(!n)return [null,null];let a,b;if(size(n.left)>=k){[a,b]=split(n.left,k);n.left=b;update(n);n.parent=null;return [a,n];}[a,b]=split(n.right,k-size(n.left)-1);n.right=a;update(n);n.parent=null;return [n,b];}
  function at(n,k){while(n){const s=size(n.left);if(k===s)return n;if(k<s)n=n.left;else{k-=s+1;n=n.right;}}return null;}
  function index(n){let k=size(n.left);while(n.parent){if(n===n.parent.right)k+=size(n.parent.left)+1;n=n.parent;}return k;}
  function prefix(n,k){if(!n||k<=0)return 0;const s=size(n.left);return k<=s?prefix(n.left,k):sum(n.left)+n.value+prefix(n.right,k-s-1);}
  function move(root,from,to){if(from===to)return root;let a,b,p;[a,b]=split(root,from);[p,b]=split(b,1);root=merge(a,b);[a,b]=split(root,to);return merge(merge(a,p),b);}
  function set(n,value){n.value=value;while(n){update(n);n=n.parent;}}
  function range(root,start,count){const result=[];function visit(n,base){if(!n||base>=start+count||base+size(n)<=start)return;const k=base+size(n.left);visit(n.left,base);if(k>=start&&k<start+count)result.push({lane:k,value:n.value,id:n.id});visit(n.right,k+1);}visit(root,0);return result;}
  function occupied(root,start,count,pixelSpan=1){
    const result=[];
    function append(lane,count){const last=result.at(-1);if(last&&Math.floor(last.lane/pixelSpan)===Math.floor(lane/pixelSpan)){last.lane=(last.lane*last.count+lane*count)/(last.count+count);last.count+=count;}else result.push({lane,count});}
    function visit(n,base){
      if(!n||!n.sum||base>=start+count||base+n.size<=start)return;
      // Coalesce only rails occupying the same screen pixel; retain their total.
      if(base>=start&&base+n.size<=start+count&&Math.floor(base/pixelSpan)===Math.floor((base+n.size-1)/pixelSpan)){append(base+(n.size-1)/2,n.sum);return;}
      const k=base+size(n.left);visit(n.left,base);if(n.value&&k>=start&&k<start+count)append(k,1);visit(n.right,k+1);
    }
    visit(root,0);return result;
  }
  function create(values){let root=null;const nodes=[];for(let i=0;i<values.length;i++){const p=node(values[i],i);nodes.push(p);root=merge(root,p);}return {root,nodes};}
  return {size,sum,node,merge,at,index,prefix,move,set,range,occupied,create};
});
