import { createFileRoute } from "@tanstack/react-router";
import { isAddressForNetwork, isNetwork, jsonError, proxyChainRequest } from "@/lib/bitcoin-proxy";

export const Route = createFileRoute("/api/bitcoin/$network/address/$address/txs/chain/$afterTxid")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const { network, address, afterTxid } = params;
        if (
          !isNetwork(network) ||
          !isAddressForNetwork(address, network) ||
          !/^[0-9a-f]{64}$/i.test(afterTxid)
        ) {
          return jsonError("The Bitcoin address or transaction id is invalid.");
        }
        return proxyChainRequest(
          network,
          `/address/${encodeURIComponent(address)}/txs/chain/${encodeURIComponent(afterTxid)}`,
        );
      },
    },
  },
});
