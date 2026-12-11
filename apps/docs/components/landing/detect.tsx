"use client";

import { useEffect, useRef } from "react";

const SEGS = ["[SubsPlease] ", "Sousou no Frieren", " - ", "07", " (1080p) ", "[A1B2C3D4].mkv"];
// [segment index, slot index]
const MAP = [
	[0, 0],
	[1, 1],
	[3, 2],
	[4, 3],
] as const;
const SLOTS = ["Group", "Title", "Episode", "Quality"];
const CELLS = Array.from({ length: 28 }, (_, i) => `ep${i + 1}`);
const SPRING = "cubic-bezier(.34,1.56,.64,1)";

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Pick 3A: the filename types in, then group, title, episode and quality spring into slots, and episode 7 pulses onto the progress. */
export function Detect() {
	const root = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const el = root.current;
		if (!el) return;
		const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
		if (reduce) return; // server markup is already the finished state
		const segs = [...el.querySelectorAll<HTMLElement>(".bi-sg")];
		const vals = [...el.querySelectorAll<HTMLElement>(".bi-v")];
		const mt = el.querySelector<HTMLElement>(".bi-mt");
		const cells = [...el.querySelectorAll<HTMLElement>(".bi-cell")];
		const pn = el.querySelector<HTMLElement>(".bi-pn");
		if (!mt || !pn) return;
		let alive = false;
		let run = 0;

		const reset = () => {
			for (const s of segs) s.classList.remove("in", "hot");
			for (const v of vals) v.dataset.empty = "true";
			mt.classList.remove("on");
			cells.forEach((c, i) => {
				c.classList.toggle("on", i < 6);
				c.classList.remove("p");
			});
			pn.textContent = "6 of 28";
		};

		const loop = async (id: number) => {
			while (alive && id === run) {
				reset();
				await wait(350);
				for (const s of segs) {
					if (!alive || id !== run) return;
					s.classList.add("in");
					await wait(120);
				}
				await wait(400);
				for (const [si, di] of MAP) {
					if (!alive || id !== run) return;
					const src = segs[si];
					const dst = vals[di];
					if (!src || !dst) continue;
					src.classList.add("hot");
					dst.dataset.empty = "false";
					const a = src.getBoundingClientRect();
					const b = dst.getBoundingClientRect();
					dst.animate(
						[
							{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px) scale(1.15)`, opacity: 0.2 },
							{ transform: "none", opacity: 1 },
						],
						{ duration: 750, easing: SPRING, fill: "both" },
					);
					await wait(170);
				}
				await wait(700);
				if (!alive || id !== run) return;
				mt.classList.add("on");
				await wait(650);
				cells[6]?.classList.add("on", "p");
				pn.textContent = "7 of 28";
				await wait(3400);
				mt.classList.remove("on");
				await wait(500);
			}
		};

		const io = new IntersectionObserver(
			([entry]) => {
				const vis = entry?.isIntersecting ?? false;
				if (vis && !alive) {
					alive = true;
					el.dataset.js = "true";
					void loop(++run);
				} else if (!vis && alive) {
					alive = false;
					run++;
					// park on the finished state while off screen
					for (const s of segs) s.classList.add("in");
					for (const v of vals) v.dataset.empty = "false";
					mt.classList.add("on");
					cells.forEach((c, i) => {
						c.classList.toggle("on", i < 7);
						c.classList.remove("p");
					});
					pn.textContent = "7 of 28";
				}
			},
			{ threshold: 0.25 },
		);
		io.observe(el);
		return () => {
			alive = false;
			run++;
			io.disconnect();
		};
	}, []);

	return (
		<div ref={root} className='rounded-2xl bg-[#0b0909] p-3 ring-1 ring-white/5 sm:p-6'>
			<div className='rounded-xl bg-[#1b1716] pb-3'>
				<div className='flex items-center gap-1.5 px-3 py-2.5 text-xs text-ash'>
					<i className='size-2 rounded-full bg-[#3a3331]' />
					<i className='size-2 rounded-full bg-[#3a3331]' />
					<i className='size-2 rounded-full bg-[#3a3331]' />
					<span className='ml-1.5'>mpv</span>
				</div>
				<div
					className='overflow-x-auto px-3 text-[11px] whitespace-nowrap text-[#d8ccc4] [scrollbar-width:none] sm:px-4 sm:text-base'
					aria-label='[SubsPlease] Sousou no Frieren - 07 (1080p) [A1B2C3D4].mkv'>
					{SEGS.map((s) => (
						<span key={s} className='bi-sg in'>
							{s}
						</span>
					))}
				</div>
			</div>

			<dl className='mt-3 grid grid-cols-2 gap-2 sm:grid-cols-[1.1fr_1.9fr_0.8fr_0.9fr] sm:gap-3'>
				{SLOTS.map((name, i) => {
					const m = MAP.find(([, d]) => d === i);
					return (
						<div key={name} className='min-h-16 rounded-lg bg-[#161211] px-2.5 pt-2 pb-2 sm:px-3'>
							<dt className='text-xs text-ash'>{name}</dt>
							<dd className='bi-v mt-3 text-sm font-bold whitespace-nowrap text-ink sm:text-[15px]' data-empty='false'>
								{m ? SEGS[m[0]]?.trim() : ""}
							</dd>
						</div>
					);
				})}
			</dl>

			<div className='bi-mt on mt-3 rounded-xl bg-[#1d1918] px-4 py-3.5'>
				<strong className='block text-base text-ink'>Sousou no Frieren</strong>
				<small className='block text-xs text-ash'>
					Matched <span className='bi-pn tabular-nums'>7 of 28</span> &middot; synced
				</small>
				<div className='mt-2.5 flex gap-[3px]' aria-hidden>
					{CELLS.map((id, i) => (
						<i key={id} className={`bi-cell relative h-2.5 flex-1 rounded-[3px] ${i < 7 ? "on bg-shu" : "bg-[#3a3331]"} [&.on]:bg-shu`} />
					))}
				</div>
			</div>
			<p className='mt-3 text-xs text-ash/70'>Stand-in drawing of the parse. The real work is done by the Hana native core.</p>
		</div>
	);
}
