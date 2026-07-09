import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "dino-arena.local";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "https";
  const origin = `${protocol}://${host}`;

  return {
    metadataBase: new URL(origin),
    title: "Dino Arena | Deterministic Runner Lab",
    description:
      "A fast, deterministic two-lane runner built for human play today and agent evaluation tomorrow.",
    openGraph: {
      title: "Dino Arena",
      description: "A deterministic runner lab with a human lane and an agent-ready lane.",
      images: [{ url: `${origin}/og.png`, width: 1792, height: 940, alt: "Dino Arena" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Dino Arena",
      description: "A deterministic runner lab with a human lane and an agent-ready lane.",
      images: [`${origin}/og.png`],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
