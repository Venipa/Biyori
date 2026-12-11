import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join } from "node:path";
import { initWasm, Resvg } from "@resvg/resvg-wasm";
import type { CSSProperties, ReactNode } from "react";
import satori from "satori";
import { buildChapters, findChapter } from "@/lib/chapters";
import { kanjiPaths, kanjiViewBox } from "@/lib/og-kanji";
import { appName, appTagline } from "@/lib/shared";
import { source } from "@/lib/source";

/** Sumi + shu, same tokens as app/global.css. */
const c = {
	sumi: "#0e0c0c",
	shu: "#ea3a2f",
	ink: "#f4ece6",
	ash: "#b9aea6",
	line: "rgba(244,236,230,0.16)",
} as const;

const SERVICES = ["AniList", "MyAnimeList", "Kitsu"] as const;

// Pinned like next/og 0.11 (satori 0.25, resvg-wasm 2.4): newer satori paints absolute children over in-flow ones (breaks the banner) and resvg 2.6 panics on the old box-shadow filter.
let wasm: Promise<void> | undefined;
const loadWasm = () => (wasm ??= readFile(createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm")).then(initWasm));

// Geist statics, Latin subset with GPOS removed: satori mis-applies Geist's kerning around spaces (uneven word gaps), so the vendored files carry no kern table.
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 500 | 700; style: "normal" }[]> | undefined;
const loadFonts = () =>
	(fonts ??= Promise.all(
		(
			[
				["Regular", 400],
				["Medium", 500],
				["Bold", 700],
			] as const
		).map(async ([file, weight]) => ({
			name: "Geist",
			data: await readFile(join(process.cwd(), `lib/fonts/Geist-${file}.ttf`)),
			weight,
			style: "normal" as const,
		})),
	));

/** JSX -> PNG response (what next/og's ImageResponse did): satori to SVG, resvg to PNG. */
async function renderPng(node: ReactNode, { width, height }: { width: number; height: number }) {
	await loadWasm();
	const svg = await satori(node, { width, height, fonts: await loadFonts() });
	const png = new Resvg(svg).render().asPng();
	return new Response(Buffer.from(png), { headers: { "Content-Type": "image/png" } });
}

const dataUrl = async (file: string, mime: string) => `data:${mime};base64,${(await readFile(join(process.cwd(), file))).toString("base64")}`;
const getLogoDataUrl = () => dataUrl("public/logo.svg", "image/svg+xml");

/** One kanji drawn as paths, a touch of stroke standing in for bold. */
function Kanji({ ch, size, color, style }: { ch: string; size: number; color: string; style?: CSSProperties }) {
	const d = kanjiPaths[ch];
	if (!d) return null;
	return (
		<svg width={size} height={size} viewBox={kanjiViewBox} style={style}>
			<path d={d} fill={color} stroke={color} strokeWidth={7} strokeLinejoin='round' />
		</svg>
	);
}

/** The enso from hero-art: two strokes, shu red. */
function Enso({ size, style }: { size: number; style: CSSProperties }) {
	return (
		<svg width={size} height={size} viewBox='0 0 100 100' style={{ position: "absolute", ...style }}>
			<g fill='none' stroke={c.shu} strokeLinecap='round'>
				<path d='M52 8C26 6 8 26 10 52c2 26 24 42 48 38 22-4 34-24 30-44' strokeWidth='7' />
				<path d='M52 10C28 10 12 28 13 50c2 22 22 36 44 33' strokeWidth='3' opacity='.6' />
			</g>
		</svg>
	);
}

/** Red seal: the kanji stacked top to bottom, tilted like a stamp. */
function Hanko({ text, box, glyph }: { text: string; box: number; glyph: number }) {
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				width: box,
				height: box,
				borderRadius: Math.round(box * 0.16),
				background: c.shu,
				transform: "rotate(-6deg)",
			}}>
			{[...text].map((ch, i) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: fixed glyph run, never reordered
				<Kanji key={`${ch}${i}`} ch={ch} size={glyph} color='#fff' />
			))}
		</div>
	);
}

function Field({ children }: { children: ReactNode }) {
	return <div style={{ display: "flex", position: "relative", width: "100%", height: "100%", overflow: "hidden", background: c.sumi, color: c.ink }}>{children}</div>;
}

function Services({ size }: { size: number }) {
	return (
		<div style={{ display: "flex", gap: Math.round(size * 0.5) }}>
			{SERVICES.map((name) => (
				<div
					key={name}
					style={{
						display: "flex",
						border: `1px solid ${c.line}`,
						borderRadius: 999,
						padding: `${Math.round(size * 0.32)}px ${Math.round(size * 0.85)}px`,
						fontSize: size,
						fontWeight: 500,
						color: c.ink,
					}}>
					{name}
				</div>
			))}
		</div>
	);
}

