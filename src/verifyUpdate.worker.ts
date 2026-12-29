import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
self.onmessage = async ({ data }: { data: File }) => {
  try {
    const hash = sha256.create(),
      chunk = 1024 * 1024;
    for (let i = 0; i < data.size; i += chunk) {
      hash.update(new Uint8Array(await data.slice(i, i + chunk).arrayBuffer()));
      if (i % (8 * chunk) === 0)
        self.postMessage({ progress: Math.floor((i * 100) / data.size) });
    }
    self.postMessage({ digest: bytesToHex(hash.digest()) });
  } catch {
    self.postMessage({ error: true });
  }
};
