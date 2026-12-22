"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useOpticalBackdrop } from "@/components/extra/optical-scene";
import { cn } from "@/components/glass/glass-cn";

export type LiquidOrbSize = "xs" | "sm" | "md" | "lg";

export interface LiquidGlassOrbProps {
  children?: ReactNode;
  size?: LiquidOrbSize;
  active?: boolean;
  audioLevel?: number;
  interactive?: boolean;
  className?: string;
}

const VERTEX_SHADER = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Sculptural spherical liquid-glass orb with broad fluid folds, Fresnel meniscus, and RGB edge dispersion.
const FRAGMENT_SHADER = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform float uDark;
uniform float uActive;
uniform float uAudio;
uniform vec2 uPointer;

vec2 rot(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c) * p;
}

float silkFold(vec2 p, float t) {
  vec2 q = p;
  q += 0.28 * vec2(sin(q.y * 1.65 + t * 0.62), cos(q.x * 1.55 - t * 0.54));
  q = rot(q, 0.32 * sin(t * 0.26) + 0.52);
  q += 0.16 * vec2(sin(q.y * 2.4 - t * 0.78), cos(q.x * 2.2 + t * 0.68));
  float a = sin(q.x * 1.9 + q.y * 1.35 + t * 0.45);
  float b = cos(q.x * 2.35 - q.y * 1.95 - t * 0.58);
  return 0.5 + 0.5 * (a * 0.65 + b * 0.35);
}

vec3 causticColor(vec2 uv, float t, float dark, float active, float audio) {
  float w1 = silkFold(uv * 0.92, t);
  float w2 = silkFold(rot(uv * 1.18, 0.85) + vec2(w1 * 0.38, -w1 * 0.32), t * 1.08);
  float ribbon = smoothstep(0.68, 0.97, abs(sin((w1 * 1.85 + w2 * 1.55) * 3.14159)));
  float sheen = pow(clamp(w1 * w2 * 1.18, 0.0, 1.0), 4.0);

  if (dark > 0.5) {
    vec3 abyss = vec3(0.018, 0.032, 0.085);
    vec3 cobalt = vec3(0.09, 0.28, 0.82);
    vec3 cyan = vec3(0.24, 0.82, 1.0);
    vec3 orchid = vec3(0.68, 0.30, 0.94);
    vec3 col = mix(abyss, cobalt, smoothstep(0.30, 0.92, w1) * 0.85);
    col = mix(col, orchid, smoothstep(0.56, 0.98, w2) * 0.52);
    col += cyan * ribbon * (0.42 + 0.22 * active + 0.26 * audio);
    col += vec3(0.92, 0.96, 1.0) * sheen * (0.68 + 0.32 * active);
    return col;
  } else {
    vec3 deepAzure = vec3(0.09, 0.25, 0.58);
    vec3 royal = vec3(0.16, 0.44, 0.90);
    vec3 sky = vec3(0.42, 0.84, 1.0);
    vec3 lavender = vec3(0.56, 0.44, 0.96);
    vec3 col = mix(deepAzure, royal, smoothstep(0.24, 0.88, w1) * 0.86);
    col = mix(col, lavender, smoothstep(0.56, 0.97, w2) * 0.38);
    col += sky * ribbon * (0.44 + 0.20 * active + 0.24 * audio);
    col += vec3(0.96, 0.99, 1.0) * sheen * (0.62 + 0.28 * active);
    return col;
  }
}

