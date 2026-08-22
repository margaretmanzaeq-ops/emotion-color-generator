import type { GeneratedImageMetadata } from "@/lib/generated-image";

const databaseName = "moodlens-generated-assets";
const databaseVersion = 1;
const storeName = "images";

export type GeneratedImageAsset = {
  id: string;
  blob: Blob;
  metadata: GeneratedImageMetadata;
};

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("indexeddb_unavailable"));
      return;
    }
    const request = indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(storeName)) {
        database.createObjectStore(storeName, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb_open_failed"));
  });
}

function transactionRequest<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>) {
  return openDatabase().then((database) => new Promise<T>((resolve, reject) => {
    const transaction = database.transaction(storeName, mode);
    const request = operation(transaction.objectStore(storeName));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("indexeddb_request_failed"));
    transaction.oncomplete = () => database.close();
    transaction.onabort = () => {
      database.close();
      reject(transaction.error ?? new Error("indexeddb_transaction_aborted"));
    };
  }));
}

export function saveGeneratedImageAsset(asset: GeneratedImageAsset) {
  return transactionRequest("readwrite", (store) => store.put(asset));
}

export function readGeneratedImageAsset(assetId: string) {
  return transactionRequest<GeneratedImageAsset | undefined>("readonly", (store) => store.get(assetId));
}

export function deleteGeneratedImageAsset(assetId: string) {
  return transactionRequest("readwrite", (store) => store.delete(assetId));
}

export async function deleteGeneratedImageAssets(assetIds: string[]) {
  await Promise.all([...new Set(assetIds)].map((assetId) => deleteGeneratedImageAsset(assetId)));
}

export function base64ImageBlob(base64: string, mimeType: GeneratedImageMetadata["mimeType"]) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: mimeType });
}
