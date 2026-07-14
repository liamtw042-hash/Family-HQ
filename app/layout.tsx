import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ConfigBanner } from "@/components/ConfigBanner";

export const metadata: Metadata = {
  title: "Family HQ",
  description: "The one place that runs the house.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Family HQ",
  },
};

export const viewport: Viewport = {
  themeColor: "#0D9488",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-AU">
      <body>
        <ConfigBanner />
        {children}
      </body>
    </html>
  );
}
