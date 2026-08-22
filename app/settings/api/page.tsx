"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  MODEL_AGENT_ROLES,
  MODEL_GATEWAY_PRESETS,
  normalizeGatewayBaseUrl,
  type ModelAgentRole,
  type ModelGatewayInput,
} from "@/lib/model-gateway";

type SettingsAgentRole = ModelAgentRole | "atmosphere";
type GatewaySource = "local_file" | "environment" | "none";
type GatewayForm = ModelGatewayInput & { apiKey: string; hasApiKey?: boolean };
type HealthResult = {
  ok: boolean;
  checkedAt?: string;
  code?: string;
  message?: string;
  status?: number;
  model?: string;
  latencyMs?: number;
  requestId?: string;
  checks?: Array<{
    id: "connection" | "chat" | "tool_protocol" | "canvas_protocol";
    label: string;
    ok: boolean;
    code: string;
    message: string;
    status?: number;
    latencyMs?: number;
  }>;
};
type AgentState = {
  role: SettingsAgentRole;
  label?: string;
  source?: GatewaySource;
  enabled: boolean;
  configured: boolean;
  gateway: GatewayForm;
  health: HealthResult | null;
};
type LocalState = {
  localFile: string;
  updatedAt: string;
  agents: Record<ModelAgentRole, AgentState>;
};
type AtmosphereState = {
  localFile: string;
  updatedAt: string;
  isolation?: string;
  agent: AgentState;
};
type ImageGenerationState = {
  configured: boolean;
  enabled: boolean;
  provider: "tokenhub";
  endpoint: string;
  model: "hy-image-v3";
  source: GatewaySource;
  hasApiKey: boolean;
  keyPreview: string;
  localFile?: string;
  health: HealthResult | null;
  usage: {
    date: string;
    attempts: number;
    successes: number;
    unknown: number;
    totalTokens: number;
    dailyLimit: number;
    warningAt: number;
  };
};

const ATMOSPHERE_AGENT = {
  id: "atmosphere" as const,
  label: "氛围观察 Agent",
  description: "独立旁路观察上下文，驱动前端环境变化",
};

const SETTINGS_AGENT_ROLES: Array<{ id: SettingsAgentRole; label: string; description: string }> = [
  ...MODEL_AGENT_ROLES,
  ATMOSPHERE_AGENT,
];
const MODEL_GATEWAY_LOCAL_FILE = ".moodlens/model-gateways.local.json";
const ATMOSPHERE_GATEWAY_LOCAL_FILE = ".moodlens/atmosphere-gateway.local.json";
const IMAGE_GENERATION_LOCAL_FILE = ".moodlens/image-generation.local.json";

function emptyGateway(): GatewayForm {
  return { provider: "custom", baseUrl: "", apiKey: "", model: "" };
}

function emptyAgent(role: SettingsAgentRole): AgentState {
  return { role, enabled: false, configured: false, gateway: emptyGateway(), health: null };
}

function emptyState(): LocalState {
  return {
    localFile: MODEL_GATEWAY_LOCAL_FILE,
    updatedAt: "",
    agents: {
      consultant: emptyAgent("consultant"),
      worksheet: emptyAgent("worksheet"),
      supervision: emptyAgent("supervision"),
    },
  };
}

function emptyAtmosphereState(): AtmosphereState {
  return {
    localFile: ATMOSPHERE_GATEWAY_LOCAL_FILE,
    updatedAt: "",
    agent: emptyAgent("atmosphere"),
  };
}

function emptyImageGenerationState(): ImageGenerationState {
  return {
    configured: false,
    enabled: false,
    provider: "tokenhub",
    endpoint: "https://tokenhub.tencentmaas.com",
    model: "hy-image-v3",
    source: "none",
    hasApiKey: false,
    keyPreview: "",
    localFile: IMAGE_GENERATION_LOCAL_FILE,
    health: null,
    usage: { date: "", attempts: 0, successes: 0, unknown: 0, totalTokens: 0, dailyLimit: 10, warningAt: 8 },
  };
}

function sourceLabel(source: GatewaySource | undefined, role: SettingsAgentRole) {
  if (source === "local_file") return "项目文件";
  if (source === "environment") return role === "atmosphere" ? "ATMOSPHERE_* 环境变量" : ".env.local 环境变量";
  return "未配置";
}

