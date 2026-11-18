import { createFileRoute } from "@tanstack/react-router";
import { isAddressForNetwork, isNetwork, jsonError, proxyChainRequest } from "@/lib/bitcoin-proxy";

export const Route = createFileRoute("/api/bitcoin/$network/address/$address/utxo")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { network, address } = params;
        if (!isNetwork(network) || !isAddressForNetwork(address, network)) {
          return jsonError("The Bitcoin address does not match the selected network.");
        }
        return proxyChainRequest(network, `/address/${encodeURIComponent(address)}/utxo`);
      },
    },
  },
});
