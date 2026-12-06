const workloads = [
  { id: "screenshot-matrix", script: "capture-screenshot-matrix.mjs" },
  { id: "conversation-timeline", script: "verify-conversation-timeline.mjs" },
  { id: "feedback-and-composer", script: "verify-feedback-layout.mjs" },
  {
    id: "large-diff-and-environment",
    script: "verify-environment-panel-responsive.mjs",
  },
  { id: "terminal-and-browser", script: "verify-workspace-dock.mjs" },
  { id: "form-controls", script: "verify-form-controls.mjs" },
  { id: "navigation-controls", script: "verify-navigation-controls.mjs" },
  { id: "resource-center-mcp", script: "verify-mcp-editor.mjs" },
  { id: "secondary-pages", script: "verify-secondary-pages.mjs" },
  { id: "goal-parity", script: "verify-goal-parity-shards.mjs" },
];

// Balance the measured macOS workloads across separate runners (~640s each on
// Intel). Each runner stays serial so native windows and exclusive focus probes
// cannot interfere.
const macosShards = [
  ["goal-parity", "resource-center-mcp", "terminal-and-browser"],
  ["desktop-skin-gallery-package", "large-diff-and-environment"],
  [
    "screenshot-matrix",
    "form-controls",
    "secondary-pages",
    "feedback-and-composer",
    "navigation-controls",
    "conversation-timeline",
  ],
];

export function selectVisualConvergenceWorkloads(platform, shardArgument) {
  const available = [
    ...workloads,
    ...(platform === "darwin"
      ? [
          {
            id: "desktop-skin-gallery-package",
            script: "verify-desktop-skin.mjs",
          },
        ]
      : []),
  ].map((workload) => ({ ...workload, budget: workload.id }));
  if (shardArgument === undefined) return { workloads: available };

  const match = /^--shard=([1-3])\/3$/u.exec(shardArgument);
  if (platform !== "darwin" || !match) {
    throw new Error("Visual shards require macOS and --shard=1/3, 2/3 or 3/3.");
  }
  const index = Number(match[1]);
  const selected = macosShards[index - 1];
  return {
    workloads: available.filter((workload) => selected.includes(workload.id)),
    shard: {
      index,
      count: macosShards.length,
      totalWorkloads: available.length,
    },
  };
}
