use crate::identify::{match_in_store, owns_path};
use crate::store::Store;
use crate::parse::{parse_file_paths, parse_filename};
use crate::types::{FindEpisodeInput, Parsed, ScanHit, ScanInput, ScanProgress, ScanResult, VIDEO_EXT};
use dua_core::{walk, Entry, Options, Order};
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::time::Instant;

struct VideoFile {
	path: PathBuf,
	size: u64,
}

fn is_video(path: &Path) -> bool {
	path.extension()
		.and_then(|ext| ext.to_str())
		.map(|ext| VIDEO_EXT.iter().any(|item| ext.eq_ignore_ascii_case(item)))
		.unwrap_or(false)
}

fn push_video(path: PathBuf, size: u64, threshold: u64, out: &mut Vec<VideoFile>, on_file: &mut impl FnMut(u32)) {
	if !is_video(&path) || size < threshold {
		return;
	}
	out.push(VideoFile { size, path });
	on_file(out.len() as u32);
}

fn walk_threads() -> usize {
	std::thread::available_parallelism().map(std::num::NonZero::get).unwrap_or(4)
}

fn collect_files(root: &Path, threshold: u64, out: &mut Vec<VideoFile>, mut on_file: impl FnMut(u32)) -> bool {
	if !root.exists() {
		return false;
	}
	if root.is_file() {
		let size = root.metadata().map(|meta| meta.len()).unwrap_or(0);
		push_video(root.to_path_buf(), size, threshold, out, &mut on_file);
		return true;
	}
	gather(walk(root, walk_threads(), Order::ParentFirst, Options::default(), |_| true), threshold, out, on_file)
}

/// False when any entry failed to read: the walk is then incomplete and must not count as a scanned root.
fn gather(items: impl IntoIterator<Item = std::io::Result<Entry>>, threshold: u64, out: &mut Vec<VideoFile>, mut on_file: impl FnMut(u32)) -> bool {
	let mut complete = true;
	for item in items {
		let Ok(entry) = item else {
			complete = false;
			continue;
		};
		if !entry.file_type.is_file() {
			continue;
		}
		let path = entry.path();
		if !is_video(&path) {
			continue;
		}
		let size = entry.metadata.as_ref().map(|meta| meta.len()).unwrap_or(0);
		push_video(path, size, threshold, out, &mut on_file);
	}
	complete
}

fn parent_dir(path: &Path) -> PathBuf {
	path.parent().map(Path::to_path_buf).unwrap_or_else(|| PathBuf::from("."))
}

fn parse_videos(files: &[VideoFile]) -> Vec<Option<Parsed>> {
	let mut groups: BTreeMap<PathBuf, Vec<usize>> = BTreeMap::new();
	for (index, file) in files.iter().enumerate() {
		groups.entry(parent_dir(&file.path)).or_default().push(index);
	}
	let mut out = vec![None; files.len()];
	for indexes in groups.values() {
		let paths: Vec<String> = indexes
			.iter()
			.map(|index| files[*index].path.to_string_lossy().into_owned())
			.collect();
		let inputs: Vec<&str> = paths.iter().map(String::as_str).collect();
		for (index, parsed) in indexes.iter().zip(parse_file_paths(&inputs)) {
			out[*index] = parsed;
		}
	}
	out
}

/// The number right after the part all names share, when it counts up: "[Group] 01 - Vastness", "Show_01_Awakening".
/// On its own such a name could mean anything, so it takes at least three files that all follow the pattern.
fn counted_numbers(names: &[&str]) -> Option<(String, Vec<i32>)> {
	let first: Vec<char> = names.first()?.chars().collect();
	if names.len() < 3 {
		return None;
	}
	let mut shared = names.iter().skip(1).fold(first.len(), |len, name| first.iter().take(len).zip(name.chars()).take_while(|(left, right)| **left == *right).count());
	while shared > 0 && first[shared - 1].is_ascii_digit() {
		shared -= 1;
	}
	if shared > 0 && first[shared - 1].is_alphanumeric() {
		return None;
	}
	let mut numbers = Vec::with_capacity(names.len());
	for name in names {
		let rest: String = name.chars().skip(shared).collect();
		let digits = rest.chars().take_while(char::is_ascii_digit).count();
		if !(1..=3).contains(&digits) || rest.chars().nth(digits).is_some_and(char::is_alphanumeric) {
			return None;
		}
		numbers.push(rest[..digits].parse().ok()?);
	}
	let mut sorted = numbers.clone();
	sorted.sort_unstable();
	sorted.dedup();
	let span = sorted.last()? - sorted.first()?;
	// gaps are fine, scattered numbers are not a count
	(sorted.len() == names.len() && (span as usize) < names.len() * 2).then(|| (first[..shared].iter().collect(), numbers))
}

