import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { trpc } from "@/mainview/trpc";

/** Signs out. Another AniList account can sign in without a restart, so the old one's likes, following list and list status go too. */
export function useDisconnect(onSuccess?: () => Promise<unknown>) {
	const queryClient = useQueryClient();
	return trpc.account.disconnect.useMutation({
		onSuccess: async () => {
			queryClient.removeQueries({ queryKey: getQueryKey(trpc.community) });
			queryClient.removeQueries({ queryKey: getQueryKey(trpc.entity) });
			await onSuccess?.();
		},
	});
}
