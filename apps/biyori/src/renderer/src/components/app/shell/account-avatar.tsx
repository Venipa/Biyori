import { t, useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import AnilistIcon from "@/assets/anilist.svg?react";
import KitsuIcon from "@/assets/kitsu.svg?react";
import MyAnimeListIcon from "@/assets/mal.svg?react";
import { desktopRpc } from "@/desktop-rpc";
import { ConfirmDialog } from "@/mainview/components/app/confirm/dialog";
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

export function ServiceLogo({ service, className }: { service: AccountService; className?: string }) {
	const Logo = service === "myanimelist" ? MyAnimeListIcon : service === "kitsu" ? KitsuIcon : AnilistIcon;
	return <Logo className={cn("size-4 shrink-0", className)} aria-hidden />;
}

const LIST_SERVICE_IDS: readonly AccountService[] = ["anilist", "myanimelist", "kitsu"];

export type ListServiceRow = { service: AccountService; state: "active" | "saved" | "none" };

/** Every list service with how a pick from the top bar treats it: active (nothing), saved login (switch), none (connect in Settings). */
export function useListServices(): { rows: ListServiceRow[]; choose: (row: ListServiceRow) => void } {
	const navigate = useNavigate();
	const status = trpc.account.status.useQuery().data;
	const stored = trpc.account.storedLogins.useQuery().data ?? [];
	const active = status?.connected ? status.service : null;
	const rows = LIST_SERVICE_IDS.map((service): ListServiceRow => ({ service, state: service === active ? "active" : stored.includes(service) ? "saved" : "none" }));
	function choose(row: ListServiceRow): void {
		if (row.state === "saved") {
			setPendingSwitch(row.service);
		} else if (row.state === "none") {
			void navigate({ to: "/app/settings/services" });
		}
	}
	return { rows, choose };
}

// switching relaunches the app, so a pick from a menu asks first; one dialog serves the panel and the menu bar
let pendingSwitch: AccountService | null = null;
const switchListeners = new Set<() => void>();
function setPendingSwitch(next: AccountService | null): void {
	pendingSwitch = next;
	for (const listener of switchListeners) {
		listener();
	}
}

export function ServiceSwitchDialog() {
	const { t: tr } = useTranslation();
	const navigate = useNavigate();
	const target = useSyncExternalStore(
		(listener) => {
			switchListeners.add(listener);
			return () => switchListeners.delete(listener);
		},
		() => pendingSwitch,
	);
	const current = trpc.account.status.useQuery().data?.service ?? "anilist";
	const switchToStored = trpc.account.switchToStored.useMutation();
	return (
		<ConfirmDialog
			open={target != null}
			onOpenChange={(open) => {
				if (!open) {
					setPendingSwitch(null);
				}
			}}
			title={tr("shell.switchToService", { service: target ? serviceLabel(target) : "" })}
			description={target ? tr("settings.services.switchStoredDescription", { service: serviceLabel(target), current: serviceLabel(current) }) : ""}
			confirmLabel={tr("settings.services.switchStoredConfirm")}
			pending={switchToStored.isPending}
			onConfirm={() => {
				if (!target) {
					return;
				}
				void switchToStored.mutateAsync(target).then((result) => {
					setPendingSwitch(null);
					// the saved login went bad in between: sign in from Settings as before
					if (result === "login") {
						void navigate({ to: "/app/settings/services" });
					}
				});
			}}
		/>
	);
}
