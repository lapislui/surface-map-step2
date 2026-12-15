import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { Logo, Providers } from "@/components/ui";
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

export const metadata: Metadata = {
  title: { default: "Surface Map", template: "%s · Surface Map" },
  description: "Interactive attack-surface maps built from recon tool output.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}
      // Browser extensions (e.g. crxlauncher) add attributes to <html> before React hydrates.
      suppressHydrationWarning
    >
      <body className="chart-grid flex min-h-full flex-col">
        <Providers>
          <header className="sticky top-0 z-40 border-b border-line/80 bg-ink/80 backdrop-blur-md">
            <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:px-6">
              <Link href="/" className="flex items-center gap-2.5">
                <Logo />
                <span className="font-display text-xl italic">Surface Map</span>
              </Link>
              <nav className="ml-auto flex items-center gap-1">
                <Link
                  href="/"
                  className="rounded-full px-3 py-1.5 text-sm text-muted transition-colors hover:bg-panel hover:text-paper"
                >
                  Targets
                </Link>
                <Link
                  href="/targets/new"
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
