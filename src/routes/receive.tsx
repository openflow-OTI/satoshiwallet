import { createFileRoute } from "@tanstack/react-router";

// Content is rendered by the Satoshi Wallet shell in __root.tsx (it switches on the pathname).
export const Route = createFileRoute("/receive")({
  head: () => ({
    meta: [
      { title: "Receive · Satoshi Wallet" },
      { name: "description", content: "Share your Bitcoin address or QR code to receive funds." },
      { property: "og:title", content: "Receive · Satoshi Wallet" },
      { property: "og:description", content: "Share your Bitcoin address or QR code to receive funds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Receive · Satoshi Wallet" },
      { name: "twitter:description", content: "Share your Bitcoin address or QR code to receive funds." },
    ],
  }),
  component: () => null,
});
