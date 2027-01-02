use crate::anitomy::{parse, Element, ElementKind, Options};
use crate::identify::match_in_store;
use crate::store::Store;
use crate::types::{Parsed, RecognizeHit};

pub fn player_markers() -> impl Iterator<Item = &'static str> {
	include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/../parser/player-markers.txt"))
		.lines()
		.map(str::trim)
		.filter(|line| !line.is_empty() && !line.starts_with('#'))
}

pub fn strip_player_suffix(value: &str) -> &str {
	let lower = value.to_ascii_lowercase();
	if let Some(idx) = lower.rfind(" - ") {
		let rest = lower[idx + 3..].trim();
		if player_markers().any(|marker| rest.starts_with(marker)) {
			return value[..idx].trim();
		}
	}
	value.trim()
}

fn first_i32(value: &str) -> Option<i32> {
	let digits: String = value.chars().take_while(|ch| ch.is_ascii_digit()).collect();
	if digits.is_empty() {
		return None;
	}
	digits.parse().ok()
}

fn first_kind<'a>(elements: &'a [Element], kind: ElementKind) -> Option<&'a str> {
	elements
		.iter()
		.find(|element| element.kind == kind)
		.map(|element| element.value.as_str())
}

fn is_bit_depth(value: &str) -> bool {
	let lower = value.to_ascii_lowercase();
	lower
		.strip_suffix("bit")
		.or_else(|| lower.strip_suffix('b'))
		.is_some_and(|rest| !rest.is_empty() && rest.chars().all(|ch| ch.is_ascii_digit()))
}

// ponytail: first codec-ish VideoTerm, then Source; join all terms if filters need 8bit+x264
fn video_term(elements: &[Element]) -> String {
	elements
		.iter()
		.filter(|element| element.kind == ElementKind::VideoTerm && !is_bit_depth(&element.value))
		.map(|element| element.value.as_str())
		.next()
		.or_else(|| first_kind(elements, ElementKind::VideoTerm))
		.or_else(|| first_kind(elements, ElementKind::Source))
		.unwrap_or("")
		.to_string()
}

fn release_version(elements: &[Element]) -> i32 {
	first_kind(elements, ElementKind::ReleaseVersion)
		.and_then(first_i32)
		.filter(|value| *value > 0)
		.unwrap_or(1)
}

fn episode_range(elements: &[Element]) -> (Option<i32>, Option<i32>) {
	let numbers: Vec<i32> = elements
		.iter()
		.filter(|element| element.kind == ElementKind::Episode)
		.filter_map(|element| first_i32(&element.value))
		.collect();
	if numbers.is_empty() {
		return (None, None);
	}
	// ponytail: S04E15 + series-absolute 081 is not a 15-81 range; keep SxxExx. Only with a season: "01-50 [Batch]" is a range
	let has_season = elements.iter().any(|element| element.kind == ElementKind::Season);
	if has_season && numbers.len() >= 2 {
		let first = numbers[0];
		let last = *numbers.last().unwrap();
		if last.abs_diff(first) >= 30 {
			return (Some(first), Some(first));
		}
	}
	let mut sorted = numbers;
	sorted.sort_unstable();
	(Some(sorted[0]), sorted.last().copied())
}

// Taiga's isValidEpisodeType keywords
const EXTRA_TYPES: &[&str] = &["op", "opening", "ncop", "ed", "ending", "nced", "preview", "pv"];

fn is_extra(elements: &[Element]) -> bool {
	elements
		.iter()
		.filter(|element| element.kind == ElementKind::Type)
		.any(|element| EXTRA_TYPES.iter().any(|keyword| element.value.eq_ignore_ascii_case(keyword)))
}

pub fn elements_to_parsed(elements: &[Element]) -> Option<Parsed> {
	let title = elements
		.iter()
		.find(|element| element.kind == ElementKind::Title)
		.map(|element| element.value.trim().to_string())
		.filter(|title| !title.is_empty())?;
	// Taiga's moveFractionalEpisodeToTitle: "07.5" is a recap/special, so it must not count as episode 7
	let fractional = first_kind(elements, ElementKind::Episode).filter(|number| number.contains('.'));
	let title = match fractional {
		Some(number) => format!("{title} Episode {number}"),
		None => title,
	};
	let (low, high) = if fractional.is_some() { (None, None) } else { episode_range(elements) };
	let season = elements
		.iter()
		.find(|element| element.kind == ElementKind::Season)
		.and_then(|element| first_i32(&element.value));
	let year = elements
		.iter()
		.find(|element| element.kind == ElementKind::Year)
		.and_then(|element| first_i32(&element.value));
	let group = first_kind(elements, ElementKind::ReleaseGroup).map(str::to_string);
	Some(Parsed {
		title: title.clone(),
		raw_title: title,
		season,
		year,
		episode: high,
		episode_low: low,
		episode_high: high,
		group,
		video_resolution: first_kind(elements, ElementKind::VideoResolution)
			.unwrap_or("")
			.to_string(),
		video_term: video_term(elements),
		release_version: release_version(elements),
		file_extension: first_kind(elements, ElementKind::FileExtension)
			.unwrap_or("")
			.to_ascii_lowercase(),
		// flagged as an extra too: a long title would still fuzzy-match and get episode 1
		extra: fractional.is_some() || is_extra(elements),
	})
}

