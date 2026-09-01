import { NextResponse } from "next/server";

const MAX_BODY = 200_000;
const STORAGE_URL = "http://127.0.0.1:3219/evaluation";
const STORAGE_HEADERS = { "content-type": "application/json", "x-moodlens-local-storage": "1" };

function sanitizeParticipantId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  // 自由称号：任意非空字符串（≤40 字符）均接受；留空记为匿名
  if (!trimmed) return "anonymous";
  if (trimmed.length > 40) return null;
  return trimmed;
}

interface EvaluationPayload {
  participant_id?: unknown;
  consented_at?: unknown;
  finished_at?: unknown;
  status?: unknown;
}

function isValidPayload(body: EvaluationPayload): boolean {
  if (!sanitizeParticipantId(body.participant_id)) return false;
  if (typeof body.consented_at !== "string" || Number.isNaN(Date.parse(body.consented_at))) return false;
  if (body.status !== "submitted" && body.status !== "in_progress") return false;
  return true;
}

interface RecordSummary {
  participant_id: string | null;
  status: string;
  finished_at: string | null;
}

async function readRecords(): Promise<unknown[]> {
  const response = await fetch(STORAGE_URL, { method: "GET", headers: STORAGE_HEADERS });
  if (!response.ok) throw new Error(`storage read failed: ${response.status}`);
  const data = (await response.json()) as { file?: { records?: unknown[] } };
  return Array.isArray(data.file?.records) ? (data.file.records as unknown[]) : [];
}

async function writeRecords(records: unknown[]) {
  const response = await fetch(STORAGE_URL, {
    method: "PUT",
    headers: STORAGE_HEADERS,
    body: JSON.stringify({ version: 1, records }),
  });
  if (!response.ok) throw new Error(`storage write failed: ${response.status}`);
}

function recordKey(record: unknown): string {
  const value = record as Partial<EvaluationPayload>;
  return `${String(value.participant_id ?? "")}@${String(value.finished_at ?? "")}`;
}

export async function POST(request: Request) {
  const text = await request.text();
  if (text.length > MAX_BODY) {
    return NextResponse.json({ ok: false, code: "payload_too_large" }, { status: 413 });
  }
  let body: EvaluationPayload;
  try {
    body = JSON.parse(text) as EvaluationPayload;
  } catch {
    return NextResponse.json({ ok: false, code: "invalid_json" }, { status: 400 });
  }
  if (!isValidPayload(body)) {
    return NextResponse.json({ ok: false, code: "invalid_payload" }, { status: 400 });
  }
  try {
    const records = await readRecords();
    const key = recordKey(body);
    const next = records.filter((existing) => recordKey(existing) !== key);
    next.push(body);
    await writeRecords(next);
    return NextResponse.json({ ok: true, total: next.length }, { status: 200 });
  } catch (error) {
    console.error("[evaluation] storage failed:", error);
    return NextResponse.json({ ok: false, code: "storage_failed" }, { status: 500 });
  }
}

export async function GET() {
  try {
    const records = (await readRecords()) as unknown[];
    const list: RecordSummary[] = records.map((item) => {
      const value = item as Partial<EvaluationPayload>;
      return {
        participant_id: typeof value.participant_id === "string" ? value.participant_id : null,
        status: typeof value.status === "string" ? value.status : "unknown",
        finished_at: typeof value.finished_at === "string" ? value.finished_at : null,
      };
    });
    return NextResponse.json({ ok: true, count: list.length, records: list }, { status: 200 });
  } catch {
    return NextResponse.json({ ok: false, code: "list_failed" }, { status: 500 });
  }
}