function AgentConfigurationSnapshot({ state, role }: { state: AgentState; role: SettingsAgentRole }) {
  const runtimeStatus = state.enabled && state.health?.ok
    ? "已启用"
    : state.configured
      ? "配置已保存，但未进入运行链路"
      : "未配置";
  return (
    <dl className="apiRuntimeSnapshot" aria-label="当前保存配置与实际运行状态">
      <div><dt>配置来源</dt><dd>{sourceLabel(state.source, role)}</dd></div>
      <div><dt>服务商</dt><dd>{state.gateway.provider || "-"}</dd></div>
      <div><dt>Base URL</dt><dd>{state.gateway.baseUrl || "-"}</dd></div>
      <div><dt>模型</dt><dd>{state.health?.model || state.gateway.model || "-"}</dd></div>
      <div><dt>API Key</dt><dd>{state.gateway.hasApiKey ? "已保存（安全隐藏）" : "未保存"}</dd></div>
      <div><dt>实际运行状态</dt><dd>{runtimeStatus}</dd></div>
      {state.health && <div><dt>检测耗时</dt><dd>{typeof state.health.latencyMs === "number" ? `${state.health.latencyMs} ms` : "-"}</dd></div>}
      {state.health && <div><dt>结果代码</dt><dd>{state.health.code || "-"}</dd></div>}
    </dl>
  );
}

