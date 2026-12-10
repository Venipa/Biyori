use crate::identify::{normalize_fs_path, NameIndex};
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
}

impl Store {
	pub fn new(candidates: Vec<Candidate>, relations: Vec<RelationRule>) -> Self {
		let index = NameIndex::build(&candidates);
		let folders = candidates
			.iter()
			.map(|candidate| normalize_fs_path(candidate.folder.as_deref().unwrap_or("")))
			.collect();
		let mut by_id = HashMap::with_capacity(candidates.len());
		for (i, candidate) in candidates.iter().enumerate() {
			by_id.entry(candidate.id).or_insert(i);
		}
		Self { candidates, relations, index, folders, by_id }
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
