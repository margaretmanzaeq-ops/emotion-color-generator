# MoodLens AI · 单一咨询师作品 Demo

MoodLens 是一个面向 AI 产品经理面试的可审阅源码 Demo。当前唯一用户任务是：围绕一件具体事件或关系互动，通过自我理解对话形成一份可修正的六层情绪结构理解。

## 运行主线

用户消息 → Runtime Harness → 确定性安全/边界门 → 自主咨询师 → 调查工作表 Agent → 整理与画布工具链 → 独立督察 → IndexedDB 调试账本。

- **自主咨询师**是唯一面向用户的 Agent，负责疏导、理解、澄清、推进、暂停、收束和画布交接。
- **调查工作表 Agent**每轮更新证据表，不生成建议或用户话术；咨询师按既定频率读取它。
- **六层理论**是咨询师和工作表 Agent 共同使用的完整工作手册。它作为内在解析结构，不是逐轮问卷，也不是六层覆盖 KPI。
- **独立督察**保持每三轮事后审阅、风险事件即时审阅、含混边界同轮请示和即时危险安全接管；它不改写已发送回复。
- 当前会话和画布保存在浏览器 `localStorage` v11，调试账本保存在 IndexedDB。D1、队列和云端持久化是后续演进，不是本 Demo 已实现能力。

## 面试演示

没有配置模型 API 时，主页会显示“查看内置演示”。也可以直接打开 `/demo`。这是固定、脱敏、只读案例，不调用模型、不写入真实工作区，展示对话、工作表版本、督察检查点、工具轨迹和可展开六层画布。

## 本地启动

需要 Node.js 22.13 或更新版本。

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

环境变量中的模型 API 只由服务端读取。真实新建对话需要配置 `CONSULTANT_API_KEY`、`CONSULTANT_BASE_URL` 和 `CONSULTANT_MODEL`；督察/工作表可使用独立的 `SUPERVISOR_*` 网关。无 API Key 时使用内置案例即可审阅产品闭环。

主页右上角的“模型 API”可以打开配置弹窗；完整的本地部署与连通性检测页在 `/settings/api`。内置了 OpenAI、DeepSeek、通义千问、智谱 GLM、Kimi、硅基流动、OpenRouter 和 Ollama，也支持自定义 Base URL。点击“检测并保存”会通过项目自己的 `/api/model-gateway` 发送一次最小请求，只有成功后才保存到当前浏览器。聊天、工作表和督察统一使用三个本地 API 入口：`/api/chat`、`/api/worksheet`、`/api/supervision`，不依赖在线转接部署。服务端仍可用环境变量提供默认网关；请求级配置不会回退发送服务端密钥到自定义地址。

## 作品审阅入口

- `/`：唯一的自我理解对话入口、人格设置、可修正画布。
- `/demo`：无 API Key 的固定只读招聘演示。
- `/architecture`：七段 Harness 主链路、运行时合同和当前工具路径。
- `/prd`：当前产品、已实现边界、质量指标和演进路线。
- `/debug`：本机 IndexedDB 调试账本。

## 验证与打包

```powershell
npm test
npm run lint
npm run build
npm run demo:package
```

`demo:package` 会生成 `releases/moodlens-ai-product-manager-demo-v1.zip` 和 `releases/moodlens-ai-product-manager-demo-v1.sha256`。压缩包是可审阅源码包，排除密钥、依赖目录、构建缓存、日志、私有全文材料、旧压缩包、D1/Drizzle 脚手架和个人临时目录。

## 明确不在当前版本

当前不提供直接记录入口、角色扮演模式、诊断、治疗、现实行动代办、长期画像、跨设备同步、云端持久化或把模型猜测当成事实的能力。用户在普通聊天中提出“让 AI 扮演某人”时，仍由普通咨询师按边界处理，不创建虚构场景。

## 产品边界

MoodLens 是自我整理工具，不是医疗、诊断、治疗或即时危机处置服务。编码是可撤回的暂时理解，始终保留用户证据、理论依据和修改入口。遇到即时人身危险，应联系身边可信任者、当地紧急服务或急诊。