/// Second reading for the files of a folder whose names gave no episode, by index.
fn count_episodes(files: &[VideoFile], parsed: &[Option<Parsed>]) -> HashMap<usize, Parsed> {
	let mut groups: BTreeMap<PathBuf, Vec<(usize, &Parsed)>> = BTreeMap::new();
	for (index, item) in parsed.iter().enumerate() {
		if let Some(item) = item.as_ref().filter(|item| !item.extra && item.episode.is_none()) {
			groups.entry(parent_dir(&files[index].path)).or_default().push((index, item));
		}
	}
	let mut out = HashMap::new();
	for (dir, members) in groups {
		let stems: Vec<_> = members.iter().map(|(index, _)| files[*index].path.file_stem().unwrap_or_default().to_string_lossy()).collect();
		let names: Vec<&str> = stems.iter().map(|stem| stem.as_ref()).collect();
		let Some((shared, numbers)) = counted_numbers(&names) else {
			continue;
		};
		let title = shared_title(&shared).or_else(|| parse_filename(&dir.file_name()?.to_string_lossy()).map(|folder| folder.title));
		for ((index, item), number) in members.into_iter().zip(numbers) {
			let mut counted = item.clone();
			if let Some(title) = &title {
				counted.title = title.clone();
				counted.raw_title = title.clone();
			}
			counted.episode = Some(number);
			counted.episode_low = Some(number);
			counted.episode_high = Some(number);
			out.insert(index, counted);
		}
	}
	out
}

/// "[Group] Show_" -> "Show"; None when only the group is shared.
fn shared_title(shared: &str) -> Option<String> {
	let mut depth = 0i32;
	let mut text = String::new();
	for ch in shared.chars() {
		match ch {
			'[' | '(' => depth += 1,
			']' | ')' => depth -= 1,
			'_' | '.' if depth == 0 => text.push(' '),
			_ if depth == 0 => text.push(ch),
			_ => {}
		}
	}
	let text = text.trim_matches(|ch: char| ch.is_whitespace() || ch == '-');
	(!text.is_empty()).then(|| text.to_string())
}

struct ProgressGate {
	last: Instant,
	files: u32,
}

impl ProgressGate {
	fn new() -> Self {
		Self {
			last: Instant::now(),
			files: 0,
		}
	}

	fn emit(&mut self, report: &mut impl FnMut(ScanProgress), progress: ScanProgress, force: bool) {
		let jumped = progress.files.abs_diff(self.files) >= 32;
		if force || jumped || self.last.elapsed().as_millis() >= 80 {
			self.last = Instant::now();
			self.files = progress.files;
			report(progress);
		}
	}
}

