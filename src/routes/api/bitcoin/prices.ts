import { createFileRoute } from "@tanstack/react-router";
import { fetchUsdPrice } from "@/lib/bitcoin-proxy";

export const Route = createFileRoute("/api/bitcoin/prices")({
  server: {
    handlers: {
      GET: async () => fetchUsdPrice(),
    },
  },
});
