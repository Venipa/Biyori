//! Which song two episodes share, how far it runs, and where its exact ends are.

use std::io::{Error, Result};

use rusty_chromaprint::{Configuration, Fingerprinter};

use crate::mkv::Pcm;
use crate::Section;

/** differing bits out of 32, averaged over a second: unrelated sound is around 16 */
const SAME_BITS: u32 = 8;
/** fingerprint numbers averaged, about a second */
const WINDOW: usize = 8;
/** seconds that must sound the same; shorter ones are jingles and the previews */
const SONG: f64 = 45.0;
/** loudness values per second */
const LEVELS: usize = 20;
/** an opening or ending is cut to one of these lengths, in loudness values: 90 s and 60.05 s */
const STANDARD: [usize; 2] = [1800, 1201];
/** seconds the ends found by fingerprint can be off */
const BLUR: f64 = 4.0;
/** half dB, on a scale where the loudest possible sound is 90 dB */
const QUIET: u8 = 50;
const HUSHED: u8 = 80;

/** A stretch of sound, small enough to keep. */
pub struct Sound {
	/** seconds into the episode */
	start: f64,
	/** seconds the whole episode has */
	duration: f64,
	/** seconds of sound per fingerprint number */
	step: f64,
	prints: Vec<u32>,
	/** loudness of every 50 ms in half dB, rounded up */
	levels: Vec<u8>,
}

impl Sound {
	pub fn new(pcm: &Pcm, duration: f64) -> Result<Self> {
		let config = Configuration::preset_test2();
		let mut printer = Fingerprinter::new(&config);
		printer.start(pcm.rate, 1).map_err(|error| Error::other(format!("{error:?}")))?;
		printer.consume(&pcm.samples);
		printer.finish();
		Ok(Self { start: pcm.start, duration, step: f64::from(config.item_duration_in_seconds()), prints: printer.fingerprint().to_vec(), levels: levels(pcm) })
	}

	pub fn write(&self, bytes: &mut Vec<u8>) {
		for value in [self.start, self.duration, self.step] {
			bytes.extend(value.to_le_bytes());
		}
		bytes.extend((self.prints.len() as u32).to_le_bytes());
		bytes.extend(self.prints.iter().flat_map(|print| print.to_le_bytes()));
		bytes.extend((self.levels.len() as u32).to_le_bytes());
		bytes.extend(&self.levels);
	}

	/** Reads what `write` wrote and moves `bytes` behind it; None when it is cut short. */
	pub fn parse(bytes: &mut &[u8]) -> Option<Self> {
		let start = f64::from_le_bytes(take(bytes)?);
		let duration = f64::from_le_bytes(take(bytes)?);
		let step = f64::from_le_bytes(take(bytes)?);
		let count = u32::from_le_bytes(take(bytes)?) as usize;
		let (prints, rest) = bytes.split_at_checked(count.checked_mul(4)?)?;
		*bytes = rest;
		let prints = prints.as_chunks().0.iter().map(|print| u32::from_le_bytes(*print)).collect();
		let count = u32::from_le_bytes(take(bytes)?) as usize;
		let (levels, rest) = bytes.split_at_checked(count)?;
		*bytes = rest;
		(step > 0.0).then(|| Self { start, duration, step, prints, levels: levels.to_vec() })
	}

	/** The longest song both play, in the time of this episode. */
	pub fn shared_song(&self, other: &Self) -> Option<Section> {
		let (first, last, offset) = longest_run(&self.prints, &other.prints, (SONG / self.step) as usize)?;
		// a number describes the 2 s or so of sound after it, so both ends sit about a second early
		let time = |at: usize| self.start + at as f64 * self.step + 1.0;
		let run = (time(first), time(last).min(self.duration));
		let shift = (offset as f64 * self.step * LEVELS as f64).round() as isize;
		Some(self.snap(other, shift, run).unwrap_or(Section { start: run.0, end: run.1, exact: false }))
	}

	/** Loudness at a 50 ms step; past the end of the file it is silent, outside the sound that was read unknown. */
	fn level(&self, at: usize) -> Option<u8> {
		if self.time(at) >= self.duration - 0.1 {
			return Some(0);
		}
		self.levels.get(at).copied()
	}

	fn time(&self, at: usize) -> f64 {
		self.start + (at as f64 + 0.5) / LEVELS as f64
	}

	/** Whether a song of this length could start here: silent at both ends, and one of them really silent. */
	fn fits(&self, at: usize, standard: usize) -> bool {
		let ends = (self.level(at), self.level(at + standard));
		matches!(ends, (Some(at_start), Some(at_end)) if at_start.max(at_end) <= HUSHED && at_start.min(at_end) <= QUIET)
	}

	/** Moves both ends to silences exactly a standard length apart, if there are any near the run. `other` plays the song `shift` loudness values later. */
	fn snap(&self, other: &Self, shift: isize, run: (f64, f64)) -> Option<Section> {
		let step = |time: f64| ((time - self.start) * LEVELS as f64).max(0.0) as usize;
		for standard in STANDARD {
			if (run.1 - run.0 - standard as f64 / LEVELS as f64).abs() > BLUR {
				continue;
			}
			// a quiet moment of the story also fits, but not at the same point of the song in both episodes
			let shared = |at: usize| (shift - 2..=shift + 2).any(|shift| at.checked_add_signed(shift).is_some_and(|at| other.fits(at, standard)));
			let quiet = (step(run.0 - BLUR)..=step(run.0 + BLUR)).filter(|&at| self.fits(at, standard) && shared(at));
			if let Some(at) = quiet.min_by(|&left, &right| (self.time(left) - run.0).abs().total_cmp(&(self.time(right) - run.0).abs())) {
				return Some(Section { start: self.time(at), end: self.time(at + standard).min(self.duration), exact: true });
			}
		}
		None
	}
}

