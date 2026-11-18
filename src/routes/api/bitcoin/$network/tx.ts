import { createFileRoute } from "@tanstack/react-router";
import { broadcastRawTransaction, isNetwork, jsonError } from "@/lib/bitcoin-proxy";

// Accepts an already-signed raw transaction (public data, no keys) and relays it to the network.
export const Route = createFileRoute("/api/bitcoin/$network/tx")({
  server: {
    handlers: {
      POST: async ({ params, request }) => {
        if (!isNetwork(params.network)) return jsonError("Choose Bitcoin mainnet or testnet.");
        const txHex = (await request.text()).trim();
        if (!/^[0-9a-f]+$/i.test(txHex) || txHex.length < 120 || txHex.length > 400_000 || txHex.length % 2 !== 0) {
          return jsonError("The signed transaction is not valid.");
        }
        return broadcastRawTransaction(params.network, txHex);
      },
    },
  },
});
