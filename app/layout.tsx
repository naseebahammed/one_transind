import type { Metadata } from "next";
import { IBM_Plex_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { LANGUAGE_COOKIE } from "@/lib/i18n";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ask-ai",
  display: "swap",
});
const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-mono",
  display: "swap",
});

export const metadata: Metadata = { title: "One Transind" };

// Layouts stay synchronous (see guard-coverage.test.ts), so language direction and collapsed-rail state apply before first paint.
const INIT_PREFS = `if(/(^|; )${LANGUAGE_COOKIE}=ar/.test(document.cookie)){document.documentElement.lang="ar";document.documentElement.dir="rtl"}try{if(localStorage.getItem("rail-mini")==="1")document.documentElement.dataset.rail="mini"}catch{}`;

const REGISTER_WORKER = `if("serviceWorker"in navigator)addEventListener("load",()=>navigator.serviceWorker.register("/sw.js"))`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${ibmPlexMono.variable}`} suppressHydrationWarning>
      <head>
        {/* use-credentials sends the Cloudflare Access cookie; Next's own manifest link omits it */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
        <script dangerouslySetInnerHTML={{ __html: INIT_PREFS }} />
        <script dangerouslySetInnerHTML={{ __html: REGISTER_WORKER }} />
      </head>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
