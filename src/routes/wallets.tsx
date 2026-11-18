import { createFileRoute } from "@tanstack/react-router";

// Content is rendered by the Satoshi Wallet shell in __root.tsx (it switches on the pathname).
export const Route = createFileRoute("/wallets")({
  head: () => ({
    meta: [
      { title: "Wallets · Satoshi Wallet" },
      { name: "description", content: "Manage your Bitcoin wallets and connect UniSat." },
      { property: "og:title", content: "Wallets · Satoshi Wallet" },
      { property: "og:description", content: "Manage your Bitcoin wallets and connect UniSat." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Wallets · Satoshi Wallet" },
      { name: "twitter:description", content: "Manage your Bitcoin wallets and connect UniSat." },
    ],
  }),
  component: () => null,
});
