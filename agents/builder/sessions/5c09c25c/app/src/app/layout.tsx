import type { Metadata } from "next";
import { Toaster } from "react-hot-toast";
import "./globals.css";

/* Root layout — wraps all pages with html/body, global styles, and toast notifications */

export const metadata: Metadata = {
  title: "TeamManager",
  description: "Manage your teams and members",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
        <Toaster
          position="top-right"
          toastOptions={{
            duration: 3000,
            style: {
              background: "#1e293b",
              color: "#f8fafc",
              fontSize: "14px",
            },
          }}
        />
      </body>
    </html>
  );
}
