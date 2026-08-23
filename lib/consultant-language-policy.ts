export type ConsultantLanguageIssue =
  | "empty_acknowledgement"
  | "mechanical_confirmation"
  | "mechanical_consulting_phrase"
  | "internal_process_language"
  | "binary_forced_choice"
  | "emotion_binary_split"
  | "workflow_language"
  | "multiple_questions"
  | "consecutive_questioning"
  | "ungrammatical_collocation"
  | "dangling_binary_reference"
  | "scene_detached_metaphor"
  | "report_like_structure"
  | "punctuation_glitch"
  | "categorical_binary_frame";

export type ConsultantLanguageRepair = {
  messages: string[];
  issues: ConsultantLanguageIssue[];
  changed: boolean;
};

export const consultantTechnicalReplyFallback = "这一轮回复没有完整生成。刚才的内容已经保留，可以继续。";

const emptyAcknowledgement = /^(?:嗯+|哦+|好(?:的)?|明白(?:了)?|知道了|收到|是的|对(?:的)?)[。！!，,\s]*$/u;
const mechanicalConfirmation = /(?:我(?:算是|已经)?(?:稳稳)?接住了?|这(?:个|块)?说得很准|这样(?:听下来)?(?:就)?更清楚了|现在(?:就)?更清楚了|你描述得很清楚|你对(?:自己|这件事)的理解也很清楚|这件事里你的体验很具体.{0,10}有层次)/u;
const mechanicalConsultingPhrase = /(?:这样(?:就)?说得通了|那就说得通了|这样连起来就通了|能陪你把这些理清楚就好|这事儿挺磨人的|听你(?:这么|这样)?说[，,]?(?:我)?(?:挺)?能感觉到|你说的这些.{0,16}(?:让我|我).{0,10}(?:感觉|明白))/u;
const internalProcessLanguage = /(?:第[一二三四五六1-6]层|(?:情绪|身体(?:与行为)?|行动|需要|意义|整体状态)层面|(?:情绪|行为|动机|需要)上[：:]|身体和行为信号|(?:几个|这些|两种|两个)情绪词|两层东西|已经说清的几层|已经说清了(?:几|两|三)?件|已经能(?:确认|确定)的部分|还没说清的地方|按你给出的(?:证据|表达)|顺着你给出的线索|我(?:想)?先(?:帮你)?(?:把|按|顺着).{0,36}(?:理一下|摆出来|列出来|区分一下)|我想先帮你.{0,16}(?:分开|理清|看看)|你这句话里.{0,18}(?:清楚|明确).{0,8}(?:件事|东西)|(?:清楚|明确)的锚点|编码进度|工作表|调查表|没(?:有|拿到).{0,12}证据)/u;
const binaryForcedChoice = /(?:更多是|更像(?:是)?|究竟是|到底是|是).{1,60}(?:还是|或是).{1,60}[？?]|(?:^|[。！？?!]\s*)(?:还是|或是).{1,30}[？?]|(?:这|那)?两(?:个|种).{0,20}(?:哪个|哪一个).{0,12}[？?]/u;
const emotionBinarySplit = /(?:不是|不算|属于).{0,12}情绪本身|情绪本身.{0,16}(?:评价|节奏|身体|行动)|(?:身体|精力|行动).{0,24}(?:而|与).{0,24}(?:烦|怕|情绪).{0,10}是情绪/u;
const workflowLanguage = /(?:已经确认|确认完成|进入下一(?:步|阶段)|推进到下一|尚未回答|仍需确认|信息增益|开放线索|推进目标)/u;
const danglingBinaryReference = /(?:如果|要是)?(?:选|是|按)?(?:前者|后者|第一种|第二种|前一种|后一种)|(?:前者|后者)(?:会|是|更|就)/u;
const invalidCollocation = /(?:怎么|怎样|如何).{0,10}(?:待着|放着|跟着|顶着).{0,8}(?:游戏|事情|工作|关系|对话)(?:的|了)?[？?]?/u;
const abstractBodyMetaphor = /(?:发紧|发空|空落落|发闷|里头空|手底下虚|没接住|悬着|堵着|卡着)/gu;
const reportLikeStructure = /(?:已经有的事实与体验|这几层之间的联系|具体事件[：:]|身体信号[：:]|你对这件事的理解[：:]|你准备做的回应[：:]|(?:你的)?需要[：:]|(?:身体|情绪|意义|需要|行动)上[，,：:]|这里有一点我注意到.{0,20}(?:证据|确认))/u;
const punctuationGlitch = /[，。！？；：,.!?;:]{2,}/u;
const categoricalBinaryFrame = /(?:一个|一边)(?:是|属于).{1,100}(?:另一个|另一边)(?:是|属于)|这两(?:类|种|者).{0,80}(?:性质不同|指向.{0,16}不同)/u;

