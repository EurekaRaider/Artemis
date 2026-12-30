import { describe, expect, it } from "vitest";
import type { AgentModelInfo } from "@artemis/protocol";

import {
  customModelThinkingLevels,
  filterVisibleModels,
  loadBundledModelCatalog,
  mergeBundledModelCatalog,
} from "../../../src/main/settings/model-catalog.js";

function model(
  providerId: string,
  modelId: string,
  name = modelId,
): AgentModelInfo {
  return {
    providerId,
    modelId,
    name,
    reasoning: true,
    contextWindow: 128_000,
    configured: false,
  };
}

describe("visible model catalog", () => {
  it("keeps legacy Azure models visible alongside the renamed provider", async () => {
    const bundled = await loadBundledModelCatalog();
    const current = bundled.find(
      (model) =>
        model.providerId === "azure" && model.modelId === "gpt-6.1-sol",
    )!;
    expect(current).toBeDefined();
    const legacy = {
      ...current,
      providerId: "azure-openai-responses",
      configured: true,
    };
    const visible = filterVisibleModels(
      mergeBundledModelCatalog(bundled, [legacy]),
    );
    expect(visible).toContainEqual(legacy);
    expect(visible).toContainEqual(current);
  });

  it("keeps previously added DeepSeek IDs visible with current Flash capabilities", async () => {
    const models = filterVisibleModels(await loadBundledModelCatalog());
    for (const modelId of [
      "deepseek-v4-flash",
      "deepseek-v4-flash-vision-exp",
    ]) {
      expect(
        models.find(
          (model) =>
            model.providerId === "deepseek" && model.modelId === modelId,
        ),
      ).toMatchObject({
        name: `DeepSeek V4.1 Flash (${modelId === "deepseek-v4-flash" ? "V4 alias" : "Vision alias"})`,
        contextWindow: 1_000_000,
        reasoning: true,
        thinkingLevels: ["off", "low", "high", "max"],
      });
    }
  });

  it("uses the configured custom-model reasoning ceiling with a high default", () => {
    expect(customModelThinkingLevels({ reasoning: true })).toEqual([
      "off",
      "minimal",
      "low",
      "medium",
      "high",
    ]);
    expect(
      customModelThinkingLevels({
        reasoning: true,
        highestThinkingLevel: "max",
      }),
    ).toEqual(["off", "minimal", "low", "medium", "high", "xhigh", "max"]);
    expect(customModelThinkingLevels({ reasoning: false })).toEqual(["off"]);
  });

  it("keeps bundled reasoning capabilities when the runtime catalog is stale", () => {
    const bundled = [
      {
        ...model("zai", "glm-5.3", "GLM-5.3"),
        highestThinkingLevel: "high" as const,
        contextWindow: 1_000_000,
      },
    ];
    const runtime = [
      {
        ...model("zai", "glm-5.3", "GLM-5.3"),
        reasoning: false,
        highestThinkingLevel: "off" as const,
        contextWindow: 128_000,
        configured: true,
      },
      {
        ...model("runtime-only", "dynamic-model"),
        configured: true,
      },
    ];

    expect(mergeBundledModelCatalog(bundled, runtime)).toEqual([
      {
        ...bundled[0],
        configured: true,
      },
      runtime[1],
    ]);
  });

  it("uses authoritative account catalogs including an empty OpenRouter list", () => {
    const bundled = [
      model("openrouter", "allowed"),
      model("openrouter", "blocked"),
      model("openai", "other"),
    ];
    const personalized = {
      ...model("openrouter", "allowed"),
      contextWindow: 64000,
      configured: true,
    };
    expect(
      mergeBundledModelCatalog(bundled, [personalized], [], ["openrouter"]),
    ).toEqual([bundled[2], personalized]);
    expect(mergeBundledModelCatalog(bundled, [], [], ["openrouter"])).toEqual([
      bundled[2],
    ]);
    expect(
      mergeBundledModelCatalog(
        bundled,
        [personalized],
        ["openrouter"],
        ["openrouter"],
      ),
    ).toEqual([bundled[2], personalized]);
  });

  it("does not expose bundled models shadowed by a custom provider", () => {
    const bundled = [
      model("zai", "glm-5.3"),
      model("zai", "glm-5.3-flash"),
      model("openai", "gpt-5.6"),
    ];
    const runtime = [
      {
        ...model("zai", "custom-model"),
        configured: true,
      },
    ];

    expect(mergeBundledModelCatalog(bundled, runtime, ["zai"])).toEqual([
      bundled[2],
      runtime[0],
    ]);
  });

  it("loads the bundled Pi catalog without credentials or an Agent Host", async () => {
    const models = filterVisibleModels(await loadBundledModelCatalog());

    expect(models.length).toBeGreaterThan(0);
    expect(
      models.some((candidate) => candidate.providerId === "anthropic"),
    ).toBe(true);
    expect(models.some((candidate) => candidate.providerId === "openai")).toBe(
      true,
    );
    expect(
      models.find(
        (candidate) =>
          candidate.providerId === "openai" &&
          candidate.modelId === "gpt-5.6-sol",
      )?.highestThinkingLevel,
    ).toBe("max");
    for (const providerId of ["zai", "zai-coding-cn"]) {
      for (const [modelId, name] of [
        ["glm-5.3", "GLM-5.3"],
        ["glm-5.3-flash", "GLM-5.3-Flash"],
      ]) {
        expect(
          models.find(
            (candidate) =>
              candidate.providerId === providerId &&
              candidate.modelId === modelId,
          ),
        ).toMatchObject({
          name,
          reasoning: true,
          thinkingLevels: ["low", "high", "max"],
          highestThinkingLevel: "max",
          contextWindow: 1_000_000,
        });
      }
    }
    expect(models.every((candidate) => candidate.configured === false)).toBe(
      true,
    );
  });

  it("keeps mainstream direct model families and compatible inference providers", () => {
    const models = [
      model("anthropic", "claude-sonnet-4"),
      model("openai", "gpt-5.2"),
      model("google", "gemini-2.5-pro"),
      model("xai", "grok-4"),
      model("deepseek", "deepseek-reasoner"),
      model("zai", "glm-4.5"),
      model("moonshotai", "kimi-k2"),
      model("mistral", "mistral-large-latest"),
      model("minimax", "MiniMax-M2.1"),
      model("minimax-cn", "MiniMax-M2.1"),
      model("qwen-token-plan", "qwen3-coder-plus"),
      model("qwen-token-plan-cn", "qwen3-coder-plus"),
      model("xiaomi", "mimo-v2-pro"),
      model("xiaomi-token-plan-cn", "mimo-v2-pro"),
      model("xiaomi-token-plan-ams", "mimo-v2-pro"),
      model("xiaomi-token-plan-sgp", "mimo-v2-pro"),
      model("groq", "llama-3.3-70b-versatile"),
      model("amazon-bedrock", "anthropic.claude-sonnet-4", "Claude Sonnet 4"),
      model("google-vertex", "claude-opus-4", "Claude Opus 4"),
      model("openrouter", "openai/gpt-5", "OpenAI GPT-5"),
      model("amazon-bedrock", "us.amazon.nova-pro-v1:0"),
      model("ollama", "qwen2.5-coder:7b"),
    ];

    expect(
      filterVisibleModels(models).map(
        (candidate) => `${candidate.providerId}/${candidate.modelId}`,
      ),
    ).toEqual([
      "anthropic/claude-sonnet-4",
      "openai/gpt-5.2",
      "google/gemini-2.5-pro",
      "xai/grok-4",
      "deepseek/deepseek-reasoner",
      "zai/glm-4.5",
      "moonshotai/kimi-k2",
      "mistral/mistral-large-latest",
      "minimax/MiniMax-M2.1",
      "minimax-cn/MiniMax-M2.1",
      "qwen-token-plan/qwen3-coder-plus",
      "qwen-token-plan-cn/qwen3-coder-plus",
      "xiaomi/mimo-v2-pro",
      "xiaomi-token-plan-cn/mimo-v2-pro",
      "xiaomi-token-plan-ams/mimo-v2-pro",
      "xiaomi-token-plan-sgp/mimo-v2-pro",
      "groq/llama-3.3-70b-versatile",
      "amazon-bedrock/anthropic.claude-sonnet-4",
      "google-vertex/claude-opus-4",
      "openrouter/openai/gpt-5",
      "amazon-bedrock/us.amazon.nova-pro-v1:0",
    ]);
  });

  it("keeps every model explicitly configured through a custom provider", () => {
    expect(
      filterVisibleModels(
        [
          model("local-proxy", "claude-3-7-sonnet"),
          model("local-proxy", "gpt-4.1"),
          model("local-proxy", "deepseek-v3"),
          model("local-proxy", "glm-4-air"),
          model("local-proxy", "kimi-latest"),
          model("local-proxy", "llama-3.3"),
          model("local-proxy", "muse-park", "Muse Park"),
        ],
        ["local-proxy"],
      ).map((candidate) => candidate.name),
    ).toEqual([
      "claude-3-7-sonnet",
      "gpt-4.1",
      "deepseek-v3",
      "glm-4-air",
      "kimi-latest",
      "llama-3.3",
      "Muse Park",
    ]);
  });
});