export default function ApiSettingsPage() {
  const [localState, setLocalState] = useState<LocalState>(emptyState);
  const [atmosphereState, setAtmosphereState] = useState<AtmosphereState>(emptyAtmosphereState);
  const [imageGenerationState, setImageGenerationState] = useState<ImageGenerationState>(emptyImageGenerationState);
  const imageApiKeyInputRef = useRef<HTMLInputElement>(null);
  const [checkingImage, setCheckingImage] = useState(false);
  const [drafts, setDrafts] = useState<Record<SettingsAgentRole, GatewayForm>>({
    consultant: emptyGateway(),
    worksheet: emptyGateway(),
    supervision: emptyGateway(),
    atmosphere: emptyGateway(),
  });
  const [selectedRole, setSelectedRole] = useState<SettingsAgentRole>("consultant");
  const [checkingRole, setCheckingRole] = useState<SettingsAgentRole | null>(null);
  const [loadingLocalFiles, setLoadingLocalFiles] = useState(true);
  const [pageError, setPageError] = useState("");

  async function loadLocalFiles() {
    const [gatewayResponse, atmosphereResponse, imageResponse] = await Promise.all([
      fetch("/api/model-gateway", { cache: "no-store" }),
      fetch("/api/atmosphere-gateway", { cache: "no-store" }),
      fetch("/api/image-generation/config", { cache: "no-store" }),
    ]);
    const gatewayBody = await gatewayResponse.json().catch(() => ({})) as LocalState & { error?: string };
    const atmosphereBody = await atmosphereResponse.json().catch(() => ({})) as AtmosphereState & { error?: string };
    const imageBody = await imageResponse.json().catch(() => ({})) as ImageGenerationState & { error?: string };
    if (!gatewayResponse.ok || !gatewayBody.agents) throw new Error(gatewayBody.error || "无法读取本地配置文件");
    if (!atmosphereResponse.ok || !atmosphereBody.agent) throw new Error(atmosphereBody.error || "无法读取氛围 Agent 配置文件");
    if (!imageResponse.ok || !imageBody.usage) throw new Error(imageBody.error || "无法读取混元生图配置文件");
    setLocalState(gatewayBody);
    setAtmosphereState(atmosphereBody);
    setImageGenerationState(imageBody);
    setDrafts({
      consultant: { ...gatewayBody.agents.consultant.gateway, apiKey: "" },
      worksheet: { ...gatewayBody.agents.worksheet.gateway, apiKey: "" },
      supervision: { ...gatewayBody.agents.supervision.gateway, apiKey: "" },
      atmosphere: { ...atmosphereBody.agent.gateway, apiKey: "" },
    });
  }

  useEffect(() => {
    let active = true;
    const loadTimer = window.setTimeout(() => {
      void loadLocalFiles().catch((error) => {
        if (active) setPageError(error instanceof Error ? error.message : "无法读取本地配置文件");
      }).finally(() => {
        if (active) setLoadingLocalFiles(false);
      });
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(loadTimer);
    };
  }, []);

  const selectedAgent = SETTINGS_AGENT_ROLES.find((item) => item.id === selectedRole)!;
  const draft = drafts[selectedRole];
  const stored = selectedRole === "atmosphere" ? atmosphereState.agent : localState.agents[selectedRole];
  const modelGatewayLocalFile = localState.localFile || MODEL_GATEWAY_LOCAL_FILE;
  const atmosphereGatewayLocalFile = atmosphereState.localFile || ATMOSPHERE_GATEWAY_LOCAL_FILE;
  const selectedLocalFile = selectedRole === "atmosphere" ? atmosphereGatewayLocalFile : modelGatewayLocalFile;

  function agentState(role: SettingsAgentRole) {
    return role === "atmosphere" ? atmosphereState.agent : localState.agents[role];
  }

  function updateDraft(next: Partial<GatewayForm>) {
    setDrafts((current) => ({ ...current, [selectedRole]: { ...current[selectedRole], ...next } }));
  }

  function chooseProvider(value: string) {
    const preset = MODEL_GATEWAY_PRESETS.find((item) => item.id === value);
    updateDraft(preset ? { provider: preset.id, baseUrl: preset.baseUrl, model: preset.model } : { provider: "custom" });
  }

  async function checkAndSave() {
    const role = selectedRole;
    const normalized = {
      ...drafts[role],
      baseUrl: normalizeGatewayBaseUrl(drafts[role].baseUrl),
      apiKey: drafts[role].apiKey.trim(),
      model: (drafts[role].model ?? "").trim(),
    };
    setCheckingRole(role);
    setPageError("");
    try {
      const response = await fetch(role === "atmosphere" ? "/api/atmosphere-gateway" : "/api/model-gateway", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(role === "atmosphere"
          ? { modelGateway: normalized }
          : { role, modelGateway: normalized }),
      });
      const body = await response.json().catch(() => ({})) as AgentState & { error?: string; message?: string; code?: string };
      if (!body.role) throw new Error(body.error || "本地配置文件写入失败");
      await loadLocalFiles();
      if (!response.ok) {
        const errorMessage = body.message || body.error || "API 检测未通过，失败结果已保存到项目文件";
        setPageError(`${body.code ? `[${body.code}] ` : ""}${errorMessage}`);
      }
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "本地配置文件写入失败");
    } finally {
      setCheckingRole(null);
    }
  }

  async function clearCurrent() {
    setPageError("");
    try {
      const response = await fetch(
        selectedRole === "atmosphere" ? "/api/atmosphere-gateway" : `/api/model-gateway?role=${selectedRole}`,
        { method: "DELETE" },
      );
      if (!response.ok) {
        const body = await response.json().catch(() => ({})) as { error?: string };
        throw new Error(body.error || "清除失败");
      }
      await loadLocalFiles();
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "清除失败");
    }
  }

  function copyConsultantDraft() {
    setDrafts((current) => ({
      ...current,
      worksheet: { ...current.consultant },
      supervision: { ...current.consultant },
      atmosphere: { ...current.consultant },
    }));
  }

  async function checkAndSaveImageGeneration() {
    const apiKey = imageApiKeyInputRef.current?.value.trim() || "";
    setCheckingImage(true);
    setPageError("");
    try {
      const response = await fetch("/api/image-generation/config", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ apiKey }),
      });
      const body = await response.json().catch(() => ({})) as ImageGenerationState & { error?: string; message?: string; code?: string };
      if (!body.usage) throw new Error(body.error || "混元生图配置写入失败");
      setImageGenerationState(body);
      if (imageApiKeyInputRef.current) imageApiKeyInputRef.current.value = "";
      if (!response.ok) setPageError(`${body.code ? `[${body.code}] ` : ""}${body.message || body.error || "TokenHub 生图检测未通过"}`);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "混元生图配置写入失败");
    } finally {
      setCheckingImage(false);
    }
  }

  async function clearImageGeneration() {
    setPageError("");
    try {
      const response = await fetch("/api/image-generation/config", { method: "DELETE" });
      const body = await response.json().catch(() => ({})) as ImageGenerationState & { error?: string };
      if (!response.ok || !body.usage) throw new Error(body.error || "清除混元生图配置失败");
      setImageGenerationState(body);
      if (imageApiKeyInputRef.current) imageApiKeyInputRef.current.value = "";
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "清除混元生图配置失败");
    }
  }

  return (
    <main className="apiSettingsPage">
      <header className="apiSettingsHeader">
        <div>
          <p className="eyebrow">MoodLens AI · Local file deployment</p>
          <h1>Agent 与混元生图，本地文件配置</h1>
          <p>浏览器提交后，项目服务端会分别检测 API，并写入项目目录中的本地配置文件。TokenHub Key 只留在本机服务端，不会回显到聊天页面。</p>
        </div>
        <nav>
          <Link href="/">返回聊天</Link>
          <Link href="/architecture">查看架构</Link>
        </nav>
      </header>

      <section className="apiSettingsSteps" aria-label="四个 Agent 的本地部署状态">
        {SETTINGS_AGENT_ROLES.map((agent, index) => {
          const state = agentState(agent.id);
          const model = state.health?.model || state.gateway.model || "未指定模型";
          const status = loadingLocalFiles
            ? "正在读取项目文件…"
            : state.enabled && state.health?.ok
              ? `${model} · 已启用`
            : state.health
              ? `${model} · 已保存，检测未通过`
              : state.source === "environment" && state.configured
                ? `${model} · 环境变量，待写入`
                : state.configured
                  ? `${model} · 已保存，待检测`
                  : "未配置";
          return (
            <button
              type="button"
              key={agent.id}
              className={`${selectedRole === agent.id ? "stepSelected" : ""} ${state.enabled && state.health?.ok ? "stepReady" : ""}`}
              onClick={() => setSelectedRole(agent.id)}
            >
              <span>0{index + 1}</span>
              <strong>{agent.label}</strong>
              <small>{status}</small>
            </button>
          );
        })}
      </section>

      <div className="apiSettingsGrid">
        <section className="apiSettingsForm" aria-labelledby="api-form-title">
          <div className="agentRoleTabs" role="tablist">
            {SETTINGS_AGENT_ROLES.map((agent) => (
              <button
                type="button"
                role="tab"
                aria-selected={selectedRole === agent.id}
                className={selectedRole === agent.id ? "active" : ""}
                onClick={() => setSelectedRole(agent.id)}
                key={agent.id}
              >
                {agent.label}
              </button>
            ))}
          </div>
          <div className="sectionHeading">
            <p className="eyebrow">{selectedAgent.id} gateway</p>
            <h2 id="api-form-title">{selectedAgent.label}</h2>
            <small>{selectedAgent.description}</small>
          </div>
          <label>
            <span>服务商</span>
            <select disabled={loadingLocalFiles} value={draft.provider || "custom"} onChange={(event) => chooseProvider(event.target.value)}>
              {MODEL_GATEWAY_PRESETS.map((preset) => <option value={preset.id} key={preset.id}>{preset.label}</option>)}
            </select>
          </label>
          <label>
            <span>Base URL</span>
            <input disabled={loadingLocalFiles} value={draft.baseUrl} onChange={(event) => updateDraft({ baseUrl: event.target.value })} placeholder="https://api.openai.com/v1" />
          </label>
          <label>
            <span>模型名称</span>
            <input disabled={loadingLocalFiles} value={draft.model} onChange={(event) => updateDraft({ model: event.target.value })} placeholder="gpt-4o-mini" />
          </label>
          <label>
            <span>API Key</span>
            <input
              type="password"
              disabled={loadingLocalFiles}
              value={draft.apiKey}
              onChange={(event) => updateDraft({ apiKey: event.target.value })}
              placeholder={stored.gateway.hasApiKey
                ? stored.source === "environment"
                  ? "已在环境变量配置；检测后写入项目文件"
                  : "已保存在项目文件；留空表示保持不变"
                : "sk-..."}
              autoComplete="off"
            />
          </label>
          <div className="apiFormUtility">
            <button type="button" disabled={loadingLocalFiles} onClick={copyConsultantDraft}>将咨询师草稿复制到其它 Agent</button>
          </div>
          <div className="apiFormActions">
            <button type="button" disabled={loadingLocalFiles || checkingRole !== null} onClick={() => void clearCurrent()}>清除当前 Agent</button>
            <button type="button" className="primaryAction" disabled={loadingLocalFiles || checkingRole !== null} onClick={() => void checkAndSave()}>
              {checkingRole === selectedRole ? "检测并写入中…" : "检测并写入项目文件"}
            </button>
          </div>
          <small className="apiPrivacyNote">真实 API Key 保存于 `{selectedLocalFile}`。页面不会回显 Key；该目录已加入 `.gitignore` 和打包排除规则。</small>
          {pageError && <p className="apiPageError" role="alert">{pageError}</p>}
        </section>

        <section className={`apiHealthPanel ${stored.health ? stored.health.ok ? "healthSuccess" : "healthFailure" : ""}`} aria-live="polite" aria-labelledby="api-health-title">
          <div className="sectionHeading">
            <p className="eyebrow">Runtime check</p>
            <h2 id="api-health-title">{selectedAgent.label}运行状态</h2>
          </div>
          {loadingLocalFiles && (
            <div className="healthEmpty">
              <span className="healthIcon">…</span>
              <strong>正在读取项目配置文件</strong>
              <p>正在核对四个 Agent 已保存的模型、检测结果和实际启用状态。</p>
            </div>
          )}
          {!loadingLocalFiles && !stored.health && (
            <div className="healthEmpty">
              <span className="healthIcon">?</span>
              <strong>{stored.source === "environment" ? "发现环境变量配置" : "项目文件中尚无检测结果"}</strong>
              <p>{stored.source === "environment" ? "当前运行时可以使用环境配置；点击检测按钮后，会把它迁移到本地项目文件。" : "点击检测按钮，本地服务端会测试 API 并把配置与结果一起写入项目文件。"}</p>
              <AgentConfigurationSnapshot state={stored} role={selectedRole} />
            </div>
          )}
          {!loadingLocalFiles && stored.health && (
            <div className="healthResult">
              <span className="healthIcon">{stored.health.ok ? "✓" : "!"}</span>
              <strong>{stored.health.ok ? "当前 Agent 已启用" : "当前 Agent 未启用"}</strong>
              <p>{stored.health.message}</p>
              <AgentConfigurationSnapshot state={stored} role={selectedRole} />
              {selectedRole === "consultant" && stored.health.checks?.length === 4 && (
                <div className="consultantCapabilityChecks" aria-label="咨询师 API 四级检测结果">
                  {stored.health.checks.map((check, index) => (
                    <article className={check.ok ? "capabilityPassed" : "capabilityFailed"} key={check.id}>
                      <span>0{index + 1}</span>
                      <div>
                        <strong>{check.label}</strong>
                        <p>{check.message}</p>
                        <code>{check.code}</code>
                      </div>
                    </article>
                  ))}
                </div>
              )}
              <small>文件检测时间：{new Date(stored.health.checkedAt || "").toLocaleString("zh-CN")}</small>
            </div>
          )}
        </section>
      </div>

      <section className="imageApiSettings" aria-labelledby="image-api-title">
        <div className="imageApiSettingsIntro">
          <p className="eyebrow">TokenHub · Local only</p>
          <h2 id="image-api-title">混元情绪意象图</h2>
          <p>固定调用 <code>hy-image-v3</code>。浏览器只提交你勾选的画布编码和视觉方式，原始聊天与证据原句不会发送到生图接口。</p>
        </div>
        <div className="imageApiSettingsForm">
          <label>
            <span>TokenHub API Key</span>
            <input
              ref={imageApiKeyInputRef}
              type="password"
              placeholder={imageGenerationState.hasApiKey ? `${imageGenerationState.keyPreview} · 留空保持不变` : "输入仅授权 hy-image-v3 的 Key"}
              autoComplete="off"
              disabled={checkingImage || loadingLocalFiles}
            />
          </label>
          <div className="apiFormActions">
            <button type="button" disabled={checkingImage || loadingLocalFiles} onClick={() => void clearImageGeneration()}>清除生图配置</button>
            <button className="primaryAction" type="button" disabled={checkingImage || loadingLocalFiles} onClick={() => void checkAndSaveImageGeneration()}>
              {checkingImage ? "检测 TokenHub 中…" : "检测并写入本机"}
            </button>
          </div>
          <small>配置保存在 `{imageGenerationState.localFile || IMAGE_GENERATION_LOCAL_FILE}`，该文件不会进入 Git 或招聘发布包。</small>
        </div>
        <div className={`imageApiSettingsStatus ${imageGenerationState.enabled && imageGenerationState.health?.ok ? "imageApiReady" : ""}`}>
          <strong>{imageGenerationState.enabled ? "生图已启用" : imageGenerationState.configured ? "配置尚未通过检测" : "尚未配置"}</strong>
          <span>{imageGenerationState.health?.message || "填写 TokenHub Key 后先执行无扣费的模型权限检测。"}</span>
          <dl>
            <div><dt>模型</dt><dd>{imageGenerationState.model}</dd></div>
            <div><dt>今日尝试</dt><dd>{imageGenerationState.usage.attempts}/{imageGenerationState.usage.dailyLimit}</dd></div>
            <div><dt>成功</dt><dd>{imageGenerationState.usage.successes}</dd></div>
            <div><dt>用量</dt><dd>{imageGenerationState.usage.totalTokens.toLocaleString("zh-CN")} tokens</dd></div>
          </dl>
          {imageGenerationState.usage.attempts >= imageGenerationState.usage.warningAt && (
            <p role="status">已进入今日用量预警区间；达到 {imageGenerationState.usage.dailyLimit} 次后会停止调用。</p>
          )}
        </div>
      </section>

      <section className="apiLocalRunNote">
        <strong>配置文件</strong>
        <span>{modelGatewayLocalFile}；{atmosphereGatewayLocalFile}；{imageGenerationState.localFile || IMAGE_GENERATION_LOCAL_FILE}。同一项目目录重启后配置会保留；如果重新解压到新目录，出于 API Key 安全考虑不会自动携带旧目录的 `.moodlens`。</span>
      </section>
    </main>
  );
}
