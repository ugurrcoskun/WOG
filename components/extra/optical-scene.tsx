"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { MotionConfig } from "motion/react";
import { GlassEffects } from "@/components/glass/glass-effects";

export type OpticalTheme = "light" | "dark";

export type OpticalBackdropValue = {
  backdropImageRef: RefObject<HTMLImageElement | null>;
  opticalEnabled: boolean;
  theme: OpticalTheme;
  wallpaperSrc: string;
};

const OpticalBackdropContext = createContext<OpticalBackdropValue | null>(null);

export function useOpticalBackdrop(): OpticalBackdropValue {
  const ctx = useContext(OpticalBackdropContext);
  if (ctx) return ctx;
  return {
    backdropImageRef: { current: null },
    opticalEnabled: false,
    theme: "light",
    wallpaperSrc: "/materials/wog-application-glass.webp",
  };
}

function readSceneState() {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return {
      theme: "light" as OpticalTheme,
      isDesktop: true,
      opticalEnabled: true,
    };
  }
  const root = document.documentElement;
  const datasetTheme = root.dataset.theme;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme: OpticalTheme =
    datasetTheme === "dark" || (datasetTheme !== "light" && systemDark) ? "dark" : "light";
  const isDesktop = window.matchMedia("(min-width: 768px)").matches;
  const reducedAttr =
    root.dataset.glass === "reduced" ||
    root.dataset.solid === "true" ||
    root.hasAttribute("data-glass-reduce-transparency");
  const fullPreview = root.hasAttribute("data-wog-full-preview");
  const reducedTransparency =
    window.matchMedia("(prefers-reduced-transparency: reduce)").matches && !fullPreview;
  const forcedColors = window.matchMedia("(forced-colors: active)").matches;

  return {
    theme,
    isDesktop,
    opticalEnabled: !reducedAttr && !reducedTransparency && !forcedColors,
  };
}

export default function OpticalScene({ children }: { children: ReactNode }) {
  const backdropImageRef = useRef<HTMLImageElement | null>(null);
  const [scene, setScene] = useState<{
    theme: OpticalTheme;
    isDesktop: boolean;
    opticalEnabled: boolean;
  }>({
    theme: "light",
    isDesktop: true,
    opticalEnabled: true,
  });

  useEffect(() => {
    const sync = () => setScene(readSceneState());
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: [
        "data-theme",
        "data-glass",
        "data-solid",
        "data-glass-reduce-transparency",
        "data-wog-full-preview",
      ],
    });

    const queries = [
      window.matchMedia("(prefers-color-scheme: dark)"),
      window.matchMedia("(min-width: 768px)"),
      window.matchMedia("(prefers-reduced-transparency: reduce)"),
      window.matchMedia("(forced-colors: active)"),
    ];
    for (const q of queries) q.addEventListener("change", sync);

    return () => {
      observer.disconnect();
      for (const q of queries) q.removeEventListener("change", sync);
    };
  }, []);

  const wallpaperSrc =
    scene.theme === "dark"
      ? scene.isDesktop
        ? "/materials/wog-obsidian-glass.webp"
        : "/materials/wog-obsidian-mobile.webp"
      : scene.isDesktop
        ? "/materials/wog-application-glass.webp"
        : "/materials/wog-optical-glass.webp";

  const value = useMemo<OpticalBackdropValue>(
    () => ({
      backdropImageRef,
      opticalEnabled: scene.opticalEnabled,
      theme: scene.theme,
      wallpaperSrc,
    }),
    [scene.opticalEnabled, scene.theme, wallpaperSrc]
  );

  return (
    <MotionConfig reducedMotion="user">
      <OpticalBackdropContext.Provider value={value}>
        <div className="wog-optical-scene" data-optical-theme={scene.theme}>
          <div className="wog-optical-wallpaper" aria-hidden="true">
            {scene.opticalEnabled && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                ref={backdropImageRef}
                src={wallpaperSrc}
                alt=""
                className="wog-optical-wallpaper-img"
                decoding="async"
                fetchPriority="high"
              />
            )}
          </div>
          <GlassEffects />
          {children}
        </div>
      </OpticalBackdropContext.Provider>
    </MotionConfig>
  );
}
