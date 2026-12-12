// Лента шрифтов: тап по крайней карточке подкручивает ленту на одну карточку, и выбранная видна целиком.
const w=(ms)=>new Promise(r=>setTimeout(r,ms));
const Q=(n)=>document.querySelector("[data-fs="+n+"]");
document.querySelector('[data-tab="text"]').click(); await w(400);
const strip=Q("fonts"), out=[];
for (let i=0;i<4;i++) {
  const box=strip.getBoundingClientRect();
  const cards=[...strip.children]; const edge=cards.filter(c=>c.getBoundingClientRect().left<box.right-10).pop();
  const id=edge.dataset.font, before=strip.scrollLeft;
  edge.click(); await w(700);
  const now=[...strip.children].find(c=>c.dataset.font===id).getBoundingClientRect(), b2=strip.getBoundingClientRect();
  out.push([id, Math.round(strip.scrollLeft-before), now.left>=b2.left-1&&now.right<=b2.right+1?"whole":"cut"]);
}
// a tap in the middle does not move the strip
const box=strip.getBoundingClientRect(); const mid=[...strip.children].find(c=>{const r=c.getBoundingClientRect(); return r.left>box.left+r.width&&r.right<box.right-r.width;});
const b0=strip.scrollLeft; mid?.click(); await w(600); out.push(["middle", Math.round(strip.scrollLeft-b0)]);
return out;
