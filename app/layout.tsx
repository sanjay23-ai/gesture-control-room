import type { Metadata } from "next";
import { Geist, Unbounded } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const unbounded = Unbounded({
  variable: "--font-title",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Control room",
  description: "Run AI agents with your hands and voice",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${unbounded.variable}`}>
      {/* Browser extensions add their own attributes here before React starts. */}
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