fn take<const N: usize>(bytes: &mut &[u8]) -> Option<[u8; N]> {
	let (first, rest) = bytes.split_first_chunk::<N>()?;
	*bytes = rest;
	Some(*first)
}

fn levels(pcm: &Pcm) -> Vec<u8> {
	let edge = |at: usize| at * pcm.rate as usize / LEVELS;
	(0..pcm.samples.len() * LEVELS / pcm.rate as usize)
		.map(|at| {
			let part = &pcm.samples[edge(at)..edge(at + 1)];
			let power = part.iter().map(|&sample| f64::from(sample).powi(2)).sum::<f64>() / part.len() as f64;
			(20.0 * power.max(1.0).log10()).ceil() as u8
		})
		.collect()
}

/** Tries every offset for the longest stretch of more than `least` numbers that match; returns its ends in `a` and how much later `b` plays it. */
fn longest_run(a: &[u32], b: &[u32], least: usize) -> Option<(usize, usize, isize)> {
	let mut best = None;
	let mut longest = least;
	for offset in -(a.len() as isize)..b.len() as isize {
		let first = usize::try_from(-offset).unwrap_or(0);
		let pairs = a.iter().skip(first).zip(b.iter().skip(usize::try_from(offset).unwrap_or(0)));
		let bits: Vec<u32> = pairs.map(|(x, y)| (x ^ y).count_ones()).collect();
		let mut length = 0;
		for (i, window) in bits.windows(WINDOW).enumerate() {
			length = if window.iter().sum::<u32>() < SAME_BITS * WINDOW as u32 { length + 1 } else { 0 };
			if length > longest {
				longest = length;
				let last = first + i + WINDOW / 2;
				best = Some((last + 1 - length, last, offset));
			}
		}
	}
	best
}

#[cfg(test)]
mod tests {
	use super::*;

	fn noise(count: usize, mut seed: u32) -> Vec<u32> {
		(0..count)
			.map(|_| {
				seed ^= seed << 13;
				seed ^= seed >> 17;
				seed ^= seed << 5;
				seed
			})
			.collect()
	}

	#[test]
	fn the_run_covers_the_shared_part_only() {
		let (mut a, mut b) = (noise(3000, 1), noise(2500, 2));
		let song = noise(700, 3);
		a[1900..2600].copy_from_slice(&song);
		b[300..1000].copy_from_slice(&song);
		let (first, last, offset) = longest_run(&a, &b, 360).unwrap();
		assert_eq!(offset, -1600);
		assert!(first.abs_diff(1900) <= 4 && last.abs_diff(2599) <= 4, "{first} {last}");
		assert_eq!(longest_run(&a, &noise(2500, 9), 360), None);
		assert_eq!(longest_run(&[], &b, 360), None);
	}

	/** 200 s of noise with silence in `gaps`, from an episode of `duration` */
	fn sound(gaps: &[(f64, f64)], duration: f64) -> Sound {
		let rate = 8000;
		let samples = noise(200 * rate as usize, 5)
			.into_iter()
			.enumerate()
			.map(|(i, value)| {
				let time = i as f64 / f64::from(rate);
				if gaps.iter().any(|gap| time >= gap.0 && time < gap.1) { 0 } else { (value % 8000) as i16 - 4000 }
			})
			.collect();
		Sound { start: 0.0, duration, step: 0.1, prints: Vec::new(), levels: levels(&Pcm { start: 0.0, rate, samples }) }
	}

	#[test]
	fn ends_move_to_silences_90_s_apart() {
		let episode = sound(&[(76.0, 76.4), (165.9, 166.3)], 1000.0);
		let section = episode.snap(&episode, 0, (74.5, 165.0)).unwrap();
		assert!(section.exact && (section.start - 76.1).abs() < 0.25 && (section.end - section.start - 90.0).abs() < 0.01, "{section:?}");
		// 88 s apart is no standard length
		let episode = sound(&[(76.0, 76.4), (164.0, 164.4)], 1000.0);
		assert_eq!(episode.snap(&episode, 0, (74.5, 165.0)), None);
	}

	#[test]
	fn a_quiet_moment_of_the_story_is_not_the_start() {
		// the song starts at 76 s, and 10 s later in the other episode; only this one is also quiet at 77 s, closer to the run
		let episode = sound(&[(76.0, 76.2), (77.0, 77.2), (166.0, 167.3)], 1000.0);
		let other = sound(&[(86.0, 86.2), (176.0, 177.3)], 1000.0);
		let section = episode.snap(&other, 200, (77.1, 167.0)).unwrap();
		assert!((section.start - 76.1).abs() < 0.25, "{section:?}");
	}

	#[test]
	fn the_end_of_the_file_counts_as_silence() {
		let episode = sound(&[(109.9, 110.2)], 200.0);
		let section = episode.snap(&episode, 0, (109.0, 199.0)).unwrap();
		assert!((section.start - 110.0).abs() < 0.25 && section.end <= 200.0, "{section:?}");
	}
}
