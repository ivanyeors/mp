import type { Metadata, Viewport } from "next";
import "./globals.css";
import { APPLE_SPLASH_IMAGES } from "@/lib/apple-splash";
import { getSiteOrigin } from "@/lib/site-url";
import { DEFAULT_OG_IMAGE } from "@/lib/seo/metadata";

export const metadata: Metadata = {
  metadataBase: new URL(getSiteOrigin()),
  title: {
    default: "Mpillow | Custom pillows in Singapore",
    template: "%s | Mpillow",
  },
  description:
    "Singapore's fully customisable cervical pillows and bolsters — fitted in-store for neck support and ergonomic sleep.",
  applicationName: "Mpillow",
  openGraph: {
    type: "website",
    siteName: "Mpillow",
    images: [{ url: DEFAULT_OG_IMAGE, width: 1200, height: 630, alt: "Mpillow" }],
  },
  twitter: {
    card: "summary_large_image",
    images: [DEFAULT_OG_IMAGE],
  },
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon-192.png" }],
    apple: [{ url: "/apple-touch-icon.png" }],
    shortcut: ["/icon-192.png"],
  },
  appleWebApp: {
    capable: true,
    title: "Mpillow",
    statusBarStyle: "black-translucent",
    startupImage: APPLE_SPLASH_IMAGES.map(({ url, media }) => ({ url, media })),
  },
  formatDetection: {
    telephone: false,
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION } }
    : {}),
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children;
}
