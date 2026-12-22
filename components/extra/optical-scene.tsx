"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { MotionConfig } from "motion/react";
import { GlassEffects } from "@/components/glass/glass-effects";

export type OpticalTheme = "light" | "dark";

type OpticalSceneState = {
  opticalEnabled: boolean;
  theme: OpticalTheme;
};
const initialScene: OpticalSceneState = { opticalEnabled: true, theme: "light" };
const OpticalSceneContext = createContext<OpticalSceneState>({ ...initialScene, opticalEnabled: false });

export function useOpticalScene() {
  return useContext(OpticalSceneContext);
}

function readSceneState(): OpticalSceneState {
  const root = document.documentElement;
  const datasetTheme = root.dataset.theme;
  const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme: OpticalTheme =
    datasetTheme === "dark" || (datasetTheme !== "light" && systemDark) ? "dark" : "light";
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
    opticalEnabled: !reducedAttr && !reducedTransparency && !forcedColors,
  };
}

export default function OpticalScene({ children }: { children: ReactNode }) {
  const [scene, setScene] = useState(initialScene);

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
      window.matchMedia("(prefers-reduced-transparency: reduce)"),
      window.matchMedia("(forced-colors: active)"),
    ];
    for (const q of queries) q.addEventListener("change", sync);

    return () => {
      observer.disconnect();
      for (const q of queries) q.removeEventListener("change", sync);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <OpticalSceneContext.Provider value={scene}>
        <div className="wog-optical-scene">
          <GlassEffects />
          {children}
        </div>
      </OpticalSceneContext.Provider>
    </MotionConfig>
  );
}
