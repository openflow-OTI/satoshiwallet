import { createFileRoute } from "@tanstack/react-router";

// Content is rendered by the Satoshi Wallet shell in __root.tsx (it switches on the pathname).
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Satoshi Wallet" },
      { name: "description", content: "Satoshi Wallet — check Bitcoin balances, prices, and transaction history from your phone or computer." },
      { property: "og:title", content: "Satoshi Wallet" },
      { property: "og:description", content: "Satoshi Wallet — check Bitcoin balances, prices, and transaction history from your phone or computer." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Satoshi Wallet" },
      { name: "twitter:description", content: "Satoshi Wallet — check Bitcoin balances, prices, and transaction history from your phone or computer." },
    ],
  }),
  component: () => null,
});
