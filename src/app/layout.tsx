import type { Metadata } from "next";
import { Newsreader, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-serif",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "SPK Kapasitas Pintu Masuk Wisman 2027 | Kelompok 1 IK566",
  description:
    "Dashboard Business Intelligence untuk peramalan kunjungan wisatawan mancanegara (BPS 2008-2026) dan penentuan 2 pintu masuk prioritas 2027 menggunakan AHP, TOPSIS, dan PROMETHEE II.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={`${newsreader.variable} ${plusJakarta.variable}`}>
      <body>{children}</body>
    </html>
  );
}
