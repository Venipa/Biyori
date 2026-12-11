import { assetPath } from "@/lib/paths";
import { CatMask } from "./cat-mask";

const rows = [
	["AniList", "24 → 25 / 26", "synced"],
	["MyAnimeList", "24 → 25 / 26", "synced"],
	["Kitsu", "24 → 25 / 26", "synced"],
	["Discord", "Watching · ep 25", "presence"],
] as const;

/** The real library as a sumi print, one poster bleeds into colour, the cat hanko lands on it, then the sync rows rule in. CSS only (see hero-art.css); one shot, the final frame is the base style. */
export function HeroArt() {
	const src = assetPath("/hero-library.webp");

	return (
		<div className='bi-hero relative z-10 mx-auto w-full max-w-xl lg:mx-0 lg:max-w-none'>
			<div className='bi-hero-print'>
				<img
					src={src}
					alt='Biyori library: a grid of anime posters with episode progress and airing times'
					width={900}
					height={673}
					fetchPriority='high'
					decoding='async'
					className='bi-hero-g'
				/>
				<img src={src} alt='' aria-hidden width={900} height={673} decoding='async' className='bi-hero-c' />
				<i aria-hidden className='bi-hero-dots' />
				<i aria-hidden className='bi-hero-bar' />
				<span aria-hidden className='bi-hero-chip'>
					<s />
					ep 25 / 26 · logged
				</span>
				<span aria-hidden className='bi-hero-seal'>
					<i className='bi-hero-ring' />
					<svg viewBox='0 0 1024 1024'>
						<CatMask id='bi-hero-cat' />
						<rect width='1024' height='1024' rx='170' fill='#ea3a2f' mask='url(#bi-hero-cat)' />
					</svg>
				</span>
			</div>
			<ul aria-hidden className='bi-hero-led'>
				{rows.map(([name, detail, state], i) => (
					<li key={name} style={{ "--i": i } as React.CSSProperties}>
						<b>{name}</b>
						<span>Tensei Juukishi</span>
						<em>{detail}</em>
						<u>{state}</u>
						<i />
					</li>
				))}
			</ul>
		</div>
	);
}
