import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Archivo, Geist, Geist_Mono, Instrument_Serif, Recursive, Source_Code_Pro } from "next/font/google";
import { Logo, Providers } from "@/components/ui";
import { ApiKeysNav } from "@/components/api-keys-nav";
import "@xyflow/react/dist/style.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const display = Instrument_Serif({
  variable: "--font-display",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const recursive = Recursive({
  variable: "--font-recursive",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const sourceCodePro = Source_Code_Pro({
  variable: "--font-source-code-pro",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: { default: "Surface Map", template: "%s · Surface Map" },
  description: "Interactive attack-surface maps built from recon tool output.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} ${archivo.variable} ${recursive.variable} ${sourceCodePro.variable} h-full antialiased`}
      // Browser extensions (e.g. crxlauncher) add attributes to <html> before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:wght,FILL@100..700,0..1&display=block"
          rel="stylesheet"
        />
      </head>
      <body className="chart-grid flex min-h-full flex-col">
        <Providers>
          <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/80 backdrop-blur-md">
            <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
              <Link href="/" className="flex items-center gap-2.5">
                <Logo />
                <span className="font-display text-xl italic">Surface Map</span>
              </Link>
              <nav className="ml-auto flex items-center gap-2">
                <Link
                  href="/targets"
                  className="rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:bg-panel hover:text-paper"
                >
                  Targets
                </Link>
                <Suspense fallback={null}>
                  <ApiKeysNav />
                </Suspense>
                <Link
                  href="/"
                  className="rounded-full bg-signal px-3.5 py-1.5 text-sm font-medium text-ink transition-transform hover:-translate-y-0.5"
                >
                  + Add target
                </Link>
              </nav>
            </div>
          </header>
          <div className="flex flex-1 flex-col">{children}</div>
        </Providers>
      </body>
    </html>
  );
}
