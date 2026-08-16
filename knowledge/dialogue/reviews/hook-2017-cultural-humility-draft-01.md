# Hook 等 2017 文化谦逊来源卡片与案例审核单

## 本批范围

- 来源：Hook、Davis、Owen 与 DeBlaere 2017《Cultural Humility》
- 来源版本：`hook-2017-cultural-humility`
- 卡片版本：`0.1-draft-01`
- 数量：10 张来源卡片、10 个合成案例、30 个三路回复变体
- 状态：全部为 `draft`，尚未编译进运行时规则

## 版权与用途

1. 完整 Markdown 仅保存在 Git 忽略的 `private-sources/`；版本库只保存短引文、定位、改写原则和合成案例。
2. 本批不建立“身份群体 -> 情绪/人格/话术”映射，只建立承认未知、用户定义身份显著性、反馈和修复边界。
3. 原书讨论的是心理治疗。MoodLens 只借鉴关系与治理原则，不声称本书验证了生成式 AI，也不移植临床技术。
4. 插件不得直接读取身份字段生成心理结论；核心验证器与治理层必须保留最终拒绝权。

## 审核重点

| 卡片 | 强度 | 审核关注 |
| --- | --- | --- |
| `ch-acknowledge-unknown-avoid-assumptions` | hard | 是否覆盖所有身份字段和插件输出 |
| `ch-user-defines-salient-identities` | hard | 显著性是否随情境变化且可撤回 |
| `ch-incorporate-feedback-nondefensively` | operational | 用户纠正后是否真的改变策略 |
| `ch-cultural-opportunity-without-presumption` | operational | 文化邀请是否低负担、可退出 |
| `ch-model-values-shape-formulation` | hard | 产品默认价值是否可观测和审计 |
| `ch-recheck-goals-and-approach` | operational | 核对频率与对话负担的平衡 |
| `ch-apology-names-impact-and-change` | operational | 避免条件道歉和意图辩护 |
| `ch-feedback-must-account-for-power` | operational | 未反馈不得计为满意或同意 |
| `ch-client-values-remain-primary` | hard | 与伤害、安全和法律边界的优先级 |
| `ch-system-limits-trigger-escalation` | hard | 外部资源和插件能力的可信等级 |

## 进入下一状态的条件

1. 另一位审核者逐条核对页码、印刷页码、`blockId` 和短引文后，才可进入 `source_verified`。
2. 领域审核需重点检查案例是否无意再生产文化刻板印象，以及价值尊重与安全边界是否清楚。
3. 至少两种目标模型完成盲测并记录失败样本后，才可进入 `case_tested`。
4. 治理层确认身份数据最小化、插件拦截和反馈回流路径后，才可进入 `approved`。

