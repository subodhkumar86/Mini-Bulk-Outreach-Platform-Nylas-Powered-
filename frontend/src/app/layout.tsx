import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'MiniOutreach — Nylas Bulk Outreach Platform',
  description: 'Nylas-powered email sequence platform with automated reply detection & classification',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
