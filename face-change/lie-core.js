// 거짓말 탐지 계산. 화면과 카메라를 모르는 순수 함수만 둔다.
// 신호: [이름, 표시할 말, 최소 편차, 가중(연구 근거가 있을수록 큼)]
export const SIG=[
['browDown','미간 찌푸림',.03,1.2],['browUp','눈썹 올림',.03,1.1],['browVar','눈썹 움직임',.02,1.2],['browAsym','눈썹 좌우 차이',.02,.8],
['smile','볼 근육(미소)',.04,1.2],['smileVar','볼 근육 움직임',.02,1.2],['smileAsym','미소 좌우 차이',.02,.8],
['press','입술 다묾',.03,1.1],['frown','입꼬리 내림',.02,1],['chin','턱 올림',.03,1.1],['nose','코 찡그림',.02,.8],['squint','눈 가늘게 뜸',.03,.8],
['flash','순간 표정',.15,.6],['still','얼굴 전체 움직임',.02,1],['jaw','입 벌림',.03,.7],['talk','말하는 입 움직임',.04,.7],
['latency','대답까지 걸린 시간',.15,1.2],['blink','대답 중 깜빡임',.25,1],['blinkAfter','대답 직후 깜빡임',.3,1],
['gazeOff','시선 벗어남',.05,.6],['saccade','눈동자 튐',.2,.9],['head','고개 움직임',.015,.9],['nod','고개 방향',.02,.6],
['pulse','심박수',3,1],['red','볼 붉어짐',.015,.7]];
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
// 한 대답의 프레임 묶음 → 신호 값 배열. ans: 대답 구간 길이(ms), 그 뒤는 가만히 있는 구간
export function extract(fr,ans){const end=fr.at(-1).t,g=(k,a=0,z=ans)=>resample(fr,k,a,Math.min(z,end)),all=k=>resample(fr,k,0,end);
 const bd=g('browDown'),bu=g('browUp'),sm=g('smile'),jaw=g('jaw'),gx=g('gx'),gy=g('gy'),eye=all('eye'),bl=blinks(eye),n=Math.round(ans/1000*HZ);
 const face=['browDown','browUp','smile','frown','press','nose'].map(k=>g(k));
 // 0.05~0.5초만 나타났다 사라지는 표정
 let flash=0;for(const c of face){const m=qt(c,.5);let s=-1;c.forEach((v,i)=>{const on=Math.abs(v-m)>.18;if(on&&s<0)s=i;else if(!on&&s>=0){if(i-s<=HZ/2)flash++;s=-1}})}
 const jl=qt(all('jaw'),.1);let lat=ans;for(let i=0;i+1<jaw.length;i++)if(jaw[i]>jl+.06&&jaw[i+1]>jl+.06){lat=i/HZ*1000;break}
 const nearBlink=i=>bl.some(b=>i>=b-3&&i<=b+7);let sac=0,cool=0,cnt=0;for(let i=2;i<gx.length;i++){if(nearBlink(i))continue;cnt++;if(i>=cool&&Math.hypot(gx[i]-gx[i-2],gy[i]-gy[i-2])>.13){sac++;cool=i+4}}
 const mx=qt(gx,.5),my=qt(gy,.5),yaw=g('yaw'),pit=g('pitch'),after=Math.max(.5,(end-ans)/1000),red=fr.filter(f=>f.red>0).map(f=>f.red);
 const v={browDown:mean(bd),browUp:mean(bu),browVar:(sd(bd)+sd(bu))/2,browAsym:mean(g('browAsym')),smile:mean(sm),smileVar:sd(sm),smileAsym:mean(g('smileAsym')),press:mean(g('press')),frown:mean(g('frown')),chin:mean(g('chin')),nose:mean(g('nose')),squint:mean(g('squint')),
 flash:Math.sqrt(flash),still:mean(face.map(c=>mean(vel(c)))),jaw:mean(jaw),talk:mean(vel(jaw)),latency:Math.log(.4+lat/1000),blink:Math.sqrt(bl.filter(i=>i<n).length/(ans/1000)*10)/2,blinkAfter:Math.sqrt(bl.filter(i=>i>=n).length/after*10)/2,
 gazeOff:mean(gx.map((x,i)=>Math.hypot(x,gy[i]))),saccade:cnt?Math.sqrt(sac/cnt*HZ):0,head:mean(vel(yaw))+mean(vel(pit)),nod:mean(pit),pulse:pulse(fr),red:red.length?mean(red):null};
 void mx;void my;return SIG.map(s=>v[s[0]])}

