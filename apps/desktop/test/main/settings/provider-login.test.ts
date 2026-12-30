import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { ModelRuntime } from "@earendil-works/pi-coding-agent";
import type {
  AuthInteraction,
  LoginOptions,
  CredentialStore,
} from "@earendil-works/pi-ai";
import { EncryptedSettingsStore } from "../../../src/main/settings/encrypted-settings-store.js";
import { ProviderLoginService } from "../../../src/main/settings/provider-login-service.js";
const dirs: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(
    dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
  );
});
async function setup() {
  const dir = await mkdtemp(join(tmpdir(), "artemis-auth-"));
  dirs.push(dir);
  const settings = new EncryptedSettingsStore(join(dir, "settings.json"), {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString(),
  });
  let credentials: CredentialStore;
  const disposeRuntime = vi.fn(async () => {});
  vi.spyOn(ModelRuntime, "create").mockImplementation(async (options) => {
    credentials = options!.credentials!;
    return {
      dispose: disposeRuntime,
      getProvider: () => undefined,
      getProviders: () => [
        {
          id: "fixture",
          auth: { oauth: { name: "Fixture login", login: () => {} } },
        },
      ],
      login: async (
        id: string,
        _type: unknown,
        interaction: AuthInteraction,
        options?: LoginOptions,
      ) => {
        expect(options?.agentName).toBe("Artemis");
        interaction.notify({
          type: "device_code",
          userCode: "ABCD",
          verificationUri: "https://example.test/login",
        });
        const secret = await interaction.prompt({
          type: "secret",
          message: "Enter test token",
        });
        const credential = {
          type: "oauth" as const,
          access: secret,
          refresh: "refresh",
          expires: Date.now() + 100000,
        };
        await credentials.modify(id, async () => credential);
        return credential;
      },
    } as unknown as ModelRuntime;
  });
  const changed = vi.fn(async () => {});
  return {
    settings,
    changed,
    disposeRuntime,
    service: new ProviderLoginService(settings, changed),
  };
}
it("keeps the legacy Azure API-key login separate from the renamed provider", async () => {
  const dir = await mkdtemp(join(tmpdir(), "artemis-azure-auth-"));
  dirs.push(dir);
  const settings = new EncryptedSettingsStore(join(dir, "settings.json"), {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString(),
  });
  const service = new ProviderLoginService(settings, async () => {});
  expect(await service.providers()).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ providerId: "azure", type: "api_key" }),
      expect.objectContaining({
        providerId: "azure-openai-responses",
        type: "api_key",
      }),
    ]),
  );
  const started = await service.start("azure-openai-responses", "api_key");
  await vi.waitFor(() =>
    expect(service.status(started.id).prompt).toBeDefined(),
  );
  service.answer(
    started.id,
    service.status(started.id).prompt!.id,
    "synthetic-azure-key",
  );
  await vi.waitFor(() =>
    expect(service.status(started.id).status).toBe("completed"),
  );
  const credentials = (await settings.runtimeConfiguration()).credentials;
  expect(credentials["azure-openai-responses"]).toMatchObject({
    type: "api_key",
    key: "synthetic-azure-key",
  });
  expect(credentials.azure).toBeUndefined();
});

