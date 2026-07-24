import { PayOS } from "@payos/node";
import { env } from "@/lib/env";

let payosClient: PayOS | null = null;

function requireEnv(name: string, value: string) {
  if (!value) {
    throw new Error(`Missing ${name}. Add it to .env.local before using payOS.`);
  }

  return value;
}

export function getPayOSClient() {
  if (typeof window !== "undefined") {
    throw new Error("getPayOSClient must only be used on the server");
  }

  if (payosClient) {
    return payosClient;
  }

  payosClient = new PayOS({
    clientId: requireEnv("PAYOS_CLIENT_ID", env.payosClientId),
    apiKey: requireEnv("PAYOS_API_KEY", env.payosApiKey),
    checksumKey: requireEnv("PAYOS_CHECKSUM_KEY", env.payosChecksumKey),
  });

  return payosClient;
}
