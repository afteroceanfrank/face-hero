// 거짓말 신호 계산. 화면과 카메라를 모르는 순수 함수만 둔다.
// 신호: [이름, 표시할 말, 최소 편차, 거짓말 쪽 방향과 비중(연구에서 나온 차이가 클수록 큼)]
export const SIG=[
['chin','턱 올림',.03,.25],['press','입술 다묾',.03,.2],['smile','볼에 힘이 들어감',.04,.2],['smileVar','볼이 자주 움직임',.02,.25],['smileAsym','미소 좌우 차이',.02,.1],
['browUp','눈썹 올림',.03,.15],['browVar','눈썹이 자주 움직임',.02,.25],['browDown','미간 찌푸림',.03,.04],['browAsym','눈썹 좌우 차이',.02,.05],
['still','표정이 많이 바뀜',.02,.1],['flash','순간 표정',.15,.05],['blink','깜빡임 줄어듦',.25,-.07],['saccade','눈동자 튐',.2,.15],['gazeOff','시선 벗어남',.05,.03],
['pulse','심박수 오름',3,.2],['red','볼 붉어짐',.015,.05]];
const mean=a=>a.reduce((s,v)=>s+v,0)/(a.length||1),sd=a=>{const m=mean(a);return Math.sqrt(mean(a.map(v=>(v-m)**2)))},qt=(a,q)=>{const s=[...a].sort((x,y)=>x-y);return s[Math.min(s.length-1,Math.floor(q*s.length))]??0};
export const HZ=20;
// 들쭉날쭉한 프레임을 20Hz로 맞춘다
export function resample(fr,key,from,to){const o=[];let k=0;for(let t=from;t<to;t+=1000/HZ){while(k<fr.length-2&&fr[k+1].t<t)k++;const a=fr[k],b=fr[k+1]||a,u=b.t>a.t?Math.max(0,Math.min(1,(t-a.t)/(b.t-a.t))):0;o.push(a[key]+(b[key]-a[key])*u)}return o}
const vel=a=>{const o=[];for(let i=2;i<a.length;i++)o.push(Math.abs(a[i]-a[i-2])*HZ/2);return o};
// 얼굴색의 미세한 변화로 심박수를 잰다(POS 방식). 신호가 흐리면 null
export function pulse(fr){const f=fr.filter(x=>x.r>0);if(f.length<60)return null;const a=f[0].t,z=f.at(-1).t;if(z-a<6000)return null;
 const R=resample(f,'r',a,z),G=resample(f,'g',a,z),B=resample(f,'b',a,z),n=R.length,L=Math.round(1.6*HZ),h=new Float64Array(n);
 for(let s=0;s+L<=n;s++){let r=0,g=0,b=0;for(let i=s;i<s+L;i++){r+=R[i];g+=G[i];b+=B[i]}r/=L;g/=L;b/=L;const X=[],Y=[];for(let i=s;i<s+L;i++){const u=R[i]/r,v=G[i]/g,w=B[i]/b;X.push(v-w);Y.push(v+w-2*u)}
  const al=sd(X)/(sd(Y)||1e-9),p=X.map((v,i)=>v+al*Y[i]),m=mean(p);for(let i=0;i<L;i++)h[s+i]+=p[i]-m}
 const P=[];for(let bpm=48;bpm<=150;bpm+=1){const w=2*Math.PI*bpm/60/HZ;let c=0,s=0;for(let i=0;i<n;i++){const k=h[i]*(.5-.5*Math.cos(2*Math.PI*i/(n-1)));c+=k*Math.cos(w*i);s+=k*Math.sin(w*i)}P.push(c*c+s*s)}
 let k=0;P.forEach((v,i)=>{if(v>P[k])k=i});const tot=P.reduce((x,y)=>x+y,0);let near=0;P.forEach((v,i)=>{if(Math.abs(i-k)<=8)near+=v});
 return k>0&&k<P.length-1&&tot>0&&near/tot>.55?48+k:null}
