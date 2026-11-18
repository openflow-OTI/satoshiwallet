import { createFileRoute } from "@tanstack/react-router";
import { isNetwork, jsonError, proxyChainRequest } from "@/lib/bitcoin-proxy";

export const Route = createFileRoute("/api/bitcoin/$network/blocks/tip/height")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        if (!isNetwork(params.network)) return jsonError("Choose Bitcoin mainnet or testnet.");
        return proxyChainRequest(params.network, "/blocks/tip/height");
      },
    },
  },
});
