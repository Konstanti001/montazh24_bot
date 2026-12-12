const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const ev=(t,ty,x,y)=>t.dispatchEvent(new PointerEvent(ty,{bubbles:true,pointerId:1,clientX:x,clientY:y,isPrimary:true}));
const Q=(n)=>document.querySelector("[data-fs="+n+"]");
const drag=async(el,dx,dy)=>{const r=el.getBoundingClientRect(); const x=r.x+r.width/2,y=r.y+r.height/2; ev(el,"pointerdown",x,y); ev(el,"pointermove",x+dx/2,y+dy/2); ev(el,"pointermove",x+dx,y+dy); ev(el,"pointerup",x+dx,y+dy); await w(200);};
const st=Q("stage").getBoundingClientRect(); const out=[];
for (const [sel,txt] of [["trSel","trTxt"],["sel","txt"],["tiSel","tiTxt"]]) {
  await drag(Q(txt),0,0); Q("anBtn").click(); await w(150);
  for (const an of [7,8,9,4,5,6,1,2,3]) {
    document.querySelector('[data-an="'+an+'"]').click(); await w(150);
    const p=Q(sel);
    // squeeze the line as far as it goes from both sides
    await drag(p.querySelector(".fs-side.r"),-250,0); await drag(p.querySelector(".fs-side.l"),250,0);
    const a=p.getBoundingClientRect(), t=Q(txt).getBoundingClientRect();
    const bad=[]; if (t.left<st.left-1||t.right>st.right+1||t.top<st.top-1||t.bottom>st.bottom+1) bad.push("text out of frame");
    if (t.left<a.left-1.5||t.right>a.right+1.5) bad.push("text out of plate "+Math.round(t.left-a.left)+" "+Math.round(a.right-t.right));
    if (a.left<st.left-1||a.right>st.right+1) bad.push("plate out of frame");
    out.push([sel,an,Math.round(a.width),Math.round(t.width),bad.join("; ")||"ok"]);
    // widen back
    await drag(p.querySelector(".fs-side.r"),250,0);
  }
  Q("anBtn").click(); await w(100);
}
return out;
