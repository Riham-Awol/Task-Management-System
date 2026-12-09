import "./globals.css";
import { Toaster } from "sonner";

export const metadata = {
  title: { default: "TaskFlow", template: "%s · TaskFlow" },
  description: "Project, task and financial management for software teams.",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#0f172a" };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        {children}
        <Toaster richColors position="top-right" closeButton />
      </body>
    </html>
  );
}
