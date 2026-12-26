import type { Metadata, Viewport } from "next";
import { Space_Grotesk } from "next/font/google";
import "./globals.css";
import PwaBoot from "@/components/PwaBoot";
import Shell from "@/components/Shell";
import { AppProvider } from "@/lib/store/AppProvider";

const display = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Spendable",
  description: "One number for what you can safely spend each day until payday.",
  applicationName: "Spendable",
  icons: {
    icon: [{ url: "/icons/icon.svg", type: "image/svg+xml" }, { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: { capable: true, title: "Spendable", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0e1128",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // lets the app use the whole screen on a phone; globals.css keeps content clear of the notch and the home bar
};

// Runs before the first paint so the page never flashes the wrong theme: the saved choice, else the system setting.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("spendable_theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="dark"}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <PwaBoot />
        <AppProvider>
          <Shell>{children}</Shell>
        </AppProvider>
      </body>
    </html>
  );
}
