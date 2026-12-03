import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SketchForge 3D — Sketch to Editable 3D Architecture",
  description: "Upload a hand sketch floor plan and turn it into a dimension-correct, editable 3D house.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
