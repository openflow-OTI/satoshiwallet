import { createFileRoute } from "@tanstack/react-router";

// Content is rendered by the Satoshi Wallet shell in __root.tsx (it switches on the pathname).
export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings · Satoshi Wallet" },
      { name: "description", content: "Tune display and network preferences for Satoshi Wallet on this device." },
      { property: "og:title", content: "Settings · Satoshi Wallet" },
      { property: "og:description", content: "Tune display and network preferences for Satoshi Wallet on this device." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Settings · Satoshi Wallet" },
      { name: "twitter:description", content: "Tune display and network preferences for Satoshi Wallet on this device." },
    ],
  }),
  component: () => null,
});
