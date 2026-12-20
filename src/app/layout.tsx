import type { ReactNode } from "react";
import "@fontsource-variable/manrope";
export const metadata = {
  title: "ScalpIQ — аналіз ринку",
  description: "Локальне навчання та тестування прогнозів руху ціни.",
};
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="uk">
      <body>{children}</body>
    </html>
  );
}
