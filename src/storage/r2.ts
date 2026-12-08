import type { BlobStore } from "../core/inbox.ts";

export function createR2BlobStore(bucket: R2Bucket): BlobStore {
  return {
    async put(key, value) {
      await bucket.put(key, value);
    },
    async get(key) {
      const object = await bucket.get(key);
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    },
    async delete(keys) {
      await bucket.delete(keys);
    },
  };
}