function HomeOg({ logoSrc, shotSrc }: { logoSrc: string; shotSrc: string }) {
	const shotW = 1056;
	return (
		<Field>
			<Enso size={640} style={{ top: -120, right: -70 }} />
			<div style={{ display: "flex", flexDirection: "column", alignItems: "center", position: "absolute", top: 40, right: 64 }}>
				<Kanji ch='日' size={96} color={c.ink} />
				<Kanji ch='和' size={96} color={c.ink} style={{ marginTop: 4 }} />
			</div>
			<div style={{ display: "flex", position: "absolute", top: 262, right: 52 }}>
				<Hanko text='日和' box={72} glyph={28} />
			</div>
			<div style={{ display: "flex", flexDirection: "column", position: "absolute", top: 64, left: 72 }}>
				<div style={{ display: "flex", alignItems: "center", gap: 28 }}>
					<img src={logoSrc} alt='' width={96} height={96} />
					<div style={{ fontSize: 112, fontWeight: 700, letterSpacing: -2, lineHeight: 1 }}>{appName}</div>
				</div>
				<div style={{ marginTop: 28, fontSize: 34, fontWeight: 400, color: c.ash }}>{appTagline}</div>
				<div style={{ display: "flex", marginTop: 28 }}>
					<Services size={22} />
				</div>
			</div>
			<div
				style={{
					display: "flex",
					position: "absolute",
					top: 372,
					left: 72,
					width: shotW,
					height: 600,
					borderRadius: 14,
					border: `1px solid ${c.line}`,
					overflow: "hidden",
				}}>
				<img src={shotSrc} alt='' width={shotW} height={Math.round((shotW * 830) / 1550)} />
			</div>
		</Field>
	);
}

/** Chapter (kanji + name) of a docs page url, if it sits in one. */
function chapterOf(url?: string) {
	return url ? findChapter(buildChapters(source.getPageTree()), url) : undefined;
}

function DocsOg({ title, description, logoSrc, chapter }: { title: string; description?: string; logoSrc: string; chapter?: { name: string; kanji: string } }) {
	return (
		<Field>
			<Enso size={560} style={{ top: -150, right: -150 }} />
			{chapter?.kanji ? (
				<div style={{ display: "flex", position: "absolute", top: 64, right: 80 }}>
					<Hanko text={chapter.kanji} box={104} glyph={64} />
				</div>
			) : null}
			<div style={{ display: "flex", flexDirection: "column", justifyContent: "center", position: "absolute", top: 0, left: 0, width: 1200, height: 630, padding: "0 80px" }}>
				<div style={{ display: "flex", alignItems: "center", gap: 14 }}>
					<img src={logoSrc} alt='' width={52} height={52} />
					<div style={{ fontSize: 30, fontWeight: 700 }}>{appName}</div>
					<div style={{ fontSize: 30, fontWeight: 400, color: c.ash }}>Docs</div>
					{chapter ? <div style={{ fontSize: 24, fontWeight: 500, color: c.shu, marginLeft: 12 }}>{chapter.name}</div> : null}
				</div>
				<div style={{ marginTop: 44, fontSize: 68, fontWeight: 700, letterSpacing: -1.4, lineHeight: 1.1, maxWidth: 940 }}>{title}</div>
				{description ? <div style={{ marginTop: 22, fontSize: 28, color: c.ash, maxWidth: 880, lineHeight: 1.4, lineClamp: 3 }}>{description}</div> : null}
			</div>
			<div style={{ display: "flex", position: "absolute", left: 80, bottom: 52, alignItems: "center", gap: 16, fontSize: 22, color: c.ash }}>
				<div style={{ display: "flex", width: 40, height: 3, background: c.shu }} />
				{SERVICES.join(" · ")}
			</div>
		</Field>
	);
}

export async function createOgImage({ title, description, url }: { title: string; description?: string; url?: string }) {
	const logoSrc = await getLogoDataUrl();
	return renderPng(<DocsOg title={title} description={description} logoSrc={logoSrc} chapter={chapterOf(url)} />, { width: 1200, height: 630 });
}

export const homeOgSize = { width: 1200, height: 630 } as const;

export async function createHomeOgImage() {
	const [logoSrc, shotSrc] = await Promise.all([getLogoDataUrl(), dataUrl("public/app-nowplaying-1.png", "image/png")]);
	return renderPng(<HomeOg logoSrc={logoSrc} shotSrc={shotSrc} />, homeOgSize);
}

/** 400x68 promo banner (layout: venipa.net docs/banners.md); k scales every base px. */
export async function createBannerImage(k: 1 | 2) {
	const logoSrc = await getLogoDataUrl();
	return renderPng(
		<Field>
			<Enso size={120 * k} style={{ top: -26 * k, right: -34 * k }} />
			<div style={{ display: "flex", alignItems: "center", position: "absolute", top: 0, left: 0, width: 400 * k, height: 68 * k, padding: `0 ${8 * k}px` }}>
				<img src={logoSrc} alt='' width={50 * k} height={50 * k} />
				<div style={{ display: "flex", flexDirection: "column", flex: 1, marginLeft: 10 * k }}>
					<div style={{ fontSize: 24 * k, fontWeight: 700, letterSpacing: -0.4 * k, lineHeight: 1.1 }}>{appName}</div>
					<div style={{ fontSize: 12 * k, color: c.ash }}>Desktop anime tracker</div>
				</div>
				<div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", paddingRight: 64 * k, fontSize: 12 * k, fontWeight: 500, lineHeight: 1.35 }}>
					<div style={{ display: "flex" }}>AniList · MAL · Kitsu</div>
					<div style={{ display: "flex", color: c.ash }}>Library scan</div>
					<div style={{ display: "flex", color: c.ash }}>Discord presence</div>
				</div>
				<div style={{ display: "flex", position: "absolute", top: 12 * k, right: 12 * k }}>
					<Hanko text='日和' box={42 * k} glyph={16 * k} />
				</div>
			</div>
		</Field>,
		{ width: 400 * k, height: 68 * k },
	);
}
