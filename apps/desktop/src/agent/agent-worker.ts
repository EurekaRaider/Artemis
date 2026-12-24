import { randomUUID } from "node:crypto";

import { ArtemisAgentHost, type AgentBroker } from "@artemis/agent-host";
import {
  AGENT_CONCURRENCY_FALLBACK,
  AGENT_CONCURRENCY_MAXIMUM,
  AGENT_CONCURRENCY_MINIMUM,
  type AgentHostCommand,
  type AgentHostMessage,
  type BrokerExecutionRequest,
} from "@artemis/protocol";

import { expandProjectInitCommand } from "../shared/project-init-command.js";
import { AgentEventBatcher } from "./agent-event-batcher.js";

interface ParentPort {
  on(event: "message", listener: (event: { data: unknown }) => void): void;
  postMessage(message: unknown): void;
}

interface PendingBroker {
  resolve(value: { approved: boolean; data?: unknown; error?: string }): void;
}

const parentPort = (process as NodeJS.Process & { parentPort?: ParentPort })
  .parentPort;

if (!parentPort) {
  throw new Error("Artemis agent worker requires an Electron parent port.");
}

const pendingBroker = new Map<string, PendingBroker>();

function initialAgentConcurrencyLimit(): number {
  const value = Number(
    process.env.ARTEMIS_AGENT_CONCURRENCY_LIMIT ?? AGENT_CONCURRENCY_FALLBACK,
  );
  if (
    !Number.isInteger(value) ||
    value < AGENT_CONCURRENCY_MINIMUM ||
    value > AGENT_CONCURRENCY_MAXIMUM
  ) {
    throw new Error(
      `ARTEMIS_AGENT_CONCURRENCY_LIMIT must be an integer from ${AGENT_CONCURRENCY_MINIMUM} to ${AGENT_CONCURRENCY_MAXIMUM}.`,
    );
  }
  return value;
}

function send(message: AgentHostMessage): void {
  parentPort!.postMessage(message);
}

const eventBatcher = new AgentEventBatcher((events) => {
  send({ type: "events", events });
});

const broker: AgentBroker = {
  request(request: BrokerExecutionRequest) {
    const requestId = randomUUID();
    return new Promise((resolve) => {
      pendingBroker.set(requestId, { resolve });
      send({ type: "broker.request", requestId, request });
    });
  },
};

const credentialWrites = new Map<
  string,
  { resolve: () => void; reject: (error: Error) => void }
>();
const host = new ArtemisAgentHost(
  broker,
  {
    emit(threadId, turnId, payload) {
      eventBatcher.push({
        threadId,
        ...(turnId ? { turnId } : {}),
        payload,
      });
    },
  },
  {
    agentConcurrencyLimit: initialAgentConcurrencyLimit(),
    onCredentialChanged(providerId, previous, credential) {
      const requestId = randomUUID();
      return new Promise<void>((resolve, reject) => {
        credentialWrites.set(requestId, { resolve, reject });
        send({
          type: "credentials.update",
          requestId,
          providerId,
          ...(previous ? { previous } : {}),
          credential,
        });
      });
    },
    onSessionFile(threadId, sessionFile) {
      send({ type: "thread.session", threadId, sessionFile });
    },
  },
);