pub fn parse_filename(input: &str) -> Option<Parsed> {
	let stripped = strip_player_suffix(input);
	elements_to_parsed(&parse(stripped, Options::default()))
}

pub fn parse_file_path(input: &str) -> Option<Parsed> {
	parse_file_paths(&[input]).into_iter().next().flatten()
}

pub fn parse_file_paths(inputs: &[&str]) -> Vec<Option<Parsed>> {
	if inputs.is_empty() {
		return Vec::new();
	}
	let stripped: Vec<&str> = inputs.iter().copied().map(strip_player_suffix).collect();
	crate::anitomy::parse_together(&stripped, Options::default())
		.into_iter()
		.zip(stripped.iter().copied())
		.map(|(elements, text)| elements_to_parsed(&elements).or_else(|| parse_filename(text)))
		.collect()
}

pub fn extend_title(parsed: &Parsed) -> String {
	let mut title = parsed.title.clone();
	if let Some(season) = parsed.season {
		if season > 1 {
			title = format!("{title} Season {season}");
		}
	}
	if let Some(year) = parsed.year {
		if year > 0 {
			title = format!("{title} ({year})");
		}
	}
	title
}

pub fn apply_ignored(input: &str, ignored: &[String]) -> String {
	let mut next = input.to_string();
	for item in ignored {
		if !item.is_empty() {
			next = next.replace(item, " ");
		}
	}
	next
}

fn to_parse_result(parsed: Parsed) -> Parsed {
	Parsed {
		title: extend_title(&parsed),
		raw_title: parsed.title.clone(),
		season: parsed.season,
		year: parsed.year,
		episode: parsed.episode,
		episode_low: parsed.episode_low,
		episode_high: parsed.episode_high,
		group: parsed.group,
		video_resolution: parsed.video_resolution,
		video_term: parsed.video_term,
		release_version: parsed.release_version,
		file_extension: parsed.file_extension,
		extra: parsed.extra,
	}
}

pub fn parse_query(input: &crate::types::ParseInput) -> Option<Parsed> {
	let ignored = input.ignored.as_deref().unwrap_or(&[]);
	let text = apply_ignored(&input.input, ignored);
	let parsed = if input.path.unwrap_or(false) {
		parse_file_path(&text)
	} else {
		parse_filename(&text).or_else(|| parse_file_path(&text))
	}?;
	Some(to_parse_result(parsed))
}

pub fn parse_together_query(input: &crate::types::ParseTogetherInput) -> Vec<Option<Parsed>> {
	let ignored = input.ignored.as_deref().unwrap_or(&[]);
	let texts: Vec<String> = input
		.inputs
		.iter()
		.map(|item| apply_ignored(item, ignored))
		.collect();
	let refs: Vec<&str> = texts.iter().map(String::as_str).collect();
	parse_file_paths(&refs)
		.into_iter()
		.map(|parsed| parsed.map(to_parse_result))
		.collect()
}

