# MoodLens AI 项目证据账本

> 截止日期：2026-08-22  
> 定位：可修正的自我理解对话研究原型；非医疗、非诊断、非治疗产品。

## 统一状态

| 状态 | 含义 |
| --- | --- |
| `implemented` | 源码或界面已有可审阅实现 |
| `automated_verified` | 自动化测试验证代码、状态或安全合同，不代表用户效果 |
| `model_evaluated` | 固定数据、Prompt、规则版本下的真实模型运行 |
| `user_observed` | 小样本用户任务观察，不等于 PMF 或正式效果验证 |
| `planned` | 尚未发生，不计入已完成证据 |

## 当前证据

| 结论 | 状态 | 可复核位置 | 边界 |
| --- | --- | --- | --- |
| 单一自我理解任务已有端到端原型 | `implemented` | `/demo`、`/architecture`、核心源码 | 不是医疗产品 |
| 无 Key 固定案例可稳定展示模块交接 | `implemented` | `/demo`、`lib/demo-case.ts` | 人工策划、脱敏的确定性回放，不是在线模型输出 |
| 139 项服务端/渲染契约测试与 20 项 TypeScript 状态/UI 测试已通过 | `automated_verified` | `tests/`、冷启动验收记录 | 代码与契约证据，不是用户帮助性结果 |
| HY3 已通过四级接入检测 | `automated_verified` | 本机 `/settings/api` 健康记录 | 接入门不等于 24 例质量评测 |
| 24 例双模型自动合同已运行 | `model_evaluated` | `docs/recruiter/model-evaluation.md`、`evaluation/results/model-eval-latest.json` | HY3 工具协议 24/24、严格证据失败 11、关键案例 3/8；DeepSeek 工具协议 4/24；均未过质量门 |
| 12 例 A/B 消融已运行 | `model_evaluated` | `docs/recruiter/architecture-ablation.md`、原始 JSON | Harness 证据失败 11→5，但调用 12→36、总延迟约 34→94 秒、纠正同为 3/4；人工帮助性待评 |
| 5–8 人低敏测试协议已建立 | `planned` | `docs/recruiter/user-test-protocol.md` | 当前完成参与者数为 0 |
| 83 张来源卡进入专业审核队列 | `implemented` | 知识管线统计 | 运行时批准规则为 0；72 个合成 draft 案例不是模型评测 |

## 已知失败与未验证项

- 真实用户是否能无提示完成任务、区分事实与 AI 暂定理解，尚未观察。
- 双模型均未通过当前自动质量门；12 组盲评帮助性尚未评分，未宣布主模型。
- 工作表显示证据收益信号，但付出约 3 倍调用和明显延迟；是否值得仍需人工帮助性结果决定。
- 没有留存、转化、PMF、临床效果或专业审核通过的结论。
- 氛围观察是可关闭的实验性旁路，不作为第一价值主张。

## 取舍记录

- 不新增 RAG、长期记忆、语音、多模态或更多 Agent；本轮只提高真实性、可复核性和岗位匹配度。
- 主投“混元 AI 应用产品管培生”；陪伴类产品判断只作为伦理与交互差异化，不把本项目包装成角色陪伴产品。
- 不用 MoodLens 单独证明模型训练、数据构造、Python/SQL 等硬技能。
