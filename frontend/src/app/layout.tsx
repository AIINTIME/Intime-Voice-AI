import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppProviders } from "@/providers";

// The site font (automatGrotesk), self-hosted: the same variable font the landing pages use, so the whole
// website (landing, pricing, contact, sign-in and the app) reads as one. No network access needed at build time.
const automat = localFont({
  src: "../fonts/AutomatGrotesk-latin.woff2",
  weight: "100 900",
  variable: "--font-automat",
  display: "swap",
  adjustFontFallback: "Arial",
});

export const metadata: Metadata = {
  title: "Hi & Hello",
  description: "Voice AI telephony operations platform",
};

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
