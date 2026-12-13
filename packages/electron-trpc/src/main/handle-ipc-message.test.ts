import { expect, test } from "bun:test";
import { initTRPC } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import type { IpcMainEvent } from "electron";
import type { ETRPCRequest } from "../types";
import { handleIPCMessage, type SubscriptionHandle } from "./handle-ipc-message";

const t = initTRPC.create();
const router = t.router({
	ping: t.procedure.query(() => "pong"),
	ticks: t.procedure.subscription(() => observable<number>((emit) => emit.next(1))),
});

function fakeEvent() {
	const replies: Array<{ id?: unknown; error?: unknown; result?: unknown }> = [];
	const event = { reply: (_channel: string, message: (typeof replies)[number]) => replies.push(message), sender: { isDestroyed: () => false } };
	return { event: event as unknown as IpcMainEvent, replies };
}

function request(type: "query" | "subscription", path: string, id: number): ETRPCRequest {
	return { method: "request", operation: { id, type, path, input: undefined, context: {}, signal: null } };
}

test("a failing context still answers with an error", async () => {
	const { event, replies } = fakeEvent();
	const subscriptions = new Map<string, SubscriptionHandle>();
	const createContext = () => {
		throw new Error("db not ready");
	};
	await handleIPCMessage({ router, createContext, internalId: "1-1:1", message: request("query", "ping", 1), event, subscriptions });
	expect(replies).toHaveLength(1);
	expect(replies[0]?.error).toBeDefined();
	expect(subscriptions.size).toBe(0);
});

test("a malformed message is ignored without throwing", async () => {
	const { event, replies } = fakeEvent();
	await handleIPCMessage({ router, internalId: "1-1:2", message: { method: "request" } as unknown as ETRPCRequest, event, subscriptions: new Map() });
	expect(replies).toHaveLength(0);
});

test("a stop that arrives while the context loads ends the subscription", async () => {
	const { event, replies } = fakeEvent();
	const subscriptions = new Map<string, SubscriptionHandle>();
	let release = () => {};
	const createContext = () => new Promise<object>((resolve) => (release = () => resolve({})));
	const started = handleIPCMessage({ router, createContext, internalId: "1-1:3", message: request("subscription", "ticks", 3), event, subscriptions });
	await handleIPCMessage({ router, internalId: "1-1:3", message: { method: "subscription.stop", id: 3 }, event, subscriptions });
	release();
	await started;
	await Bun.sleep(5);
	expect(subscriptions.size).toBe(0);
	expect(replies.filter((reply) => reply.result)).toHaveLength(0);
});
