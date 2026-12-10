"use client";
// Replaces the root layout when it fails, so it brings its own document and styles.
import "./globals.css";
import { ErrorScreen } from "@/components/app/error-screen";

export default function GlobalError({ error, retry }) {
  return (
    <html lang="en">
      <body className="min-h-screen">
        <title>Something went wrong · TaskFlow</title>
        <ErrorScreen error={error} retry={retry} />
      </body>
    </html>
  );
}
