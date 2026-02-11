import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Zinc ISF Control — Digital Twin Dashboard",
  description: "Imperial Smelting Furnace Operations Dashboard with live KPIs, recommendations, and simulation.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
