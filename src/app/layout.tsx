import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "GmailIQ — Email Intelligence & Triage",
  description: "Executive briefing, priority triage, lead temperature, and AI draft studio for Gmail operations.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
