/* eslint-disable */
/**
 * Billets en 3D : papier souple, recto verso, lumière mobile, à tourner au doigt. Un seul contexte WebGL dessine tous les billets.
 * attachNotes rend false si l'appareil n'a pas WebGL (la page montre alors la photo du billet).
 */
export const last={swipe:-1e9};
let engine;
function make(){

const calm=matchMedia("(prefers-reduced-motion:reduce)").matches,A=1/2.35,cv=document.createElement("canvas");
const gl=cv.getContext("webgl2",{alpha:true,antialias:true,premultipliedAlpha:true,preserveDrawingBuffer:true});
const failed=()=>{for(const o of all){o.onFail();}all.clear()};
if(!gl)return null;
const VS=`#version 300 es
in vec2 p;uniform mat4 M,P;uniform vec3 F;uniform float t,B;out vec2 u;out vec3 n,w;
void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);vec2 q=vec2(p.x,p.y*${A.toFixed(5)})*F.y;q.y+=F.z;float c=cos(F.x),s=sin(F.x);q=vec2(c*q.x-s*q.y,s*q.x+c*q.y);q.y-=F.z;
float a=B*sin(2.3*q.x+t),d=B*2.3*cos(2.3*q.x+t),k=.05*q.x*q.y*sin(t*.7);
vec4 m=M*vec4(q,a+k,1.);w=m.xyz;n=mat3(M)*normalize(vec3(-d,-.05*q.x*sin(t*.7),1.));gl_Position=P*m;}`;
const FS=`#version 300 es
precision highp float;in vec2 u;in vec3 n,w;uniform sampler2D R,V;uniform vec3 L;uniform float g;out vec4 o;
void main(){bool f=gl_FrontFacing;vec3 c=f?texture(R,u).rgb:texture(V,vec2(1.-u.x,u.y)).rgb;vec3 N=normalize(f?n:-n),E=normalize(vec3(0.,0.,6.)-w),l=normalize(L-w),h=normalize(l+E);
float d=max(dot(N,l),0.),s=pow(max(dot(N,h),0.),42.),b=u.x+u.y*.32-g,sw=exp(-b*b*70.);
c=pow(c,vec3(2.2));c*=.34+.86*d;c+=vec3(1.,.97,.9)*(s*.34+sw*.17);
float e=min(min(u.x,1.-u.x)*2.35,min(u.y,1.-u.y));c*=mix(.78,1.,smoothstep(0.,.012,e));
o=vec4(pow(min(c,1.),vec3(1./2.2)),1.);}`;
const sh=(k,s)=>{const x=gl.createShader(k);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(x));return x};
const pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);gl.useProgram(pr);
const U={};for(const k of ["M","P","F","t","B","R","V","L","g"])U[k]=gl.getUniformLocation(pr,k);
const X=44,Y=10,v=[],ix=[];for(let j=0;j<=Y;j++)for(let i=0;i<=X;i++)v.push(i/X*2-1,j/Y*2-1);for(let j=0;j<Y;j++)for(let i=0;i<X;i++){const a=j*(X+1)+i,b=a+X+1;ix.push(a,a+1,b,b,a+1,b+1)}
gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),gl.STATIC_DRAW);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(ix),gl.STATIC_DRAW);
const pl=gl.getAttribLocation(pr,"p");gl.enableVertexAttribArray(pl);gl.vertexAttribPointer(pl,2,gl.FLOAT,false,0,0);gl.enable(gl.DEPTH_TEST);gl.uniform1i(U.R,0);gl.uniform1i(U.V,1);
const an=gl.getExtension("EXT_texture_filter_anisotropic"),T={},tex=k=>T[k]||(T[k]=(()=>{const o={ok:false},im=new Image;im.onload=()=>{try{o.t=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,o.t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im);gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);if(an)gl.texParameterf(gl.TEXTURE_2D,an.TEXTURE_MAX_ANISOTROPY_EXT,8);o.ok=true;kick()}catch{failed()}};im.src=`/levels/usd${k}.webp`;return o})());
const all=new Set;let run=false;
const io=new IntersectionObserver(es=>es.forEach(e=>{const o=e.target.b3;if(!o)return;if(e.isIntersecting&&!o.vis)o.t0=performance.now();o.vis=e.isIntersecting;kick()}),{threshold:.15});
// Au repos : le billet se balance de face, fait un tour complet, puis recommence
const idle=t=>{const T=14,q=t%T,n=Math.floor(t/T),D=6.5;if(q<D){const x=q/D;return n*6.28319+Math.sin(x*6.28319)*Math.sin(x*Math.PI)*.42}const x=(q-D)/(T-D);return (n+x*x*x*(x*(6*x-15)+10))*6.28319};
function draw(o,now){
  const c=o.c,W=c.clientWidth,H=c.clientHeight;if(!W||!H)return;const r=Math.min(2,devicePixelRatio||1),w=Math.round(W*r),h=Math.round(H*r);if(c.width!==w||c.height!==h){c.width=w;c.height=h}
  if(cv.width<w||cv.height<h){cv.width=Math.max(cv.width,w);cv.height=Math.max(cv.height,h)}
  if(!o.b.every(k=>tex(k).ok&tex(k+"b").ok))return;
  const dt=Math.min(.05,(now-o.last)/1000||0);o.last=now;const t=now/1000;
  if(!o.drag){o.ry+=o.vy*dt;o.rx+=o.vx*dt;const f=Math.exp(-1.7*dt);o.vy*=f;o.vx*=f;if(!o.free)o.rx*=Math.exp(-2.2*dt);
    if(!calm&&now-o.touch>1800&&Math.abs(o.vy)<.25){if(o.auto===null){o.auto=0;o.from=o.ry;o.rx0=o.rx;o.to=Math.round(o.ry/6.28319)*6.28319;o.rx0=o.rx}o.auto+=dt;const m=Math.max(0,Math.min(1,o.auto/1.1)),e=m*m*(3-2*m);if(m<1){o.ry=o.from+(o.to-o.from)*e;o.rx=o.rx0*(1-e)}else o.ry=o.to+idle(o.auto-1.1+o.ph)}}
  const inn=calm?1:Math.min(1,(now-o.t0)/1500),en=1-Math.pow(1-inn,4),fl=calm||o.drag?0:1;o.f+=(fl-o.f)*Math.min(1,dt*2.5);const bob=Math.sin(t*1.05+o.s)*o.f,ry=o.ry-(1-en)*3.4,rx=o.rx+.1+Math.sin(t*.7+o.s*1.7)*.07*o.f,cy=Math.cos(ry),sy=Math.sin(ry),cx=Math.cos(rx),sx=Math.sin(rx);
  const D=6,one=o.b.length<2,hx=one?1.2:1.72,fx=D/hx,tx=-(1-en)*3.6,ty=(one?.05:0)+bob*.035;
  gl.viewport(0,0,w,h);gl.enable(gl.SCISSOR_TEST);gl.scissor(0,0,w,h);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.P,false,[fx,0,0,0, 0,fx*w/h,0,0, 0,0,-1.5,-1, 0,0,D*1.5-6,D]);
  gl.uniformMatrix4fv(U.M,false,[cy,sx*sy,-cx*sy,0, 0,cx,sx,0, sy,-sx*cy,cx*cy,0, tx,ty,0,1]);
  const la=t*.8+o.ph;gl.uniform3f(U.L,Math.sin(la)*2.6+o.lx,1.5+Math.cos(la*.7)*.6,4.2);gl.uniform1f(U.t,calm?0:t*.9+o.ph);gl.uniform1f(U.B,one?.075:.05);gl.uniform1f(U.g,((t*.32+o.ph)%1.9)-.3+(cy<0?.1:0));
  const n=o.b.length,st=n<2?0:Math.min(.16,.86/(n-1));o.b.forEach((k,i)=>{gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,T[k].t);gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,T[k+"b"].t);
    gl.uniform3f(U.F,-(i-(n-1)/2)*st*en,n<2?1:.98,n<2?0:1.25);const z=(i-(n-1)/2)*.022;gl.uniformMatrix4fv(U.M,false,[cy,sx*sy,-cx*sy,0, 0,cx,sx,0, sy,-sx*cy,cx*cy,0, tx+sy*z,ty-sx*cy*z,cx*cy*z,1]);gl.drawElements(gl.TRIANGLES,ix.length,gl.UNSIGNED_SHORT,0)});
  const g=o.g;g.clearRect(0,0,w,h);const sw=w*(.1+.3*Math.abs(cy))*(one?1:.85)*(1-bob*.06),X0=w/2+tx*w/hx/2,Y0=h*(one?.93:.95);g.save();g.translate(X0,Y0);g.scale(sw,h*.045);const G=g.createRadialGradient(0,0,0,0,0,1);G.addColorStop(0,`rgba(0,0,0,${(.32-bob*.06)*en})`);G.addColorStop(1,"rgba(0,0,0,0)");g.fillStyle=G;g.beginPath();g.arc(0,0,1,0,7);g.fill();g.restore();
  g.drawImage(cv,0,cv.height-h,w,h,0,0,w,h);
}
function loop(now){let any=false;for(const o of all){if(!o.c.isConnected){io.unobserve(o.c);all.delete(o);continue}if(o.vis){any=true;draw(o,now)}}if(any&&!document.hidden)requestAnimationFrame(loop);else run=false}
function kick(){if(!run){run=true;requestAnimationFrame(loop)}}document.addEventListener("visibilitychange",kick);
return (c,bills,i,free,onFail)=>{if(c.b3)return;
  const o=c.b3={c,g:c.getContext("2d"),b:bills,free,onFail,ry:0,rx:0,vy:0,vx:0,from:0,rx0:0,drag:false,touch:-1e9,auto:null,ph:0,lx:0,t0:0,last:0,vis:false,f:0,s:i*1.9};o.auto=1.1-(i%3)*1.3;o.to=0;o.ph=0;
  o.b.forEach(k=>{tex(k);tex(k+"b")});all.add(o);io.observe(c);let x=0,y=0,T0=0,mv=0;
  c.addEventListener("pointerdown",e=>{o.drag=true;o.vy=o.vx=0;x=e.clientX;y=e.clientY;T0=e.timeStamp;mv=0;try{c.setPointerCapture(e.pointerId)}catch{}});
  c.addEventListener("pointermove",e=>{const b=c.getBoundingClientRect();o.lx=((e.clientX-b.left)/b.width-.5)*4;if(!o.drag)return;const dx=e.clientX-x,dy=e.clientY-y,d=Math.max(8,e.timeStamp-T0)/1000,k=Math.PI*1.5/b.width;x=e.clientX;y=e.clientY;T0=e.timeStamp;mv+=Math.abs(dx)+Math.abs(dy);if(mv>6)o.auto=null;o.ry+=dx*k;o.rx+=dy*k*(o.free?1:.6);if(!o.free)o.rx=Math.max(-1,Math.min(1,o.rx));o.vy=o.vy*.5+dx*k/d*.5;o.vx=o.free?o.vx*.5+dy*k/d*.5:0});
  const up=()=>{if(!o.drag)return;o.drag=false;if(mv>6){o.touch=performance.now();last.swipe=o.touch;o.vy=Math.max(-14,Math.min(14,o.vy));o.vx=Math.max(-10,Math.min(10,o.vx))}o.lx*=.4};c.addEventListener("pointerup",up);c.addEventListener("pointercancel",up);
};
}
export function attachNotes(canvas,bills,index,free,onFail){
  if(engine===undefined){try{engine=make()}catch{engine=null}}
  if(!engine)return false;
  engine(canvas,bills,index,free,onFail);return true;
}
