import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Direct · Your property, your decisions",
  description:
    "A Scottish property marketplace and seller workspace. Local product pilot.",
  robots: { index: false, follow: false },
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
