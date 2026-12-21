import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppProviders } from "@/providers";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

// The site font (automatGrotesk), self-hosted: the same variable font the landing pages use, so the whole
// website (landing, pricing, contact, sign-in and the app) reads as one. No network access needed at build time.
const automat = localFont({
  src: "../fonts/AutomatGrotesk-latin.woff2",
  weight: "100 900",
  variable: "--font-automat",
  display: "swap",
  adjustFontFallback: "Arial",
});

// The public marketing pages are static HTML in public/landing with their own metadata. This one applies to the app and
// auth routes (login, signup, dashboard...), which are not for search engines.
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  robots: { index: false, follow: false },
  openGraph: { siteName: SITE_NAME, type: "website", locale: "en_IN", images: ["/og-image.png"] },
  // Installed-app (PWA) details for the product. The manifest itself comes from app/manifest.ts.
  icons: { icon: "/brand/hi-hello-icon.png", apple: "/pwa/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#1b4d35" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${automat.variable} font-sans`}
        suppressHydrationWarning
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
