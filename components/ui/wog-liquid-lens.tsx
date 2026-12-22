"use client";

import type { CSSProperties, ReactNode } from "react";
import { useReducedMotion } from "motion/react";
import { LiquidGlass } from "@/components/ui/liquid-glass";
import { useOpticalScene } from "@/components/extra/optical-scene";
import { cn } from "@/components/glass/glass-cn";

export type WogLiquidTone = "clear" | "regular" | "elevated" | "dock" | "capsule";

export interface WogLiquidLensProps {
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  style?: CSSProperties;
  borderRadius?: string;
  refraction?: number;
  bevel?: number;
  frost?: number;
  edgeHighlight?: number;
  animateRim?: boolean;
  tone?: WogLiquidTone;
  interactive?: boolean;
  shadowIntensity?: "none" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
  glowIntensity?: "none" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl";
}

export function WogLiquidLens({
  children,
  className,
  contentClassName,
  style,
  borderRadius = "26px",
  refraction = 1.35,
  bevel = 0.22,
  frost = 3,
  edgeHighlight = 0.96,
  animateRim,
  tone = "regular",
  interactive = false,
  shadowIntensity = "md",
  glowIntensity = "sm",
}: WogLiquidLensProps) {
  const { opticalEnabled, theme } = useOpticalScene();
  const reducedMotion = useReducedMotion();

  if (!opticalEnabled) {
    return (
      <div
        className={cn("wog-uilens wog-uilens-solid", className)}
        data-uilens-tone={tone}
        data-uilens-mode="solid"
        style={{ borderRadius, ...style }}
      >
        <div className={cn("wog-uilens-content", contentClassName)}>{children}</div>
      </div>
    );
  }

  return (
    <LiquidGlass
      borderRadius={borderRadius}
      refraction={refraction}
      bevel={bevel}
      frost={frost}
      edgeHighlight={edgeHighlight}
      shadowIntensity={shadowIntensity}
      glowIntensity={glowIntensity}
      whileTap={interactive && !reducedMotion ? { scale: 0.985 } : undefined}
      transition={{ type: "spring", stiffness: 420, damping: 32 }}
      className={cn("wog-uilens", interactive && "wog-uilens-interactive", className)}
      data-uilens-tone={tone}
      data-uilens-theme={theme}
      data-uilens-mode="optical"
      data-uilens-animate-rim={animateRim || undefined}
      style={style}
    >
      <span className="wog-uilens-veil" aria-hidden="true" />
      <span className="wog-uilens-prism" aria-hidden="true" />
      <div className={cn("wog-uilens-content", contentClassName)}>{children}</div>
    </LiquidGlass>
  );
}
