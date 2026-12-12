import type { Metadata } from "next";
import { Geist_Mono, Public_Sans } from "next/font/google";
import "./globals.css";

// Public Sans: the US government's open-source typeface (USWDS). Civic, plain-spoken, legible.
const publicSans = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

// Used for the search queries shown while the app works.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Who do I tell? Seattle",
  description:
    "Describe a problem in Seattle. See if others are reporting it, find who handles it, and get your report written.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${publicSans.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
