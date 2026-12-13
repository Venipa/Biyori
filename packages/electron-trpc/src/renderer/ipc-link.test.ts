import { expect, test } from "bun:test";
import type { Operation } from "@trpc/client";
import type { TRPCResponseMessage } from "@trpc/server/rpc";
import type { ETRPCRequest } from "../types";
import { ipcLink } from "./ipc-link";

const sent: ETRPCRequest[] = [];
let deliver: (response: TRPCResponseMessage) => void = () => {};
(globalThis as { electronTRPC?: unknown }).electronTRPC = {
	sendMessage: (message: ETRPCRequest) => sent.push(message),
	onMessage: (callback: (response: TRPCResponseMessage) => void) => {
		deliver = callback;
	},
};

function run(link: ReturnType<typeof ipcLink>, op: Operation): Promise<unknown> {
	// biome-ignore lint/suspicious/noExplicitAny: test drives the link without a client
	const observable = (link as any)({})({ op, next: () => undefined });
	return new Promise((resolve, reject) => {
		observable.subscribe({ next: (value: { result: { data: unknown } }) => resolve(value.result.data), error: reject });
	});
}

test("two clients with the same op id each get their own reply", async () => {
	const op = (path: string): Operation => ({ id: 1, type: "query", path, input: undefined, context: {}, signal: null });
	const first = run(ipcLink(), op("settings.get"));
	const second = run(ipcLink(), op("desktop.windowState"));
	const ids = sent.map((message) => (message.method === "request" ? message.operation.id : message.id));
	expect(new Set(ids).size).toBe(2);
	deliver({ id: ids[1] as number, result: { type: "data", data: "window" } });
	deliver({ id: ids[0] as number, result: { type: "data", data: "settings" } });
	expect(await first).toBe("settings");
	expect(await second).toBe("window");
});