// ── 판정: 신호를 표준화한 뒤 서로 겹치는 정보를 줄여 합친다(축소 선형판별) ──
function solve(A,b){const n=b.length,M=A.map((r,i)=>[...r,b[i]]);for(let k=0;k<n;k++){let m=k;for(let r=k+1;r<n;r++)if(Math.abs(M[r][k])>Math.abs(M[m][k]))m=r;[M[k],M[m]]=[M[m],M[k]];for(let r=k+1;r<n;r++){const f=M[r][k]/M[k][k];if(f)for(let c=k;c<=n;c++)M[r][c]-=f*M[k][c]}}const x=Array(n);for(let k=n-1;k>=0;k--){let s=M[k][n];for(let c=k+1;c<n;c++)s-=M[k][c]*x[c];x[k]=s/M[k][k]}return x}
const SHR=.6;
export function fit(data){const d=SIG.length,cl=[0,1].map(y=>data.filter(o=>o.y===y));if(cl.some(c=>c.length<2))return null;
 const m=[[],[]],s=[],mid=[];for(let j=0;j<d;j++){let v=0,n=0;for(const y of[0,1]){const c=cl[y].map(o=>o.x[j]).filter(q=>q!=null&&isFinite(q));m[y][j]=c.length>=2?mean(c):null;if(c.length>=2)c.forEach(q=>{v+=(q-m[y][j])**2;n++})}
  if(m[0][j]==null||m[1][j]==null){m[0][j]=m[1][j]=0;s[j]=Infinity}else s[j]=Math.hypot(Math.sqrt(v/Math.max(1,n-2)),SIG[j][2]);mid[j]=(m[0][j]+m[1][j])/2}
 const z=(x,c)=>x.map((q,j)=>q==null||!isFinite(q)||s[j]===Infinity?0:Math.max(-3,Math.min(3,(q-c[j])/s[j]))*SIG[j][3]);
 const C=Array.from({length:d},()=>Array(d).fill(0));for(const o of data){const r=z(o.x,m[o.y]);for(let i=0;i<d;i++)for(let j=0;j<=i;j++)C[i][j]+=r[i]*r[j]/(data.length-2)}
 for(let i=0;i<d;i++)for(let j=0;j<=i;j++)C[i][j]=C[j][i]=i===j?1:C[i][j]*(1-SHR);
 const df=z(m[1],mid).map((v,j)=>v-z(m[0],mid)[j]),w=solve(C,df);return{w,mid,z:x=>z(x,mid),df}}
export const score=(M,x)=>M.z(x).reduce((s,v,j)=>s+v*M.w[j],0);
// 같은 질문은 통째로 빼고 맞혀 본 점수
function held(data){const out=Array(data.length).fill(0);for(const g of new Set(data.map(o=>o.g))){const M=fit(data.filter(o=>o.g!==g));data.forEach((o,i)=>{if(o.g===g)out[i]=M?score(M,o.x):0})}return out}
function auc(s,y){let w=0,n=0;for(let i=0;i<s.length;i++)if(y[i])for(let k=0;k<s.length;k++)if(!y[k]){n++;w+=s[i]>s[k]?1:s[i]===s[k]?.5:0}return n?w/n:.5}
// 배운 결과 점검: 적중, 우연 확률(정답표를 섞어 다시 배워 비교), 점수를 확률로 바꾸는 식
export function check(data,{perm=300,base=20,rnd=Math.random}={}){const y=data.map(o=>o.y),s=held(data),A=auc(s,y),ok=s.filter((v,i)=>(v>0?1:0)===y[i]).length;
 const gs=[...new Set(data.map(o=>o.g))].map(g=>data.map((o,i)=>i).filter(i=>data[i].g===g)),pairs=gs.filter(g=>new Set(g.map(i=>y[i])).size===2),one=gs.filter(g=>new Set(g.map(i=>y[i])).size===1);
 let hit=0;for(let k=0;k<perm;k++){const q=[...y];for(const g of pairs)if(rnd()<.5)g.forEach(i=>q[i]=1-y[i]);const l=one.map(g=>y[g[0]]);for(let i=l.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[l[i],l[j]]=[l[j],l[i]]}one.forEach((g,i)=>g.forEach(t=>q[t]=l[i]));if(auc(held(data.map((o,i)=>({...o,y:q[i]}))),q)>=A)hit++}
 const p=(hit+1)/(perm+1),a=s.filter((_,i)=>y[i]),b=s.filter((_,i)=>!y[i]),v=(sd(a)**2*a.length+sd(b)**2*b.length)/Math.max(1,s.length-2),k=v>0?Math.max(0,mean(a)-mean(b))/v*.8:0,c=(mean(a)+mean(b))/2;
 return{n:data.length,ok,auc:A,p,good:data.length>=16&&A>.5&&p<(data.length>base?.025:.05),logit:u=>Math.max(-2.5,Math.min(2.5,k*(u-c)))}}
// 같은 질문을 여러 번 잰 결과 합치기. 대답끼리 닮아 있으니 절반만 새 정보로 친다
export const join=l=>1/(1+Math.exp(-l.reduce((a,b)=>a+b,0)/(1+(l.length-1)*.5)));
export const verdict=(p,good)=>!good?'?':p>=.7?'L':p<=.3?'T':'?';
