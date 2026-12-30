import { existsSync } from "node:fs";
import { TRPCError } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { parseScoreFormat } from "../../lib/anilist-score";
import { defaultServiceSchema } from "../../lib/schemas/app-settings";
import { kitsuLoginSchema } from "../../lib/schemas/kitsu-login";
import { type AuthEvent, subscribeAuthEvents } from "../accounts/auth-events";
import { isReauthFlagged } from "../accounts/reauth";
import { markPrefsOffered, readServicePrefs } from "../accounts/service-prefs";
import { storedAccount } from "../accounts/stored-account";
import { activateAccount } from "../accounts/switch";
import { getAnilistLoginError } from "../anilist/oauth";
import { clearSavedResponses } from "../anilist/saved-responses";
import { clearAnilistAuth, readAnilistAuth, toPublicStatus } from "../anilist/store";
import { requestAppRelaunch } from "../handlers/quit-handler";
import { KitsuApiError } from "../kitsu/client";
import { connectKitsu } from "../kitsu/connect";
import { activeService, serviceDatabasePath } from "../lib/app-paths";
import { getMalLoginError } from "../mal/connect";
import { isMalConfigured, openMalLogin } from "../mal/oauth";
import { activeProvider } from "../providers";
import { type AccountService, accountKey, credentialsStore } from "../stores";
import { abortAniListSync } from "../sync";
import { markQueueOwner } from "../track/queue-owner";
import { t as trpc } from "../trpc";

/** Service-neutral view of whichever list account is active. */
export const accountRouter = trpc.router({
	status: trpc.procedure.query(() => {
		const service = activeService();
		const loginError = getMalLoginError() ?? getAnilistLoginError();
		// flagged after a rejected request, or an account exists whose tokens were dropped
		const needsReauth = (connected: boolean) => isReauthFlagged(service) || (credentialsStore.get("activeAccount") != null && !connected);
		if (service === "anilist") {
			const anilist = toPublicStatus(readAnilistAuth());
			return {
				service,
				connected: anilist.connected,
				needsReauth: needsReauth(anilist.connected),
				id: anilist.userId,
				username: anilist.username,
				avatarUrl: anilist.avatarUrl,
				loginError,
				malAvailable: isMalConfigured(),
				scoreFormat: anilist.scoreFormat,
			};
		}
		// MAL and Kitsu keep a fixed score format and the profile in the token entry
		const active = credentialsStore.get("activeAccount");
		const token = active ? credentialsStore.get("tokens")?.[accountKey(active)] : undefined;
		return {
			service,
			connected: activeProvider().isConnected(),
			needsReauth: needsReauth(activeProvider().isConnected()),
			id: active?.id ?? null,
			username: token?.username ?? null,
			avatarUrl: token?.avatarUrl || null,
			loginError,
			malAvailable: isMalConfigured(),
			scoreFormat: parseScoreFormat(token?.scoreFormat),
		};
	}),
	connectMal: trpc.procedure.mutation(() => {
		if (!isMalConfigured()) {
			throw new TRPCError({ code: "BAD_REQUEST", message: "VITE_MAL_CLIENT_ID is not set" });
		}
		openMalLogin();
		return { opened: true as const };
	}),
	/** Password login; Kitsu has no browser OAuth flow. Only the returned tokens are stored. */
	connectKitsu: trpc.procedure.input(kitsuLoginSchema).mutation(async ({ input }) => {
		try {
			return await connectKitsu(input.username, input.password);
		} catch (error) {
			throw new TRPCError({
				code: error instanceof KitsuApiError && (error.status === 400 || error.status === 401) ? "UNAUTHORIZED" : "BAD_REQUEST",
				message: error instanceof Error ? error.message : "Kitsu login failed",
			});
		}
	}),
	/** Accounts that have a DB on disk (statistics scope picker); the active one first. */
	list: trpc.procedure.query(() => {
		const active = activeService();
		const tokens = credentialsStore.get("tokens") ?? {};
		const accounts = Object.entries(tokens).flatMap(([key, token]) => {
			const [service, id] = key.split(":");
			const parsed = defaultServiceSchema.safeParse(service);
			if (!parsed.success || !existsSync(serviceDatabasePath(parsed.data))) {
				return [];
			}
			return [{ service: parsed.data, id: Number(id), username: token.username ?? "", active: service === active }];
		});
		// one DB per service: keep the account currently pointed at for each service
		const current = credentialsStore.get("activeAccount");
		const byService = new Map(accounts.map((account) => [account.service, account]));
		for (const account of accounts) {
			if (current && account.service === current.service && account.id === current.id) {
				byService.set(account.service, account);
			}
		}
		return [...byService.values()].toSorted((left, right) => Number(right.active) - Number(left.active));
	}),
	// "expired" has its own stream so the login splash never sees it
	onAuth: trpc.procedure.subscription(() =>
		observable<Exclude<AuthEvent, { phase: "expired" }>>((emit) =>
			subscribeAuthEvents((event) => {
				if (event.phase !== "expired") {
					emit.next(event);
				}
			}),
		),
	),
	onReauth: trpc.procedure.subscription(() =>
		observable<{ service: AccountService }>((emit) =>
			subscribeAuthEvents((event) => {
				if (event.phase === "expired") {
					emit.next({ service: event.service });
				}
			}),
		),
	),
	/** Services other than the active one whose saved login still works, so a switch needs no new login. */
	storedLogins: trpc.procedure.query(() => {
		const tokens = credentialsStore.get("tokens") ?? {};
		const now = Date.now();
		return defaultServiceSchema.options.filter((service) => service !== activeService() && storedAccount(service, tokens, now) != null);
	}),
	/** Switches to the saved login of `service` (relaunches); "login" when none works and the user has to sign in. */
	switchToStored: trpc.procedure.input(defaultServiceSchema).mutation(({ input }) => {
		const ref = storedAccount(input, credentialsStore.get("tokens") ?? {}, Date.now());
		if (!ref) {
			return "login" as const;
		}
		abortAniListSync();
		return activateAccount(ref, credentialsStore.get("activeAccount"));
	}),
	/** The active account's settings on its service (read on login and each sync); null until read or for MAL. */
	servicePrefs: trpc.procedure.query(() => {
		const active = credentialsStore.get("activeAccount");
		const stored = active ? readServicePrefs(active) : null;
		return {
			service: activeService(),
			prefs: stored ? { titleLanguage: stored.titleLanguage, showAdult: stored.showAdult, ratingSystem: stored.ratingSystem } : null,
			offered: stored?.offered ?? false,
		};
	}),
	markPrefsOffered: trpc.procedure.mutation(() => {
		const active = credentialsStore.get("activeAccount");
		if (active) {
			markPrefsOffered(active);
		}
	}),
	disconnect: trpc.procedure.mutation(({ ctx }) => {
		abortAniListSync();
		const active = credentialsStore.get("activeAccount");
		if (active) {
			// the same account signing back in still sends its unsent edits; another account drops them
			markQueueOwner(ctx.db, accountKey(active));
		}
		if (active && active.service !== "anilist") {
			const tokens = { ...credentialsStore.get("tokens") };
			delete tokens[accountKey(active)];
			credentialsStore.set("tokens", tokens);
			credentialsStore.set("activeAccount", null);
			// the open DB belongs to this service; signed out uses the AniList DB, so reopen on restart
			void requestAppRelaunch(true);
		} else {
			clearSavedResponses(ctx.db);
			clearAnilistAuth();
		}
		return { ok: true as const };
	}),
});
