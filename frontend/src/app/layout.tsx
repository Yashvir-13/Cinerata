import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";

import { Providers } from "@/components/providers";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-newsreader",
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["400", "500", "600"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Cinerata — How real crews solved the scene",
    template: "%s | Cinerata",
  },
  description:
    "Searchable production notes on directing, camera, lighting, editing, sound, and budget constraints—grounded in real filmmakers' words.",
};

// Synchronously restores explicit theme preference before first paint to prevent theme flashes.
const colorSchemeBootScript = `
(function() {
  try {
    var stored = localStorage.getItem("color-scheme");
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (stored === "light" || stored === "dark") {
      if (meta) meta.content = stored;
      document.documentElement.classList.remove("light", "dark");
      document.documentElement.classList.add(stored);
    } else if (meta) {
      meta.content = "light dark";
    }
  } catch (_) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${newsreader.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <script dangerouslySetInnerHTML={{ __html: colorSchemeBootScript }} />
      </head>
      <body className="flex min-h-[100dvb] flex-col bg-bg font-sans text-ink antialiased">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        <div className="film-grain-overlay" aria-hidden="true" />
        <div className="relative z-10 flex min-h-[100dvb] flex-col">
          <Providers>
            <SiteHeader />
            <main id="main-content" className="flex-1">
              {children}
            </main>
            <SiteFooter />
          </Providers>
        </div>
      </body>
    </html>
  );
}
