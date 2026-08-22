"use client";

import {
  debugLogRetention,
  type DebugLogQuery,
  type DebugTurnRecord,
} from "@/lib/debug-log";
import { selectDebugLogRemovalIds } from "@/lib/debug-log-retention";

const databaseName = "moodlens-debug-logs";
const databaseVersion = 1;
const turnStore = "turns";

function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function transactionDone(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });
}

async function pruneDatabase(database: IDBDatabase) {
  const transaction = database.transaction(turnStore, "readwrite");
  const store = transaction.objectStore(turnStore);
  const all = await requestResult(store.getAll()) as DebugTurnRecord[];
  const removals = selectDebugLogRemovalIds(all, debugLogRetention);
  for (const id of removals) store.delete(id);
  await transactionDone(transaction);
}

async function openDatabase(pruneOnOpen = true) {
  if (typeof indexedDB === "undefined") return null;
  const request = indexedDB.open(databaseName, databaseVersion);
  request.onupgradeneeded = () => {
    const database = request.result;
    const store = database.objectStoreNames.contains(turnStore)
      ? request.transaction!.objectStore(turnStore)
      : database.createObjectStore(turnStore, { keyPath: "id" });
    if (!store.indexNames.contains("startedAt")) store.createIndex("startedAt", "startedAt");
    if (!store.indexNames.contains("conversationId")) store.createIndex("conversationId", "conversationId");
    if (!store.indexNames.contains("pagePath")) store.createIndex("pagePath", "pagePath");
    if (!store.indexNames.contains("mode")) store.createIndex("mode", "mode");
  };
  const database = await requestResult(request);
  if (pruneOnOpen) {
    try {
      await pruneDatabase(database);
    } catch (error) {
      console.warn("debug_log_prune_failed", error);
    }
  }
  return database;
}

function matches(record: DebugTurnRecord, query: DebugLogQuery) {
  if (query.pagePath && record.pagePath !== query.pagePath) return false;
  if (query.conversationId && record.conversationId !== query.conversationId) return false;
  if (query.mode && record.mode !== query.mode) return false;
  if (query.model && record.consultant.model !== query.model && record.supervision.model !== query.model &&
    !record.runtime?.events.some((event) => event.model === query.model)) return false;
  if (query.from && record.startedAt < query.from) return false;
  if (query.to && record.startedAt > query.to) return false;
  if (query.status && query.status !== "all") {
    const pending = record.consultant.status === "pending" || record.supervision.status === "pending";
    const failed = record.consultant.status === "failed" || record.supervision.status === "failed";
    if (query.status === "pending" && !pending) return false;
    if (query.status === "failed" && !failed) return false;
    if (query.status === "complete" && (pending || failed)) return false;
  }
  const requestId = query.requestId?.trim().toLocaleLowerCase();
  if (requestId) {
    const ids = [
      record.consultant.requestId,
      record.supervision.requestId,
      ...(record.runtime?.events.map((event) => event.requestId) ?? []),
    ]
      .filter(Boolean)
      .join(" ")
      .toLocaleLowerCase();
    if (!ids.includes(requestId)) return false;
  }
  const keyword = query.keyword?.trim().toLocaleLowerCase("zh-CN");
  if (keyword) {
    const searchable = [
      record.conversationTitle,
      record.userMessage,
      ...record.consultant.replyMessages,
      ...record.consultant.traces.flatMap((trace) => [trace.tool, trace.label, trace.detail]),
      ...(record.supervision.checkpoint?.review.observations ?? []),
      ...(record.supervision.checkpoint?.nextTurnBrief.suggestions ?? []),
      ...(record.supervision.checkpoint?.nextTurnWarning?.codes ?? []),
      record.supervision.checkpoint?.nextTurnWarning?.primaryAim ?? "",
      ...(record.runtime?.events.flatMap((event) => [
        event.componentId,
        event.componentName,
        event.operation,
        event.detail,
        ...event.evidence,
        ...event.evaluationDimensions,
      ]) ?? []),
    ].join(" ").toLocaleLowerCase("zh-CN");
    if (!searchable.includes(keyword)) return false;
  }
  return true;
}

export async function pruneDebugLogs() {
  const database = await openDatabase(false);
  if (!database) return;
  try {
    await pruneDatabase(database);
  } finally {
    database.close();
  }
}

export async function putDebugTurnRecord(record: DebugTurnRecord) {
  const database = await openDatabase();
  if (!database) return;
  try {
    const transaction = database.transaction(turnStore, "readwrite");
    transaction.objectStore(turnStore).put(record);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
  try {
    await pruneDebugLogs();
  } catch (error) {
    console.warn("debug_log_prune_failed", error);
  }
}

export async function getDebugTurnRecord(id: string) {
  const database = await openDatabase();
  if (!database) return null;
  try {
    const transaction = database.transaction(turnStore, "readonly");
    const result = await requestResult(transaction.objectStore(turnStore).get(id));
    await transactionDone(transaction);
    return (result as DebugTurnRecord | undefined) ?? null;
  } finally {
    database.close();
  }
}

export async function patchDebugTurnRecord(
  id: string,
  updater: (current: DebugTurnRecord) => DebugTurnRecord,
) {
  const database = await openDatabase();
  if (!database) return;
  try {
    // Keep read-modify-write in one transaction. Atmosphere and supervision
    // finish independently and may otherwise overwrite each other's evidence.
    const transaction = database.transaction(turnStore, "readwrite");
    const store = transaction.objectStore(turnStore);
    const current = await requestResult(store.get(id)) as DebugTurnRecord | undefined;
    if (current) store.put(updater(current));
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function listDebugTurnRecords(query: DebugLogQuery = {}) {
  const database = await openDatabase();
  if (!database) return [];
  try {
    const transaction = database.transaction(turnStore, "readonly");
    const records = await requestResult(transaction.objectStore(turnStore).getAll()) as DebugTurnRecord[];
    await transactionDone(transaction);
    return records
      .filter((record) => matches(record, query))
      .sort((left, right) => right.startedAt.localeCompare(left.startedAt));
  } finally {
    database.close();
  }
}

export async function deleteDebugTurn(id: string) {
  const database = await openDatabase();
  if (!database) return;
  try {
    const transaction = database.transaction(turnStore, "readwrite");
    transaction.objectStore(turnStore).delete(id);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function deleteConversationDebugLogs(conversationId: string) {
  const database = await openDatabase();
  if (!database) return;
  try {
    const transaction = database.transaction(turnStore, "readwrite");
    const index = transaction.objectStore(turnStore).index("conversationId");
    const keys = await requestResult(index.getAllKeys(IDBKeyRange.only(conversationId)));
    for (const key of keys) transaction.objectStore(turnStore).delete(key);
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function clearDebugLogs() {
  const database = await openDatabase();
  if (!database) return;
  try {
    const transaction = database.transaction(turnStore, "readwrite");
    transaction.objectStore(turnStore).clear();
    await transactionDone(transaction);
  } finally {
    database.close();
  }
}

export async function debugLogStorageEstimate() {
  if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
  const estimate = await navigator.storage.estimate();
  return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
}
