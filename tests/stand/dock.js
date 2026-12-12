const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const ev=(t,ty,x,y)=>t.dispatchEvent(new PointerEvent(ty,{bubbles:true,pointerId:1,clientX:x,clientY:y,isPrimary:true})); const Q=(n)=>document.querySelector("[data-fs="+n+"]"); const out=[];
const gap=(sel)=>{const a=Q(sel).getBoundingClientRect(), m=Q("modes").getBoundingClientRect(); return [Math.round((m.left-a.left)*10)/10, Math.round((m.top-a.bottom)*10)/10]};
for (const mode of ["aa","sf"]) { for (const [sel,txt] of [["sel","txt"],["trSel","trTxt"],["tiSel","tiTxt"]]) {
  const t=Q(txt), r=t.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2; ev(t,"pointerdown",x,y); ev(t,"pointerup",x,y); await w(250); const g0=gap(sel);
  ev(t,"pointerdown",x,y); ev(t,"pointermove",x+10,y+10); ev(t,"pointermove",x+20,y+15); await w(100); const shadeDrag=Q("mzL").classList.contains("on"); const tip=document.querySelector(".fs-hint").textContent.slice(0,40); ev(t,"pointerup",x+20,y+15); await w(250);
  const s=Q(sel).querySelector(".fs-side.r"), b=s.getBoundingClientRect(); ev(s,"pointerdown",b.x+16,b.y+b.height/2); ev(s,"pointermove",b.x+6,b.y+b.height/2); ev(s,"pointermove",b.x-4,b.y+b.height/2); await w(100); const shadePull=Q("mzL").classList.contains("on"); ev(s,"pointerup",b.x-4,b.y+b.height/2); await w(250);
  out.push([mode,sel,"gap0",g0,"gapAfter",gap(sel),"shadeDrag",shadeDrag,"shadePull",shadePull,tip]); }
  Q("sfBtn").click(); await w(300);}
return out;
