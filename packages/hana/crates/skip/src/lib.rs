//! Finds the opening and ending of an episode by comparing its sound with others of the same show:
//! 1. `Episode::read` reads the first and last minutes once and keeps a fingerprint and the loudness, some 40 KB.
//! 2. `find` looks for the longest song two episodes share, then moves its ends to silences both have, exactly 90 s (or 60 s) apart.

mod audio;
mod mkv;

use std::io::Result;
use std::path::Path;

use audio::Sound;
use mkv::Mkv;

/** seconds from the start in which an opening is searched, and before the end for an ending */
const HEAD: f64 = 450.0;
const TAIL: f64 = 300.0;
/** seconds an opening and ending may differ between two comparisons and still be the same one */
const AGREE: f64 = 1.5;
/** first byte of a stored episode; raise it when the layout or the fingerprint changes */
const FORMAT: u8 = 1;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Section {
	pub start: f64,
	pub end: f64,
	/** a standard length between two silences; otherwise two other episodes agreed */
	pub exact: bool,
}

#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub struct Sections {
	pub opening: Option<Section>,
	pub ending: Option<Section>,
}

/** What is kept of an episode. Reading it is the slow part, comparing takes milliseconds. */
pub struct Episode {
	head: Sound,
	tail: Sound,
}

impl Episode {
	pub fn read(path: &Path) -> Result<Self> {
		let mut file = Mkv::open(path)?;
		let duration = file.duration;
		let half = duration / 2.0;
		let head = Sound::new(&file.audio(0.0, HEAD.min(half))?, duration)?;
		let tail = Sound::new(&file.audio((duration - TAIL).max(half), duration)?, duration)?;
		Ok(Self { head, tail })
	}

	pub fn to_bytes(&self) -> Vec<u8> {
		let mut bytes = vec![FORMAT];
		self.head.write(&mut bytes);
		self.tail.write(&mut bytes);
		bytes
	}

	/** None when the bytes are damaged or from another version: read the file again. */
	pub fn from_bytes(bytes: &[u8]) -> Option<Self> {
		let (&FORMAT, mut rest) = bytes.split_first()? else { return None };
		let episode = Self { head: Sound::parse(&mut rest)?, tail: Sound::parse(&mut rest)? };
		rest.is_empty().then_some(episode)
	}
}

/// Compares `episode` with `others` one by one, so put the nearest episodes first.
pub fn find(episode: &Episode, others: &[&Episode]) -> Sections {
	let search = |part: fn(&Episode) -> &Sound| {
		let songs = others.iter().filter_map(|other| part(episode).shared_song(part(other)));
		agreed(songs)
	};
	Sections { opening: search(|episode| &episode.head), ending: search(|episode| &episode.tail) }
}

/** The first exact section, or the first that two episodes agree on. */
fn agreed(sections: impl Iterator<Item = Section>) -> Option<Section> {
	let mut votes: Vec<Section> = Vec::new();
	for section in sections {
		if section.exact || votes.iter().any(|vote| (vote.start - section.start).abs() < AGREE && (vote.end - section.end).abs() < AGREE) {
			return Some(section);
		}
		votes.push(section);
	}
	None
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn a_stored_episode_reads_back_the_same() {
		let clip = Path::new(concat!(env!("CARGO_MANIFEST_DIR"), "/tests/clip.mkv"));
		let bytes = Episode::read(clip).unwrap().to_bytes();
		assert_eq!(Episode::from_bytes(&bytes).unwrap().to_bytes(), bytes);
		assert!(Episode::from_bytes(&bytes[..bytes.len() - 1]).is_none());
		assert!(Episode::from_bytes(&[]).is_none());
		let other = [&[FORMAT + 1], &bytes[1..]].concat();
		assert!(Episode::from_bytes(&other).is_none());
	}

	#[test]
	fn an_inexact_section_needs_a_second_episode() {
		let section = |start: f64, exact| Section { start, end: start + 85.0, exact };
		assert_eq!(agreed([section(10.0, false), section(200.0, false)].into_iter()), None);
		assert_eq!(agreed([section(10.0, false), section(200.0, false), section(11.0, false)].into_iter()), Some(section(11.0, false)));
		assert_eq!(agreed([section(10.0, false), section(50.0, true)].into_iter()), Some(section(50.0, true)));
	}
}
