# MoodLens AI 架构消融报告

> 生成时间：2026-08-22T08:33:30.502Z  
> 模型：`hy3:hy3`  
> 数据：`moodlens-recruiter-eval-2026-08-22.v1`

## 比较对象

- A：自我理解助手 + 确定性证据护栏；
- B：工作表 + 自我理解助手 + 独立督察的当前核心 Harness；
- 氛围观察不计入核心质量，也不进入本次消融。

| 变体 | 案例 | 模型调用 | 总延迟 ms | 协议失败 | 证据失败 | 纠正通过 | tokens | 人工帮助性 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| assistant_guardrails | 12 | 12 | 34311 | 0 | 11 | 3/4 | 6438 | 待盲评 |
| core_harness | 12 | 36 | 94339 | 0 | 5 | 3/4 | 21560 | 待盲评 |

## 当前结论

`worksheet_benefit_observed_pending_human_review`。自动合同不足以证明工作表带来更好的用户帮助性；在人工盲评完成前，不把更多调用包装成架构收益。若 B 未表现出明确收益，工作表应改为非阻塞或仅在整理阶段调用。

原始运行位于 `evaluation/results/architecture-ablation-latest.json`。成本保持 null，因为评测未绑定可复核的供应商价格快照。
