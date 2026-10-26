import { Button } from '@/components/ui/button';

export function CompletionGauge({completed,total,onClick}:{completed:number;total:number;onClick:()=>void}) {
 const percent=total?Math.round(completed/total*1000)/10:0;
 const segments=18;
 const point=(angle:number,radius:number)=>({x:120+radius*Math.cos(angle),y:112-radius*Math.sin(angle)});
 return <Button variant="ghost" onClick={onClick} className="relative mx-auto block h-[155px] w-[250px] max-w-full p-0" aria-label={`Completed AI actions: ${completed} of ${total}`}>
  <svg viewBox="0 0 240 145" className="h-full! w-full!" role="img" aria-label={total?`${percent}% of AI actions completed`:'Insufficient data to calculate this metric.'}>
   {Array.from({length:segments},(_,i)=>{const start=Math.PI-i*Math.PI/segments-.012;const end=Math.PI-(i+1)*Math.PI/segments+.012;const a=point(start,103);const b=point(end,103);const c=point(end,77);const d=point(start,77);return <path key={i} d={`M ${a.x} ${a.y} A 103 103 0 0 1 ${b.x} ${b.y} L ${c.x} ${c.y} A 77 77 0 0 0 ${d.x} ${d.y} Z`} fill={i/segments<percent/100?'var(--primary)':'var(--gauge-track)'} />;})}
  </svg>
  <span className="absolute inset-x-0 top-[80px] text-center"><span className="block font-display text-2xl font-extrabold text-foreground">{total?`${percent}%`:'—'}</span><span className="mt-1 block text-xs font-medium text-muted-foreground">AI actions completed</span></span>
 </Button>;
}