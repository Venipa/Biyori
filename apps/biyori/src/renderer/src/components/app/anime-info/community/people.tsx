import { useTranslation } from "@biyori/translations/react";
import { type ReactNode, useState } from "react";
import type { CommunityCharacter, CommunityOverview } from "@/lib/schemas/community";
import { MoreButton, moreOptions, withMore } from "@/mainview/components/app/anime-info/community/sections";
import { Hint } from "@/mainview/components/ui/hint";
import { Image } from "@/mainview/components/ui/image";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/mainview/components/ui/select";
import { Skeleton } from "@/mainview/components/ui/skeleton";
import { useOpenEntity } from "@/mainview/lib/entity-nav";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

export const ROLE_KEY = { MAIN: "community.roleMain", SUPPORTING: "community.roleSupporting", BACKGROUND: "community.roleBackground" } as const;
const CAST_GRID = "grid grid-cols-2 gap-2 @max-[44rem]/title:grid-cols-1";
const STAFF_GRID = "grid grid-cols-3 gap-x-4 gap-y-2 @max-[44rem]/title:grid-cols-2 @max-[28rem]/title:grid-cols-1";
export const PERSON_BUTTON = "flex min-w-0 items-center gap-2 text-left outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring";
/** One gap on every side of the picture (it is taller than the two lines of text), so its corner is the row's corner minus that gap. The row reaches out by the gap: the picture stays on the section's left line. */
export const PERSON_ROW = "-mx-1 w-[calc(100%+0.5rem)] rounded-lg p-1";
export const PERSON_ROW_IMAGE = "size-9 rounded-[calc(var(--radius-lg)-0.25rem)]";

// kept across titles for the session
let chosenLanguage = "Japanese";

export function Portrait({ src, className }: { src: string; className: string }) {
	// Image keeps its skeleton without a source
	return src ? <Image src={src} alt='' loading='lazy' className={cn("shrink-0", className)} /> : <span className={cn("shrink-0 bg-muted", className)} aria-hidden />;
}

export function Lines({ name, detail, className }: { name: string; detail: ReactNode; className?: string }) {
	return (
		<span className={cn("flex min-w-0 flex-1 flex-col", className)}>
			<span className='w-full truncate text-sm font-medium' title={name}>
				{name}
			</span>
			<span className='w-full truncate text-xs text-muted-foreground'>{detail}</span>
		</span>
	);
}

function CastCard({ character, language }: { character: CommunityCharacter; language: string }) {
	const { t } = useTranslation();
	const openEntity = useOpenEntity();
	const [actor, ...others] = character.voiceActors.filter((item) => item.language === language);
	const extra = actor ? [actor.note, others.length > 0 ? t("community.otherVoices", { names: others.map((item) => item.name).join(", ") }) : ""].filter(Boolean).join(" · ") : "";
	const actorButton = actor ? (
		<button
			type='button'
			className={cn(PERSON_BUTTON, "flex-1 justify-end rounded-r-md pl-2 text-right ring-inset")}
			onClick={() => openEntity({ kind: "person", id: actor.id, name: actor.name })}>
			<Lines name={actor.name} detail={actor.language} className='items-end' />
			{extra ? <span className='sr-only'>{extra}</span> : null}
			<Portrait src={actor.imageUrl} className='h-12 w-9 rounded-r-md' />
		</button>
	) : null;
	return (
		<li className='relative flex min-w-0 rounded-md border bg-card'>
			<button
				type='button'
				className={cn(PERSON_BUTTON, "flex-1 rounded-l-md pr-2 ring-inset")}
				onClick={() => openEntity({ kind: "character", id: character.id, name: character.name })}>
				<Portrait src={character.imageUrl} className='h-12 w-9 rounded-l-md' />
				<Lines name={character.name} detail={character.role ? t(ROLE_KEY[character.role]) : ""} />
			</button>
			{actorButton && extra ? <Hint content={extra}>{actorButton}</Hint> : actorButton}
		</li>
	);
}

export function CastSection({ mediaId, first }: { mediaId: number; first: CommunityOverview["cast"] | undefined }) {
	const { t } = useTranslation();
	const [language, setLanguage] = useState(chosenLanguage);
	const [wanted, setWanted] = useState(false);
	const more = trpc.community.cast.useInfiniteQuery({ mediaId }, moreOptions(wanted));
	if (!first) {
		return (
			<div className={CAST_GRID}>
				{[0, 1, 2, 3, 4, 5].map((key) => (
					<Skeleton key={key} className='h-12' />
				))}
			</div>
		);
	}
	const characters = withMore(first, more.data?.pages);
	const languages = [...new Set(characters.flatMap((character) => character.voiceActors.map((actor) => actor.language)))].filter(Boolean).sort();
	// the choice comes from another title, which may have had a language this one lacks
	const shown = [language, "Japanese"].find((item) => languages.includes(item)) ?? languages[0] ?? "";
	return (
		<>
			{languages.length > 0 ? (
				<div className='mb-3 flex justify-end'>
					<Select
						value={shown}
						onValueChange={(value) => {
							if (value) {
								chosenLanguage = value;
								setLanguage(value);
							}
						}}>
						<SelectTrigger size='sm' aria-label={t("community.voiceLanguage")}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent align='end' alignItemWithTrigger={false}>
							{languages.map((item) => (
								<SelectItem key={item} value={item}>
									{item}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
			) : null}
			<ul className={CAST_GRID}>
				{characters.map((character) => (
					<CastCard key={character.id} character={character} language={shown} />
				))}
			</ul>
			<MoreButton first={first} more={more} wanted={wanted} onWant={() => setWanted(true)} label={t("anime.showMore")} />
		</>
	);
}

export function StaffSection({ mediaId, first }: { mediaId: number; first: CommunityOverview["staff"] | undefined }) {
	const { t } = useTranslation();
	const openEntity = useOpenEntity();
	const [wanted, setWanted] = useState(false);
	const more = trpc.community.staff.useInfiniteQuery({ mediaId }, moreOptions(wanted));
	if (!first) {
		return (
			<div className={STAFF_GRID}>
				{[0, 1, 2, 3, 4, 5].map((key) => (
					<Skeleton key={key} className='h-11' />
				))}
			</div>
		);
	}
	return (
		<>
			<ul className={STAFF_GRID}>
				{withMore(first, more.data?.pages).map(({ id, role, person }) => (
					<li key={id} className='min-w-0'>
						<button type='button' className={cn(PERSON_BUTTON, PERSON_ROW)} onClick={() => openEntity({ kind: "person", id: person.id, name: person.name })}>
							<Portrait src={person.imageUrl} className={PERSON_ROW_IMAGE} />
							<Lines name={person.name} detail={role} />
						</button>
					</li>
				))}
			</ul>
			<MoreButton first={first} more={more} wanted={wanted} onWant={() => setWanted(true)} label={t("anime.showMore")} />
		</>
	);
}
