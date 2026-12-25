"use client";

/**
 * Omero vivant, sur fond transparent. La vidéo contient deux étages : l'image en haut, sa transparence en bas ;
 * la carte graphique les recolle à chaque image. Une seule vidéo légère (H.264) marche donc partout, iPhone compris.
 * Si la vidéo ne peut pas jouer (économie de batterie, vieux téléphone, animations réduites), l'image fixe reste.
 */
import { useEffect, useRef, useState } from "react";
import { calmMotion } from "@/lib/ui/spring";

const VERT = "attribute vec2 p;varying vec2 u;void main(){u=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FRAG = "precision mediump float;varying vec2 u;uniform sampler2D t;void main(){vec3 c=texture2D(t,vec2(u.x,u.y*.5)).rgb;float a=texture2D(t,vec2(u.x,.5+u.y*.5)).r;a=smoothstep(.04,.97,a);gl_FragColor=vec4(min(c,vec3(a)),a);}";

export function OmeroLive({ name = "hello", className = "" }: { name?: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || calmMotion()) return;
    const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return;
    const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.bindAttribLocation(prog, 0, "p"); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);

    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.playsInline = true; v.preload = "auto"; v.setAttribute("playsinline", ""); v.setAttribute("muted", "");
    v.src = `/omero/${name}.mp4`;
    let raf = 0, last = -1, shown = false, off = false;
    const draw = () => {
      if (off) return;
      raf = requestAnimationFrame(draw);
      if (v.readyState < 2 || v.currentTime === last) return;
      last = v.currentTime;
      if (cv.width !== v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight / 2; gl.viewport(0, 0, cv.width, cv.height); }
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!shown && v.currentTime > 0) { shown = true; setOn(true); }
    };
    v.play().then(() => { if (!off) draw(); }).catch(() => { /* lecture refusée : l'image fixe reste */ });
    return () => { off = true; cancelAnimationFrame(raf); v.pause(); v.removeAttribute("src"); v.load(); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
  }, [name]);
  return (
    <div aria-hidden className={`pointer-events-none aspect-[570/720] select-none ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/omero/${name}.webp`} alt="" className={`absolute inset-0 size-full max-w-none ${on ? "invisible" : ""}`} />
      <canvas ref={canvas} className={`absolute inset-0 size-full ${on ? "" : "invisible"}`} />
    </div>
  );
}