it.each([
  ["anthropic", "claude-fable-5-2", 1_000_000],
  ["openai", "gpt-6.1-terra", 272_000],
  ["openai-codex", "gpt-6.1-terra", 500_000],
  ["azure", "gpt-6.1-terra", 1_050_000],
  ["google", "gemini-4-argon", 1_048_576],
] as const)(
  "exposes the Pi 1.5 catalog model %s/%s with its capabilities",
  async (providerId, modelId, contextWindow) => {
    const catalog = filterVisibleModels(await loadBundledModelCatalog());
    expect(
      catalog.find(
        (model) => model.providerId === providerId && model.modelId === modelId,
      ),
    ).toMatchObject({ contextWindow, reasoning: true, configured: false });
  },
);

it.each([
  ["openai", "gpt-6.2-sol", 272_000],
  ["openai", "gpt-6.2-astra", 272_000],
  ["openai-codex", "gpt-6.2-sol", 500_000],
  ["openai-codex", "gpt-6.2-astra", 272_000],
  ["azure", "gpt-6.2-sol", 1_050_000],
  ["azure", "gpt-6.2-astra", 1_050_000],
] as const)(
  "exposes the Pi 1.6 catalog model %s/%s without thinking off",
  async (providerId, modelId, contextWindow) => {
    const catalog = filterVisibleModels(await loadBundledModelCatalog());
    const entry = catalog.find(
      (model) => model.providerId === providerId && model.modelId === modelId,
    );
    expect(entry).toMatchObject({
      contextWindow,
      reasoning: true,
      highestThinkingLevel: "max",
      configured: false,
    });
    expect(entry?.thinkingLevels).not.toContain("off");
    expect(entry?.thinkingLevels).toContain("low");
    expect(entry?.thinkingLevels).toContain("max");
  },
);

