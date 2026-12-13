import { TRPCClientError, type TRPCLink } from "@trpc/client";
import type { AnyRouter, DataTransformer } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import type { TRPCResponseMessage } from "@trpc/server/rpc";
import type { RendererGlobalElectronTRPC } from "../types";
import { identityTransformer, transformResult } from "./transform-result";

export type IpcLinkOptions = {
	transformer?: DataTransformer;
};

function getElectronTRPC(): RendererGlobalElectronTRPC {
	const electronTRPC = (
		globalThis as typeof globalThis & {
			electronTRPC?: RendererGlobalElectronTRPC;
		}
	).electronTRPC;

	if (!electronTRPC) {
		throw new Error("Could not find `electronTRPC` global. Check that `exposeElectronTRPC` has been called in your preload file.");
	}

	return electronTRPC;
}

// one id space and one listener per renderer: every tRPC client numbers its ops from 1, so op ids collide across clients
let nextWireId = 0;
const pending = new Map<number, (response: TRPCResponseMessage) => void>();
let listening = false;

function listen(electronTRPC: RendererGlobalElectronTRPC): void {
	if (listening) {
		return;
	}
	listening = true;
	electronTRPC.onMessage((response) => {
		if (typeof response.id !== "number") {
			return;
		}
		pending.get(response.id)?.(response);
	});
}

export function ipcLink<TRouter extends AnyRouter>(options: IpcLinkOptions = {}): TRPCLink<TRouter> {
	const transformer = options.transformer ?? identityTransformer;

	return () => {
		const electronTRPC = getElectronTRPC();
		listen(electronTRPC);

		return ({ op }) => {
			return observable((observer) => {
				let didUnsubscribe = false;

				const handleResponse = (response: TRPCResponseMessage): void => {
					if (didUnsubscribe) {
						return;
					}

					const transformed = transformResult(response, transformer);
					if (!transformed.ok) {
						observer.error(TRPCClientError.from(transformed.error));
						return;
					}

					observer.next({ result: transformed.result });

					if (op.type !== "subscription") {
						observer.complete();
					} else if (transformed.result.type === "stopped") {
						observer.complete();
					}
				};

				nextWireId += 1;
				const wireId = nextWireId;
				pending.set(wireId, handleResponse);

				electronTRPC.sendMessage({
					method: "request",
					operation: {
						...op,
						id: wireId,
						input: transformer.serialize(op.input),
					},
				});

				return () => {
					didUnsubscribe = true;
					pending.delete(wireId);
					if (op.type === "subscription") {
						electronTRPC.sendMessage({
							id: wireId,
							method: "subscription.stop",
						});
					}
				};
			});
		};
	};
}