pub fn recognize_filenames(
	titles: &[String],
	ignored: &[String],
	store: &Store,
) -> Vec<RecognizeHit> {
	titles
		.iter()
		.map(|title| {
			let text = apply_ignored(title, ignored);
			let Some(raw) = parse_filename(&text).or_else(|| parse_file_path(&text)) else {
				return RecognizeHit {
					parsed: None,
					anime_id: None,
					episode: None,
				};
			};
			let hit = match_in_store(&raw, store, None);
			RecognizeHit {
				parsed: Some(to_parse_result(raw)),
				anime_id: hit.map(|(id, _)| id),
				episode: hit.map(|(_, episode)| episode),
			}
		})
		.collect()
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::anitomy::parse_path;

	#[test]
	fn number_after_a_dash_inside_a_word_is_not_the_episode() {
		let read = |name: &str| parse_filename(name).map(|parsed| (parsed.title, parsed.episode)).unwrap();
		assert_eq!(read("[Group] FLAG - 08 - XR-2 Longku [480p].mkv"), ("FLAG".into(), Some(8)));
		assert_eq!(read("[Group]_FLAG_-_08_-_XR-2_Longku_[480p].mkv"), ("FLAG".into(), Some(8)));
		// without a spaced dash the other kind still counts
		assert_eq!(read("Title-08.mkv"), ("Title".into(), Some(8)));
	}

	#[test]
	fn frame_rate_behind_a_codec_note_is_not_an_ending() {
		let parsed = parse_filename("[Iriya no Sora, UFO no Natsu][01][BDRIP][1440x1080][H264(ED30fps)_FLAC].mkv").unwrap();
		assert_eq!((parsed.episode, parsed.extra), (Some(1), false));
		assert!(parse_filename("[Group] Title - NCED1 [1080p].mkv").unwrap().extra);
		assert!(parse_filename("[Group] Title - ED1 [1080p].mkv").unwrap().extra);
	}

	#[test]
	fn episode_number_in_the_title_does_not_make_a_range() {
		let read = |name: &str| parse_filename(name).map(|parsed| (parsed.season, parsed.episode_low, parsed.episode_high)).unwrap();
		assert_eq!(read("Solty Rei - S00E01 - Episode 25.mkv"), (Some(0), Some(1), Some(1)));
		assert_eq!(read("Hyouka - S00E01 - Episode 11.5.mkv"), (Some(0), Some(1), Some(1)));
		assert_eq!(read("Title - 2x05 - Episode 17.mkv"), (Some(2), Some(5), Some(5)));
		assert_eq!(read("Title - S01E01-E04.mkv"), (Some(1), Some(1), Some(4)));
		assert_eq!(read("Title - S00E01-02.mkv"), (Some(0), Some(1), Some(2)));
		assert_eq!(read("Title - Episode 17.mkv"), (None, Some(17), Some(17)));
	}

	#[test]
	fn short_color_depth_is_not_an_episode() {
		let read = |name: &str| parse_filename(name).map(|parsed| (parsed.title, parsed.episode, parsed.video_term)).unwrap();
		assert_eq!(
			read("[Xanth]_To_Heart_01_DVDRip_dual_AC3_x264_10b_[72D92C94].mkv"),
			("To Heart".into(), Some(1), "x264".into())
		);
		assert_eq!(read("[Group] Title - 03 [10b HEVC].mkv"), ("Title".into(), Some(3), "HEVC".into()));
		assert_eq!(read("[Group] Title - 04 [1080p HEVC 10b AAC].mkv"), ("Title".into(), Some(4), "HEVC".into()));
		// away from a codec it is still the second half of episode 10
		assert_eq!(read("[Group] Title - 10b [1080p x264].mkv").1, Some(10));
	}

	#[test]
	fn audio_tag_with_a_dash_is_not_an_episode() {
		for tag in ["EAC-3", "AC-3", "E-AC-3"] {
			let parsed = parse_filename(&format!("[Group] Title S2 - 01 [WEB 1080p {tag}].mkv")).unwrap();
			assert_eq!((parsed.season, parsed.episode), (Some(2), Some(1)), "{tag}");
		}
	}

	#[test]
	fn parses_black_torch_erai_filename() {
		let parsed = parse_filename(
			"BLACK TORCH (2026) - S01E09 - 009 - ONE [WEBDL-1080p][8bit][x264][AAC 2.0][JA]-Erai-raws.mkv",
		)
		.expect("parse");
		assert_eq!(parsed.title, "BLACK TORCH");
		assert_eq!(parsed.season, Some(1));
		assert_eq!(parsed.year, Some(2026));
		assert_eq!(parsed.episode, Some(9));
		assert_eq!(parsed.video_resolution, "1080p");
		assert_eq!(parsed.video_term, "x264");
		assert_eq!(parsed.release_version, 1);
		assert_eq!(parsed.file_extension, "mkv");
		assert_eq!(extend_title(&parsed), "BLACK TORCH (2026)");
	}

	#[test]
	fn flags_opening_ending_preview_as_extra() {
		for input in [
			"[Group] Bocchi the Rock! - NCED 01 (1080p).mkv",
			"[Group] Bocchi the Rock! - NCOP (1080p).mkv",
			"[Group] Bocchi the Rock! - PV 02 (1080p).mkv",
		] {
			let parsed = parse_filename(input).expect("parse");
			assert!(parsed.extra, "{input}");
		}
		let parsed = parse_filename("[Group] Bocchi the Rock! - 01 (1080p).mkv").expect("parse");
		assert!(!parsed.extra);
		assert_eq!(parsed.episode, Some(1));
	}

	#[test]
	fn fractional_episode_moves_into_title() {
		let parsed = parse_filename("[SubsPlease] Sousou no Frieren - 07.5 (1080p).mkv").expect("parse");
		assert_eq!(parsed.title, "Sousou no Frieren Episode 07.5");
		assert_eq!((parsed.episode, parsed.episode_low, parsed.episode_high), (None, None, None));
		assert!(parsed.extra);
		let parsed = parse_filename("[SubsPlease] Sousou no Frieren - 07 (1080p).mkv").expect("parse");
		assert_eq!(parsed.title, "Sousou no Frieren");
		assert_eq!(parsed.episode, Some(7));
		assert!(!parsed.extra);
	}

	#[test]
	fn parse_query_fills_video_fields() {
		let result = parse_query(&crate::types::ParseInput {
			input: "[Group] Show (2013) - 08v2 [720p][x264].mkv".into(),
			path: Some(false),
			ignored: None,
		})
		.expect("parse");
		assert_eq!(result.video_resolution, "720p");
		assert_eq!(result.video_term, "x264");
		assert_eq!(result.release_version, 2);
		assert_eq!(result.file_extension, "mkv");
	}

	#[test]
	fn strips_mpvnet_window_suffix() {
		let parsed = parse_filename(
			"BLACK TORCH (2026) - S01E09 - 009 - ONE [WEBDL-1080p][8bit][x264][AAC 2.0][JA]-Erai-raws - mpv.net",
		)
		.expect("parse");
		assert_eq!(parsed.title, "BLACK TORCH");
		assert_eq!(parsed.episode, Some(9));
	}

	#[test]
	fn player_markers_are_baked_into_the_binary() {
		let markers: Vec<&str> = player_markers().collect();
		assert!(markers.contains(&"mpv.net"));
		assert!(markers.contains(&"vlc"));
	}

	#[test]
	fn parse_path_uses_folder_title() {
		let parsed = parse_file_path(r"D:/Anime/Tensei Shitara Slime Datta Ken 4th Season/05.mkv").expect("parse");
		assert!(
			parsed.title.to_ascii_lowercase().contains("slime"),
			"title was {}",
			parsed.title
		);
		assert_eq!(parsed.episode, Some(5));
	}

	fn first_kind(elements: &[Element], kind: ElementKind) -> Option<&str> {
		elements
			.iter()
			.find(|element| element.kind == kind)
			.map(|element| element.value.as_str())
	}

	fn episode_values(elements: &[Element]) -> Vec<&str> {
		elements
			.iter()
			.filter(|element| element.kind == ElementKind::Episode)
			.map(|element| element.value.as_str())
			.collect()
	}

	#[test]
	fn parse_path_strips_echoed_folder_title() {
		let options = Options::default();
		let input = "My Show/My Show - 01.mkv";
		assert_eq!(
			first_kind(&crate::anitomy::parse(input, options), ElementKind::Title),
			Some("My Show/My Show")
		);
		assert_eq!(
			first_kind(&parse_path(input, options), ElementKind::Title),
			Some("My Show")
		);
	}

	#[test]
	fn parse_path_drops_batch_folder_range() {
		let options = Options::default();
		let input = "Frieren (01-12) [Batch]/Frieren - 05 [1080p].mkv";
		assert_eq!(episode_values(&crate::anitomy::parse(input, options)), ["01", "12"]);
		assert_eq!(episode_values(&parse_path(input, options)), ["05"]);
	}

	#[test]
	fn parse_together_uses_per_file_episode_not_folder_range() {
		let parsed = parse_file_paths(&[
			"Frieren (01-12) [Batch]/Frieren - 05 [1080p].mkv",
			"Frieren (01-12) [Batch]/Frieren - 06 [1080p].mkv",
		]);
		assert_eq!(parsed.len(), 2);
		assert_eq!(parsed[0].as_ref().map(|item| item.episode), Some(Some(5)));
		assert_eq!(parsed[1].as_ref().map(|item| item.episode), Some(Some(6)));
	}

	#[test]
	fn erai_sxxexx_keeps_season_episode_not_absolute() {
		let parsed = parse_filename(
			"Re - ZERO, Starting Life in Another World (2016) - S04E15 - 081 - TBA [WEBDL-1080p][8bit][x264][AAC 2.0][JA]-Erai-raws.mkv",
		)
		.expect("parse");
		assert_eq!(parsed.season, Some(4));
		assert_eq!(parsed.episode, Some(15));
		assert_eq!(parsed.episode_low, Some(15));
		assert_eq!(parsed.episode_high, Some(15));
	}

	#[test]
	fn explicit_episode_markers_survive_a_folder_that_repeats_them() {
		let eps = |v: &[&str]| parse_file_paths(v).into_iter().map(|p| p.and_then(|p| p.episode)).collect::<Vec<_>>();
		assert_eq!(eps(&["E:\\a\\Show\\Show S01E01.mkv", "E:\\a\\Show\\Show S02E01.mkv"]), vec![Some(1), Some(1)]);
		assert_eq!(eps(&["E:\\a\\Show\\[A] Show - S01E05.mkv", "E:\\a\\Show\\[B] Show - S01E05.mkv"]), vec![Some(5), Some(5)]);
	}

	#[test]
	fn absolute_unix_path_keeps_folders_out_of_the_title() {
		let parsed = parse_file_path("/Users/x/anime/Frieren/Sousou no Frieren - 01.mkv").expect("parse");
		assert_eq!((parsed.title.as_str(), parsed.episode), ("Sousou no Frieren", Some(1)));
	}

	#[test]
	fn parse_together_query_keeps_order() {
		let results = parse_together_query(&crate::types::ParseTogetherInput {
			inputs: vec![
				"Frieren (01-12) [Batch]/Frieren - 05 [1080p].mkv".into(),
				"Frieren (01-12) [Batch]/Frieren - 06 [1080p].mkv".into(),
			],
			ignored: None,
		});
		assert_eq!(results.len(), 2);
		assert_eq!(results[0].as_ref().map(|item| item.episode), Some(Some(5)));
		assert_eq!(results[1].as_ref().map(|item| item.episode), Some(Some(6)));
	}

	#[test]
	fn parse_together_single_input_matches_parse_for_bare_name() {
		let input = "[HorribleSubs] Show - 08 [1080p].mkv";
		let options = Options::default();
		assert_eq!(
			crate::anitomy::parse_together(&[input], options)
				.into_iter()
				.next()
				.unwrap_or_default(),
			crate::anitomy::parse(input, options)
		);
		assert_eq!(parse_path(input, options), crate::anitomy::parse(input, options));
	}

	#[test]
	fn parse_does_not_panic_on_edge_inputs() {
		let options = Options::default();
		let edges = [
			"",
			".",
			"..",
			"[]",
			"()",
			"[[[[[[",
			"----",
			"/////",
			r"C:\Users\weird\path.mkv",
			"S01E01S02E02S03E03",
		];
		for input in edges {
			let _ = std::panic::catch_unwind(|| crate::anitomy::parse(input, options))
				.unwrap_or_else(|_| panic!("parse panicked on {input:?}"));
			let _ = std::panic::catch_unwind(|| crate::anitomy::parse_together(&[input], options))
				.unwrap_or_else(|_| panic!("parse_together panicked on {input:?}"));
		}
		assert!(crate::anitomy::parse_together(&[], options).is_empty());
	}

	#[test]
	fn recognize_filenames_keeps_order_and_matches() {
		let titles = vec![
			"[Sub] Show - 08 [1080p].mkv".into(),
			"not-a-real-title-zzzz".into(),
		];
		let candidates = [crate::types::Candidate {
			id: 9,
			names: vec!["show".into()],
			episodes: 12,
			folder: None,
			series_season: None,
		}];
		let hits = recognize_filenames(&titles, &[], &Store::new(candidates.to_vec(), vec![]));
		assert_eq!(hits.len(), 2);
		assert_eq!(hits[0].parsed.as_ref().map(|item| item.episode), Some(Some(8)));
		assert_eq!(hits[0].anime_id, Some(9));
		assert_eq!(hits[1].anime_id, None);
	}
	#[test]
	fn long_range_without_season_stays_a_range() {
		let parsed = parse_filename("[Group] Title - 01-50 [Batch].mkv").expect("parse");
		assert_eq!((parsed.episode_low, parsed.episode_high), (Some(1), Some(50)));
		let parsed = parse_filename("[Group] Title S2 - 01-26 [Batch].mkv").expect("parse");
		assert_eq!((parsed.episode_low, parsed.episode_high), (Some(1), Some(26)));
	}
}
