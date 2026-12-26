"use client";

/**
 * Bannière Aura City animée : les palmiers bougent avec le vent, une lumière passe sur les logos.
 * Deux couches : le décor (déformé doucement) et les logos (jamais déformés). Sans WebGL, ou si la personne
 * a demandé moins d'animations, l'image fixe reste affichée. L'animation s'arrête hors de l'écran.
 */
import { useEffect, useRef, useState } from "react";

export const AURA_BANNER = "/games/aura-city.webp";
const LAYERS = ["/games/aura-city-sky.webp", "/games/aura-city-logos.webp"];

const VERT = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;varying vec2 v;uniform sampler2D sky,logos;uniform float t;
void main(){
  // Force du vent : nulle au centre (AURA CITY), forte au bout des palmes, douce sur les palmiers du fond
  float side=v.x<.5?1.:-1.;
  float x=v.x<.5?v.x:1.-v.x;
  float reach=mix(.33,.40,smoothstep(.68,.8,v.y));
  float w=smoothstep(-.06,.2,x)*(1.-smoothstep(reach-.09,reach,x));
  float ph=side*1.7;
  float gust=.65+.35*sin(t*.37+ph);
  vec2 d=vec2(sin(t*1.05+v.y*4.+ph)*.0088+sin(t*2.3+v.y*17.+x*9.)*.0024,
              sin(t*.9+x*9.+ph)*.0120+sin(t*2.7+x*24.+v.y*11.)*.0026)*w*gust;
  vec3 c=texture2D(sky,clamp(v+d,.001,.999)).rgb;
  vec4 l=texture2D(logos,v);
  // Lumière : une bande en biais traverse les logos de gauche à droite toutes les 4,5 s
  float k=fract(t/4.5)*1.9-.45;
  float q=v.x+(v.y-.5)*.22-k;
  float band=exp(-q*q*900.),halo=exp(-q*q*90.);
  float white=smoothstep(.72,.95,min(l.r,min(l.g,l.b)));
  vec3 tint=mix(vec3(1.,.78,.32),vec3(.55,.85,1.),smoothstep(-.03,.03,q));
  vec3 lit=mix(l.rgb+band*.75+halo*.10,mix(l.rgb,tint,min(1.,band*.95+halo*.18)),white);
  c=mix(c,lit,l.a);
  // Lueur autour des logos au passage de la lumière
  float g=0.;
  for(int i=0;i<8;i++){float a=float(i)*.7854;g+=texture2D(logos,v+vec2(cos(a)*.009,sin(a)*.016)).a;}
  c+=vec3(1.,.9,.75)*(g/8.)*(1.-l.a)*(band*.7+halo*.22);
  gl_FragColor=vec4(c,1.);
}`;

const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

export function AuraBanner({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = cv.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    let off = false, raf = 0, seen = true, ready = false, last = 0;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen && ready && !raf) raf = requestAnimationFrame(frame); });
    let ut: WebGLUniformLocation | null = null;
    function frame(ms: number) {
      raf = 0;
      if (off || !seen || !gl || !cv) return;
      raf = requestAnimationFrame(frame);
      if (ms - last < 30) return; // 30 images par seconde suffisent et ménagent la batterie
      last = ms;
      const w = Math.min(1400, Math.round(cv.clientWidth * Math.min(2, window.devicePixelRatio || 1))), h = Math.round(w * 607 / 1080);
      if (w && cv.width !== w) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform1f(ut, ms / 1000);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    const lost = (e: Event) => { e.preventDefault(); off = true; setOn(false); };
    cv.addEventListener("webglcontextlost", lost);
    Promise.all(LAYERS.map(loadImg)).then((imgs) => {
      if (off) return;
      const pr = gl.createProgram()!;
      for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); }
      gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return; // l'image fixe reste
      gl.useProgram(pr);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const p = gl.getAttribLocation(pr, "p");
      gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
      imgs.forEach((im, i) => {
        gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      });
      gl.uniform1i(gl.getUniformLocation(pr, "sky"), 0); gl.uniform1i(gl.getUniformLocation(pr, "logos"), 1);
      ut = gl.getUniformLocation(pr, "t");
      ready = true; setOn(true); io.observe(cv);
      raf = requestAnimationFrame(frame);
    }).catch(() => { /* l'image fixe reste */ });
    return () => { off = true; cancelAnimationFrame(raf); io.disconnect(); cv.removeEventListener("webglcontextlost", lost); };
  }, []);
  return (
    <div className={`relative overflow-hidden bg-muted ${className}`} style={{ aspectRatio: "1080 / 607" }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={AURA_BANNER} alt="Aura City, OM × Sefaco" className="absolute inset-0 size-full" />
      <canvas ref={ref} aria-hidden className={`absolute inset-0 size-full transition-opacity duration-500 ${on ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}
