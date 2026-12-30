import "@wherefromtech/react/styles.css";
import "./globals.css";
import type { ReactNode } from "react";

export const metadata = {
  title: "Ask the Tidewater docs · Wherefrom and the AI SDK",
  description: "Streaming chat, with every sentence labelled by where it comes from.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
