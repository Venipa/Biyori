import { t } from "@biyori/translations/i18n";
import { TRPCError } from "@trpc/server";
import { observable } from "@trpc/server/observable";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { anilistSearchSchema } from "../../lib/schemas/anilist-search";
import { anilistTokenSchema } from "../../lib/schemas/anilist-token";
import { animeListEntrySchema } from "../../lib/schemas/anime-list-entry";
import { listStatusSchema } from "../../shared/list";
import { AnilistApiError } from "../anilist/client";
import { connectAnilistAccessToken } from "../anilist/connect";
import { clearAnilistLoginError, getAnilistClientId, getAnilistLoginError, openAnilistLogin, setAnilistLoginError } from "../anilist/oauth";
import { clearSavedResponses } from "../anilist/saved-responses";
import { clearAnilistAuth, readAnilistAuth, toPublicStatus } from "../anilist/store";
import { anime, listEntry } from "../db/schema";
import { serviceName } from "../lib/service-label";
import { activeProvider } from "../providers";
import { loadSeason } from "../providers/season";
import { loadAppSettings } from "../settings";
import { accountKey, credentialsStore } from "../stores";
import { abortAniListSync, getSyncSnapshot, requestAniListSync, subscribeSyncStatus } from "../sync";
import { ensureHanaStore, loadCandidates, suggestTitles } from "../track/match";
import { enqueueUpdate } from "../track/queue";
import { markQueueOwner } from "../track/queue-owner";
import { noteManualListUpdate, rematchIfUnrecognized } from "../track/tracker";
import { t as trpc } from "../trpc";

export function mapAnilistError(error: unknown): never {
	if (error instanceof TRPCError) {
		throw error;
	}
	if (error instanceof AnilistApiError) {
		throw new TRPCError({
			code: error.status === 401 ? "UNAUTHORIZED" : "BAD_REQUEST",
			message: error.message,
		});
	}
	if (error instanceof Error) {
		throw new TRPCError({
			code: "BAD_REQUEST",
			message: error.message,
		});
	}
	throw new TRPCError({
		code: "INTERNAL_SERVER_ERROR",
		message: t("main.anilist.requestFailed", { service: serviceName() }),
	});
}