function blinks(eye,ok){const lo=qt(eye,.2);let shut=-1,n=[];eye.forEach((v,i)=>{if(v>lo+.28&&shut<0)shut=i;else if(v<lo+.15&&shut>=0){if(i-shut<.7*HZ)n.push(shut);shut=-1}});return n}
// 최근 프레임 묶음 → 신호 값 배열. 얼굴은 마지막 WIN 동안, 심박수는 묶음 전체로 잰다
export const WIN=6000;
export function extract(fr){const end=fr.at(-1).t,w=fr.filter(f=>f.t>=end-WIN-100),from=Math.max(w[0].t,end-WIN),g=k=>resample(w,k,from,end);
 const bd=g('browDown'),bu=g('browUp'),sm=g('smile'),gx=g('gx'),gy=g('gy'),bl=blinks(g('eye')),face=['browDown','browUp','smile','frown','press','nose'].map(g);
 // 0.05~0.5초만 나타났다 사라지는 표정
 let flash=0;for(const c of face){const m=qt(c,.5);let s=-1;c.forEach((v,i)=>{const on=Math.abs(v-m)>.18;if(on&&s<0)s=i;else if(!on&&s>=0){if(i-s<=HZ/2)flash++;s=-1}})}
 const nearBlink=i=>bl.some(b=>i>=b-3&&i<=b+7);let sac=0,cool=0,cnt=0;for(let i=2;i<gx.length;i++){if(nearBlink(i))continue;cnt++;if(i>=cool&&Math.hypot(gx[i]-gx[i-2],gy[i]-gy[i-2])>.13){sac++;cool=i+4}}
 const mx=qt(gx,.5),my=qt(gy,.5),red=w.filter(f=>f.red>0).map(f=>f.red);
 const v={browDown:mean(bd),browUp:mean(bu),browVar:(sd(bd)+sd(bu))/2,browAsym:mean(g('browAsym')),smile:mean(sm),smileVar:sd(sm),smileAsym:mean(g('smileAsym')),press:mean(g('press')),chin:mean(g('chin')),
 flash:Math.sqrt(flash),still:mean(face.map(c=>mean(vel(c)))),blink:Math.sqrt(bl.length/(WIN/1000)*10)/2,gazeOff:mean(gx.map((x,i)=>Math.hypot(x-mx,gy[i]-my))),saccade:cnt?Math.sqrt(sac/cnt*HZ):0,pulse:pulse(fr),red:red.length?mean(red):null};
 return SIG.map(s=>v[s[0]])}

// ── 질문 없이 계속 재기: 그 사람의 지금까지 얼굴을 평소로 삼고, 거짓말 쪽으로 벗어난 정도를 잰다 ──
const STEP=500,KEEP=10000,NEED=12,MAX=240;
export const HIGH=70;
export class Live{
 constructor(){this.fr=[];this.X=[];this.next=0;this.s=0;this.up=0;this.on=false}
 get ready(){return this.X.length>=NEED}
 // 새로 잰 값이 있을 때만 {pct, why, hit}를 돌려준다. hit은 신호가 막 높아진 순간
 push(o){const F=this.fr;if(F.length&&o.t-F.at(-1).t>700)F.length=0;F.push(o);while(o.t-F[0].t>KEEP)F.shift();
  if(o.t<this.next||o.t-F[0].t<WIN||F.length<40)return null;this.next=o.t+STEP;
  const x=extract(F);this.X.push(x);if(this.X.length>MAX)this.X.shift();return this.ready?this.judge(x):null}
 judge(x){const c=SIG.map(([,,min],j)=>{const v=this.X.map(r=>r[j]).filter(q=>q!=null&&isFinite(q));if(v.length<NEED/2)return null;const m=qt(v,.5);return[m,Math.max(min,1.48*qt(v.map(q=>Math.abs(q-m)),.5))]});
  const part=r=>SIG.map((s,j)=>c[j]&&r[j]!=null&&isFinite(r[j])?Math.max(-3,Math.min(3,(r[j]-c[j][0])/c[j][1]))*s[3]:0),sum=r=>part(r).reduce((a,b)=>a+b,0);
  const all=this.X.map(sum),m=qt(all,.5),spread=Math.max(Math.hypot(...SIG.map(s=>s[3])),1.48*qt(all.map(q=>Math.abs(q-m)),.5)),p=part(x);
  this.s+=((sum(x)-m)/spread-this.s)*.4;const pct=Math.round(100/(1+Math.exp(-1.6*(this.s-1.5))));
  let hit=false;if(pct>=HIGH){if(++this.up>=2&&!this.on)this.on=hit=true}else{this.up=0;if(pct<50)this.on=false}
  return{pct,hit,why:p.map((v,j)=>[v,SIG[j][1]]).filter(q=>q[0]>.05).sort((a,b)=>b[0]-a[0]).slice(0,3).map(q=>q[1])}}
}
