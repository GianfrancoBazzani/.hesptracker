import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono, Martian_Mono } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({ weight: ["400", "500"], subsets: ["latin", "latin-ext"], variable: "--font-plex-sans", display: "swap" });
const plexMono = IBM_Plex_Mono({ weight: ["400", "600"], subsets: ["latin", "latin-ext"], variable: "--font-plex-mono", display: "swap" });
const martian = Martian_Mono({ subsets: ["latin", "latin-ext"], axes: ["wdth"], variable: "--font-martian", display: "swap" });

export const metadata: Metadata = { title: ".hespTracker" };

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0B0C0E" },
    { media: "(prefers-color-scheme: light)", color: "#F4F5F6" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const themeScript = `
(function () {
  try {
    var saved = localStorage.getItem("theme");           // "light" | "dark" | "system" | null
    var dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    var theme = saved === "light" || saved === "dark" ? saved : (dark ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = "dark";
  }
})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plexSans.variable} ${plexMono.variable} ${martian.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
