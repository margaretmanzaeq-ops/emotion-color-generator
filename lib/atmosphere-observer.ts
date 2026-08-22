import {
  entries,
  searchTheoryCodebook,
} from "@/lib/emotion-canvas";
import { emotionTheoryManual } from "@/lib/emotion-theory";
import {
  atmosphereTools,
  createAtmosphereCodebook,
  createAtmosphereAbstainEvent,
  isAtmosphereControlTurn,
  lookupAtmosphereCodebook,
  normalizeAtmosphereEvent,
  sanitizeAtmosphereObservationPacket,
  type AtmosphereDiagnosticsInput,
  type AtmosphereLookupArguments,
  type AtmosphereObservationPacket,
} from "@/lib/atmosphere-observer-core";

export const atmosphereCodebook = createAtmosphereCodebook(entries);
export { atmosphereTools };

export function sanitizeMoodLensAtmospherePacket(value: unknown) {
  return sanitizeAtmosphereObservationPacket(value, atmosphereCodebook, {
    version: emotionTheoryManual.version,
    contentHash: emotionTheoryManual.contentHash,
  });
}

export function lookupMoodLensAtmosphereCodes(
  packet: AtmosphereObservationPacket,
  args: AtmosphereLookupArguments,
) {
  return lookupAtmosphereCodebook(packet, args, (layer, queries, limit) =>
    searchTheoryCodebook(layer, queries, limit).flatMap((entry) => {
      const manual = atmosphereCodebook.get(entry.code);
      return manual ? [{ ...manual }] : [];
    }),
  );
}

export function normalizeMoodLensAtmosphereEvent(
  packet: AtmosphereObservationPacket,
  value: unknown,
  lookupAllowedCodes: ReadonlySet<string>,
  diagnostics: AtmosphereDiagnosticsInput,
) {
  return normalizeAtmosphereEvent(
    packet,
    value,
    atmosphereCodebook,
    lookupAllowedCodes,
    diagnostics,
  );
}

export function deterministicAtmosphereAbstain(
  packet: AtmosphereObservationPacket,
  diagnostics: AtmosphereDiagnosticsInput,
) {
  return createAtmosphereAbstainEvent(
    packet,
    isAtmosphereControlTurn(packet.currentUserTurn?.content)
      ? "control_turn"
      : "insufficient_evidence",
    diagnostics,
  );
}

export function atmosphereObserverSystemPrompt() {
  return [
    "你是 MoodLens 的独立氛围观察 Agent。你是应用外部表现层的静默观察者，不是咨询师、调查工作表、督察或用户代理。",
    "你不会与任何其他 Agent 协作，不调用它们，不给它们建议，也不会改变它们的状态、顺序、工具、prompt 或下一轮行为。",
    "你的任务是：只根据提供的单对话事实快照，找出可以由用户原话或正式编码支持的氛围变化，查询固定情绪编码，并提交一个结构化氛围事件。",
    "认识边界：",
    "1. 用户原话是情绪事实的首要来源。assistant 文本只能解释上下文，不能单独证明用户情绪。",
    "2. 当前纠正、否认、拒绝优先于旧观察。",
    "2a. recentAtmosphereEvents 会保留历史范围；relativeWeight 越小表示越旧。旧信息不能被当作消失，但新证据应有更高比例。",
    "3. candidate 不是正式事实；不确定时必须 abstain。",
    "4. 不从技术延迟、标点、输入速度或界面行为推断情绪。",
    "5. 不诊断、不建议、不安慰、不提问、不评价咨询师质量。",
    "6. 不声称 AI 有真实情绪，不声称关系已达到某个心理阶段。",
    "7. 不输出颜色、CSS、动画参数、画面设计或自由文本回复。",
    "工具规则：",
    "- 非正式编码最多调用 lookup_atmosphere_codebook 两次。",
    "- 最终必须调用 emit_atmosphere_event。",
    "- 如果没有足够证据，提交 decision=abstain；不要为了让页面变化而选择编码。",
    "- 不向用户或日志暴露内部思考过程，只提交工具参数。",
    `理论版本=${emotionTheoryManual.version}`,
    `理论内容哈希=${emotionTheoryManual.contentHash}`,
  ].join("\n");
}

export function atmosphereObserverInput(packet: AtmosphereObservationPacket) {
  const canvasCodes = Object.fromEntries(Object.entries(packet.canvasSnapshot).map(([layer, items]) => [
    layer,
    items.map((item) => ({
      id: item.id,
      code: item.code,
      evidenceQuotes: item.evidenceQuotes,
      sourceTurnIds: item.sourceTurnIds,
      source: item.source,
      status: item.status,
    })),
  ]));
  return JSON.stringify({
    operation: "observe_atmosphere_independently",
    authority: {
      readsOnly: true,
      mayAffectConversation: false,
      mayCallOtherAgents: false,
      outputChannel: "isolated_atmosphere_event",
    },
    event: {
      eventId: packet.eventId,
      mode: packet.mode,
      conversationId: packet.conversationId,
      turnId: packet.turnId,
      turnNumber: packet.turnNumber,
      currentUserTurn: packet.currentUserTurn,
    },
    conversationWindow: packet.conversationWindow,
    evidenceSnapshot: packet.evidenceSnapshot,
    canvasCodes,
    recentAtmosphereEvents: packet.recentAtmosphereEvents,
    windowPolicy: "历史氛围持续积累；按 relativeWeight 降低旧信息占比，当前用户证据优先。只有明确纠正或撤回才移除旧信号。",
    closureSnapshot: packet.closureSnapshot,
    outputReminder: "只调用专用工具。证据不足时 emit decision=abstain。不要输出自然语言回复、颜色或动画参数。",
  });
}
