import type { Metadata } from "next";
import { Toaster } from "sonner";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "World Vision Grant Watch", template: "%s · World Vision Grant Watch" },
  description: "Watches donor websites and reports new funding opportunities.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Toaster
          position="bottom-right"
          toastOptions={{
            style: { borderRadius: 6, border: "1px solid var(--line)", fontSize: 13, color: "var(--ink)" },
          }}
        />
      </body>
    </html>
  );
}
