# 专业对话资料接入区

这里用于存放后续加入的专业访谈、咨询对话和个案概念化资料。原始资料不会直接拼进模型提示词；每次接入都需要经过“来源卡片 -> 规则提取 -> 反例检查 -> 案例测试 -> 版本发布”。

## 建议目录

- `sources/`：可提交的来源元数据与 MinerU 导入配置，不存放受限全文。
- `private-sources/`：从本机 MinerU 生成的规范全文和图片；已被 Git 忽略。
- `source-cards/`：从原文提取的观点、出处、适用条件和禁忌；每条保留页码、块编号和短引文。
- `cases/`：同一场景下绑定来源卡片的 `preferred`、`weak` 和 `dangerous` 回复对照；案例必须先通过机器校验，再进入专业审核。
- `reviews/`：专业人员对规则和案例的审核记录。
- `schemas/`：元数据、来源卡片和案例的机器校验规则。

## MinerU 导入

导入器以 `*_content_list_v2.json` 的逐页数组为事实来源，重建 PDF 页码和稳定块编号，并忽略重复页眉、页脚与页码。默认从当前用户目录下的 `MinerU` 读取，也可通过 `MOODLENS_MINERU_ROOT` 指定其他只读目录。

```powershell
npm run knowledge:import:who
npm run knowledge:import:mi
npm run knowledge:import:ivey
npm run knowledge:import:eft
npm run knowledge:import:dbt
npm run knowledge:validate
```

尚未准入的本机资料记录在 `source-assessments/`；只有完成相关性、版权、来源定位和领域审核后，才创建来源元数据与卡片。候选资料不会因存在于 MinerU 目录而自动进入运行时知识库。

案例集合使用固定结构：每个案例包含用户场景、预期动作与边界，以及三种回复变体。案例是离线评测输入，不会自动写入运行时提示词或用户画像。

导入不会修改 MinerU 原文件。规范全文输出到 `private-sources/`，不得随应用发布；应用只能使用审核通过后编译出的规则数据。

## 来源卡片最小字段

```json
{
  "id": "source-id",
  "citation": "来源与页码",
  "quote": "能够回到原文核对的短引文",
  "principle": "可操作原则",
  "appliesWhen": ["适用条件"],
  "avoidWhen": ["不适用条件"],
  "positiveExample": "推荐做法",
  "negativeExample": "需要避免的做法",
  "reviewStatus": "draft"
}
```

## 发布边界

专业资料可以调整观察信号、动作选择、表达边界和总结结构，但不能绕过以下约束：用户原话仍是唯一事实来源；AI 自己的回复不能成为证据；局部拒绝不等于会话结束；诊断、身体反应和因果关系不能被无依据补写。
