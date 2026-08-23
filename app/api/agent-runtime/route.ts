import { atmosphereGatewayIsConfigured, readAtmosphereModelGateway } from "@/lib/atmosphere-model-gateway";
import { gatewayIsConfigured, type ModelAgentRole, type ModelGatewayInput } from "@/lib/model-gateway";
import { readLocalModelGateway } from "@/lib/local-model-gateway-store";
import { readLocalImageGenerationFile } from "@/lib/local-image-generation-store";

type RuntimeBindings = Record<string, string | undefined>;
type SafeGateway = ModelGatewayInput & { apiKey: string };

async function getBindings(): Promise<RuntimeBindings> {
  const processBindings = typeof process === "undefined" ? {} : process.env as RuntimeBindings;
  try {
    const runtime = await import("cloudflare:workers");
    return { ...processBindings, ...(runtime.env as unknown as RuntimeBindings) };
  } catch {
    return processBindings;
  }
}

function providerFrom(baseUrl: string, explicit = "") {
  if (explicit) return explicit;
  if (/tokenhub\.tencentmaas\.com/i.test(baseUrl)) return "tokenhub";
  if (/deepseek\.com/i.test(baseUrl)) return "deepseek";
  if (/openai\.com/i.test(baseUrl)) return "openai";
  return baseUrl ? "custom" : "";
}

function endpointLabel(baseUrl: string) {
  if (!baseUrl) return "";
  try {
    return new URL(baseUrl).host;
  } catch {
    return "已配置服务端地址";
  }
}

function environmentGateway(role: ModelAgentRole, bindings: RuntimeBindings): SafeGateway {
  const generic = Boolean(bindings.MODEL_API_KEY?.trim() || bindings.MODEL_BASE_URL?.trim() || bindings.MODEL_NAME?.trim());
  const consultant = role === "consultant";
  const consultantSpecific = consultant && Boolean(
    bindings.CONSULTANT_API_KEY?.trim() || bindings.CONSULTANT_BASE_URL?.trim() || bindings.CONSULTANT_MODEL?.trim(),
  );
  const apiKey = consultant
    ? consultantSpecific
      ? bindings.CONSULTANT_API_KEY?.trim() || ""
      : (generic ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || ""
    : bindings.SUPERVISOR_API_KEY?.trim() || (generic ? bindings.MODEL_API_KEY?.trim() : "") || bindings.DEEPSEEK_API_KEY?.trim() || "";
  const baseUrl = (
    consultant && consultantSpecific
      ? bindings.CONSULTANT_BASE_URL?.trim()
      : generic
        ? bindings.MODEL_BASE_URL?.trim()
        : consultant
          ? bindings.DEEPSEEK_BASE_URL?.trim()
          : bindings.SUPERVISOR_BASE_URL?.trim() || bindings.DEEPSEEK_BASE_URL?.trim()
  ) || "https://api.deepseek.com";
  const model = (
    consultant && consultantSpecific
      ? bindings.CONSULTANT_MODEL?.trim()
      : generic
        ? bindings.MODEL_NAME?.trim()
        : consultant
          ? bindings.DEEPSEEK_MODEL?.trim()
          : bindings.SUPERVISOR_MODEL?.trim() || bindings.DEEPSEEK_MODEL?.trim()
  ) || "deepseek-v4-flash";
  return {
    provider: providerFrom(baseUrl, generic ? bindings.MODEL_PROVIDER?.trim() : ""),
    baseUrl: baseUrl.replace(/\/$/, ""),
    model,
    apiKey,
  };
}

function safeRuntimeAgent(config: SafeGateway, enabled = true, source: "local_file" | "environment" = "environment") {
  return {
    configured: gatewayIsConfigured(config),
    enabled,
    provider: providerFrom(config.baseUrl || "", config.provider || ""),
    model: config.model || "",
    endpoint: endpointLabel(config.baseUrl || ""),
    source,
  };
}

export async function GET() {
  const bindings = await getBindings();
  const [localConsultant, localWorksheet, localSupervision, atmosphere, localImage] = await Promise.all([
    readLocalModelGateway("consultant"),
    readLocalModelGateway("worksheet"),
    readLocalModelGateway("supervision"),
    readAtmosphereModelGateway(),
    readLocalImageGenerationFile(),
  ]);
  const consultant = localConsultant || environmentGateway("consultant", bindings);
  const worksheet = localWorksheet || environmentGateway("worksheet", bindings);
  const supervision = localSupervision || environmentGateway("supervision", bindings);
  const supervisionEnabled = !/^(?:0|false|off|disabled)$/i.test(bindings.SUPERVISOR_ENABLED?.trim() || "");
  const environmentImageConfigured = Boolean(bindings.TOKENHUB_IMAGE_API_KEY?.trim());
  const localImageConfigured = Boolean(localImage.config.apiKey);
  const imageConfigured = localImageConfigured || environmentImageConfigured;
  const imageEnabled = localImageConfigured
    ? localImage.config.enabled && localImage.config.health?.ok === true
    : environmentImageConfigured;

  return Response.json({
    checkedAt: new Date().toISOString(),
    execution: "server_side_cloudflare_worker",
    agents: {
      consultant: safeRuntimeAgent(consultant, true, localConsultant ? "local_file" : "environment"),
      worksheet: safeRuntimeAgent(worksheet, true, localWorksheet ? "local_file" : "environment"),
      supervision: safeRuntimeAgent(supervision, supervisionEnabled, localSupervision ? "local_file" : "environment"),
      atmosphere: {
        configured: atmosphereGatewayIsConfigured(atmosphere),
        enabled: atmosphere.enabled,
        provider: providerFrom(atmosphere.baseUrl, atmosphere.provider),
        model: atmosphere.model,
        endpoint: endpointLabel(atmosphere.baseUrl),
        source: atmosphere.source,
      },
    },
    services: {
      imageGeneration: {
        configured: imageConfigured,
        enabled: imageEnabled,
        availability: "local_only",
        provider: "tokenhub",
        model: "hy-image-v3",
        endpoint: "tokenhub.tencentmaas.com",
        source: localImageConfigured ? "local_file" : environmentImageConfigured ? "environment" : "none",
      },
    },
  }, { headers: { "cache-control": "no-store" } });
}
