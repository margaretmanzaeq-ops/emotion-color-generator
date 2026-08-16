# 情绪编码知识域

这里是 MoodLens 情绪图层编码体系的项目内唯一来源。它回答“用户表达可以被记录为什么”，不决定 AI 下一轮如何回应；对话动作、安全边界和专业资料保存在相邻的 `knowledge/dialogue/`。

## 目录职责

- `manuals/`：人工维护的模型、编码手册、组合规则、颜色原则和可视化操作规范。
- `sources/`：支撑编码体系的文献索引与研究笔记；不存放论文 PDF 或抽取全文。
- `generated/`：由脚本生成、供人工检查的派生文档，不作为人工编辑入口。
- `private-sources/`：未来如需保留受限全文，只能放在这里；该目录被 Git 忽略。

## 生成链

```text
manuals/emotion_layers_codebook_v0.1.md
  -> scripts/generate-emotion-color-codebook.mjs
  -> app/color-codebook.json
  -> scripts/generate-emotion-ontology.mjs
  -> app/emotion-ontology.json
```

运行：

```powershell
npm run ontology:generate
```

`app/color-codebook.json` 和 `app/emotion-ontology.json` 都是运行时产物。修改编码名称、定义或编号时，应先修改 `manuals/` 中的手册，再重新生成并运行测试。

## 与专业对话知识的边界

1. 编码体系定义信息域、受控词表、层级和组合边界。
2. 专业对话资料可以决定何时询问、暂缓、验证或撤回编码，但不能直接改写编码定义。
3. 用户原话是编码证据；专业资料和模型回复都不能反向成为用户状态证据。
4. 两个知识域分别审核和版本化，只通过运行时接口连接。

迁移前资料仍保留在 `D:\123\写作\research\literature\emotion-hierarchy` 作为只读备份。确认新管线稳定后，也不需要把其中的 PDF 复制进应用仓库。
