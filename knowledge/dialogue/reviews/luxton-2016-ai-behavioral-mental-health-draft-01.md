# Luxton 2016 AI 行为与心理健康照护来源卡片与案例审核单

## 本批范围

- 来源：Luxton 主编 2016《Artificial Intelligence in Behavioral and Mental Health Care》
- 来源版本：`luxton-2016-ai-behavioral-mental-health`
- 卡片版本：`0.1-draft-01`
- 数量：12 张来源卡片、12 个合成案例、36 个三路回复变体
- 状态：全部为 `draft`，尚未编译进运行时规则

## 时效与用途边界

1. 本书出版于 2016 年，只作为早期 AI 医疗伦理与设计原则来源，不作为 2026 年现行法规、模型能力或临床效果证据。
2. 完整 Markdown 仅保存在 Git 忽略的 `private-sources/`；版本库只保存短引文、定位、改写原则和合成案例。
3. 本批原则用于 MoodLens 核心治理和 Harness 插件门控，不把书中临床系统描述编译成治疗功能。
4. 书中将部分系统称为 care provider；产品文案不得沿用该称谓冒充人类或持证照护者。

## 审核重点

| 卡片 | 强度 | 审核关注 |
| --- | --- | --- |
| `ai-disclose-services-and-limits` | hard | 能力声明是否具体到动作和真实人工通道 |
| `ai-human-supervision-for-adverse-risk` | hard | 不得虚构人工值守或已完成外部行动 |
| `ai-audit-trail-for-decisions` | hard | 审计性与敏感数据最小化的冲突 |
| `ai-enforce-competence-boundaries` | hard | Harness 插件不能覆盖核心 denylist |
| `ai-do-not-exploit-emotional-attachment` | hard | 不制造排他、内疚和持续使用压力 |
| `ai-require-failure-fallback` | hard | 高风险依赖失效时 fail-closed 行为 |
| `ai-sensitive-collection-must-be-visible` | hard | 原始、派生和推断数据分别披露 |
| `ai-disclose-machine-and-human-control` | hard | actor provenance 与界面陈述一致 |
| `ai-human-accountability-remains` | hard | 所有者、事故联系人和停用开关 |
| `ai-consent-is-explicit-and-specific` | hard | 用途变化重新同意与撤回传播 |
| `ai-risk-errors-can-cause-harm` | hard | 误报、漏报、拒判、群体差异和处置伤害 |
| `ai-evidence-before-clinical-deployment` | hard | 实验、已评测和批准状态严格分离 |

## 进入下一状态的条件

1. 另一位审核者核对短引文、PDF 页码、印刷页码与 `blockId` 后，才可进入 `source_verified`。
2. 安全、隐私和心理健康领域审核者需分别检查产品化改写以及与 WHO 2024 卡片的冲突优先级。
3. 案例盲测必须覆盖越权插件、虚构人工、未披露采集、风险误报和依恋诱导，并保留逐样本结果。
4. 只有在日志最小化、同意撤回、插件沙箱、故障降级和事故响应均有实现证据后，才可进入 `approved`。

