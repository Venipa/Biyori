import type { AnyRouter, inferRouterContext } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { isObservable, observableToAsyncIterable } from "@trpc/server/observable";
import type { TRPCResponseMessage } from "@trpc/server/rpc";
import { callProcedure, getErrorShape, isAsyncIterable, transformTRPCResponse } from "@trpc/server/unstable-core-do-not-import";
import type { IpcMainEvent } from "electron";
import { ELECTRON_TRPC_CHANNEL } from "../constants";
import type { ETRPCRequest } from "../types";
import { getTRPCErrorFromUnknown } from "./errors";
import type { CreateContextOptions } from "./types";

type Awaitable<T> = T | Promise<T>;

export type SubscriptionHandle = {
	unsubscribe: () => void;
};

export async function handleIPCMessage<TRouter extends AnyRouter>({
	router,
	createContext,
	internalId,
	message,
	event,
	subscriptions,
}: {
	router: TRouter;
	createContext?: (opts: CreateContextOptions) => Awaitable<inferRouterContext<TRouter>>;
	internalId: string;
	message: ETRPCRequest;
	event: IpcMainEvent;
	subscriptions: Map<string, SubscriptionHandle>;
}): Promise<void> {
	if (message.method === "subscription.stop") {
		const subscription = subscriptions.get(internalId);
		if (!subscription) {
			return;
		}
		subscription.unsubscribe();
		subscriptions.delete(internalId);
		return;
	}

	if (!message?.operation) {
		return;
	}
	const { type, path, id } = message.operation;
	const abortController = new AbortController();
	if (type === "subscription") {
		// registered before any await: a stop that arrives while the context loads must still find it
		subscriptions.set(internalId, { unsubscribe: () => abortController.abort() });
	}
	let input: unknown;
	let ctx: inferRouterContext<TRouter> | Record<string, never> = {};

	const respond = (response: TRPCResponseMessage): void => {
		if (event.sender.isDestroyed()) {
			return;
		}
		event.reply(ELECTRON_TRPC_CHANNEL, transformTRPCResponse(router._def._config, response));
	};

	const buildErrorResponse = async (cause: unknown): Promise<TRPCResponseMessage> => {
		const error = getTRPCErrorFromUnknown(cause);
		return {
			id,
			error: getErrorShape({
				config: router._def._config,
				error,
				type,
				path,
				input,
				ctx,
			}),
		};
	};

	try {
		// inside the try: a bad input or a failing context must still answer, or the caller waits forever
		input = message.operation.input ? router._def._config.transformer.input.deserialize(message.operation.input) : undefined;
		ctx = (await createContext?.({ event })) ?? {};
		const result = await callProcedure({
			router,
			path,
			getRawInput: async () => input,
			ctx,
			type,
			signal: abortController.signal,
			batchIndex: 0,
		});

		if (type !== "subscription") {
			if (isAsyncIterable(result) || isObservable(result)) {
				throw new TRPCError({
					code: "UNSUPPORTED_MEDIA_TYPE",
					message: `Cannot return an async iterable or observable from a ${type} procedure over Electron IPC`,
				});
			}
			respond({
				id,
				result: {
					type: "data",
					data: result,
				},
			});
			return;
		}

		const isIterableResult = isAsyncIterable(result) || isObservable(result);
		if (!isIterableResult) {
			throw new TRPCError({
				message: `Subscription ${path} did not return an observable or a AsyncGenerator`,
				code: "INTERNAL_SERVER_ERROR",
			});
		}

		if (abortController.signal.aborted) {
			return;
		}
		const iterable = isObservable(result) ? observableToAsyncIterable(result, abortController.signal) : result;

		void (async () => {
			try {
				for await (const data of iterable) {
					if (abortController.signal.aborted) {
						break;
					}
					respond({
						id,
						result: {
							type: "data",
							data,
						},
					});
				}
				if (!abortController.signal.aborted) {
					respond({
						id,
						result: {
							type: "stopped",
						},
					});
				}
			} catch (cause) {
				if (abortController.signal.aborted) {
					return;
				}
				respond(await buildErrorResponse(cause));
			} finally {
				subscriptions.delete(internalId);
			}
		})();
	} catch (cause) {
		if (type === "subscription") {
			subscriptions.delete(internalId);
		}
		respond(await buildErrorResponse(cause));
	}
}