it.each([
  ["openai", "gpt-6.3-astra", 272_000, "max"],
  ["openai-codex", "gpt-6.3-astra", 272_000, "max"],
  ["azure", "gpt-6.3-astra", 272_000, "max"],
  ["google-ai-ultra", "gemini-4-hydrogen", 1_048_576, "xhigh"],
  ["google-ai-ultra", "gemini-4-neon", 1_048_576, "xhigh"],
  ["google-ai-ultra", "gemini-4-carbon", 1_048_576, "high"],
  ["google-ai-ultra", "gemini-3.5-flash-lite", 1_048_576, "high"],
] as const)(
  "exposes the Pi 1.10 catalog model %s/%s without thinking off",
  async (providerId, modelId, contextWindow, highestThinkingLevel) => {
    const catalog = filterVisibleModels(await loadBundledModelCatalog());
    const entry = catalog.find(
      (model) => model.providerId === providerId && model.modelId === modelId,
    );
    expect(entry).toMatchObject({
      contextWindow,
      reasoning: true,
      highestThinkingLevel,
      configured: false,
    });
    expect(entry?.thinkingLevels).not.toContain("off");
    expect(entry?.thinkingLevels).toContain("low");
    expect(entry?.thinkingLevels).toContain(highestThinkingLevel);
  },
);

it.each([
  ["anthropic", "claude-opus-5-6", 1_000_000, "max"],
  ["anthropic", "claude-sonnet-5-6", 1_000_000, "max"],
  ["google-ai-ultra", "gemini-helium", 1_048_576, "xhigh"],
] as const)(
  "exposes the Pi 1.11 catalog model %s/%s without thinking off",
  async (providerId, modelId, contextWindow, highestThinkingLevel) => {
    const catalog = filterVisibleModels(await loadBundledModelCatalog());
    const entry = catalog.find(
      (model) => model.providerId === providerId && model.modelId === modelId,
    );
    expect(entry).toMatchObject({
      contextWindow,
      reasoning: true,
      highestThinkingLevel,
      configured: false,
    });
    expect(entry?.thinkingLevels).not.toContain("off");
    expect(entry?.thinkingLevels).toContain("low");
    expect(entry?.thinkingLevels).toContain(highestThinkingLevel);
  },
);

it.each([
  ["github-copilot", "claude-opus-5.6", 1_000_000, "max", false],
  ["github-copilot", "claude-sonnet-5.6", 1_000_000, "max", false],
  ["radius", "claude-opus-5-6", 1_000_000, "max", false],
  ["radius", "claude-sonnet-5-6", 1_000_000, "max", false],
  [
    "amazon-bedrock",
    "global.anthropic.claude-opus-5-6",
    1_000_000,
    "max",
    false,
  ],
  [
    "amazon-bedrock",
    "global.anthropic.claude-sonnet-5-6",
    1_000_000,
    "max",
    false,
  ],
  ["kimi-coding", "k3.2-flash", 1_048_576, "max", false],
  ["qwen-token-plan", "qwen4-35b-a3b", 1_000_000, "xhigh", true],
  ["qwen-token-plan-cn", "qwen4-35b-a3b", 1_000_000, "xhigh", true],
] as const)(
  "exposes the Pi 1.12 catalog model %s/%s with its capabilities",
  async (
    providerId,
    modelId,
    contextWindow,
    highestThinkingLevel,
    supportsOff,
  ) => {
    const catalog = filterVisibleModels(await loadBundledModelCatalog());
    const entry = catalog.find(
      (model) => model.providerId === providerId && model.modelId === modelId,
    );
    expect(entry).toMatchObject({
      contextWindow,
      reasoning: true,
      highestThinkingLevel,
      configured: false,
    });
    if (supportsOff) expect(entry?.thinkingLevels).toContain("off");
    else expect(entry?.thinkingLevels).not.toContain("off");
    expect(entry?.thinkingLevels).toContain("low");
    expect(entry?.thinkingLevels).toContain(highestThinkingLevel);
  },
);
