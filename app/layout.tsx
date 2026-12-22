import type { Metadata, Viewport } from "next";
import "@fontsource-variable/geist";
import "./globals.css";
import "./extras.css";
import "./optics.css";
import "./mobile-glass.css";
import "./mobile-applications.css";
import "./application-optics.css";
import OpticalScene from "@/components/extra/optical-scene";
import Pwa from "@/components/extra/pwa";

export const metadata: Metadata = {
  title: { default: "WOG", template: "%s | WOG" },
  description: "Kişisel planın, hafızan ve ekiplerinin çalışma alanı.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.png", apple: "/icon.png" },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#e4ecf7" },
    { media: "(prefers-color-scheme: dark)", color: "#151d31" }],
};

export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="tr" suppressHydrationWarning><body><Pwa /><OpticalScene>{children}</OpticalScene></body></html>;
}