it("requires an explicit current prompt answer and persists credentials outside the UI state", async () => {
  const { service, settings, changed } = await setup();
  const started = await service.start("fixture", "oauth");
  await vi.waitFor(() =>
    expect(service.status(started.id).prompt).toBeDefined(),
  );
  expect(changed).not.toHaveBeenCalled();
  expect(() => service.answer(started.id, "stale", "SECRET")).toThrow(
    /expired/,
  );
  service.answer(started.id, service.status(started.id).prompt!.id, "SECRET");
  await vi.waitFor(() =>
    expect(service.status(started.id).status).toBe("completed"),
  );
  expect(JSON.stringify(service.status(started.id))).not.toContain("SECRET");
  expect(
    (await settings.runtimeConfiguration()).credentials.fixture,
  ).toMatchObject({ access: "SECRET" });
  expect(changed).toHaveBeenCalledOnce();
});
it("cancels a pending login without choosing an answer or storing credentials", async () => {
  const { service, settings } = await setup();
  const state = await service.start("fixture", "oauth");
  service.cancel(state.id);
  await vi.waitFor(() =>
    expect(service.status(state.id).status).toBe("cancelled"),
  );
  expect((await settings.runtimeConfiguration()).credentials).toEqual({});
});
it("rejects concurrent starts before model runtime initialization finishes", async () => {
  const { service } = await setup();
  const first = service.start("fixture", "oauth");
  await expect(service.start("fixture", "oauth")).rejects.toThrow(
    "Finish or cancel",
  );
  service.cancel((await first).id);
});
it("prefers a valid verificationUriComplete for device-code logins and falls back safely", async () => {
  const dir = await mkdtemp(join(tmpdir(), "artemis-device-uri-"));
  dirs.push(dir);
  const settings = new EncryptedSettingsStore(join(dir, "settings.json"), {
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(value),
    decryptString: (value) => value.toString(),
  });
  let notifyEvent: Parameters<AuthInteraction["notify"]>[0] = {
    type: "device_code",
    userCode: "WXYZ-1234",
    verificationUri: "https://example.test/activate",
    verificationUriComplete:
      "https://example.test/activate?user_code=WXYZ-1234",
  };
  vi.spyOn(ModelRuntime, "create").mockResolvedValue({
    dispose: vi.fn(async () => {}),
    getProvider: () => undefined,
    getProviders: () => [
      {
        id: "fixture",
        auth: { oauth: { name: "Fixture login", login: () => {} } },
      },
    ],
    login: async (
      _id: string,
      _type: unknown,
      interaction: AuthInteraction,
    ) => {
      interaction.notify(notifyEvent);
      await interaction.prompt({ type: "text", message: "Wait" });
    },
  } as unknown as ModelRuntime);

  const service = new ProviderLoginService(settings, async () => {});
  const withComplete = await service.start("fixture", "oauth");
  await vi.waitFor(() =>
    expect(service.status(withComplete.id).prompt).toBeDefined(),
  );
  expect(service.status(withComplete.id).messages).toContain("WXYZ-1234");
  expect(service.status(withComplete.id).links).toEqual([
    {
      url: "https://example.test/activate?user_code=WXYZ-1234",
      label: "Open provider login",
    },
  ]);
  service.cancel(withComplete.id);
  await vi.waitFor(() =>
    expect(service.status(withComplete.id).status).toBe("cancelled"),
  );

  notifyEvent = {
    type: "device_code",
    userCode: "FALLBACK-1",
    verificationUri: "https://example.test/activate",
    verificationUriComplete: "javascript:alert(1)",
  };
  const withUnsafeComplete = await service.start("fixture", "oauth");
  await vi.waitFor(() =>
    expect(service.status(withUnsafeComplete.id).prompt).toBeDefined(),
  );
  expect(service.status(withUnsafeComplete.id).links).toEqual([
    {
      url: "https://example.test/activate",
      label: "Open provider login",
    },
  ]);
  service.cancel(withUnsafeComplete.id);
  await vi.waitFor(() =>
    expect(service.status(withUnsafeComplete.id).status).toBe("cancelled"),
  );
});

it("disposes its ModelRuntime idempotently and rejects logins after shutdown", async () => {
  const { service, disposeRuntime } = await setup();
  const release = Promise.withResolvers<void>();
  disposeRuntime.mockImplementation(() => release.promise);
  const started = await service.start("fixture", "oauth");
  let settled = false;
  const first = service.dispose().then(() => {
    settled = true;
  });
  const second = service.dispose();
  await vi.waitFor(() => expect(disposeRuntime).toHaveBeenCalledOnce());
  expect(settled).toBe(false);
  release.resolve();
  await Promise.all([first, second]);
  expect(settled).toBe(true);
  expect(service.status(started.id).status).toBe("cancelled");
  await expect(service.start("fixture", "oauth")).rejects.toThrow(/disposed/i);
});
