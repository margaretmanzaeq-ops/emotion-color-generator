import type { ResponsePhase } from "@/lib/atmosphere-ui";

export const relationalSceneIds = [
  "consulting_room",
  "quiet_cafe",
  "low_tide_beach",
  "bamboo_courtyard",
] as const;

export type RelationalSceneId = (typeof relationalSceneIds)[number];

export const relationalSceneLabels: Record<RelationalSceneId, string> = {
  consulting_room: "温暖咨询室",
  quiet_cafe: "安静咖啡馆",
  low_tide_beach: "退潮后的沙滩",
  bamboo_courtyard: "风过竹林",
};

export const relationalSceneDescriptions: Record<RelationalSceneId, string> = {
  consulting_room: "纸窗、木地板和克制的暖光",
  quiet_cafe: "靠窗座位与低声流动的背景",
  low_tide_beach: "开阔地平线与缓慢退去的水光",
  bamboo_courtyard: "竖向林影和更安静的空间深度",
};

export type CompanionPresenceState =
  | "available"
  | "receiving"
  | "gathering"
  | "speaking"
  | "settling";

export const companionPresenceLabels: Record<CompanionPresenceState, string> = {
  available: "安静在场",
  receiving: "已经接住这句话",
  gathering: "正在组织回应",
  speaking: "回应正在出现",
  settling: "让这一轮慢慢停稳",
};

export function companionPresenceForPhase(phase: ResponsePhase): CompanionPresenceState {
  if (phase === "received" || phase === "contextualizing") return "receiving";
  if (phase === "forming_response" || phase === "reply_ready") return "gathering";
  if (phase === "revealing") return "speaking";
  if (phase === "settling" || phase === "failed") return "settling";
  return "available";
}

export const companionPresenceFrame: Record<CompanionPresenceState, number> = {
  available: 0,
  receiving: 1,
  gathering: 2,
  speaking: 3,
  settling: 4,
};

export function isRelationalSceneId(value: unknown): value is RelationalSceneId {
  return typeof value === "string" && relationalSceneIds.includes(value as RelationalSceneId);
}
