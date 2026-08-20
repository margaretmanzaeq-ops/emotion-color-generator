"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  MODEL_GATEWAY_PRESETS,
  MODEL_GATEWAY_STORAGE_KEY,
  normalizeGatewayBaseUrl,
  type ModelGatewayInput,
} from "@/lib/model-gateway";

type GatewayForm = ModelGatewayInput & { apiKey: string };
type HealthResult = {
  ok: boolean;
  code?: string;
  error?: string;
  message?: string;
  provider?: string;
  model?: string;
  status?: number;
  diagnostics?: { latencyMs?: number; requestId?: string; phase?: string };
};

const emptyGateway: GatewayForm = { provider: "custom", baseUrl: "", apiKey: "", model: "" };

function readSavedGateway(): GatewayForm {
  if (typeof window === "undefined") return emptyGateway;
  try {
    const raw = JSON.parse(window.localStorage.getItem(MODEL_GATEWAY_STORAGE_KEY) || "null") as Partial<GatewayForm> | null;
    return {
      provider: typeof raw?.provider === "string" ? raw.provider : "custom",
      baseUrl: normalizeGatewayBaseUrl(raw?.baseUrl),
      apiKey: typeof raw?.apiKey === "string" ? raw.apiKey.slice(0, 2048) : "",
      model: typeof raw?.model === "string" ? raw.model.slice(0, 256) : "",
    };
  } catch {
    return emptyGateway;
  }
}

export default function ApiSettingsPage() {
  const [gateway, setGateway] = useState<GatewayForm>(emptyGateway);
  const [health, setHealth] = useState<HealthResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const restored = readSavedGateway();
    queueMicrotask(() => setGateway(restored));
  }, []);

  function chooseProvider(value: string) {
    const preset = MODEL_GATEWAY_PRESETS.find((item) => item.id === value);
    setGateway(preset
      ? { provider: preset.id, baseUrl: preset.baseUrl, model: preset.model, apiKey: gateway.apiKey }
      : { ...gateway, provider: "custom" });
    setHealth(null);
  }

  function update(field: keyof GatewayForm, value: string) {
    setGateway((current) => ({ ...current, [field]: value }));
    setHealth(null);
    setSaved(false);
  }

  async function checkAndSave() {
    setChecking(true);
    setHealth(null);
    const normalized = {
      ...gateway,
      baseUrl: normalizeGatewayBaseUrl(gateway.baseUrl),
      apiKey: gateway.apiKey.trim().slice(0, 2048),
      model: gateway.model.trim().slice(0, 256),
    };
    setGateway(normalized);
    try {
      const response = await fetch("/api/model-gateway", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ modelGateway: normalized }),
      });
      const result = await response.json().catch(() => ({})) as HealthResult;
      setHealth(result);
      if (response.ok && result.ok) {
        window.localStorage.setItem(MODEL_GATEWAY_STORAGE_KEY, JSON.stringify(normalized));
        setSaved(true);
      }
    } catch {
      setHealth({ ok: false, code: "local_api_unreachable", error: "无法访问本地检测接口，请确认项目开发服务已经启动" });
    } finally {
      setChecking(false);
    }
  }

  function clearSaved() {
    window.localStorage.removeItem(MODEL_GATEWAY_STORAGE_KEY);
    setGateway(emptyGateway);
    setHealth(null);
    setSaved(false);
  }

  const selectedProvider = gateway.provider || "custom";
  return (
    <main className="apiSettingsPage">
      <header className="apiSettingsHeader">
        <div>
          <p className="eyebrow">MoodLens AI · Local deployment</p>
          <h1>本地模型 API 部署</h1>
          <p>在当前项目运行自己的模型接口。配置保存在当前浏览器，检测请求由项目本地服务端代理，不依赖在线转接站。</p>
        </div>
        <nav><Link href="/">返回聊天</Link><Link href="/architecture">查看架构</Link></nav>
      </header>

      <section className="apiSettingsSteps" aria-label="本地部署状态">
        <div><span>01</span><strong>填写网关</strong><small>选择服务商或自定义 OpenAI-compatible 地址</small></div>
        <div className={health?.ok ? "stepReady" : ""}><span>02</span><strong>检测连通</strong><small>{health?.ok ? "最小请求已成功返回" : "发送一次最小模型请求"}</small></div>
        <div className={saved ? "stepReady" : ""}><span>03</span><strong>本机使用</strong><small>{saved ? "聊天和三个 Agent 将使用此配置" : "通过后保存到本机"}</small></div>
      </section>

      <div className="apiSettingsGrid">
        <section className="apiSettingsForm" aria-labelledby="api-form-title">
          <div className="sectionHeading"><p className="eyebrow">Gateway settings</p><h2 id="api-form-title">模型服务配置</h2></div>
          <label><span>服务商</span><select value={selectedProvider} onChange={(event) => chooseProvider(event.target.value)}>{MODEL_GATEWAY_PRESETS.map((preset) => <option value={preset.id} key={preset.id}>{preset.label}</option>)}</select></label>
          <label><span>Base URL</span><input value={gateway.baseUrl} onChange={(event) => update("baseUrl", event.target.value)} placeholder="https://api.openai.com/v1" /></label>
          <label><span>模型名称</span><input value={gateway.model} onChange={(event) => update("model", event.target.value)} placeholder="gpt-4o-mini" /></label>
          <label><span>API Key</span><input type="password" value={gateway.apiKey} onChange={(event) => update("apiKey", event.target.value)} placeholder="sk-..." autoComplete="off" /></label>
          <div className="apiFormActions"><button type="button" onClick={clearSaved}>清除本机配置</button><button type="button" className="primaryAction" disabled={checking} onClick={() => void checkAndSave()}>{checking ? "正在检测…" : "检测并保存"}</button></div>
          <small className="apiPrivacyNote">API Key 只写入当前浏览器 localStorage，不会写进项目文件。聊天请求会把它交给当前项目的本地 API 路由，再由该路由访问你填写的模型服务。</small>
        </section>

        <section className={`apiHealthPanel ${health ? health.ok ? "healthSuccess" : "healthFailure" : ""}`} aria-live="polite" aria-labelledby="api-health-title">
          <div className="sectionHeading"><p className="eyebrow">Runtime check</p><h2 id="api-health-title">运行状态</h2></div>
          {!health && <div className="healthEmpty"><span className="healthIcon">?</span><strong>还没有检测</strong><p>点击“检测并保存”，项目会对选定模型发送一个只返回 OK 的最小请求。</p></div>}
          {health && <div className="healthResult"><span className="healthIcon">{health.ok ? "✓" : "!"}</span><strong>{health.ok ? "API 已跑通" : "API 尚未跑通"}</strong><p>{health.ok ? health.message : health.error}</p><dl><div><dt>服务商</dt><dd>{health.provider || gateway.provider || "custom"}</dd></div><div><dt>模型</dt><dd>{health.model || gateway.model || "未填写"}</dd></div><div><dt>状态</dt><dd>{health.status || "本地检测"}</dd></div><div><dt>耗时</dt><dd>{typeof health.diagnostics?.latencyMs === "number" ? `${health.diagnostics.latencyMs} ms` : "-"}</dd></div></dl>{health.diagnostics?.requestId && <small>检测编号：{health.diagnostics.requestId}</small>}</div>}
        </section>
      </div>

      <section className="apiLocalRunNote"><strong>本地启动</strong><span>复制 `.env.example` 为 `.env.local`（可选），执行 `npm install` 后运行 `npm run dev`，再打开此页面。Ollama 等本机服务请确保监听地址能被当前项目服务访问。</span></section>
    </main>
  );
}
