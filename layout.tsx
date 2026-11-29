import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
export const metadata: Metadata = {
  title: "TransPort (TP) — агрегатор заказных перевозок",
  description:
    "База проверенных заказных перевозчиков по России. Прямые контакты автобусных компаний, 0% комиссии для пассажиров и размещение автопарков по подписке.",
  applicationName: "TransPort",
  icons: {
    icon: { url: "/favicon.svg?v=tp2", type: "image/svg+xml" },
    apple: "/brand/touch-icon.png",
  },
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
