// Верхняя строка-подсказка видна во время любого жеста, в обычном режиме и в студии, и в ней вся форма слоя.
const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const ev=(t,ty,x,y)=>t.dispatchEvent(new PointerEvent(ty,{bubbles:true,pointerId:1,clientX:x,clientY:y,isPrimary:true}));
const Q=(n)=>document.querySelector("[data-fs="+n+"]");
const seen=()=>{const h=Q("hint"); const cs=getComputedStyle(h); return cs.display!=="none"&&Number(cs.opacity)>0&&!h.classList.contains("gone")?h.textContent:"НЕ ВИДНО";};
const hold=async(el,dx,dy)=>{const r=el.getBoundingClientRect(); const x=r.x+r.width/2,y=r.y+r.height/2; ev(el,"pointerdown",x,y); ev(el,"pointermove",x+dx/2,y+dy/2); ev(el,"pointermove",x+dx,y+dy); await w(350); const s=seen(); ev(el,"pointerup",x+dx,y+dy); await w(200); return s;};
const out=[];
for (const [sel,txt] of [["sel","txt"],["trSel","trTxt"],["tiSel","tiTxt"]]) {
  const p=Q(sel); await hold(Q(txt),0,0);
  out.push(["aa",sel,"drag",await hold(Q(txt),10,-10)]);
  out.push(["aa",sel,"size",await hold(p.querySelector(".fs-h.size"),15,15)]);
  out.push(["aa",sel,"rot",await hold(p.querySelector(".fs-h.rot"),0,20)]);
  out.push(["aa",sel,"side",await hold(p.querySelector(".fs-side.r"),-10,0)]);
}
Q("sfBtn").click(); await w(400);
for (const [sel,txt] of [["sel","txt"],["trSel","trTxt"],["tiSel","tiTxt"]]) {
  const p=Q(sel); await hold(Q(txt),0,0);
  for (const h of ["scale","skew","turn","tilt","rot","size"]) out.push(["sf",sel,h,await hold(p.querySelector(".fs-h."+h),12,8)]);
}
const r=document.querySelector(".fs-sel.act .fs-h.skew"); const b=r.getBoundingClientRect();
ev(r,"pointerdown",b.x+b.width/2,b.y+b.height/2); ev(r,"pointermove",b.x+b.width/2+15,b.y+b.height/2); await w(300);
return out;