const userSuppliedChoice = /(?:是|更像(?:是)?|更多是|选|选择|分不清|拿不准).{1,80}(?:还是|或是).{1,80}/u;
const rejectedBinaryChoice = /(?:不想|不要|别|避免|拒绝).{0,20}(?:二选一|两种选择|选项|还是|或是)/u;
const operationalBinaryChoice = /(?:继续(?:聊|讨论|说)?|结束(?:讨论|对话)?|暂停|先停|整理(?:并结束)?|生成画布).{0,36}(?:还是|或是).{0,36}(?:继续(?:聊|讨论|说)?|结束(?:讨论|对话)?|暂停|先停|整理(?:并结束)?|生成画布)/u;
const safetyBinaryChoice = /(?:安全|危险|伤害自己|自伤|自杀|轻生|伤害他人|立即求助|紧急联系人).{0,80}(?:还是|或是)|(?:还是|或是).{0,80}(?:安全|危险|伤害自己|自伤|自杀|轻生|伤害他人|立即求助|紧急联系人)/u;

function allowsBoundedBinaryChoice(text: string, userEvidence: string) {
  const compactChoiceSide = (value: string) => value
    .replace(/^(?:我|你)?(?:刚才)?(?:说|提到|觉得|认为|分不清|拿不准|选择|选)?(?:到底|究竟|现在)?(?:更多是|更像(?:是)?|是)?/u, "")
    .replace(/[\s，,：:；;“”'"（）()]/gu, "")
    .trim();
  const choicePair = (value: string) => {
    const clause = value.split(/[。！？?!\n]/u).find((item) => /(?:还是|或是)/u.test(item));
    if (!clause) return null;
    const parts = clause.split(/(?:还是|或是)/u, 2);
    if (parts.length !== 2) return null;
    const leftSegments = parts[0].split(/[，,：:；;]/u).map(compactChoiceSide).filter(Boolean);
    const rightSegments = parts[1].split(/[，,：:；;]/u).map(compactChoiceSide).filter(Boolean);
    const left = leftSegments.at(-1) ?? "";
    const right = rightSegments[0] ?? "";
    return left.length >= 2 && right.length >= 2 ? [left, right] as const : null;
  };
  const overlaps = (left: string, right: string) => {
    if (left.includes(right) || right.includes(left)) return true;
    const leftPairs = new Set([...left].slice(0, -1).map((character, index) => `${character}${[...left][index + 1]}`));
    const rightPairs = new Set([...right].slice(0, -1).map((character, index) => `${character}${[...right][index + 1]}`));
    const shared = [...leftPairs].filter((pair) => rightPairs.has(pair)).length;
    return shared >= Math.max(1, Math.ceil(Math.min(leftPairs.size, rightPairs.size) * 0.4));
  };
  const userPair = userSuppliedChoice.test(userEvidence) && !rejectedBinaryChoice.test(userEvidence)
    ? choicePair(userEvidence)
    : null;
  const assistantPair = choicePair(text);
  const userOfferedOptions = Boolean(userPair && assistantPair && (
    (overlaps(userPair[0], assistantPair[0]) && overlaps(userPair[1], assistantPair[1])) ||
    (overlaps(userPair[0], assistantPair[1]) && overlaps(userPair[1], assistantPair[0]))
  ));
  return userOfferedOptions || operationalBinaryChoice.test(text) || safetyBinaryChoice.test(text);
}

function unique<T>(items: T[]) {
  return [...new Set(items)];
}

function cleanMessage(value: string) {
  let next = value.trim();
  next = next
    .replace(/^(?:嗯+|哦+|好(?:的)?|明白(?:了)?)[，,。！!\s]+(?=\S)/u, "")
    .replace(/(?:这(?:个|块)?说得很准|这样(?:听下来)?(?:就)?更清楚了|现在(?:就)?更清楚了|这样(?:就)?说得通了|那就说得通了|这样连起来就通了)[。！!，,\s]*/gu, "")
    .replace(/我(?:算是|已经)?(?:稳稳)?接住了?/gu, "")
    .replace(/你描述得很清楚[，,。！!\s]*(?:再说说其中能连起来的地方)?[。！!]?/gu, "")
    .replace(/(?:你对(?:自己|这件事)的理解也很清楚|这件事里你的体验很具体.{0,10}有层次)[。！!，,\s]*/gu, "")
    .replace(/能陪你把这些理清楚就好/gu, "")
    .replace(/^听你(?:这么|这样)?说[，,]?(?:我)?(?:挺)?能感觉到(?:那种)?/u, "")
    .replace(/[（(]第[一二三四五六1-6]层[）)]/gu, "")
    .replace(/\*\*/g, "")
    .replace(/(^|\s)-\s+(?=\S)/gu, "$1")
    .replace(/我(?:想)?先(?:帮你)?(?:把|按|顺着).{0,36}(?:理一下|摆出来|列出来|区分一下)(?:[，,]?不急着.{0,12})?[。！!\s]*/gu, "")
    .replace(/你在情绪上是/gu, "你感到")
    .replace(/身体和精力上[，,]?是/gu, "你也提到")
    .replace(/(?:情绪|行为|动机|需要|身体)(?:上)?[：:]\s*/gu, "")
    .replace(/在(?:情绪|行为|动机|需要|身体)上(?=是)/gu, "")
    .replace(/(?:情绪|行为|动机|需要|身体)上(?=你|已经|直接|明确)/gu, "")
    .replace(/(?:情绪|行为|动机|需要|身体)上(?=是)/gu, "")
    .replace(/身体和精力上[，,]?(?=是)/gu, "")
    .replace(/(?:情绪|身体(?:与行为)?|行动|需要|意义|整体状态)层面[，,：:]?\s*/gu, "")
    .replace(/身体和行为信号(?:方面)?[，,：:]?\s*/gu, "")
    .replace(/(?:已经有的|还没连上的)[：:]\s*/gu, "")
    .replace(/(?:正在发生的事|一个内在的张力)[：:]\s*/gu, "")
    .replace(/我注意到你已经说清了(?:几|两|三)?件事[：:]?\s*/gu, "")
    .replace(/你这句话里.{0,18}(?:清楚|明确).{0,8}(?:件事|东西)[：:]?\s*/gu, "")
    .replace(/我听到两层东西叠在一起[—\-，,：:\s]*/gu, "")
    .replace(/(?:已经有的事实与体验|这几层之间的联系)[：:\s]*/gu, "")
    .replace(/(?:具体事件|身体信号|你对这件事的理解|你准备做的回应|(?:你的)?需要)[：:]\s*/gu, "")
    .replace(/(^|[。！？?!]\s*)(?:身体|情绪|意义|需要|行动)上[，,：:]\s*/gu, "$1")
    .replace(/这里有一点我注意到.{0,20}(?:证据|确认)[：:]?\s*/gu, "")
    .replace(/(?:清楚|明确)的锚点/gu, "具体线索")
    .replace(/——/gu, "，")
    .replace(/，{2,}/gu, "，")
    .replace(/。{2,}/gu, "。")
    .replace(/^[，,。；;：:！!？?—\s]+/gu, "")
    .replace(/[，,；;：:—\s]+$/gu, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return next;
}

export function inspectConsultantLanguage(
  text: string,
  options: { recentQuestionTurns?: number; maxQuestions?: number; userEvidence?: string } = {},
) {
  const issues: ConsultantLanguageIssue[] = [];
  const messages = text.split(/\n{2,}/).map((item) => item.trim()).filter(Boolean);
  if (messages.some((message) => emptyAcknowledgement.test(message))) issues.push("empty_acknowledgement");
  if (mechanicalConfirmation.test(text)) issues.push("mechanical_confirmation");
  if (mechanicalConsultingPhrase.test(text)) issues.push("mechanical_consulting_phrase");
  if (internalProcessLanguage.test(text)) issues.push("internal_process_language");
  const userEvidence = options.userEvidence?.replace(/\s+/g, "") ?? "";
  if (binaryForcedChoice.test(text) && !allowsBoundedBinaryChoice(text, userEvidence)) {
    issues.push("binary_forced_choice");
  }
  if (emotionBinarySplit.test(text)) issues.push("emotion_binary_split");
  if (workflowLanguage.test(text)) issues.push("workflow_language");
  if (invalidCollocation.test(text)) issues.push("ungrammatical_collocation");
  if (danglingBinaryReference.test(text) && !binaryForcedChoice.test(text)) {
    issues.push("dangling_binary_reference");
  }
  if (reportLikeStructure.test(text)) issues.push("report_like_structure");
  if (punctuationGlitch.test(text)) issues.push("punctuation_glitch");
  if (categoricalBinaryFrame.test(text)) issues.push("categorical_binary_frame");
  const introducedMetaphors = [...text.matchAll(abstractBodyMetaphor)]
    .map((match) => match[0])
    .filter((phrase) => !userEvidence.includes(phrase));
  if (new Set(introducedMetaphors).size >= 2) issues.push("scene_detached_metaphor");
  if ((text.match(/[？?]/g) ?? []).length > (options.maxQuestions ?? 1)) issues.push("multiple_questions");
  if ((options.recentQuestionTurns ?? 0) >= 2 && /[？?]/.test(text)) issues.push("consecutive_questioning");
  return unique(issues);
}

export function repairConsultantLanguage(
  messages: string[],
  options: { recentQuestionTurns?: number; maxQuestions?: number; userEvidence?: string } = {},
): ConsultantLanguageRepair {
  const source = messages.map((message) => message.trim()).filter(Boolean);
  const issues = inspectConsultantLanguage(source.join("\n\n"), options);
  const repaired = source.map((message) => {
    const cleaned = cleanMessage(message);
    // Dialogue-quality problems are regenerated with context. Keeping the
    // draft here prevents a repairable response from becoming an empty reply.
    return cleaned || message;
  });
  return {
    messages: repaired,
    issues,
    changed: repaired.join("\n\n") !== source.join("\n\n"),
  };
}

const expressionRewriteIssues = new Set<ConsultantLanguageIssue>([
  "internal_process_language",
  "binary_forced_choice",
  "emotion_binary_split",
  "ungrammatical_collocation",
  "report_like_structure",
  "punctuation_glitch",
  "categorical_binary_frame",
]);

export function requiresExpressionRewrite(issues: readonly string[]) {
  return issues.some((issue) => expressionRewriteIssues.has(issue as ConsultantLanguageIssue));
}

export function containsMechanicalConsultantLanguage(value: string) {
  return inspectConsultantLanguage(value).length > 0;
}
