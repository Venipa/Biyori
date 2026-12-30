import { useTranslation } from "@biyori/translations/react";
import { HeartIcon } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { type Credit, type EntityMedia, type Favourite, withFavourite } from "@/lib/schemas/entity";
import { AnimeCover } from "@/mainview/components/app/anime/cover";
import { LoadError } from "@/mainview/components/app/anime-info/community/comments";
import { Lines, PERSON_BUTTON, Portrait, ROLE_KEY } from "@/mainview/components/app/anime-info/community/people";
import { STATUS_DOT } from "@/mainview/components/app/anime-info/community/sections";
import { TitleCardMenu } from "@/mainview/components/app/anime-info/title-card-menu";
import { ENTITY_QUERY } from "@/mainview/components/app/entity/frame";
import { Button } from "@/mainview/components/ui/button";
import { Checkbox } from "@/mainview/components/ui/checkbox";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/mainview/components/ui/toggle-group";
import { useAnimeInfoNav } from "@/mainview/lib/anime-info-nav";
import { useOpenEntity } from "@/mainview/lib/entity-nav";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export const POSTER_GRID = "grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3";
export const CREDIT_GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(28rem,100%),1fr))] gap-2";

function useOpenTitle() {
	const animeInfo = useAnimeInfoNav();
	return (media: EntityMedia) =>
		animeInfo.open({
			id: media.id,
			infoTab: "main",
			title: media.title,
			coverUrl: media.coverUrl || undefined,
			mediaType: media.mediaType === "MANGA" ? "MANGA" : undefined,
		});
}

/** The status in the app's own list, so a change shows at once; AniList's for manga and until the list is loaded. */
function useListStatus(): (media: EntityMedia) => EntityMedia["status"] {
	const listed = trpc.anime.listed.useQuery().data;
	return useMemo(() => {
		const byId = listed && new Map(listed.map((row) => [row.id, row.status]));
		return (media) => {
			if (!byId || media.mediaType === "MANGA") {
				return media.status;
			}
			const status = byId.get(media.id);
			return status && Object.hasOwn(STATUS_DOT, status) ? (status as EntityMedia["status"]) : null;
		};
	}, [listed]);
}

function StatusDot({ status }: { status: EntityMedia["status"] }) {
	const { t } = useTranslation();
	return status ? (
		<span className='relative inline-flex shrink-0 items-center' title={t(STATUS_DOT[status].labelKey)}>
			<span className={cn("size-1.5 rounded-full", STATUS_DOT[status].dot)} aria-hidden />
			<span className='sr-only'>{t(STATUS_DOT[status].labelKey)}</span>
		</span>
	) : null;
}

export function Posters({ items }: { items: EntityMedia[] }) {
	const openTitle = useOpenTitle();
	const listStatus = useListStatus();
	return (
		<ul className={POSTER_GRID}>
			{items.map((media) => (
				<li key={media.id} className='min-w-0'>
					<TitleCardMenu media={media} onOpen={() => openTitle(media)}>
						<button
							type='button'
							className='group flex w-full flex-col gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
							title={media.title}
							onClick={() => openTitle(media)}>
							<AnimeCover
								id={media.id}
								coverUrl={media.coverUrl || undefined}
								alt=''
								className='aspect-2/3 w-full overflow-hidden rounded-md bg-muted transition-[filter] group-hover:brightness-110'
								lazy
							/>
							<span className='w-full truncate text-xs font-medium'>{media.title}</span>
							<span className='flex w-full items-center gap-1.5 text-xs text-muted-foreground tabular-nums'>
								<StatusDot status={listStatus(media)} />
								<span className='truncate'>{[media.format, media.score > 0 ? `${media.score}%` : ""].filter(Boolean).join(" · ")}</span>
							</span>
						</button>
					</TitleCardMenu>
				</li>
			))}
		</ul>
	);
}

const compact = new Intl.NumberFormat(undefined, { notation: "compact" });

/** A character's favourites as they are now: the answer itself is up to a day old. Until your list is here it shows as it was saved. */
export function useFavourite() {
	const yours = trpc.entity.favouriteCharacters.useQuery(undefined, ENTITY_QUERY).data;
	return ({ id, favourite }: { id: number; favourite: Favourite }) => (yours ? withFavourite(favourite, yours.has(id)) : favourite);
}

function FavouriteCount({ count, isFavourite }: Favourite) {
	const { t } = useTranslation();
	if (count <= 0) {
		return null;
	}
	const label = [t("community.favourites", { count }), isFavourite && t("community.yourFavourite")].filter(Boolean).join(" · ");
	return (
		<span className='relative inline-flex shrink-0 items-center gap-0.5 tabular-nums' title={label}>
			<HeartIcon className={cn("size-3", isFavourite && "fill-current text-red-400")} aria-hidden />
			<span aria-hidden>{compact.format(count)}</span>
			<span className='sr-only'>{label}</span>
		</span>
	);
}

