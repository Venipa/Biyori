import { CharacterPage } from "@/mainview/components/app/entity/character-page";
import { PersonPage } from "@/mainview/components/app/entity/person-page";
import { StudioPage } from "@/mainview/components/app/entity/studio-page";
import type { EntityKind } from "@/mainview/lib/entity-nav";

const PAGES = { studio: StudioPage, character: CharacterPage, person: PersonPage };

/** Studio, character or person, from AniList. */
export function EntityPage({ kind, id }: { kind: EntityKind; id: number }) {
	const Page = PAGES[kind];
	// a fresh tree per entity: nothing of the last one can show
	return <Page key={`${kind}:${id}`} id={id} />;
}
