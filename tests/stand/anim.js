const w=(ms)=>new Promise(r=>setTimeout(r,ms)); const Q=(n)=>document.querySelector("[data-fs="+n+"]");
const a=Q("anim"); const log=[]; let last="", t0=performance.now();
const iv=setInterval(()=>{ const c=a.className.replace("fs-anim","").trim()||"-"; if(c!==last){ log.push([Math.round((performance.now()-t0)/100)/10,c]); last=c; } },40);
await w(8000);
// tap a card
t0=performance.now(); log.push(["TAP"]); document.querySelector('[data-a="bounce"]').click();
await w(3500); clearInterval(iv);
return {n:window.S.style.anim, out:window.S.style.animOutMs, log};
