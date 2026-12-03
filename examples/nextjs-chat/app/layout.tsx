import "@wherefromtech/react/styles.css";
import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Ask the Tidewater docs · Wherefrom example",
  description: "Chat over documents, with every sentence labelled by where it comes from.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