pub fn scan_library(input: ScanInput, store: &Store, mut report: impl FnMut(ScanProgress)) -> ScanResult {
	let mut files: Vec<VideoFile> = Vec::new();
	let mut scanned_roots: Vec<String> = Vec::new();
	let mut gate = ProgressGate::new();
	report(ScanProgress {
		phase: "walk".into(),
		files: 0,
		hits: 0,
		total: 0,
	});
	for root in &input.roots {
		let path = Path::new(root);
		if collect_files(path, input.threshold.max(0) as u64, &mut files, |count| {
			gate.emit(
				&mut report,
				ScanProgress {
					phase: "walk".into(),
					files: count,
					hits: 0,
					total: 0,
				},
				false,
			);
		}) {
			scanned_roots.push(root.clone());
		}
	}
	let total = files.len() as u32;
	gate.emit(
		&mut report,
		ScanProgress {
			phase: "walk".into(),
			files: total,
			hits: 0,
			total: 0,
		},
		true,
	);
	let parsed_files = parse_videos(&files);
	let mut counted_files = count_episodes(&files, &parsed_files);
	let mut hits: Vec<ScanHit> = Vec::new();
	let mut unmatched: Vec<ScanHit> = Vec::new();
	if total > 0 {
		report(ScanProgress {
			phase: "match".into(),
			files: 0,
			hits: 0,
			total,
		});
	}
	for (index_i, (file, parsed)) in files.iter().zip(parsed_files).enumerate() {
		let examined = (index_i as u32).saturating_add(1);
		if index_i == 0 {
			gate.emit(
				&mut report,
				ScanProgress {
					phase: "match".into(),
					files: examined,
					hits: 0,
					total,
				},
				true,
			);
		}
		let display = file.path.to_string_lossy().to_string();
		if let Some(mut parsed) = parsed.filter(|parsed| !parsed.extra) {
			let mut matched = match_in_store(&parsed, store, Some(&display));
			if let Some(counted) = counted_files.remove(&index_i) {
				// "Patlabor 1", "Patlabor 2" are films: the count only decides in a folder that belongs to the anime
				let by_count = match_in_store(&counted, store, Some(&display)).filter(|(id, _)| owns_path(store, *id, &display));
				if matched.is_none() || matched.map(|hit| hit.0) == by_count.map(|hit| hit.0) {
					matched = by_count;
					parsed = counted;
				}
			}
			let out = if matched.is_some() { &mut hits } else { &mut unmatched };
			if let Some((anime_id, episode)) = matched.or(parsed.episode.map(|episode| (0, episode))) {
				for episode in hit_episodes(&parsed, episode) {
					out.push(ScanHit {
						path: display.clone(),
						anime_id,
						episode,
						size: file.size.min(i64::MAX as u64) as i64,
						group: parsed.group.clone().unwrap_or_default(),
						resolution: parsed.video_resolution.clone(),
					});
				}
			}
		}
		gate.emit(
			&mut report,
			ScanProgress {
				phase: "match".into(),
				files: examined,
				hits: hits.len() as u32,
				total,
			},
			examined == total,
		);
	}
	let done = ScanProgress {
		phase: "done".into(),
		files: total,
		hits: hits.len() as u32,
		total,
	};
	report(done);
	ScanResult {
		files: total,
		scanned_roots,
		hits,
		unmatched,
	}
}

pub fn find_episode(input: FindEpisodeInput, store: &Store) -> Option<String> {
	if input.folder.is_empty() {
		return None;
	}
	let mut files: Vec<VideoFile> = Vec::new();
	collect_files(Path::new(&input.folder), input.threshold.max(0) as u64, &mut files, |_| {});
	let parsed_files = parse_videos(&files);
	for (file, parsed) in files.iter().zip(parsed_files) {
		let Some(parsed) = parsed.filter(|parsed| !parsed.extra) else {
			continue;
		};
		if let Some(anime_id) = input.anime_id {
			let path = file.path.to_string_lossy();
			let Some((id, _)) = match_in_store(&parsed, store, Some(path.as_ref())) else {
				continue;
			};
			if id != anime_id {
				continue;
			}
		}
		let Some(low) = parsed.episode_low.or(parsed.episode) else {
			continue;
		};
		let Some(high) = parsed.episode_high.or(parsed.episode) else {
			continue;
		};
		if input.episode >= low && input.episode <= high {
			return Some(file.path.to_string_lossy().into_owned());
		}
	}
	None
}

