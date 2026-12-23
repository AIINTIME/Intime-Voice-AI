import type { OrbTone } from "@mock/virtual-agents/virtual-agents";

/**
 * The same moving orb as the website's AI agents section (public/landing/assets/hi-hello-agents-platform.js): each tone is a colour
 * texture, warped by moving noise in one small shared WebGL renderer and copied into a canvas inside each orb. Without WebGL, or with
 * reduced motion, the still texture stays as it is.
 */
export const ORB_TONES: readonly OrbTone[] = ["sunrise", "forest", "aurora", "ember", "garnet", "meadow", "lagoon"];
export const orbTextureUrl = (tone: OrbTone) => (tone === "lagoon" ? "/virtual-agents/orb-lagoon.webp" : `/landing/assets/agents/orb-${tone}.webp`);

const ORB_PX = 160;
const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
const FRAG = [
  "#ifdef GL_FRAGMENT_PRECISION_HIGH", "precision highp float;", "#else", "precision mediump float;", "#endif",
  "uniform sampler2D tex;uniform vec2 r;uniform float t;",
  "float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
  "float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}",
  "float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<3;i++){v+=a*n(p);p=p*1.9+vec2(5.2,1.3);a*=.5;}return v;}",
  "void main(){",
  " vec2 uv=gl_FragCoord.xy/r;vec2 p=(uv-.5)*1.7;float s=t*.14;",
  " vec2 q=vec2(fbm(p+vec2(0.,s)),fbm(p+vec2(5.2,1.3)-s));",
  " vec2 w=vec2(fbm(p+2.*q+vec2(1.7,9.2)+s*1.3),fbm(p+2.*q+vec2(8.3,2.8)-s));",
  " float a=.3*sin(t*.17);vec2 c=uv-.5;c=mat2(cos(a),-sin(a),sin(a),cos(a))*c;",
  " vec2 suv=c*.9+.5+(w-.5)*.42+(q-.5)*.18;",
  " gl_FragColor=vec4(texture2D(tex,clamp(suv,0.,1.)).rgb,1.);}",
].join("\n");

interface Fx {
  cv: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  uT: WebGLUniformLocation | null;
  tex: Partial<Record<OrbTone, WebGLTexture>>;
}
interface Registration {
  ctx: CanvasRenderingContext2D;
  tone: OrbTone;
  visible: boolean;
}

const registrations = new Set<Registration>();
let fx: Fx | false | null = null; // null: not tried yet; false: tried and unavailable
let raf = 0;
let last = 0;

function startRenderer() {
  if (fx !== null) return;
  fx = false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cv = document.createElement("canvas");
  cv.width = cv.height = ORB_PX;
  const gl = cv.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
  if (!gl) return;
  const shader = (type: number, src: string) => {
    const o = gl.createShader(type);
    if (!o) return null;
    gl.shaderSource(o, src);
    gl.compileShader(o);
    return gl.getShaderParameter(o, gl.COMPILE_STATUS) ? o : null;
  };
  const vs = shader(gl.VERTEX_SHADER, VERT);
  const fs = shader(gl.FRAGMENT_SHADER, FRAG);
  const pr = gl.createProgram();
  if (!vs || !fs || !pr) return;
  gl.attachShader(pr, vs);
  gl.attachShader(pr, fs);
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, ORB_PX, ORB_PX);
  gl.uniform2f(gl.getUniformLocation(pr, "r"), ORB_PX, ORB_PX);
  gl.uniform1i(gl.getUniformLocation(pr, "tex"), 0);
  const state: Fx = { cv, gl, uT: gl.getUniformLocation(pr, "t"), tex: {} };
  ORB_TONES.forEach((tone) => {
    const img = new Image();
    img.onload = () => {
      const tx = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      if (tx) state.tex[tone] = tx;
    };
    img.src = orbTextureUrl(tone);
  });
  cv.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    cancelAnimationFrame(raf); // the last picture stays
  });
  fx = state;
}

function frame(now: number) {
  raf = requestAnimationFrame(frame);
  if (!fx || now - last < 32 || document.hidden) return; // about 30 frames a second is plenty for a slow drift
  last = now;
  const { gl, uT, cv, tex } = fx;
  registrations.forEach((reg) => {
    const tx = tex[reg.tone];
    if (!reg.visible || !tx) return;
    gl.bindTexture(gl.TEXTURE_2D, tx);
    gl.uniform1f(uT, now / 1000 + ORB_TONES.indexOf(reg.tone) * 7.3); // the same tone moves together everywhere
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    reg.ctx.drawImage(cv, 0, 0);
  });
}

/** Starts drawing the moving picture of `tone` into `canvas`. Returns a function that stops it. */
export function registerOrb(canvas: HTMLCanvasElement, tone: OrbTone): () => void {
  startRenderer();
  const ctx = canvas.getContext("2d");
  if (!fx || !ctx) return () => undefined;
  canvas.width = canvas.height = ORB_PX;
  const reg: Registration = { ctx, tone, visible: true };
  registrations.add(reg);
  const io = typeof IntersectionObserver !== "undefined" ? new IntersectionObserver((es) => { reg.visible = es[0].isIntersecting; }) : null;
  io?.observe(canvas);
  if (registrations.size === 1) raf = requestAnimationFrame(frame);
  return () => {
    io?.disconnect();
    registrations.delete(reg);
    if (registrations.size === 0) cancelAnimationFrame(raf);
  };
}
