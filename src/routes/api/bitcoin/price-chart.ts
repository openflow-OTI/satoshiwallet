import { createFileRoute } from "@tanstack/react-router";
import { CHART_RANGES, fetchPriceChart, jsonError, type ChartRange } from "@/lib/bitcoin-proxy";

export const Route = createFileRoute("/api/bitcoin/price-chart")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const range = new URL(request.url).searchParams.get("range") ?? "7D";
        if (!(range in CHART_RANGES)) return jsonError("Unknown chart range.");
        return fetchPriceChart(range as ChartRange);
      },
    },
  },
});
