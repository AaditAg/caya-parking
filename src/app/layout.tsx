import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "@fontsource-variable/figtree";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Caya Parking", template: "%s | Caya Parking" },
  description: "Neighbours in Caya and Caya II sharing spare parking spaces.",
  robots: { index: false, follow: false, noarchive: true },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f5efe3" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