async function handle(command: AgentHostCommand): Promise<void> {
  if (command.type === "credentials.resolve") {
    const pending = credentialWrites.get(command.requestId);
    credentialWrites.delete(command.requestId);
    if (command.ok) pending?.resolve();
    else
      pending?.reject(
        new Error(
          "Credential refresh could not be saved. Reconnect the model provider.",
        ),
      );
    return;
  }
  if (command.type === "broker.resolve") {
    const pending = pendingBroker.get(command.requestId);
    if (pending) {
      pendingBroker.delete(command.requestId);
      pending.resolve({
        approved: command.resolution.approved,
        ...(command.result === undefined ? {} : { data: command.result }),
        ...(command.error ? { error: command.error } : {}),
      });
    }
    return;
  }

  try {
    let data: unknown;
    switch (command.type) {
      case "im.classify-control-intent":
        data = await host.classifyImControlIntent(
          command.taskTitle,
          command.message,
          command.selection,
        );
        break;
      case "task.generate-summary":
        data = await host.generateTaskSummary(
          command.title,
          command.selection,
          command.locale,
        );
        break;
      case "git.generate-commit-message":
        data = await host.generateCommitMessage(
          command.diff,
          command.selection,
          command.locale,
        );
        break;
      case "runtime.configure":
        await host.configure(command.configuration);
        break;
      case "runtime.catalog":
        data = await host.catalog();
        break;
      case "runtime.concurrency.set":
        data = host.setConcurrencyLimit(command.limit);
        break;
      case "runtime.concurrency.status":
        data = host.concurrencyStatus();
        break;
      case "thread.open":
        data = await host.openThread({
          threadId: command.threadId,
          workspacePath: command.workspacePath,
          target: command.target,
          ...(command.remoteExecution
            ? { remoteExecution: command.remoteExecution }
            : {}),
          ...(command.groupCollaboration ? { groupCollaboration: true } : {}),
          ...(command.sessionFile ? { sessionFile: command.sessionFile } : {}),
          ...(command.selection ? { selection: command.selection } : {}),
          ...(command.contextWindow
            ? { contextWindow: command.contextWindow }
            : {}),
          ...(command.typeBinding ? { typeBinding: command.typeBinding } : {}),
          ...(command.executionProfile
            ? { executionProfile: command.executionProfile }
            : {}),
          ...(command.pluginTools ? { pluginTools: command.pluginTools } : {}),
        });
        break;
      case "thread.model.set":
        await host.setThreadModel(
          command.threadId,
          command.selection,
          command.contextWindow,
        );
        break;
      case "thread.compact":
        await host.compact(
          command.threadId,
          command.instructions,
          command.mode,
        );
        break;
      case "turn.prompt": {
        send({
          type: "turn.telemetry",
          threadId: command.threadId,
          turnId: command.turnId,
          stage: "host-received",
          timestamp: Date.now(),
        });
        await host.prompt(
          command.threadId,
          command.turnId,
          expandProjectInitCommand(command.text),
          command.mode,
          command.attachments,
          command.goal,
          command.memoryContext,
          command.collaborationContext,
          command.recovery,
          command.customAgents,
          command.customAgentInvocation,
          command.customAgentProjectId,
          command.customAgentTasks,
          command.composerPredictions,
        );
        break;
      }
      case "turn.cancel":
        await host.cancel(command.threadId);
        break;
      case "turn.prepare-input":
        data = await host.prepareTemplateInput(
          command.threadId,
          expandProjectInitCommand(command.text),
        );
        break;
      case "turn.steer":
        await host.steer(
          command.threadId,
          command.inputPrepared
            ? command.text
            : expandProjectInitCommand(command.text),
          command.attachments,
          command.inputPrepared,
        );
        break;
      case "turn.follow-up":
        await host.followUp(
          command.threadId,
          command.inputPrepared
            ? command.text
            : expandProjectInitCommand(command.text),
          command.attachments,
          command.inputPrepared,
        );
        break;
      case "turn.queue.clear":
        data = host.clearQueue(command.threadId);
        break;
      case "turn.queue.steer":
        await host.steerQueue(command.threadId);
        break;
      case "turn.queue.steer-item":
        await host.steerQueuedFollowUp(
          command.threadId,
          command.followUpIndex,
          command.expectedFollowUp,
        );
        break;
      case "turn.queue.replace":
        await host.replaceFollowUpQueue(
          command.threadId,
          command.expectedFollowUp,
          command.followUp,
        );
        break;
      case "child.status":
        data = host.childAgentStatus(command.threadId, command.agentId);
        break;
      case "child.steer":
        data = await host.steerChildAgent(
          command.threadId,
          command.agentId,
          command.text,
          true,
        );
        break;
      case "child.cancel":
        data = await host.cancelChildAgent(
          command.threadId,
          command.agentId,
          true,
        );
        break;
      case "child.retry":
        data = host.retryChildAgent(command.threadId, command.agentId, true);
        break;
      case "team.cancel":
        data = await host.cancelAgentTeam(
          command.threadId,
          command.teamId,
          true,
        );
        break;
      case "thread.fork":
        data = host.forkThread(
          command.threadId,
          command.entryId,
          command.assistantText,
        );
        break;
      case "thread.close":
        host.closeThread(command.threadId);
        break;
      case "thread.delete":
        await host.deleteThread(command.threadId, command.sessionFile);
        break;
    }
    send({
      type: "response",
      requestId: command.requestId,
      ok: true,
      ...(data === undefined ? {} : { data }),
    });
  } catch (error) {
    send({
      type: "response",
      requestId: command.requestId,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

parentPort.on("message", (event) => {
  void handle(event.data as AgentHostCommand);
});

let exiting = false;
process.on("SIGTERM", () => {
  if (exiting) return;
  exiting = true;
  const timeout = setTimeout(() => {
    eventBatcher.dispose();
    process.exit(0);
  }, 2_000);
  void host
    .dispose()
    .catch(() => undefined)
    .finally(() => {
      clearTimeout(timeout);
      eventBatcher.dispose();
      process.exit(0);
    });
});