/** Catalog + list routes for the active provider; mounted as `anilist` so renderer calls stay stable. */
export const catalogRouter = trpc.router({
	status: trpc.procedure.query(() => {
		const auth = readAnilistAuth();
		return {
			...toPublicStatus(auth),
			loginError: getAnilistLoginError(),
		};
	}),
	authorize: trpc.procedure.mutation(() => {
		if (!getAnilistClientId()) {
			throw new TRPCError({
				code: "BAD_REQUEST",
				message: t("main.anilist.clientIdMissing"),
			});
		}
		clearAnilistLoginError();
		try {
			return openAnilistLogin();
		} catch (error) {
			const message = error instanceof Error ? error.message : t("main.anilist.couldNotOpenLogin");
			setAnilistLoginError(message);
			throw new TRPCError({
				code: "BAD_REQUEST",
				message,
			});
		}
	}),
	connectWithToken: trpc.procedure.input(anilistTokenSchema).mutation(async ({ input }) => {
		clearAnilistLoginError();
		try {
			const status = await connectAnilistAccessToken(input.token);
			return {
				...status,
				loginError: null as string | null,
			};
		} catch (error) {
			mapAnilistError(error);
		}
	}),
	disconnect: trpc.procedure.mutation(({ ctx }) => {
		clearAnilistLoginError();
		abortAniListSync();
		const active = credentialsStore.get("activeAccount");
		if (active) {
			// same rule as account.disconnect: another account signing in drops these unsent edits
			markQueueOwner(ctx.db, accountKey(active));
		}
		clearSavedResponses(ctx.db);
		clearAnilistAuth();
		return {
			...toPublicStatus(null),
			loginError: null as string | null,
		};
	}),
	sync: trpc.procedure.mutation(() => {
		return requestAniListSync();
	}),
	syncStatus: trpc.procedure.query(() => {
		return getSyncSnapshot();
	}),
	onSyncStatus: trpc.procedure.subscription(() => {
		return observable<ReturnType<typeof getSyncSnapshot>>((emit) => {
			emit.next(getSyncSnapshot());
			return subscribeSyncStatus((next) => {
				emit.next(next);
			});
		});
	}),
	season: trpc.procedure
		.input(
			z.object({
				season: z.enum(["WINTER", "SPRING", "SUMMER", "FALL"]),
				seasonYear: z.number().int(),
				forceRefresh: z.boolean().default(false),
			}),
		)
		.query(async ({ input, signal }) => {
			try {
				const settings = loadAppSettings();
				return await loadSeason(activeProvider(), {
					season: input.season,
					seasonYear: input.seasonYear,
					titleLanguage: settings.titleLanguage,
					forceRefresh: input.forceRefresh,
					signal,
				});
			} catch (error) {
				mapAnilistError(error);
			}
		}),
	search: trpc.procedure.input(anilistSearchSchema).query(async ({ ctx, input }) => {
		try {
			const result = await activeProvider().search(input.q, input.page);
			if (result.items.length > 0 || input.page > 1) {
				return { ...result, retriedAs: null };
			}
			// "sololeveling" finds nothing remotely; retry with the best title match on the list ("Solo Leveling" → its main title)
			const listed = await loadCandidates(ctx.db);
			await ensureHanaStore(ctx.db);
			const local = (await suggestTitles(input.q, listed))[0];
			if (!local || local.score <= 0.5) {
				return { ...result, retriedAs: null };
			}
			return { ...(await activeProvider().search(local.title, 1)), retriedAs: local.title };
		} catch (error) {
			mapAnilistError(error);
		}
	}),
	addFromSearch: trpc.procedure
		.input(
			z.object({
				mediaId: z.number().int(),
				status: listStatusSchema.optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			try {
				const status = input.status ?? loadAppSettings().defaultAddToListStatus;
				await activeProvider().addEntry(ctx.db, input.mediaId, status);
				await rematchIfUnrecognized();
				return { id: input.mediaId };
			} catch (error) {
				mapAnilistError(error);
			}
		}),
	saveEntry: trpc.procedure
		.input(
			animeListEntrySchema.extend({
				animeId: z.number().int(),
				// omitted = keep the stored value (status-only changes from menus)
				status: listStatusSchema.optional(),
				progress: z.coerce.number().int().min(0).optional(),
				notes: z.string().optional(),
				rewatching: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			try {
				const rows = await ctx.db
					.select({
						id: anime.id,
						title: anime.title,
						status: listEntry.status,
						score: listEntry.score,
						timesRewatched: listEntry.timesRewatched,
						episodesWatched: listEntry.episodesWatched,
						notes: listEntry.notes,
						rewatching: listEntry.rewatching,
						episodes: anime.episodes,
					})
					.from(anime)
					.innerJoin(listEntry, eq(listEntry.animeId, anime.id))
					.where(eq(anime.id, input.animeId))
					.limit(1);
				const row = rows[0];
				if (!row) {
					throw new TRPCError({
						code: "NOT_FOUND",
						message: t("main.anilist.animeNotFound"),
					});
				}
				const wanted = input.progress ?? row.episodesWatched;
				// no more than the known episode count (0 = unknown, e.g. still airing)
				const progress = row.episodes > 0 ? Math.min(wanted, row.episodes) : wanted;
				await enqueueUpdate(ctx.db, {
					animeId: input.animeId,
					title: row.title,
					episode: progress,
					payload: {
						status: input.status ?? listStatusSchema.catch("Currently watching").parse(row.status),
						progress,
						score: input.score === undefined ? row.score : input.score,
						notes: input.notes ?? row.notes,
						rewatching: input.rewatching ?? Boolean(row.rewatching),
						timesRewatched: input.timesRewatched ?? row.timesRewatched,
						...(input.dateStarted !== undefined ? { dateStarted: input.dateStarted } : {}),
						...(input.dateCompleted !== undefined ? { dateCompleted: input.dateCompleted } : {}),
					},
				});
				await noteManualListUpdate(input.animeId);
				return { ok: true as const };
			} catch (error) {
				mapAnilistError(error);
			}
		}),
});
