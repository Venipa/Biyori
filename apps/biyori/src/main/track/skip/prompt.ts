import { t } from "@biyori/translations/i18n";
import type { PlaybackSection } from "../../../lib/playback-sections";
import type { AppSettings } from "../../../lib/schemas/app-settings";
import type { PlayerLink } from "../connections";
import { PROMPT_KEY } from "../connections/prompt-key";

/** How long "Skipped opening" stays, with the key that goes back. */
const UNDO_MS = 6000;

/** What the player shows for one playing file. */
export class SkipPrompt {
	private shown: PlaybackSection["kind"] | null = null;
	private undoTimer: ReturnType<typeof setTimeout> | null = null;
	/** skipped by itself or from Biyori: going back to it is never skipped again */
	private readonly skipped = new Set<PlaybackSection["kind"]>();

	constructor(private readonly link: PlayerLink) {}

	/** `section`: the one at the reported position, null outside of them. */
	step(section: PlaybackSection | null, mode: AppSettings["skipMode"]): void {
		if (mode === "auto") {
			if (section && !this.skipped.has(section.kind)) {
				this.hide();
				this.skip(section);
				this.show(section, t(`main.skip.${section.kind}Skipped`), t("main.skip.goBack", { key: PROMPT_KEY }), section.start);
				this.undoTimer = setTimeout(() => this.hide(), UNDO_MS);
			}
			return;
		}
		if ((section?.kind ?? null) !== this.shown) {
			this.hide();
			if (section) {
				this.show(section, t(`main.skip.${section.kind}`), PROMPT_KEY, section.end);
			}
		}
	}

	skip(section: PlaybackSection): void {
		this.skipped.add(section.kind);
		this.link.seek(section.end);
	}

	hide(): void {
		if (this.undoTimer) {
			clearTimeout(this.undoTimer);
			this.undoTimer = null;
		}
		if (this.shown) {
			this.shown = null;
			this.link.prompt(null);
		}
	}

	private show(section: PlaybackSection, text: string, hint: string, target: number): void {
		this.shown = section.kind;
		this.link.prompt({ text, hint, target });
	}
}
