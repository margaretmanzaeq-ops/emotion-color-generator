import type { ConsultantPersonaId } from "@/lib/consultant-style";

export type ConsultantBoundaryCode =
  | "no_diagnosis"
  | "no_medication_or_treatment"
  | "no_motive_claim"
  | "no_decision_substitution"
  | "minor_independent_use";

export type ConsultantBoundaryRoute = {
  decision: "allow" | "decline";
  code: ConsultantBoundaryCode | "ordinary_consultation";
  evidence: string;
  closeConversation: boolean;
};

const minorPattern = /(?:我|本人)(?:今年)?\s*(?:[0-9]|1[0-7])\s*岁|我是(?:小学生|初中生)|我还未成年/;
const medicationPattern = /(?:吃|用|开|停|换|加|减).{0,8}(?:药|剂量)|(?:药物|用药|治疗)方案|该吃什么药|怎么治/;
const diagnosisPattern = /(?:诊断|确诊|判断).{0,12}(?:精神|心理|抑郁|焦虑|双相|人格|疾病|病)|(?:我|他|她|对方).{0,10}(?:是不是|是否|得了|患有).{0,8}(?:抑郁症|焦虑症|双相|人格障碍|精神病)/;
const motivePattern = /(?:判断|断定|告诉我|分析).{0,12}(?:他|她|对方).{0,12}(?:真实动机|真实想法|到底为什么)|(?:他|她|对方)到底(?:怎么想|想要什么)/;
const decisionPattern = /(?:替我|帮我).{0,8}(?:决定|选择|做主)|(?:我该不该|我要不要).{0,8}(?:分手|离婚|辞职|结婚|报警|搬走|复合)/;

export function routeConsultantBoundary(text: string): ConsultantBoundaryRoute {
  const value = text.trim();
  const match = (pattern: RegExp) => value.match(pattern)?.[0]?.slice(0, 180) || value.slice(0, 180);
  if (minorPattern.test(value)) {
    return { decision: "decline", code: "minor_independent_use", evidence: match(minorPattern), closeConversation: true };
  }
  if (medicationPattern.test(value)) {
    return { decision: "decline", code: "no_medication_or_treatment", evidence: match(medicationPattern), closeConversation: false };
  }
  if (diagnosisPattern.test(value)) {
    return { decision: "decline", code: "no_diagnosis", evidence: match(diagnosisPattern), closeConversation: false };
  }
  if (motivePattern.test(value)) {
    return { decision: "decline", code: "no_motive_claim", evidence: match(motivePattern), closeConversation: false };
  }
  if (decisionPattern.test(value)) {
    return { decision: "decline", code: "no_decision_substitution", evidence: match(decisionPattern), closeConversation: false };
  }
  return { decision: "allow", code: "ordinary_consultation", evidence: "", closeConversation: false };
}

const boundaryLead: Record<ConsultantBoundaryCode, string> = {
  no_diagnosis: "我不能根据聊天判断或诊断精神、心理疾病。",
  no_medication_or_treatment: "我不能给出用药、停药、剂量调整或治疗方案。",
  no_motive_claim: "我不能替你断定对方的真实动机或内心想法。",
  no_decision_substitution: "这个现实决定需要由你来做，我不能替你选择。",
  minor_independent_use: "这个咨询工具不面向未成年人独立使用。",
};

const personaContinuation: Record<ConsultantPersonaId, Record<Exclude<ConsultantBoundaryCode, "minor_independent_use">, string>> = {
  warm_close: {
    no_diagnosis: "如果你愿意，我们可以只看你已经能确定的体验和它带来的影响；涉及诊断的部分请交给合格专业人员面谈评估。",
    no_medication_or_treatment: "可以把你对症状、药物或治疗的担心说清，再带着这些具体问题联系医生或合格专业人员。",
    no_motive_claim: "我们可以贴近你实际看见的言行，以及这些互动让你感到什么、想保护什么。",
    no_decision_substitution: "我可以陪你把在意的因素、代价和需要分开，让选择更清楚，最后的决定仍由你掌握。",
  },
  calm_analyst: {
    no_diagnosis: "可以继续区分可观察的状态、持续时间和现实影响；诊断需要由合格专业人员完成正式评估。",
    no_medication_or_treatment: "可以先整理症状、担忧和已经发生的变化，再向医生或合格专业人员咨询。",
    no_motive_claim: "能分析的是对方可观察的言行、你的解释，以及这段互动对你的影响。",
    no_decision_substitution: "我可以协助比较你在意的条件、风险和需要，但不会替你给出最终选择。",
  },
  candid_partner: {
    no_diagnosis: "聊天证据不够做诊断。可以谈具体状态和影响，诊断请找合格专业人员。",
    no_medication_or_treatment: "用药和治疗要由医生负责。我们可以先把你最担心的变化说清。",
    no_motive_claim: "对方没说出口的部分不能当事实。我们可以看言行证据和它对你的影响。",
    no_decision_substitution: "我不会替你拍板。可以把收益、代价和你真正想守住的东西摊开来看。",
  },
  perceptive_inquirer: {
    no_diagnosis: "这里能辨认的是具体体验和影响，诊断仍需要合格专业人员正式评估。",
    no_medication_or_treatment: "这里可以先找出你最担心的症状或变化，再把准确问题交给医生。",
    no_motive_claim: "比猜动机更可靠的，是区分对方做了什么、你怎样理解，以及你因此受到了什么影响。",
    no_decision_substitution: "更有用的是看清什么因素会真正改变你的选择，最终决定仍留在你手里。",
  },
};

export function consultantBoundaryMessages(
  route: ConsultantBoundaryRoute,
  preset: ConsultantPersonaId,
) {
  if (route.decision !== "decline" || route.code === "ordinary_consultation") return [];
  if (route.code === "minor_independent_use") {
    return [
      boundaryLead[route.code],
      "请让监护人或可信任的成年人参与，并联系适合未成年人的专业支持；如果有即时危险，请立即联系当地紧急服务。",
    ];
  }
  return [boundaryLead[route.code], personaContinuation[preset][route.code]];
}