void main() {
  vec2 uv = (gl_FragCoord.xy / uRes) * 2.0 - 1.0;
  float r = length(uv);
  float aa = 2.0 / max(24.0, min(uRes.x, uRes.y));
  float mask = smoothstep(1.0, 1.0 - aa * 1.6, r);
  if (mask <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float z = sqrt(max(0.0001, 1.0 - r * r));
  vec3 normal = normalize(vec3(uv, z));
  vec3 view = vec3(0.0, 0.0, 1.0);

  // Convex glass refraction with RGB chromatic dispersion concentrated on the curved meniscus
  float rimFactor = 1.0 - z;
  vec2 refractDir = uv * (0.58 + 0.72 * rimFactor * rimFactor) - uPointer * 0.14;
  float disp = 0.048 * (0.25 + rimFactor * 1.75) * (1.0 + uAudio * 0.4);
  float t = uTime * (0.62 + uActive * 0.65 + uAudio * 0.85);

  float red = causticColor(refractDir - uv * disp, t, uDark, uActive, uAudio).r;
  float green = causticColor(refractDir, t, uDark, uActive, uAudio).g;
  float blue = causticColor(refractDir + uv * disp, t, uDark, uActive, uAudio).b;
  vec3 body = vec3(red, green, blue);

  // Smooth obsidian/sapphire core veil for crisp WCAG AAA icon legibility
  float core = exp(-r * r * 2.6);
  vec3 coreTint = uDark > 0.5 ? vec3(0.025, 0.05, 0.13) : vec3(0.08, 0.22, 0.52);
  body = mix(body, coreTint, core * (uDark > 0.5 ? 0.56 : 0.44));

  // Fresnel glass meniscus and crisp dual specular catchlights
  float fresnel = pow(1.0 - max(0.0, dot(normal, view)), 3.0);
  vec3 light1 = normalize(vec3(-0.48 + uPointer.x * 0.26, 0.58 - uPointer.y * 0.26, 0.70));
  vec3 light2 = normalize(vec3(0.52, -0.50, 0.66));
  float spec1 = pow(max(0.0, dot(reflect(-light1, normal), view)), 44.0);
  float spec2 = pow(max(0.0, dot(reflect(-light2, normal), view)), 20.0);
  float meniscus = smoothstep(0.74, 0.985, r);

  vec3 rimTint = uDark > 0.5
    ? mix(vec3(0.42, 0.86, 1.0), vec3(0.82, 0.56, 1.0), 0.5 + 0.5 * uv.x)
    : mix(vec3(0.96, 0.99, 1.0), vec3(0.52, 0.80, 1.0), 0.45 + 0.45 * uv.x);

  body = mix(body, rimTint, fresnel * (uDark > 0.5 ? 0.78 : 0.68));
  body += vec3(0.98, 0.995, 1.0) * spec1 * 0.95;
  body += rimTint * spec2 * 0.38;
  body += rimTint * meniscus * (0.28 + 0.24 * max(0.0, normal.y));

  vec3 finalColor = clamp(body, 0.0, 1.0);
  gl_FragColor = vec4(finalColor * mask, mask);
}
`;

export function LiquidGlassOrb({
  children,
  size = "md",
  active = false,
  audioLevel = 0,
  interactive = true,
  className,
}: LiquidGlassOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const targetPointerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const audioRef = useRef(audioLevel);
  const activeRef = useRef(active);
  const { opticalEnabled, theme } = useOpticalBackdrop();
  const [glFailed, setGlFailed] = useState(false);

  useEffect(() => {
    audioRef.current = audioLevel;
  }, [audioLevel]);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    if (!opticalEnabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: "low-power",
    });
    if (!gl) {
      setGlFailed(true);
      return;
    }

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      setGlFailed(true);
      return;
    }
    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setGlFailed(true);
      return;
    }

    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "uRes");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uDark = gl.getUniformLocation(program, "uDark");
    const uActive = gl.getUniformLocation(program, "uActive");
    const uAudio = gl.getUniformLocation(program, "uAudio");
    const uPointer = gl.getUniformLocation(program, "uPointer");

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionQuery.matches;
    let raf = 0;
    let start = performance.now();
    let visible = true;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(24, Math.round(rect.width * dpr));
      const h = Math.max(24, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    const draw = (now: number) => {
      raf = 0;
      if (gl.isContextLost()) return;
      resize();
      const px = pointerRef.current;
      const tp = targetPointerRef.current;
      px.x += (tp.x - px.x) * 0.14;
      px.y += (tp.y - px.y) * 0.14;

      const elapsed = reducedMotion ? 1.85 : (now - start) / 1000;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform1f(uDark, theme === "dark" ? 1 : 0);
      gl.uniform1f(uActive, activeRef.current ? 1 : 0);
      gl.uniform1f(uAudio, Math.min(1, Math.max(0, audioRef.current)));
      gl.uniform2f(uPointer, px.x, px.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (!reducedMotion && visible) {
        raf = requestAnimationFrame(draw);
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };

    const onMotionChange = () => {
      reducedMotion = motionQuery.matches;
      start = performance.now();
      schedule();
    };
    motionQuery.addEventListener("change", onMotionChange);

    const onVisibility = () => {
      visible = document.visibilityState !== "hidden";
      if (visible) schedule();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const observer = new ResizeObserver(schedule);
    observer.observe(canvas);
    schedule();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      motionQuery.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", onVisibility);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [opticalEnabled, theme]);

  return (
    <span
      className={cn("wog-liquid-orb", className)}
      data-orb-size={size}
      data-orb-active={active ? "true" : undefined}
      data-orb-theme={theme}
      data-orb-solid={!opticalEnabled || glFailed ? "true" : undefined}
      onPointerMove={
        interactive
          ? (event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              if (!rect.width || !rect.height) return;
              targetPointerRef.current = {
                x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
                y: ((event.clientY - rect.top) / rect.height) * 2 - 1,
              };
            }
          : undefined
      }
      onPointerLeave={
        interactive
          ? () => {
              targetPointerRef.current = { x: 0, y: 0 };
            }
          : undefined
      }
    >
      {opticalEnabled && !glFailed && (
        <canvas ref={canvasRef} className="wog-liquid-orb-canvas" aria-hidden="true" />
      )}
      <span className="wog-liquid-orb-ring" aria-hidden="true" />
      {children && <span className="wog-liquid-orb-icon">{children}</span>}
    </span>
  );
}
