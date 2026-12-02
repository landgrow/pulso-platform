import "server-only";
import { createGoogle } from "@ai-sdk/google";
import { groq } from "@ai-sdk/groq";
import { xai } from "@ai-sdk/xai";
import { generateText, type LanguageModel } from "ai";

export type LlmProviderId = "gemini" | "groq" | "xai";

export interface LlmSetup {
  provider: LlmProviderId;
  modelId: string;
  label: string;
  model: LanguageModel;
}

const GEMINI_MODEL = "gemini-3.5-flash-lite";

function geminiApiKey(): string {
  return (
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY?.trim() ||
    ""
  );
}

function geminiSetup(apiKey: string): LlmSetup {
  const google = createGoogle({ apiKey });
  return {
    provider: "gemini",
    modelId: GEMINI_MODEL,
    label: "Gemini 3.5 Flash Lite",
    model: google(GEMINI_MODEL),
  };
}

function statusHttp(error: unknown): number {
  if (error && typeof error === "object" && "statusCode" in error) {
    const status = error.statusCode;
    return typeof status === "number" ? status : 0;
  }
  return 0;
}

/**
 * Em 23/11/2026 o 3.5 Flash e o 3.8 Flash voltaram ocupados ou no limite.
 * A leitura fica no 3.5 Flash Lite, que respondeu, e repete se o modelo estiver cheio.
 */
export async function textoDoModelo(
  llm: LlmSetup,
  input: {
    system: string;
    prompt: string;
    timeout: number;
    maxOutputTokens: number;
  },
): Promise<string> {
  const pedido = {
    system: input.system,
    prompt: input.prompt,
    maxRetries: 0,
    timeout: input.timeout,
    maxOutputTokens: input.maxOutputTokens,
  };
  if (llm.provider !== "gemini") {
    const result = await generateText({ model: llm.model, ...pedido });
    return result.text;
  }

  const google = createGoogle({ apiKey: geminiApiKey() });
  let ultimo: unknown;
  for (let tentativa = 0; tentativa < 3; tentativa += 1) {
    try {
      const result = await generateText({
        model: google(GEMINI_MODEL),
        ...pedido,
        timeout: Math.min(pedido.timeout, 25_000),
        providerOptions: {
          google: { thinkingConfig: { thinkingLevel: "minimal" } },
        },
      });
      return result.text;
    } catch (error) {
      ultimo = error;
      const status = statusHttp(error);
      if (status !== 503 && status !== 429) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  throw ultimo;
}

/**
 * A leitura usa a chave que estiver no .env.local.
 * Gemini entra por GEMINI_API_KEY. Groq e Grok (xAI) continuam disponíveis.
 */
export function resolveLlm(): LlmSetup | { error: string } {
  const forced = process.env.PULSO_LLM_PROVIDER?.trim().toLowerCase();
  const geminiKey = geminiApiKey();
  const hasGroq = Boolean(process.env.GROQ_API_KEY);
  const hasXai = Boolean(process.env.XAI_API_KEY);

  if (forced === "xai") {
    if (!hasXai) {
      return {
        error:
          "PULSO_LLM_PROVIDER=xai, mas XAI_API_KEY não está no .env.local. A API do Grok é paga (console.x.ai).",
      };
    }
    return {
      provider: "xai",
      modelId: "grok-4.3",
      label: "Grok 4.3 (xAI, pago)",
      model: xai("grok-4.3"),
    };
  }

  if (forced === "groq") {
    if (!hasGroq) {
      return {
        error:
          "PULSO_LLM_PROVIDER=groq, mas GROQ_API_KEY não está no .env.local.",
      };
    }
    return {
      provider: "groq",
      modelId: "llama-3.3-70b-versatile",
      label: "Llama 3.3 70B (Groq, gratuito)",
      model: groq("llama-3.3-70b-versatile"),
    };
  }

  if (forced === "gemini" || forced === "google") {
    if (!geminiKey) {
      return {
        error: "Falta GEMINI_API_KEY no .env.local.",
      };
    }
    return geminiSetup(geminiKey);
  }

  if (geminiKey) return geminiSetup(geminiKey);

  if (hasGroq) {
    return {
      provider: "groq",
      modelId: "llama-3.3-70b-versatile",
      label: "Llama 3.3 70B (Groq, gratuito)",
      model: groq("llama-3.3-70b-versatile"),
    };
  }

  if (hasXai) {
    return {
      provider: "xai",
      modelId: "grok-4.3",
      label: "Grok 4.3 (xAI, pago)",
      model: xai("grok-4.3"),
    };
  }

  return {
    error:
      "Nenhuma chave de IA para o chat. Coloque GEMINI_API_KEY no .env.local.",
  };
}

export { pulsoChatDossier, pulsoChatSystem } from "./prompts";
