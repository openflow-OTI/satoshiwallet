import { createFileRoute } from "@tanstack/react-router";

// Content is rendered by the Satoshi Wallet shell in __root.tsx (it switches on the pathname).
export const Route = createFileRoute("/send")({
  head: () => ({
    meta: [
      { title: "Send · Satoshi Wallet" },
      { name: "description", content: "Review the recipient, amount, and network fee before approving a Bitcoin send in UniSat." },
      { property: "og:title", content: "Send · Satoshi Wallet" },
      { property: "og:description", content: "Review the recipient, amount, and network fee before approving a Bitcoin send in UniSat." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Send · Satoshi Wallet" },
      { name: "twitter:description", content: "Review the recipient, amount, and network fee before approving a Bitcoin send in UniSat." },
    ],
  }),
  component: () => null,
});
