import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Intro } from "@/components/intro";

// Apple devices show their own system font; Inter is the close match loaded everywhere else
const font = Inter({ subsets: ["latin"], variable: "--font-app" });

const description = "Estimates, bills and accounts for CurtainDesk";

export const metadata: Metadata = {
  // Link previews (WhatsApp and others) need the image as a full web address
  metadataBase: new URL("https://curtaindesk.billbook.workers.dev"),
  title: "CurtainDesk",
  description,
  robots: { index: false, follow: false },
  openGraph: {
    title: "CurtainDesk",
    description,
    siteName: "CurtainDesk",
    type: "website",
    images: [{ url: "/og.png", width: 1200, height: 630, alt: "CurtainDesk" }],
  },
  twitter: { card: "summary_large_image", title: "CurtainDesk", description, images: ["/og.png"] },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f2f2f7" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={font.variable} suppressHydrationWarning>
      <body className="min-h-screen font-sans antialiased">
        <Intro />
        {children}
      </body>
    </html>
  );
}
