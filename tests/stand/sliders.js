// Ползунки редактора под пальцем (Mi 2026-12-24, iPhone: «захватывается буквально на секунду, передвигается и всё… и всё
// поле плавает»). Каждый ползунок каждой панели на каждом слое ведём «пальцем», который, как настоящий, гуляет вверх и
// вниз на 12 px: значение идёт за пальцем до конца, ручка не выходит за дорожку, панель не шире себя (иначе на телефоне её
// забирает боковая прокрутка, и ползунок отпускает палец). Списки «плохо» и «шире» пустые. Узкий экран: STAND_W=320 STAND_H=640.
const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const body=()=>document.querySelector(".fs-pop .fs-body");
const seen=()=>[...body().querySelectorAll(".fs-slt")].filter(x=>x.offsetWidth>0&&!x.closest(".fs-dim"));
const out=[], bad=[];
for (const tab of ["text","tf","anim"]) {
  document.querySelector(`.fs-dock [data-tab="${tab}"]`).click(); await w(350);
  for (const layer of [...document.querySelectorAll('[data-fs="laySeg"] [data-ls]')].map(b=>b.dataset.ls)) {
    document.querySelector(`[data-fs="laySeg"] [data-ls="${layer}"]`).click(); await w(250);
    if (tab==="tf") { document.querySelector(".fs-more").open=true; await w(150); }
    for (const sub of tab==="text"?["text","outline","box","shadow"]:[""]) {
      if (sub) { document.querySelector(`[data-lt="${sub}"]`).click(); await w(200); }
      for (let n=0;n<seen().length;n++) {
        const b=seen()[n]; b.scrollIntoView({block:"center"}); await w(30);
        const i=b.querySelector("input"), r=b.getBoundingClientRect(), a=+i.min||0, mx=+i.max||100, f=(i.value-a)/(mx-a), to=f>.5?.15:.85;
        const x0=r.left+14+f*(r.width-28), x1=r.left+14+to*(r.width-28), y=r.top+22, steps=new Set();
        const ev=(t,x,yy)=>b.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:7,clientX:x,clientY:yy,button:0,pointerType:"touch"}));
        ev("pointerdown",x0,y);
        for (let k=1;k<=12;k++) { ev("pointermove",x0+(x1-x0)*k/12,y+Math.sin(k/2)*12); steps.add(i.value); await w(8); }
        ev("pointerup",x1,y); await w(60);
        const kn=b.querySelector(".fs-slk").getBoundingClientRect(), ff=(i.value-a)/(mx-a), side=body().scrollWidth-body().clientWidth;
        const ok=Math.abs(ff-to)<.06&&steps.size>=6&&kn.left>=r.left-1&&kn.right<=r.right+1&&side===0;
        const name=b.closest(".fs-sl").querySelector("span").firstChild.textContent.trim();
        out.push([tab,layer,sub,name,ok?"ok":"ПЛОХО"]);
        if (!ok) bad.push([tab,layer,sub,name,"значение "+i.value,"шагов "+steps.size,"вбок "+side]);
      }
    }
  }
}
// Палец, который идёт по дорожке вверх, прокручивает панель и значение не меняет; тап по дорожке ставит значение.
document.querySelector('.fs-dock [data-tab="tf"]').click(); await w(350);
if (!document.querySelector('[data-pane="tf"]')?.offsetWidth) { document.querySelector('.fs-dock [data-tab="tf"]').click(); await w(350); }
document.querySelector(".fs-more").open=true; await w(200); body().scrollTop=0;
let b=seen().find(x=>{const r=x.getBoundingClientRect(),R=body().getBoundingClientRect();return r.top+22>R.top&&r.top+44<R.bottom;});
if (!b) { b=seen()[0]; b.scrollIntoView({block:"end"}); await w(60); }
const top0=body().scrollTop;
const i=b.querySelector("input"), r=b.getBoundingClientRect(), v0=i.value;
const ev=(t,x,y)=>b.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:8,clientX:x,clientY:y,button:0,pointerType:"touch"}));
ev("pointerdown",r.left+r.width*.3,r.top+22);
for (let k=1;k<=10;k++) { ev("pointermove",r.left+r.width*.3+k*.4,r.top+22-k*8); await w(8); }
ev("pointerup",r.left+r.width*.3+4,r.top-58); await w(100);
const scroll=["вверх по дорожке","панель ушла на",Math.round(body().scrollTop-top0),"значение",v0===i.value?"то же":"ИЗМЕНИЛОСЬ"];
// Ни одна панель не шире себя, в том числе без ползунков («Пресеты», «Слои», «Мои»).
const wide=[];
for (const tab of ["presets","text","tf","anim","layers","my"]) {
  const t=document.querySelector(`.fs-dock [data-tab="${tab}"]`); if (!t) continue;
  if (!document.querySelector(`[data-pane="${tab}"]`)?.offsetWidth) { t.click(); await w(350); }
  for (const sub of tab==="text"?["text","outline","box","shadow"]:[""]) {
    if (sub) { document.querySelector(`[data-lt="${sub}"]`).click(); await w(200); }
    const side=body().scrollWidth-body().clientWidth;
    if (side) wide.push([tab,sub,"вбок "+side]);
  }
}
return {всего:out.length, плохо:bad, шире:wide, scroll};
