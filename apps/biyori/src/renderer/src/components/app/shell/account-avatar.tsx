import { t } from "@biyori/translations/react";
import { desktopRpc } from "@/desktop-rpc";
import { Image } from "@/mainview/components/ui/image";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export function AccountAvatar({ initials, avatarUrl, className }: { initials: string; avatarUrl: string | null; className: string }) {
	return (
		<span className={cn("relative flex items-center justify-center overflow-hidden rounded-full bg-muted font-medium text-muted-foreground ring-1 ring-border", className)}>
			{initials}
			{avatarUrl ? <Image src={avatarUrl} alt='' className='absolute inset-0 size-full rounded-full' skeletonClassName='rounded-full' /> : null}
		</span>
	);
}

export type AccountService = "anilist" | "myanimelist" | "kitsu";

export function openServiceProfile(service: AccountService, username: string, id?: number | null): void {
	const name = encodeURIComponent(username);
	// Kitsu display names are not URL slugs; its profile URL takes the numeric user id
	const url =
		service === "myanimelist" ? `https://myanimelist.net/profile/${name}` : service === "kitsu" && id ? `https://kitsu.app/users/${id}` : `https://anilist.co/user/${name}/`;
	void desktopRpc.request.openExternal({ url });
}

export function serviceLabel(service: AccountService): string {
	switch (service) {
		case "myanimelist":
			return t("anime.myAnimeList");
		case "kitsu":
			return t("anime.kitsu");
		default:
			return t("anime.anilist");
	}
}

/** Service whose DB (and anime ids) the app is running on. */
export function useActiveService(): AccountService {
	return trpc.account.status.useQuery().data?.service ?? "anilist";
}

/** Manga page on the service the related ids came from. */
export function serviceMangaUrl(service: AccountService, id: number): string {
	switch (service) {
		case "myanimelist":
			return `https://myanimelist.net/manga/${id}`;
		case "kitsu":
			return `https://kitsu.app/manga/${id}`;
		default:
			return `https://anilist.co/manga/${id}`;
	}
}

export function serviceAnimeUrl(service: AccountService, id: number): string {
	switch (service) {
		case "myanimelist":
			return `https://myanimelist.net/anime/${id}`;
		case "kitsu":
			return `https://kitsu.app/anime/${id}`;
		default:
			return `https://anilist.co/anime/${id}`;
	}
}
