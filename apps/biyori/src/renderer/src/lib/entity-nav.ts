import { useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect } from "react";
import { z } from "zod";

export type EntityKind = "studio" | "character" | "person";
/** `producer`: a studio opened for what it produced, not animated. */
export type EntityRef = { kind: EntityKind; id: number; name: string; producer?: boolean };

declare module "@tanstack/react-router" {
	interface HistoryState {
		entityName?: string;
		entityProducer?: boolean;
	}
}

const entityId = z.coerce.number().int().positive();

/** Route `params` of the three entity pages. */
export const entityParams = {
	parse: ({ id }: { id: string }) => ({ id: entityId.parse(id) }),
	stringify: ({ id }: { id: number }) => ({ id: String(id) }),
};

let titleViewport: HTMLElement | null = null;
// by history entry: title → person → title → studio leaves two of them
const leftAt = new Map<string, number>();

/** The title page unmounts while an entity page shows: Back to its history entry restores the scroll. */
export function useTitleScrollReturn(viewport: HTMLElement | null): void {
	const router = useRouter();
	useEffect(() => {
		if (!viewport) {
			return;
		}
		titleViewport = viewport;
		const key = router.state.location.state.__TSR_key;
		const top = key ? leftAt.get(key) : undefined;
		if (key && top != null) {
			viewport.scrollTop = top;
			leftAt.delete(key);
		}
		return () => {
			titleViewport = null;
		};
	}, [viewport, router]);
}

/** Opens an entity's page. Leaving the title page this way still goes through its unsaved-changes blocker. */
export function useOpenEntity(): (ref: EntityRef) => void {
	const navigate = useNavigate();
	const router = useRouter();
	return useCallback(
		({ kind, id, name, producer }: EntityRef) => {
			const key = router.state.location.state.__TSR_key;
			if (titleViewport && key) {
				leftAt.set(key, titleViewport.scrollTop);
			}
			void navigate({ to: `/app/${kind}/$id`, params: { id }, state: { entityName: name, entityProducer: producer } });
		},
		[navigate, router],
	);
}
