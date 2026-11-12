import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "VastraFlow ERP — Shirt Manufacturing & Wholesale Distribution",
    template: "%s | VastraFlow ERP",
  },
  description:
    "Production-grade ERP for shirt manufacturing, job-work tracking, size-set wholesale billing, and ledger accounting.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "VastraFlow ERP",
  },
  icons: {
    icon: [
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#FFFFFF",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-dvh bg-[#F7FAFC] text-[#243447] selection:bg-[#EAF5FC] selection:text-[#1B679D]">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
