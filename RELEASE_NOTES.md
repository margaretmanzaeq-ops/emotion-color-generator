# MoodLens AI 招聘投递包

- 版本：moodlens-ai-recruiter-demo-2026-08-22
- 定位：可修正的自我理解对话研究原型（非医疗）
- 默认入口：/demo
- 证据账本：/evidence 与 docs/recruiter/
- 固定 Demo：人工策划、脱敏、无 Key 的确定性回放
- 模型结果：HY3 与 DeepSeek 均未通过当前自动质量门；未隐藏失败
- 用户测试：协议已建立，实际完成 0/5–8 人
- 安全：不包含 .env.local、.moodlens、API Key、真实用户对话、私有全文或待审核来源卡

发布包的 npm test 覆盖公开源码与公开测试；私有知识管线及其测试因分发边界不在包内。
