import type { Metadata } from "next";
import { IBM_Plex_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  variable: "--font-plex-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "FrostRoute — Safe Winter Walk & Accessibility Navigator",
  description:
    "Dynamic winter pedestrian routing around black ice, unshoveled sidewalks, slush, and unlit streets with recency-weighted hazard decay.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${plexSans.variable} ${plexMono.variable} h-full`}>
      <body className="min-h-full bg-[#F2F0EA] text-[#141C24] antialiased selection:bg-[#0F5E6B]/15 selection:text-[#0F5E6B]">
        {children}
      </body>
    </html>
  );
}
