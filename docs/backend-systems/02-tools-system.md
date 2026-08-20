# 当前工具与确定性能力

## 实际调用路径

| 路径 | 工具/服务 | 开放条件 | 副作用 |
| --- | --- | --- | --- |
| 咨询师普通轮 | `request_emotion_canvas`、编码质疑交互 | 咨询师判断适合整理或用户讨论词条 | 只请求交接，不自行完成全量编码 |
| 完成工具链 | `record_emotion_clues` | checkpoint、finish 或主动交接 | 建立带用户原话的证据线索 |
| 完成工具链 | `search_emotion_codebook` | 已有待判断线索 | 在同层手册中只读召回候选，不把排名当结论 |
| 完成工具链 | `select_theory_codes` | 候选和证据均存在 | 选择、替换、移除或 abstain；受白名单约束 |
| 完成工具链 | `compose_emotion_summary` | 候选处理完成 | 生成证据绑定的阶段/最终整理 |
| 工作表 | `/api/worksheet` | 每个有效用户轮次 | 更新结构化证据表，不生成建议 |
| 督察 | `request_supervision_consult`、scheduled review | 含混边界或三轮/风险调度 | 结构化决定和一次性检查点 |

`propose_user_preference` 已从当前工具说明和运行主线删除。人格在新对话开始前由用户设置并锁定。

## 确定性 Harness

即时安全预检、职能边界、材料路由、上下文预算、证据白名单、用户暂停/拒绝/结束语义、调用次数限制、summary 证据校验和 stale checkpoint 丢弃均属于模型外能力。

## 核心原则

- 工作表 `open` 只表示尚无证据，不是必须追问的任务。
- 普通轮允许只做疏导、理解或降低表达负担。
- 六层覆盖只评价整理与画布质量，不是普通对话 KPI。
- 每次画布写入都必须能回到当前 conversationId 的用户证据。
- 工具失败有有限重试或保留原状态的降级，不允许无限循环。
