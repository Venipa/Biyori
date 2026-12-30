import { useTranslation } from "@biyori/translations/react";
import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { getMutationKey } from "@trpc/react-query";
import { HeartIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { type Character, characterAge, mergeCharacterMedia, type SetCharacterFavourite, withFavourite } from "@/lib/schemas/entity";
import { PostError } from "@/mainview/components/app/anime-info/community/comments";
import { Lines, PERSON_BUTTON, PERSON_ROW, PERSON_ROW_IMAGE, Portrait } from "@/mainview/components/app/anime-info/community/people";
import { ENTITY_QUERY, EntityFrame, formatEntityDate, Profile, useEntityPlace } from "@/mainview/components/app/entity/frame";
import { PagedList, Posters, posterSkeleton, useFavourite } from "@/mainview/components/app/entity/parts";
import { Button } from "@/mainview/components/ui/button";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { useOpenEntity } from "@/mainview/lib/entity-nav";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

/** The name is not in the page until asked for. */
function SpoilerName({ name }: { name: string }) {
	const { t } = useTranslation();
	const [shown, setShown] = useState(false);
	return (
		<button
			type='button'
			className={cn("rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring", shown ? "text-left" : "h-4 w-20 bg-muted-foreground/40")}
			aria-expanded={shown}
			aria-label={shown ? undefined : t("community.showSpoiler")}
			onClick={() => setShown(!shown)}>
			{shown ? name : null}
		</button>
	);
}

/** How many AniList users have the character as a favourite, and whether you do. */
function FavouriteButton({ character }: { character: Character }) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const queryClient = useQueryClient();
	const { id } = character;
	const sending = {
		mutationKey: getMutationKey(trpc.entity.setCharacterFavourite),
		status: "pending" as const,
		predicate: ({ state }: { state: { variables: unknown } }) => (state.variables as SetCharacterFavourite | undefined)?.id === id,
	};
	// read from the mutation cache, so a page reopened while the change is on its way shows it and does not send a second toggle, which would undo it
	const [pending] = useMutationState({ filters: sending, select: ({ state }) => state.variables as SetCharacterFavourite });
	const save = trpc.entity.setCharacterFavourite.useMutation({
		retry: false,
		// offline it fails at once; the default would wait and send it later
		networkMode: "always",
		// until the new list is here the change counts as pending: the heart never jumps back
		onSuccess: () => utils.entity.favouriteCharacters.invalidate(),
	});
	const saved = useFavourite()(character);
	const { count, isFavourite } = pending ? withFavourite(saved, pending.isFavourite) : saved;
	return (
		<>
			<Button
				type='button'
				variant='outline'
				size='sm'
				className='tabular-nums'
				aria-pressed={isFavourite}
				aria-label={`${t("community.favourite")}, ${t("community.favourites", { count })}`}
				title={t(isFavourite ? "community.removeFavourite" : "community.addFavourite")}
				onClick={() => {
					if (queryClient.isMutating(sending) === 0) {
						save.mutate({ id, isFavourite: !isFavourite });
					}
				}}>
				<HeartIcon data-icon='inline-start' className={cn("transition-colors duration-200", isFavourite && "fill-current text-red-400")} />
				{new Intl.NumberFormat().format(count)}
			</Button>
			<PostError error={save.error} />
		</>
	);
}

export function CharacterPage({ id }: { id: number }) {
	const { t } = useTranslation();
	const openEntity = useOpenEntity();
	const linkName = useRouterState({ select: (state) => state.location.state.entityName });
	const { viewportRef, setReady } = useEntityPlace("character", id);
	const query = trpc.entity.character.useInfiniteQuery({ id }, { ...ENTITY_QUERY, initialCursor: 1, getNextPageParam: (last) => (last.hasNextPage ? last.page + 1 : undefined) });
	const character = query.data?.pages[0]?.character;
	const { media, actors } = mergeCharacterMedia(query.data?.pages.flatMap((page) => page.items) ?? []);
	useEffect(() => setReady(!!query.data), [query.data, setReady]);

	const ageFact = ({ value, initial }: ReturnType<typeof characterAge>) => ({ label: t(initial ? "community.initialAge" : "community.age"), value });
	const facts = (data: Character) => [
		data.gender !== "" && { label: t("community.gender"), value: data.gender },
		data.age !== "" && ageFact(characterAge(data.age)),
		data.born && { label: t("community.birthday"), value: formatEntityDate(data.born) },
		data.bloodType !== "" && { label: t("community.bloodType"), value: data.bloodType },
		data.otherNames.length + data.spoilerNames.length > 0 && {
			label: t("community.otherNames"),
			value: (
				<span className='flex flex-wrap items-center gap-x-1.5 gap-y-1'>
					{data.otherNames.length > 0 ? <span>{data.otherNames.join(", ")}</span> : null}
					{data.spoilerNames.map((name) => (
						<SpoilerName key={name} name={name} />
					))}
				</span>
			),
		},
	];

	return (
		<EntityFrame
			column={
				<Profile
					name={character?.name ?? linkName ?? ""}
					failed={!!query.error}
					loaded={character ? { ...character, facts: facts(character) } : undefined}
					action={character ? <FavouriteButton character={character} /> : null}
				/>
			}>
			<div className='min-h-0 flex-1'>
				<ScrollArea viewportRef={viewportRef} gutter={false}>
					<div className='p-4'>
						<PagedList query={query} empty={media.length === 0} skeleton={posterSkeleton}>
							{actors.length > 0 ? (
								<section className='flex flex-col gap-2 border-b pb-4'>
									<h2 className='text-sm font-semibold'>{t("community.voicedBy")}</h2>
									<ul className='grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-2'>
										{actors.map((actor) => (
											<li key={`${actor.id}-${actor.language}`} className='min-w-0'>
												<button type='button' className={cn(PERSON_BUTTON, PERSON_ROW)} onClick={() => openEntity({ kind: "person", id: actor.id, name: actor.name })}>
													<Portrait src={actor.imageUrl} className={PERSON_ROW_IMAGE} />
													<Lines name={actor.name} detail={actor.language} />
												</button>
											</li>
										))}
									</ul>
								</section>
							) : null}
							<section className='flex flex-col gap-2'>
								<h2 className='text-sm font-semibold'>{t("community.appearsIn")}</h2>
								<Posters items={media} />
							</section>
						</PagedList>
					</div>
				</ScrollArea>
			</div>
		</EntityFrame>
	);
}