/** The cast card turned around: who or what on the left, the title on the right. */
export function CreditCards({ items }: { items: Credit[] }) {
	const { t } = useTranslation();
	const favouriteOf = useFavourite();
	const openEntity = useOpenEntity();
	const openTitle = useOpenTitle();
	const listStatus = useListStatus();
	return (
		<ul className={CREDIT_GRID}>
			{items.map(({ key, media, character, detail, moreTitles }) => (
				<li key={key} className='flex min-w-0 rounded-md border bg-card'>
					{character ? (
						<button
							type='button'
							className={cn(PERSON_BUTTON, "flex-1 rounded-l-md pr-2 ring-inset")}
							onClick={() => openEntity({ kind: "character", id: character.id, name: character.name })}>
							<Portrait src={character.imageUrl} className='h-12 w-9 rounded-l-md' />
							<Lines
								name={character.name}
								detail={
									<span className='flex items-center gap-2'>
										<span className='truncate'>
											{detail
												.split(", ")
												.map((role) => (Object.hasOwn(ROLE_KEY, role) ? t(ROLE_KEY[role as keyof typeof ROLE_KEY]) : role))
												.join(", ")}
										</span>
										<FavouriteCount {...favouriteOf(character)} />
									</span>
								}
							/>
						</button>
					) : (
						<span className='flex min-w-0 flex-1 items-center px-2 text-sm' title={detail}>
							<span className='line-clamp-2'>{detail}</span>
						</span>
					)}
					<TitleCardMenu media={media} onOpen={() => openTitle(media)}>
						<button type='button' className={cn(PERSON_BUTTON, "flex-1 justify-end rounded-r-md pl-2 text-right ring-inset")} onClick={() => openTitle(media)}>
							<span className='flex min-w-0 flex-1 flex-col items-end'>
								<span className='w-full truncate text-sm font-medium' title={media.title}>
									{media.title}
								</span>
								<span className='flex max-w-full items-center gap-1.5 text-xs text-muted-foreground'>
									<StatusDot status={listStatus(media)} />
									<span className='truncate'>{[media.format, media.year, moreTitles ? t("community.moreTitles", { count: moreTitles }) : ""].filter(Boolean).join(" · ")}</span>
								</span>
							</span>
							<Portrait src={media.coverUrl} className='h-12 w-9 rounded-r-md' />
						</button>
					</TitleCardMenu>
				</li>
			))}
		</ul>
	);
}

/** Sections by start year, in the order the items arrive. */
export function byYear<T>(items: T[], yearOf: (item: T) => number | null): [number | null, T[]][] {
	const years = new Map<number | null, T[]>();
	for (const item of items) {
		const year = yearOf(item);
		years.set(year, [...(years.get(year) ?? []), item]);
	}
	return [...years];
}

export function SortBar<T extends string>({
	sorts,
	sort,
	onSort,
	checks,
}: {
	sorts: readonly { value: T; label: string }[];
	sort: T;
	onSort: (sort: T) => void;
	checks: { label: string; checked: boolean; onChange: (checked: boolean) => void }[];
}) {
	const { t } = useTranslation();
	return (
		<div className='flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-4 py-2'>
			<ToggleGroup
				aria-label={t("community.sortBy")}
				size='sm'
				value={[sort]}
				onValueChange={(value) => {
					const next = sorts.find((item) => item.value === value[0]);
					if (next) {
						onSort(next.value);
					}
				}}>
				{sorts.map((item) => (
					<ToggleGroupItem key={item.value} value={item.value}>
						{item.label}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			<div className='flex flex-wrap items-center gap-4'>
				{checks.map((check) => (
					<label key={check.label} className='flex items-center gap-2 text-sm'>
						<Checkbox checked={check.checked} onCheckedChange={check.onChange} />
						{check.label}
					</label>
				))}
			</div>
		</div>
	);
}

type ListQuery = {
	data: unknown;
	error: { message: string; data?: { code?: string } | null } | null;
	hasNextPage: boolean;
	isFetchingNextPage: boolean;
	isPlaceholderData: boolean;
	fetchNextPage: () => unknown;
	refetch: () => unknown;
};

/** Loading, error, empty and Show more around a paged list; the old list stays dimmed while a new sort loads. */
export function PagedList({ query, empty, skeleton, children }: { query: ListQuery; empty: boolean; skeleton: ReactNode; children: ReactNode }) {
	const { t } = useTranslation();
	if (!query.data) {
		return query.error ? <LoadError error={query.error} onRetry={() => void query.refetch()} /> : skeleton;
	}
	return (
		<div className={cn("flex flex-col gap-3 transition-opacity", query.isPlaceholderData && "opacity-50")} aria-busy={query.isPlaceholderData}>
			{empty && !query.hasNextPage ? <p className='text-sm text-muted-foreground'>{t("community.noTitles")}</p> : children}
			{query.error ? (
				<LoadError error={query.error} onRetry={() => void (query.hasNextPage ? query.fetchNextPage() : query.refetch())} />
			) : query.hasNextPage ? (
				<Button type='button' variant='outline' size='sm' className='self-start' loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
					{t("anime.showMore")}
				</Button>
			) : null}
		</div>
	);
}

export const posterSkeleton = (
	<div className={POSTER_GRID}>
		{[0, 1, 2, 3, 4, 5, 6, 7].map((key) => (
			<Skeleton key={key} className='aspect-2/3' />
		))}
	</div>
);

export const creditSkeleton = (
	<div className={CREDIT_GRID}>
		{[0, 1, 2, 3, 4, 5, 6, 7].map((key) => (
			<Skeleton key={key} className='h-12' />
		))}
	</div>
);
