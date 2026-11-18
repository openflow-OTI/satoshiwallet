import { createFileRoute } from "@tanstack/react-router";

// Content is rendered by the Satoshi Wallet shell in __root.tsx (it switches on the pathname).
export const Route = createFileRoute("/history")({
  head: () => ({
    meta: [
      { title: "History · Satoshi Wallet" },
      { name: "description", content: "Browse your recent Bitcoin transactions and receipts." },
      { property: "og:title", content: "History · Satoshi Wallet" },
      { property: "og:description", content: "Browse your recent Bitcoin transactions and receipts." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "History · Satoshi Wallet" },
      { name: "twitter:description", content: "Browse your recent Bitcoin transactions and receipts." },
    ],
  }),
  component: () => null,
});
