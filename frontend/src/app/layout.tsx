import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AppProviders } from "@/providers";

// Self-hosted (variable) fonts: no network access to Google Fonts needed at build time.
const merriweather = localFont({
  src: "../fonts/Merriweather-latin.woff2",
  weight: "300 900",
  variable: "--font-merriweather",
  display: "swap",
});

const inter = localFont({
  src: "../fonts/Inter-latin.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
});

const montserrat = localFont({
  src: "../fonts/Montserrat-latin.woff2",
  weight: "400 800",
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Omni Bound",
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
        className={`${merriweather.variable} ${inter.variable} ${montserrat.variable} font-sans`}
        suppressHydrationWarning
      >
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
