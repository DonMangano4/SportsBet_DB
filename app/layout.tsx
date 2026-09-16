import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MatchLens — Analyse sportive",
  description: "Tableau de bord personnel d'analyse et de suivi des paris sportifs.",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="antialiased">{children}</body>
    </html>
  );
}
