const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const ev=(t,ty,x,y)=>t.dispatchEvent(new PointerEvent(ty,{bubbles:true,pointerId:1,clientX:x,clientY:y,isPrimary:true}));
const Q=(n)=>document.querySelector("[data-fs="+n+"]");
const rect=(e)=>{const b=e.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]};
const drag=async(el,dx,dy)=>{const r=el.getBoundingClientRect(); const x=r.x+r.width/2,y=r.y+r.height/2; ev(el,"pointerdown",x,y); ev(el,"pointermove",x+dx/2,y+dy/2); ev(el,"pointermove",x+dx,y+dy); ev(el,"pointerup",x+dx,y+dy); await w(250);};
const out={};
for (const [id,sel,txt] of [["main","sel","txt"],["tr","trSel","trTxt"],["title","tiSel","tiTxt"]]) {
  const p=Q(sel), o=[];
  await drag(Q(txt),0,0); o.push(["picked",p.className.includes("act"),rect(p),rect(Q(txt))]);
  await drag(Q(txt),20,-30); o.push(["moved +20,-30",rect(p)]);
  await drag(p.querySelector(".fs-h.size"),25,25); o.push(["size out",rect(p),rect(Q(txt))]);
  await drag(p.querySelector(".fs-h.size"),-30,-30); o.push(["size in",rect(p),rect(Q(txt))]);
  await drag(p.querySelector(".fs-side.r"),-20,0); o.push(["side r -20",rect(p)]);
  await drag(p.querySelector(".fs-h.rot"),0,30); o.push(["rot",p.style.transform.slice(0,60)]);
  out[id]=o;
}
Q("sfBtn").click(); await w(300);
const p=Q("tiSel");
for (const h of ["scale","skew","turn","tilt"]) { await drag(p.querySelector(".fs-h."+h),12,8); }
const t=window.S.style.title; out.sf=[t.fx.scaleX,t.fx.scaleY,t.fx.slant,t.fx.skewY,t.fx.turn,t.fx.tilt,t.fx.rotate];
out.style={main:[window.S.style.sizePx,window.S.style.positionX,window.S.style.lineW,window.S.style.positionY],tr:[window.S.style.translation.sizePx,window.S.style.translation.positionX,window.S.style.translation.lineW,window.S.style.translation.place],ti:[t.sizePx,t.positionX,t.lineW]};
return out;
