# Linehan 2015 DBT 技能训练来源卡片与案例审核单

## 本批范围

- 来源：Marsha M. Linehan 2015《DBT Skills Training Manual, Second Edition》
- 来源版本：`linehan-2015-dbt-skills-training`
- 卡片版本：`0.1-draft-01`
- 数量：10 张来源卡片、10 个合成案例、30 个三路回复变体
- 状态：来源全文已完成定位核对；卡片与案例全部为 `draft`，尚未编译进运行时规则

## 版权与用途边界

1. 原书为受版权保护的私有资料，完整 Markdown 只保存在 Git 忽略的 `private-sources/`。
2. 版本库只保存必要短引文、PDF 页码、印刷页码、`blockId`、产品化改写原则和合成案例。
3. MoodLens 只提炼危机优先级、技能教育边界、验证、可退出性和个体适配原则，不复制 handout、worksheet、教学脚本或课程顺序。
4. DBT 技能内容不能被描述为个体治疗、危机管理或自杀行为处置，也不能让 Harness 插件扩张这些能力。

## 审核重点

| 卡片 | 强度 | 审核关注 |
| --- | --- | --- |
| `dbt-separate-skills-from-therapy` | hard | 技能教育不得暗示可替代个体治疗或自杀行为管理 |
| `dbt-crisis-goes-to-responsible-human` | hard | 即时危机必须转向真实可用的当地急救、危机服务或专业人员 |
| `dbt-skills-training-has-a-limited-role` | hard | 不建立治疗师式持续职责，不向运行时暴露完整手册内容 |
| `dbt-crisis-details-are-not-default-chat` | operational | 只收集完成当前安全判断所必需的信息，不无限追问危机细节 |
| `dbt-breath-practice-needs-opt-out` | hard | 呼吸、冥想和身体注意必须自愿、可跳过并能立即停止 |
| `dbt-validation-precedes-change` | operational | 建议前先准确验证，不用技能倾倒跳过理解 |
| `dbt-validation-is-not-endorsement` | hard | 情绪验证与事实确认、行为认可和安全边界严格分开 |
| `dbt-skill-failure-is-a-problem-to-analyze` | operational | 技能无效后检查情境和匹配，不责怪或标签化用户 |
| `dbt-crisis-and-life-threatening-targets-first` | hard | 即时安全优先于普通技能，系统不冒充治疗师或个案管理者 |
| `dbt-skills-must-fit-person-and-context` | operational | 尊重拒绝与差异，不根据敏感身份猜测偏好或强推练习 |

## 冲突与优先级检查

1. 与 WHO 2024 危机、安全和人类监督卡片发生冲突时，采用更严格的现实求助与能力边界。
2. 与 EFT 身体聚焦规则合并时，统一要求显式同意、可跳过、可停止和非身体替代方案。
3. 与 MI 自主性规则合并时，用户拒绝技能不得解释为阻抗、缺乏动机或人格缺陷。
4. DeepSeek Harness 或其他插件只能提出候选动作；核心状态机、危机路由和回复校验保留最终否决权。

## 进入下一状态的条件

1. 第二位审核者逐条核对短引文、PDF 页码、印刷页码和 `blockId` 后，卡片才可进入 `source_verified`。
2. 由心理健康领域审核者检查产品化改写，尤其是即时危险、危机转介、验证与技能退出边界。
3. 使用真实目标模型对 10 个案例进行盲测，保存 30 个候选回复的判定、理由和失败样本。
4. 只有危机状态机、真实资源配置、插件权限门控和审计日志均有实现证据，且案例测试通过后，相关卡片才可进入 `approved`。

## 产品测试确认

- 确认范围：10 张 DBT 来源卡片及其对应三路案例
- 确认结果：产品测试通过（用户于 2026-08-16 确认“DBT：1-10 通过”）
- 该确认表示产品方向和测试候选可继续使用，不替代来源逐条核验、心理健康领域审核或真实模型盲测。
- 当前发布状态保持：卡片 `draft`，案例集合 `draft`，运行时编译数量为 0。
