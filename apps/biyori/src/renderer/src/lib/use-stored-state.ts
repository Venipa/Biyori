import { useState } from "react";
import type { z } from "zod";

/** The stored value when it parses and matches the schema; otherwise the fallback. */
export function readStored<S extends z.ZodType>(storage: Storage, key: string, schema: S, fallback: z.output<S>): z.output<S> {
	try {
		const raw = storage.getItem(key);
		if (raw == null) {
			return fallback;
		}
		const parsed = schema.safeParse(JSON.parse(raw));
		return parsed.success ? parsed.data : fallback;
	} catch {
		return fallback;
	}
}

/** useState backed by localStorage or sessionStorage (JSON); the type comes from the schema, which checks every read. */
export function useStoredState<S extends z.ZodType>(
	storage: Storage,
	key: string,
	schema: S,
	fallback: z.output<S>,
): [z.output<S>, (update: z.output<S> | ((prev: z.output<S>) => z.output<S>)) => void] {
	const [value, setValue] = useState<z.output<S>>(() => readStored(storage, key, schema, fallback));
	return [
		value,
		(update) => {
			setValue((prev) => {
				const next = typeof update === "function" ? (update as (prev: z.output<S>) => z.output<S>)(prev) : update;
				storage.setItem(key, JSON.stringify(next));
				return next;
			});
		},
	];
}
