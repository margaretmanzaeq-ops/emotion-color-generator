# WHO 2024 LMM 健康伦理来源卡片审核单

## 本批范围

- 来源：WHO 2024《Ethics and governance of artificial intelligence for health: Guidance on large multi-modal models》
- 来源版本：`who-2024-lmm-health`
- 卡片版本：`0.1-draft-01`
- 数量：11
- 状态：全部为 `draft`，尚未编译进运行时规则

## 审核原则

1. 原文是面向健康领域 LMM 的治理指导，不等同于对 MoodLens 的直接产品认证。
2. 卡片中的中文原则是面向当前产品的解释，需要独立审核其适用性和强度。
3. `hard_constraint` 只表示候选执行强度；在人工批准前不会进入服务端校验。
4. WHO 来源只能支持 AI 治理边界，不能支持具体心理编码、访谈动作或治疗技术。

## 候选卡片

| 卡片 | 候选强度 | 主要落点 | 审核关注 |
| --- | --- | --- | --- |
| `who-human-control-autonomy` | hard | 用户控制、非诊断 | “医疗决定”如何转译到自我整理产品 |
| `who-explain-ai-role-for-consent` | hard | AI 身份与知情 | 首次提示是否足够、何时需要再次提示 |
| `who-intelligible-limits-before-use` | operational | 可理解性 | 哪些内部信息应该公开、哪些不应公开 |
| `who-human-supervision-and-redress` | hard | 纠正与撤回 | 现有画布修正是否满足可追溯要求 |
| `who-monitor-disparate-effects` | operational | 分组评测 | 需要记录哪些群体变量，如何避免再识别 |
| `who-never-trust-fluent-output-alone` | hard | 事实与证据校验 | 是否覆盖引用、因果和编码三类输出 |
| `who-sensitive-chat-data-is-not-ephemeral` | hard | 第三方数据边界 | 需核对 DeepSeek 实际数据条款后才能定稿 |
| `who-disclose-generated-not-human` | operational | 角色扮演身份 | 持续可见标识的具体界面形式 |
| `who-bounded-tasks-before-expansion` | operational | 新能力准入 | 是否作为所有 Harness 插件的强制准入门槛 |
| `who-human-in-loop-for-high-impact-output` | hard | 高影响写入 | 哪些输出属于“高影响”需要列成白名单 |
| `who-post-release-audit-by-user-group` | operational | 上线后评测 | 可公开报告的最小粒度和隐私阈值 |

## 本批不处理

- 具体心理访谈方法与对话措辞
- 危机识别和转介的细化规则
- 未成年人使用政策
- 临床诊断、治疗或处方建议
- WHO 指导中面向政府监管的全部制度性要求

这些主题需要分别由访谈方法资料、危机与未成年人专门规范以及实际法律要求补充，不能从本文件单独推出。
