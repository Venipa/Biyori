use crate::identify::{normalize_fs_path, normalize_title, NameIndex};
use crate::types::{Candidate, RelationRule};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, RwLock};

/// Candidates plus everything derived from them, built once per change instead of once per call.
pub struct Store {
	pub(crate) candidates: Vec<Candidate>,
	pub(crate) relations: Vec<RelationRule>,
	pub(crate) index: NameIndex,
	/// `normalize_fs_path` of each candidate folder (empty when none), parallel to `candidates`.
	pub(crate) folders: Vec<String>,
	pub(crate) by_id: HashMap<i64, usize>,
	/// Search forms of each candidate's names, parallel to `candidates`.
	pub(crate) search_names: Vec<Vec<crate::search::SearchName>>,
}

impl Store {
	pub fn new(mut candidates: Vec<Candidate>, relations: Vec<RelationRule>) -> Self {
		// raw names in, normalized and deduped here: scoring compares against normalized names
		for candidate in &mut candidates {
			let mut seen = std::collections::HashSet::new();
			candidate.names = std::mem::take(&mut candidate.names).iter().map(|name| normalize_title(name)).filter(|name| !name.is_empty() && seen.insert(name.clone())).collect();
		}
		let index = NameIndex::build(&candidates);
		let folders = candidates
			.iter()
			.map(|candidate| normalize_fs_path(candidate.folder.as_deref().unwrap_or("")))
			.collect();
		let mut by_id = HashMap::with_capacity(candidates.len());
		for (i, candidate) in candidates.iter().enumerate() {
			by_id.entry(candidate.id).or_insert(i);
		}
		let search_names = candidates.iter().map(|candidate| candidate.names.iter().map(|name| crate::search::SearchName::new(name)).collect()).collect();
		Self { candidates, relations, index, folders, by_id, search_names }
	}
}

static STORE: RwLock<Option<Arc<Store>>> = RwLock::new(None);
static GENERATION: AtomicU32 = AtomicU32::new(0);

/// Builds the store on the calling thread, then swaps it in; running tasks keep their snapshot.
pub fn set_candidates(candidates: Vec<Candidate>, relations: Vec<RelationRule>) -> u32 {
	let store = Arc::new(Store::new(candidates, relations));
	let mut slot = STORE.write().unwrap_or_else(|poisoned| poisoned.into_inner());
	*slot = Some(store);
	GENERATION.fetch_add(1, Ordering::SeqCst) + 1
}

pub fn snapshot() -> Option<Arc<Store>> {
	STORE.read().unwrap_or_else(|poisoned| poisoned.into_inner()).clone()
}

/// Given candidates win and are indexed for this call only; otherwise the snapshot taken at call time is used.
pub fn resolve(
	candidates: Option<Vec<Candidate>>,
	relations: Option<Vec<RelationRule>>,
	snapshot: Option<Arc<Store>>,
) -> Result<Arc<Store>, String> {
	match candidates {
		Some(candidates) => Ok(Arc::new(Store::new(candidates, relations.unwrap_or_default()))),
		None => snapshot.ok_or_else(|| "no candidates: pass candidates or call setCandidates first".to_string()),
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::identify::match_in_store;
	use crate::parse::{parse_file_path, recognize_filenames};

	fn candidate(id: i64, name: &str, folder: &str) -> Candidate {
		Candidate { id, names: vec![name.into()], episodes: 12, folder: Some(folder.into()), series_season: None }
	}

	fn two() -> Vec<Candidate> {
		vec![
			candidate(10, "tensei shitara slime datta ken 4th season", r"D:\Anime\Tensei Shitara Slime Datta Ken 4th Season"),
			candidate(20, "sword art online", r"D:\Anime\SAO"),
		]
	}

	// raw names must score like the TS-normalized ones (regressed SAO, Bleach, Tokyo Ghoul, Arknights, Oshi no Ko shapes)
	#[test]
	fn raw_names_match_like_normalized() {
		let shapes = [
			(1, "Sword Art Online: Alicization - War of Underworld", "sword art online alicization war of underworld"),
			(2, "Bleach: Sennen Kessen-hen", "bleach sennen kessen hen"),
			(3, "Tokyo Ghoul √A", "tokyo ghoul a"),
			(4, "Arknights: Reimei Zenshou (TV)", "arknights reimei zenshou"),
			(5, "【Oshi no Ko】 2nd Season", "oshi no ko 2nd season"),
			(6, "Quanzhi Gaoshou: The King's Avatar", "quanzhi gaoshou the king s avatar"),
			(7, "Yahari Ore no Seishun Love Come wa Machigatteiru. Kan", "yahari ore no seishun love come wa machigatteiru kan"),
		];
		let raw: Vec<Candidate> = shapes.iter().map(|(id, name, _)| Candidate { id: *id, names: vec![name.to_string(), name.to_uppercase()], episodes: 12, folder: None, series_season: None }).collect();
		let norm: Vec<Candidate> = shapes.iter().map(|(id, _, name)| Candidate { id: *id, names: vec![name.to_string()], episodes: 12, folder: None, series_season: None }).collect();
		let raw = resolve(Some(raw), None, None).expect("raw");
		let norm = resolve(Some(norm), None, None).expect("norm");
		for (id, _, name) in shapes {
			assert_eq!(raw.candidates[(id - 1) as usize].names, vec![name.to_string()], "{id}");
		}
		for title in ["Sword Art Online Alicization War of Underworld", "Bleach Sennen Kessen-hen", "Tokyo Ghoul A", "Arknights", "Oshi no Ko", "Kings Avatar", "Yahari Ore no Seishun Love Come wa Machigatteiru"] {
			let parsed = parse_file_path(&format!("{title} - 03.mkv")).expect("parse");
			assert_eq!(match_in_store(&parsed, &raw, None), match_in_store(&parsed, &norm, None), "{title}");
		}
	}

	// one test: the store is process-wide, so parallel tests would race on it
	#[test]
	fn store_semantics() {
		assert!(resolve(None, None, snapshot()).is_err(), "empty store and no candidates must error");

		let gen = set_candidates(two(), vec![]);
		let old = resolve(None, None, snapshot()).expect("snapshot");
		let gen2 = set_candidates(vec![candidate(30, "other show", "")], vec![]);
		assert!(gen2 > gen);
		assert_eq!(old.candidates.len(), 2, "swap must not touch a taken snapshot");
		assert_eq!(snapshot().expect("new").candidates.len(), 1);

		set_candidates(two(), vec![]);
		let stored = resolve(None, None, snapshot()).expect("stored");
		let given = resolve(Some(two()), None, None).expect("given");
		for path in [r"D:\Anime\Tensei Shitara Slime Datta Ken 4th Season\05.mkv", r"D:\Anime\SAO\Sword Art Online - 03.mkv", r"\\?\D:\Anime\SAO\Sword Art Online - 07.mkv"] {
			let parsed = parse_file_path(path).expect("parse");
			let expected = match_in_store(&parsed, &given, Some(path));
			assert!(expected.is_some(), "{path}");
			assert_eq!(match_in_store(&parsed, &stored, Some(path)), expected);
		}
		let titles = vec!["[Sub] Sword Art Online - 08 [1080p].mkv".to_string(), "zzzz nothing".to_string()];
		let a = recognize_filenames(&titles, &[], &stored);
		let b = recognize_filenames(&titles, &[], &given);
		assert_eq!(a.iter().map(|h| (h.anime_id, h.episode)).collect::<Vec<_>>(), b.iter().map(|h| (h.anime_id, h.episode)).collect::<Vec<_>>());
		assert_eq!(a[0].anime_id, Some(20));
	}
}