/// Every episode a file holds: "01-02" is both 1 and 2. Only when the match kept the file's own last number;
/// a relation redirect renumbers one episode, so a redirected range stays a single hit.
pub(crate) fn hit_episodes(parsed: &Parsed, matched: i32) -> Vec<i32> {
	match (parsed.episode_low, parsed.episode_high) {
		// shortcut: ranges above 200 are treated as one file of its last episode; no real release packs more
		(Some(low), Some(high)) if low < high && high == matched && high - low < 200 => (low..=high).collect(),
		_ => vec![matched],
	}
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::types::Candidate;
	use std::fs;
	use std::io::Write;
	use std::time::{SystemTime, UNIX_EPOCH};

	fn scan(input: ScanInput, report: impl FnMut(ScanProgress)) -> ScanResult {
		let store = Store::new(input.candidates.clone().unwrap_or_default(), input.relations.clone().unwrap_or_default());
		scan_library(input, &store, report)
	}

	fn find(input: FindEpisodeInput) -> Option<String> {
		let store = Store::new(input.candidates.clone().unwrap_or_default(), input.relations.clone().unwrap_or_default());
		find_episode(input, &store)
	}

	fn write_video(dir: &Path, name: &str, bytes: usize) -> PathBuf {
		fs::create_dir_all(dir).unwrap();
		let path = dir.join(name);
		let mut file = fs::File::create(&path).unwrap();
		file.write_all(&vec![0u8; bytes]).unwrap();
		path
	}

	fn temp_root(label: &str) -> PathBuf {
		let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
		let root = std::env::temp_dir().join(format!("hana-{label}-{nanos}"));
		fs::create_dir_all(&root).unwrap();
		root
	}

	#[test]
	fn scan_keeps_season_four_titles_in_their_folders() {
		let root = temp_root("scan");
		let slime_dir = root.join("Tensei Shitara Slime Datta Ken 4th Season");
		let sao_dir = root.join("Sword Art Online Season 4");
		let slime_file = write_video(&slime_dir, "05.mkv", 64);
		let sao_file = write_video(&sao_dir, "05.mkv", 64);
		let result = scan(
			ScanInput {
				roots: vec![root.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![
					Candidate {
						id: 10,
						names: vec!["tensei shitara slime datta ken 4th season".into()],
						episodes: 12,
						folder: Some(slime_dir.to_string_lossy().to_string()),
						series_season: None,
					},
					Candidate {
						id: 20,
						names: vec!["sword art online season 4".into()],
						episodes: 12,
						folder: Some(sao_dir.to_string_lossy().to_string()),
						series_season: None,
					},
				]),
			},
			 |_| {},
		);
		assert_eq!(result.files, 2);
		assert_eq!(result.hits.len(), 2);
		let slime = result.hits.iter().find(|hit| Path::new(&hit.path) == slime_file).unwrap();
		let sao = result.hits.iter().find(|hit| Path::new(&hit.path) == sao_file).unwrap();
		assert_eq!(slime.anime_id, 10);
		assert_eq!(slime.episode, 5);
		assert_eq!(sao.anime_id, 20);
		assert_eq!(sao.episode, 5);
		let _ = fs::remove_dir_all(root);
	}

	#[test]
	fn scan_reports_numbered_files_it_cannot_match() {
		let root = temp_root("unmatched");
		let show = root.join("Girls Bravo");
		write_video(&show.join("Season 1"), "Girls Bravo - S01E01.mkv", 64);
		// season 2 is not a candidate, and must not land on season 1
		let second = write_video(&show.join("Season 2"), "Girls Bravo - S02E03.mkv", 64);
		write_video(&show.join("Season 2"), "Girls Bravo - NCED 01.mkv", 64);
		write_video(&show.join("Season 2"), "Interview.mkv", 64);
		let result = scan(
			ScanInput {
				roots: vec![root.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![Candidate {
					id: 241,
					names: vec!["girls bravo".into()],
					episodes: 11,
					folder: Some(show.to_string_lossy().to_string()),
					series_season: None,
				}]),
			},
			|_| {},
		);
		assert_eq!(result.hits.iter().map(|hit| (hit.anime_id, hit.episode)).collect::<Vec<_>>(), [(241, 1)]);
		assert_eq!(
			result.unmatched.iter().map(|hit| (Path::new(&hit.path), hit.anime_id, hit.episode)).collect::<Vec<_>>(),
			[(second.as_path(), 0, 3)]
		);
		let _ = fs::remove_dir_all(root);
	}

	fn scan_folder(folder: &str, files: &[&str], owned: bool) -> Vec<(String, i64, i32)> {
		let root = temp_root("counted");
		let dir = root.join(folder);
		for file in files {
			write_video(&dir, file, 64);
		}
		let result = scan(
			ScanInput {
				roots: vec![root.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![Candidate {
					id: 7,
					names: vec!["the great passage".into()],
					episodes: 11,
					folder: owned.then(|| dir.to_string_lossy().to_string()),
					series_season: None,
				}]),
			},
			|_| {},
		);
		let _ = fs::remove_dir_all(root);
		let mut out: Vec<_> = result
			.hits
			.iter()
			.chain(&result.unmatched)
			.map(|hit| (Path::new(&hit.path).file_name().unwrap().to_string_lossy().into_owned(), hit.anime_id, hit.episode))
			.collect();
		out.sort();
		out
	}

	#[test]
	fn scan_takes_the_number_that_counts_up_across_a_folder() {
		let numbers = |folder: &str, files: &[&str], owned: bool| scan_folder(folder, files, owned).into_iter().map(|(_, id, episode)| (id, episode)).collect::<Vec<_>>();
		let folder = "[WBDP] The Great Passage [BD][1080p]";
		let leading = ["[WBDP] 01 - Vastness [BD][1080p] [36374825].mkv", "[WBDP] 02 - Encounter [BD][1080p] [88F08919].mkv", "[WBDP] 03 - Love [BD][1080p] [3408ADBE].mkv"];
		assert_eq!(numbers(folder, &leading, true), [(7, 1), (7, 2), (7, 3)]);
		let middle = ["The_Great_Passage_09_Course_R2DVDrip.mkv", "The_Great_Passage_10_Pride_R2DVDrip.mkv", "The_Great_Passage_11_Light_R2DVDrip.mkv"];
		assert_eq!(numbers(folder, &middle, true), [(7, 9), (7, 10), (7, 11)]);
		// nobody owns the folder: reported for the rules, never matched by a guess
		assert_eq!(numbers(folder, &leading, false), [(0, 1), (0, 2), (0, 3)]);
		// names that do not count
		assert_eq!(numbers(folder, &["Vastness 1998.mkv", "Encounter 2004.mkv", "Love 2010.mkv"], true), []);
	}

	#[test]
	fn scan_uses_folder_batch_for_episode_numbers() {
		let root = temp_root("batch");
		let dir = root.join("Frieren (01-12) [Batch]");
		let ep5 = write_video(&dir, "Frieren - 05 [1080p].mkv", 64);
		let ep6 = write_video(&dir, "Frieren - 06 [1080p].mkv", 64);
		let result = scan(
			ScanInput {
				roots: vec![root.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![Candidate {
					id: 30,
					names: vec!["frieren".into()],
					episodes: 12,
					folder: None,
					series_season: None,
				}]),
			},
			 |_| {},
		);
		assert_eq!(result.hits.len(), 2);
		let hit5 = result.hits.iter().find(|hit| Path::new(&hit.path) == ep5).unwrap();
		let hit6 = result.hits.iter().find(|hit| Path::new(&hit.path) == ep6).unwrap();
		assert_eq!(hit5.episode, 5);
		assert_eq!(hit6.episode, 6);
		let _ = fs::remove_dir_all(root);
	}

	#[test]
	fn find_episode_returns_matching_file() {
		let folder = temp_root("ep");
		write_video(&folder, "04.mkv", 32);
		let wanted = write_video(&folder, "05.mkv", 32);
		let found = find(FindEpisodeInput {
			folder: folder.to_string_lossy().to_string(),
			episode: 5,
			threshold: 1,
			anime_id: None,
			candidates: None,
			relations: None,
		});
		assert_eq!(found.as_deref().map(Path::new), Some(wanted.as_path()));
		let _ = fs::remove_dir_all(folder);
	}

	#[test]
	fn find_episode_skips_other_season_in_shared_folder() {
		let folder = temp_root("rezero");
		write_video(
			&folder,
			"Re - ZERO, Starting Life in Another World (2016) - S03E16 - 065 - TBA.mkv",
			32,
		);
		let s4 = write_video(
			&folder,
			"Re - ZERO, Starting Life in Another World (2016) - S04E15 - 081 - TBA.mkv",
			32,
		);
		let candidates = vec![
			Candidate {
				id: 3,
				names: vec!["re:zero kara hajimeru isekai seikatsu 3rd season".into()],
				episodes: 16,
				folder: Some(folder.to_string_lossy().into_owned()),
				series_season: None,
			},
			Candidate {
				id: 4,
				names: vec!["re:zero kara hajimeru isekai seikatsu 4th season".into()],
				episodes: 16,
				folder: Some(folder.to_string_lossy().into_owned()),
				series_season: None,
			},
		];
		let found_16 = find(FindEpisodeInput {
			folder: folder.to_string_lossy().to_string(),
			episode: 16,
			threshold: 1,
			anime_id: Some(4),
			candidates: Some(candidates.clone()),
			relations: None,
		});
		assert_eq!(found_16, None);
		let found_15 = find(FindEpisodeInput {
			folder: folder.to_string_lossy().to_string(),
			episode: 15,
			threshold: 1,
			anime_id: Some(4),
			candidates: Some(candidates),
			relations: None,
		});
		assert_eq!(found_15.as_deref().map(Path::new), Some(s4.as_path()));
		let _ = fs::remove_dir_all(folder);
	}

	#[test]
	fn gather_reports_incomplete_walk_when_an_entry_errors() {
		let folder = temp_root("walkerr");
		let file = write_video(&folder, "Show - 01.mkv", 32);
		let entry = Entry::from_path(&file, Options::default());
		let mut out = Vec::new();
		assert!(gather(vec![entry], 1, &mut out, |_| {}));
		let entry = Entry::from_path(&file, Options::default());
		let failed = Err(std::io::Error::other("denied"));
		let mut out = Vec::new();
		assert!(!gather(vec![entry, failed], 1, &mut out, |_| {}));
		assert_eq!(out.len(), 1);
		let _ = fs::remove_dir_all(folder);
	}

	#[test]
	fn scan_accepts_a_single_file_root() {
		let folder = temp_root("one");
		let file = write_video(&folder, "Show - 03.mkv", 32);
		let result = scan(
			ScanInput {
				roots: vec![file.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![Candidate {
					id: 40,
					names: vec!["show".into()],
					episodes: 12,
					folder: None,
					series_season: None,
				}]),
			},
			 |_| {},
		);
		assert_eq!(result.files, 1);
		assert_eq!(result.hits.len(), 1);
		assert_eq!(result.hits[0].episode, 3);
		let _ = fs::remove_dir_all(folder);
	}

	#[test]
	fn scan_skips_opening_and_ending_files() {
		let folder = temp_root("extras");
		write_video(&folder, "Show - 03.mkv", 32);
		write_video(&folder, "Show - NCED 01.mkv", 32);
		write_video(&folder, "Show - NCOP 02.mkv", 32);
		let result = scan(
			ScanInput {
				roots: vec![folder.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![Candidate {
					id: 40,
					names: vec!["show".into()],
					episodes: 12,
					folder: None,
					series_season: None,
				}]),
			},
			|_| {},
		);
		assert_eq!(result.files, 3);
		assert_eq!(result.hits.len(), 1);
		assert_eq!(result.hits[0].episode, 3);
		let _ = fs::remove_dir_all(folder);
	}

	#[test]
	fn match_progress_counts_files_that_do_not_match() {
		let folder = temp_root("miss");
		write_video(&folder, "Nope - 01.mkv", 32);
		write_video(&folder, "Nope - 02.mkv", 32);
		let mut examined = Vec::new();
		let result = scan(
			ScanInput {
				roots: vec![folder.to_string_lossy().to_string()],
				threshold: 1,
				relations: None,
				candidates: Some(vec![Candidate {
					id: 1,
					names: vec!["other show".into()],
					episodes: 12,
					folder: None,
					series_season: None,
				}]),
			},
			|progress| {
				if progress.phase == "match" {
					examined.push((progress.files, progress.total, progress.hits));
				}
			},
		);
		assert_eq!(result.files, 2);
		assert_eq!(result.hits.len(), 0);
		assert_eq!(examined.first().copied(), Some((0, 2, 0)));
		assert_eq!(examined.last().copied(), Some((2, 2, 0)));
		assert!(examined.iter().any(|item| item.0 > 0 && item.2 == 0));
		let _ = fs::remove_dir_all(folder);
	}
	#[test]
	fn range_file_is_a_hit_for_every_episode() {
		let parsed = crate::parse::parse_filename("[Group] Title - 01-02 [1080p].mkv").unwrap();
		assert_eq!(super::hit_episodes(&parsed, 2), vec![1, 2]);
		// redirected by a relation rule: one hit with the new number
		assert_eq!(super::hit_episodes(&parsed, 14), vec![14]);
		let single = crate::parse::parse_filename("[Group] Title - 05 [1080p].mkv").unwrap();
		assert_eq!(super::hit_episodes(&single, 5), vec![5]);
	}
}
