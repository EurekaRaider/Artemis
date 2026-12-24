import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createWorkspaceReadTool } from "../../src/tools/workspace-read-tool.js";
import { ArtemisAgentHost } from "../../src/runtime/runtime.js";
import images from "../fixtures/read-images.json";

const roots: string[] = [];
async function fixture(text: string) {
  const root = await mkdtemp(join(tmpdir(), "artemis-bounded-read-"));
  roots.push(root);
  await writeFile(join(root, "sample.log"), text);
  const tool = createWorkspaceReadTool(root);
  return (
    params: { path?: string; offset?: number; limit?: number } = {},
    signal?: AbortSignal,
  ) => tool.execute("call", { path: "sample.log", ...params }, signal);
}
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

describe("bounded workspace read", () => {
  it.each(Object.entries(images))(
    "returns a structured %s image based on its signature, even without an image extension",
    async (_format, image) => {
      const root = await mkdtemp(join(tmpdir(), "artemis-image-read-"));
      roots.push(root);
      await writeFile(
        join(root, "picture.bin"),
        Buffer.from(image.data, "base64"),
      );
      const tool = createWorkspaceReadTool(root);
      expect(tool.outputSchema).toBeDefined();
      const result = await tool.execute("read", { path: "picture.bin" });
      expect(result.content[0]).toEqual({
        type: "text",
        text: expect.stringContaining(`picture.bin (${image.mimeType})`),
      });
      expect(result.content).toContainEqual(
        expect.objectContaining({
          type: "image",
          mimeType: image.mimeType,
        }),
      );
      expect(result.structuredContent).toEqual(
        expect.objectContaining({
          type: "image",
          mimeType: image.mimeType,
          data: expect.any(String),
          note: expect.stringContaining(`picture.bin (${image.mimeType})`),
        }),
      );
      expect(JSON.stringify(result.details)).not.toContain(image.data);
    },
  );

  it("rejects oversized, corrupt and excessive-pixel images before returning content", async () => {
    const root = await mkdtemp(join(tmpdir(), "artemis-invalid-image-"));
    roots.push(root);
    const bytes = Buffer.from(images.png.data, "base64");
    const oversized = Buffer.alloc(10 * 1024 * 1024 + 1);
    bytes.copy(oversized);
    await writeFile(join(root, "large.png"), oversized);
    const huge = Buffer.from(bytes);
    huge.writeUInt32BE(100001, 16);
    huge.writeUInt32BE(1000, 20);
    await writeFile(join(root, "huge.png"), huge);
    await writeFile(join(root, "corrupt.png"), bytes.subarray(0, 24));
    const tool = createWorkspaceReadTool(root);
    await expect(tool.execute("read", { path: "large.png" })).rejects.toThrow(
      /10 MiB/,
    );
    await expect(tool.execute("read", { path: "huge.png" })).rejects.toThrow(
      /100 megapixel/,
    );
    await expect(tool.execute("read", { path: "corrupt.png" })).rejects.toThrow(
      /decode|invalid|process/i,
    );
  });

  it("keeps text results as strings for Codemode and rejects image pagination", async () => {
    const read = await fixture("plain text");
    expect((await read()).structuredContent).toBe("plain text");
    const root = await mkdtemp(join(tmpdir(), "artemis-image-range-"));
    roots.push(root);
    await writeFile(
      join(root, "sample.png"),
      Buffer.from(images.png.data, "base64"),
    );
    const tool = createWorkspaceReadTool(root);
    for (const params of [{ offset: 1 }, { limit: 16 }])
      await expect(
        tool.execute("read", { path: "sample.png", ...params }),
      ).rejects.toThrow(/image.*offset|image.*limit/i);
  });

  it("honors the current model's image limits and rejects models without vision", async () => {
    const root = await mkdtemp(join(tmpdir(), "artemis-model-image-"));
    roots.push(root);
    await writeFile(
      join(root, "sample.png"),
      Buffer.from(images.png.data, "base64"),
    );
    const tool = createWorkspaceReadTool(root);
    const context = {
      model: {
        input: ["text", "image"],
        inputLimits: { images: { resize: { maxWidth: 1, maxHeight: 1 } } },
      },
    };
    const result = await tool.execute(
      "read",
      { path: "sample.png" },
      undefined,
      undefined,
      context,
    );
    expect(result.details).toMatchObject({
      width: 1,
      height: 1,
      originalWidth: 2,
      originalHeight: 2,
    });
    await expect(
      tool.execute("read", { path: "sample.png" }, undefined, undefined, {
        model: { input: ["text"] },
      }),
    ).rejects.toThrow(/does not support image input/);
  });

  it("keeps image reads within workspace and active skill roots", async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "artemis-image-roots-")),
    );
    roots.push(root);
    const workspace = join(root, "workspace"),
      skill = join(root, "skill");
    await mkdir(workspace);
    await mkdir(skill);
    await writeFile(
      join(skill, "sample.png"),
      Buffer.from(images.png.data, "base64"),
    );
    await writeFile(
      join(root, "private.png"),
      Buffer.from(images.png.data, "base64"),
    );
    await symlink(root, join(workspace, "escape"), "junction");
    let active = [skill];
    const tool = createWorkspaceReadTool(workspace, () => active);
    expect(
      (await tool.execute("read", { path: join(skill, "sample.png") }))
        .content[1],
    ).toMatchObject({ type: "image" });
    for (const path of ["../private.png", "escape/private.png"])
      await expect(tool.execute("read", { path })).rejects.toThrow();
    active = [];
    await expect(
      tool.execute("read", { path: join(skill, "sample.png") }),
    ).rejects.toThrow();
  });

  it("uses the bounded reader in the host's read-only and execute tool sets", async () => {
    const root = await mkdtemp(join(tmpdir(), "artemis-host-read-"));
    roots.push(root);
    await writeFile(join(root, "sample.log"), "log entry\n".repeat(300_000));
    const host = new ArtemisAgentHost(
      {
        async request() {
          throw new Error("Read must not execute a broker mutation");
        },
      },
      { emit() {} },
    );
    try {
      await host.openThread({
        threadId: "read-test",
        workspacePath: root,
        target: "local",
      });
      const thread = (
        host as unknown as {
          threads: Map<
            string,
            {
              delegatedTools: ReturnType<typeof createWorkspaceReadTool>[];
              executeTools: ReturnType<typeof createWorkspaceReadTool>[];
            }
          >;
        }
      ).threads.get("read-test")!;
      for (const tools of [thread.delegatedTools, thread.executeTools]) {
        const read = tools.find((tool) => tool.name === "read")!;
        const result = await read.execute("read", { path: "sample.log" });
        expect(result.details.nextOffset).toBe(16384);
        expect(JSON.stringify(result.content).length).toBeLessThan(20000);
      }
    } finally {
      host.dispose();
    }
  });

  it("reads only active skill resources and revokes access when the catalog changes", async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "artemis-skill-read-")),
    );
    roots.push(root);
    const workspace = join(root, "workspace");
    const skill = join(root, "skills", "github");
    const sibling = join(root, "skills", "github-other");
    for (const directory of [workspace, skill, sibling])
      await mkdir(directory, { recursive: true });
    await writeFile(join(skill, "SKILL.md"), "GitHub instructions");
    await writeFile(join(skill, "reference.md"), "reference");
    await writeFile(join(sibling, "SKILL.md"), "disabled");
    await writeFile(join(root, "secret.txt"), "private");
    await symlink(root, join(skill, "escape"), "junction");
    let active = [skill];
    const tool = createWorkspaceReadTool(workspace, () => active);
    for (const name of ["SKILL.md", "reference.md"]) {
      expect(
        (await tool.execute("read", { path: join(skill, name) })).content[0],
      ).toMatchObject({ type: "text" });
    }
    for (const path of [
      join(sibling, "SKILL.md"),
      join(root, "secret.txt"),
      join(skill, "escape", "secret.txt"),
      join(skill, "..", "..", "secret.txt"),
    ]) {
      await expect(tool.execute("read", { path })).rejects.toThrow();
    }
    const alias = join(root, "skill-alias");
    await symlink(skill, alias, "junction");
    expect(
      (await tool.execute("read", { path: join(alias, "SKILL.md") }))
        .content[0],
    ).toMatchObject({ text: "GitHub instructions" });
    active = [];
    await expect(
      tool.execute("read", { path: join(skill, "SKILL.md") }),
    ).rejects.toThrow();
  });

  it("uses the host catalog for installed skills and respects disabled skills after refresh", async () => {
    const root = await realpath(
      await mkdtemp(join(tmpdir(), "artemis-host-skill-")),
    );
    roots.push(root);
    const workspace = join(root, "workspace");
    const agentDir = join(root, "agent");
    const skillDir = join(agentDir, "skills", "github");
    await mkdir(workspace, { recursive: true });
    await mkdir(skillDir, { recursive: true });
    const skillPath = join(skillDir, "SKILL.md");
    await writeFile(
      skillPath,
      "---\nname: github\ndescription: GitHub test skill\n---\nRead reference.md.",
    );
    await writeFile(join(skillDir, "reference.md"), "plugin reference");
    const host = new ArtemisAgentHost(
      {
        async request() {
          throw new Error("No broker calls expected");
        },
      },
      { emit() {} },
      { agentDir },
    );
    try {
      await host.openThread({
        threadId: "skill-test",
        workspacePath: workspace,
        target: "local",
      });
      const thread = (
        host as unknown as {
          threads: Map<
            string,
            {
              delegatedTools: ReturnType<typeof createWorkspaceReadTool>[];
              executeTools: ReturnType<typeof createWorkspaceReadTool>[];
            }
          >;
        }
      ).threads.get("skill-test")!;
      for (const tools of [thread.delegatedTools, thread.executeTools]) {
        const read = tools.find((tool) => tool.name === "read")!;
        expect(
          (await read.execute("read", { path: skillPath })).content[0],
        ).toMatchObject({ text: expect.stringContaining("Read reference.md") });
        expect(
          (await read.execute("read", { path: join(skillDir, "reference.md") }))
            .content[0],
        ).toMatchObject({ text: "plugin reference" });
      }
      await host.configure({
        credentials: {},
        disabledSkillFiles: [skillPath],
      });
      const read = thread.executeTools.find((tool) => tool.name === "read")!;
      await expect(read.execute("read", { path: skillPath })).rejects.toThrow();
    } finally {
      host.dispose();
    }
  });

  it("keeps small file results unchanged", async () => {
    const read = await fixture("hello\n你好\n");
    const result = await read();
    expect(result.content).toEqual([{ type: "text", text: "hello\n你好\n" }]);
    expect(result.details.nextOffset).toBeUndefined();
  });

  it("caps a multi-megabyte single-line log even when a caller requests a larger limit", async () => {
    const read = await fixture("x".repeat(8 * 1024 * 1024));
    for (const params of [{}, { limit: 100_000_000 }]) {
      const result = await read(params);
      expect(result.details.bytesRead).toBe(16384);
      expect(result.details.nextOffset).toBe(16384);
      expect(JSON.stringify(result.content).length).toBeLessThan(17000);
      expect(result.content[0]).toMatchObject({
        text: expect.stringContaining("nextOffset=16384"),
      });
    }
  });

  it("round-trips Chinese and emoji across byte boundaries without omissions or duplication", async () => {
    const original = "abc你好😀世界🌍\n".repeat(8);
    const read = await fixture(original);
    let offset = 0;
    let reconstructed = "";
    for (let page = 0; page < 100; page++) {
      const result = await read({ offset, limit: 7 });
      const block = result.content[0]!;
      if (block.type !== "text") throw new Error("Expected text");
      reconstructed += block.text.split("\n[Partial file:")[0];
      if (result.details.nextOffset === undefined) break;
      expect(result.details.nextOffset).toBeGreaterThan(offset);
      offset = result.details.nextOffset;
    }
    expect(reconstructed).toBe(original);
  });

  it("handles empty files and EOF without continuation loops", async () => {
    const read = await fixture("");
    for (const offset of [0, 100]) {
      const result = await read({ offset });
      expect(result.details.nextOffset).toBeUndefined();
      expect(result.content).toEqual([{ type: "text", text: "" }]);
    }
  });

  it("rejects invalid ranges, directories and workspace escapes", async () => {
    const read = await fixture("text");
    for (const params of [
      { offset: -1 },
      { offset: 0.5 },
      { limit: 0 },
      { path: "." },
      { path: "../outside.log" },
    ])
      await expect(read(params)).rejects.toThrow();
  });

  it("honors cancellation before reading", async () => {
    const read = await fixture("text");
    const controller = new AbortController();
    controller.abort();
    await expect(read({}, controller.signal)).rejects.toThrow();
  });
});
