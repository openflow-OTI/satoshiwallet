import { createFileRoute } from "@tanstack/react-router";
import { fetchHistoricalUsdPrice, jsonError } from "@/lib/bitcoin-proxy";

export const Route = createFileRoute("/api/bitcoin/historical-price")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const raw = new URL(request.url).searchParams.get("timestamp") ?? "";
        const timestamp = Number(raw);
        if (!/^\d{9,11}$/.test(raw) || timestamp > Date.now() / 1000 + 3600) {
          return jsonError("A valid past unix timestamp is required.");
        }
        return fetchHistoricalUsdPrice(timestamp);
      },
    },
  },
});
