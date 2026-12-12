// Окно выбора цвета телефона: пока оно открыто, кадр поднимается и выбранный текст виден над ним; после закрытия кадр на месте.
const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const Q=(n)=>document.querySelector("[data-fs="+n+"]");
const lift=()=>Math.round(-new DOMMatrix(getComputedStyle(Q("stage")).transform).m42);
const out=[];
for (const layer of ["main","tr","ti"]) {
  const t=Q(layer==="main"?"txt":layer==="tr"?"trTxt":"tiTxt"); const r=t.getBoundingClientRect();
  t.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1}));
  window.dispatchEvent(new PointerEvent("pointerup",{bubbles:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2,pointerId:1}));
  await w(300);
  document.querySelector('[data-tab="text"]').click(); await w(400);
  const inp=document.querySelector("[data-cc]"); const before=lift();
  inp.click(); await w(400);
  const sel=document.querySelector(".fs-sel.act")?.getBoundingClientRect();
  out.push([layer,"panel",before,"picker",lift(),"selBottom%",Math.round(sel.bottom/innerHeight*100)]);
  inp.dispatchEvent(new Event("change")); await w(400);
  out.push([layer,"after",lift()]);
  document.querySelector('[data-tab="text"]').click(); await w(300);
}
return out;
