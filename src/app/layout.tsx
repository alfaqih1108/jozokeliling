import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "JOZO COFFEE ROASTER — Sistem JOLING",
  description:
    "Sistem Operasional Kopi Keliling, POS QRIS Unik Driver, Manajemen HRD, Live GPS Gerobak, dan Dashboard Sales Performance.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="id" className="h-full antialiased bg-white">
      <body className="min-h-full flex flex-col bg-white text-[#0F293A]">
        {children}
      </body>
    </html>
  );
}
