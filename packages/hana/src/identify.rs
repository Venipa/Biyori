use crate::parse::{extend_title, parse_filename};
use crate::store::Store;
use crate::types::{Candidate, Parsed, RelationRule};
use std::cell::RefCell;
use std::collections::{HashMap, HashSet};

const LOOKUP_CACHE_MAX: usize = 50_000;

thread_local! {
	static LOOKUP_CACHE: RefCell<HashMap<String, String>> = RefCell::new(HashMap::new());
}

// shortcut: explicit table instead of NFKD (no unicode-normalization crate in Cargo.lock; NFKD would also strip kana dakuten); mirrored in packages/recognition/src/match.ts
const LATIN_FOLD: &[(&str, char)] = &[
	("àáâãäåāăą", 'a'),
	("çćĉċč", 'c'),
	("ďđ", 'd'),
	("èéêëēĕėęě", 'e'),
	("ĝğġģ", 'g'),
	("ĥħ", 'h'),
	("ìíîïĩīĭįı", 'i'),
	("ĵ", 'j'),
	("ķ", 'k'),
	("ĺļľłŀ", 'l'),
	("ñńņňŉ", 'n'),
	("òóôõöøŏő", 'o'),
	("ŕŗř", 'r'),
	("śŝşš", 's'),
	("ţťŧ", 't'),
	("ùúûüũŭůűų", 'u'),
	("ŵ", 'w'),
	("ýÿŷ", 'y'),
	("źżž", 'z'),
];

pub(crate) fn latin_fold(ch: char) -> char {
	LATIN_FOLD.iter().find(|(from, _)| from.contains(ch)).map_or(ch, |(_, to)| *to)
}

// Taiga's transliterate (ō -> ou, ū -> uu, @, ×) plus accent stripping; value is already lower case
fn push_folded(out: &mut String, ch: char) {
	match ch {
		'ō' => out.push_str("ou"),
		'ū' => out.push_str("uu"),
		'@' => out.push('a'),
		'×' => out.push('x'),
		'&' => out.push_str(" and "),
		_ => out.push(latin_fold(ch)),
	}
}

fn tv_suffix_re() -> &'static regex::Regex {
	use std::sync::OnceLock;
	static RE: OnceLock<regex::Regex> = OnceLock::new();
	#[allow(clippy::expect_used)]
	RE.get_or_init(|| regex::Regex::new(r"(?i-u)\(tv\)").expect("tv suffix"))
}

pub(crate) fn normalize_title(value: &str) -> String {
	let mut folded = String::new();
	for ch in tv_suffix_re().replace_all(value, " ").chars().flat_map(char::to_lowercase) {
		push_folded(&mut folded, ch);
	}
	let mut out = String::new();
	for ch in folded.chars() {
		// combining marks (Thai vowels, dakuten...) split words like the TS \p{L}\p{N} class does
		if ch.is_alphanumeric() && !unicode_normalization::char::is_combining_mark(ch) {
			out.push(ch);
		} else if !out.ends_with(' ') && !out.is_empty() {
			out.push(' ');
		}
	}
	out.trim().to_string()
}

// Taiga's normalizeRomanNumbers (whole words, I and X skipped) and normalizeOrdinalNumbers
fn lookup_word(word: &str) -> &str {
	match word {
		"ii" => "2",
		"iii" => "3",
		"iv" => "4",
		"v" => "5",
		"vi" => "6",
		"vii" => "7",
		"viii" => "8",
		"ix" => "9",
		"xi" => "11",
		"xii" => "12",
		"xiii" => "13",
		"first" => "1st",
		"second" => "2nd",
		"third" => "3rd",
		"fourth" => "4th",
		"fifth" => "5th",
		"sixth" => "6th",
		"seventh" => "7th",
		"eighth" => "8th",
		"ninth" => "9th",
		_ => word,
	}
}

// drops "the" / "the animation" like Taiga's normalize
fn lookup_words(spaced: &str) -> String {
	let words: Vec<&str> = spaced.split(' ').collect();
	let mut out: Vec<&str> = Vec::with_capacity(words.len());
	let mut index = 0;
	while index < words.len() {
		let word = words[index];
		index += 1;
		if word == "the" {
			if words.get(index) == Some(&"animation") {
				index += 1;
			}
			continue;
		}
		out.push(lookup_word(word));
	}
	out.join(" ")
}

fn season_phrase_re() -> &'static regex::Regex {
	use std::sync::OnceLock;
	static RE: OnceLock<regex::Regex> = OnceLock::new();
	RE.get_or_init(|| {
		#[allow(clippy::expect_used)]
		regex::Regex::new(r"(?i-u)(?:([0-9]+)(?:st|nd|rd|th) +season|(?:season|series) +([0-9]+)|s([0-9]{1,2}))\b")
			.expect("season phrase")
	})
}

fn season_number_from_caps(caps: &regex::Captures) -> Option<i32> {
	caps.get(1)
		.or_else(|| caps.get(2))
		.or_else(|| caps.get(3))
		.and_then(|m| m.as_str().parse().ok())
		.filter(|n| *n > 0)
}

fn replace_season_phrases(value: &str) -> String {
	season_phrase_re()
		.replace_all(value, |caps: &regex::Captures| {
			season_number_from_caps(caps).map(|n| n.to_string()).unwrap_or_default()
		})
		.into_owned()
}

pub fn normalize_for_lookup(value: &str) -> String {
	LOOKUP_CACHE.with(|cache| {
		if let Some(cached) = cache.borrow().get(value) {
			return cached.clone();
		}
		let spaced = lookup_words(&normalize_title(value));
		let seasons = replace_season_phrases(&spaced);
		let computed: String = seasons.chars().filter(|ch| ch.is_alphanumeric()).collect();
		let mut cache = cache.borrow_mut();
		// every scanned filename and feed title lands here: start over instead of growing all session
		if cache.len() >= LOOKUP_CACHE_MAX {
			cache.clear();
		}
		cache.insert(value.to_string(), computed.clone());
		computed
	})
}

fn lookup_keys(query: &str) -> Vec<String> {
	let key = normalize_for_lookup(query);
	let mut keys = vec![key.clone()];
	let bytes = key.as_bytes();
	if bytes.len() > 4 {
		let tail = &bytes[bytes.len() - 4..];
		if tail.iter().all(u8::is_ascii_digit) {
			let year: i32 = std::str::from_utf8(tail).ok().and_then(|s| s.parse().ok()).unwrap_or(0);
			if (1900..2100).contains(&year) {
				keys.push(key[..bytes.len() - 4].to_string());
			}
		}
	}
	keys.retain(|item| !item.is_empty());
	keys
}

pub(crate) fn normalize_fs_path(value: &str) -> String {
	let mut path = value.replace('\\', "/").to_lowercase();
	if let Some(stripped) = path.strip_prefix("//?/") {
		path = stripped.to_string();
	} else if let Some(stripped) = path.strip_prefix("//./") {
		path = stripped.to_string();
	}
	if let Some(stripped) = path.strip_prefix("unc/") {
		path = stripped.to_string();
	}
	while path.ends_with('/') {
		path.pop();
	}
	path
}

/// Whether the path lies in the folder that belongs to this anime.
pub(crate) fn owns_path(store: &Store, id: i64, path: &str) -> bool {
	let (owners, scoped) = pool_for_path(path, store);
	scoped && owners.iter().any(|owner| owner.id == id)
}

fn pool_for_path<'a>(path: &str, store: &'a Store) -> (Vec<&'a Candidate>, bool) {
	let file = normalize_fs_path(path);
	let mut hits: Vec<usize> = (0..store.candidates.len())
		.filter(|&i| {
			let folder = store.folders[i].as_str();
			!folder.is_empty() && file.strip_prefix(folder).is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
		})
		.collect();
	if hits.is_empty() {
		return (store.candidates.iter().collect(), false);
	}
	let longest = hits.iter().map(|&i| store.folders[i].len()).max().unwrap_or(0);
	hits.retain(|&i| store.folders[i].len() == longest);
	(hits.into_iter().map(|i| &store.candidates[i]).collect(), true)
}

fn season_from_names(names: &[String]) -> Option<i32> {
	for name in names {
		if let Some(caps) = season_phrase_re().captures(name) {
			if let Some(season) = season_number_from_caps(&caps) {
				return Some(season);
			}
		}
	}
	None
}

fn listed_season(candidate: &Candidate) -> Option<i32> {
	season_from_names(&candidate.names).or(candidate.series_season.filter(|season| *season > 0))
}

fn season_compatible(parsed: &Parsed, candidate: &Candidate) -> bool {
	let file = parsed.season.filter(|season| *season > 0);
	let listed = listed_season(candidate);
	match (file, listed) {
		(Some(fs), Some(ls)) => fs == ls,
		(Some(fs), None) => fs <= 1,
		(None, Some(ls)) => ls <= 1,
		(None, None) => true,
	}
}

const MATCH_FLOOR: f32 = 0.72;
const UNIQUE_MARGIN: f32 = 0.08;
const SIMILAR_FLOOR: f32 = 0.25;
const SIMILAR_LIMIT: usize = 10;
const DICE_POOL_MAX: usize = 32;

fn strip_season(value: &str) -> String {
	season_phrase_re()
		.replace_all(value, " ")
		.split_whitespace()
		.collect::<Vec<_>>()
		.join(" ")
}

fn dice(left: &str, right: &str) -> f32 {
	if left.is_empty() || right.is_empty() {
		return 0.0;
	}
	if left == right {
		return 1.0;
	}
	let mut grams = HashSet::new();
	let right_chars: Vec<char> = right.chars().collect();
	for pair in right_chars.windows(2) {
		grams.insert((pair[0], pair[1]));
	}
	let left_chars: Vec<char> = left.chars().collect();
	if left_chars.len() < 2 || right_chars.len() < 2 {
		return 0.0;
	}
	let mut hits = 0u32;
	for pair in left_chars.windows(2) {
		if grams.contains(&(pair[0], pair[1])) {
			hits += 1;
		}
	}
	(2.0 * hits as f32) / (left_chars.len().saturating_sub(1) as f32 + grams.len() as f32)
}

fn length_ratio(left: &str, right: &str) -> f32 {
	let max = left.len().max(right.len());
	if max == 0 {
		0.0
	} else {
		left.len().min(right.len()) as f32 / max as f32
	}
}

fn extra_season(value: &str) -> bool {
	let trimmed = value.trim();
	!trimmed.is_empty() && strip_season(trimmed).is_empty()
}

fn name_score(name: &str, needle: &str, needle_key: &str) -> f32 {
	if name == needle || normalize_for_lookup(name) == needle_key {
		return 1.0;
	}
	let base_name = strip_season(name);
	let base_needle = strip_season(needle);
	if !base_name.is_empty()
		&& !base_needle.is_empty()
		&& normalize_for_lookup(&base_name) == normalize_for_lookup(&base_needle)
	{
		return 0.92;
	}
	if name.contains(needle) {
		return length_ratio(name, needle);
	}
	if needle.contains(name) {
		let extra = needle[needle.find(name).unwrap_or(0) + name.len()..].trim();
		if extra.chars().all(|ch| ch.is_ascii_digit()) && extra.len() == 4 {
			return 0.92;
		}
		return if extra_season(extra) {
			0.35
		} else {
			length_ratio(name, needle) * 0.9
		};
	}
	dice(if base_name.is_empty() { name } else { &base_name }, if base_needle.is_empty() { needle } else { &base_needle })
}

fn score_candidate(candidate: &Candidate, needle: &str, needle_key: &str, season: Option<i32>) -> f32 {
	let mut score = 0.0f32;
	for name in &candidate.names {
		score = score.max(name_score(name, needle, needle_key));
	}
	if season.unwrap_or(0) <= 1 {
		return score;
	}
	match listed_season(candidate) {
		Some(listed) if listed == season.unwrap_or(0) => score + 0.12,
		Some(_) => score - 0.35,
		None if score >= 0.7 => score - 0.2,
		None => score,
	}
}

pub(crate) struct NameIndex {
	by_key: HashMap<String, Vec<u32>>,
}

impl NameIndex {
	pub(crate) fn build(candidates: &[Candidate]) -> Self {
		let mut by_key: HashMap<String, Vec<u32>> = HashMap::new();
		for (index, candidate) in candidates.iter().enumerate() {
			let mut seen = HashSet::new();
			for name in &candidate.names {
				for key in lookup_keys(name) {
					if !seen.insert(key.clone()) {
						continue;
					}
					by_key.entry(key).or_default().push(index as u32);
				}
			}
		}
		Self { by_key }
	}

	fn exact<'a>(&self, query: &str, candidates: &'a [Candidate]) -> Vec<&'a Candidate> {
		let mut out = Vec::new();
		let mut seen = HashSet::new();
		for key in lookup_keys(query) {
			let Some(indexes) = self.by_key.get(&key) else {
				continue;
			};
			for &index in indexes {
				let Some(candidate) = candidates.get(index as usize) else {
					continue;
				};
				if seen.insert(candidate.id) {
					out.push(candidate);
				}
			}
		}
		out
	}
}

fn exact_hits<'a>(query: &str, pool: &[&'a Candidate], store: &'a Store) -> Vec<&'a Candidate> {
	let mut hits = store.index.exact(query, &store.candidates);
	if pool.len() != store.candidates.len() {
		hits.retain(|hit| pool.iter().any(|item| std::ptr::eq(*item, *hit)));
	}
	hits
}

fn match_title<'a>(query: &str, pool: &[&'a Candidate], season: Option<i32>, store: &'a Store) -> Option<&'a Candidate> {
	let needle = normalize_title(query);
	if needle.is_empty() {
		return None;
	}
	let lookup_key = normalize_for_lookup(query);
	let exact = exact_hits(query, pool, store);
	if exact.len() == 1 {
		return Some(exact[0]);
	}
	if pool.len() > DICE_POOL_MAX {
		return None;
	}
	let scored = if exact.len() > 1 { exact } else { pool.to_vec() };
	let mut best: Option<(&Candidate, f32)> = None;
	let mut second = 0.0f32;
	for candidate in scored {
		let score = score_candidate(candidate, &needle, &lookup_key, season);
		if let Some((_, best_score)) = best {
			if score > best_score {
				second = best_score;
				best = Some((candidate, score));
			} else if score > second {
				second = score;
			}
		} else {
			best = Some((candidate, score));
		}
	}
	let (candidate, score) = best?;
	if score < MATCH_FLOOR {
		return None;
	}
	if score < 1.0 && score - second < UNIQUE_MARGIN {
		return None;
	}
	Some(candidate)
}

fn rank_parsed<'a>(parsed: &Parsed, pool: &[&'a Candidate]) -> Vec<&'a Candidate> {
	if pool.len() > DICE_POOL_MAX {
		return Vec::new();
	}
	rank_scored(parsed, pool).into_iter().map(|item| item.0).collect()
}

/// Ranks a pool of any size (the matcher caps it at DICE_POOL_MAX; the similar-titles list does not).
pub(crate) fn rank_scored<'a>(parsed: &Parsed, pool: &[&'a Candidate]) -> Vec<(&'a Candidate, f32)> {
	let query = extend_title(parsed);
	let needle = normalize_title(&query);
	if needle.is_empty() {
		return Vec::new();
	}
	let lookup_key = normalize_for_lookup(&query);
	let mut ranked: Vec<(&Candidate, f32)> = pool
		.iter()
		.copied()
		.map(|candidate| (candidate, score_candidate(candidate, &needle, &lookup_key, parsed.season)))
		.filter(|item| item.1 >= SIMILAR_FLOOR)
		.collect();
	ranked.sort_by(|left, right| right.1.partial_cmp(&left.1).unwrap_or(std::cmp::Ordering::Equal));
	ranked.truncate(SIMILAR_LIMIT);
	ranked
}

fn apply_relation_rule(id: i64, episode: i32, rules: &[RelationRule]) -> (i64, i32) {
	for rule in rules {
		if rule.from_id != id {
			continue;
		}
		if episode < rule.from_start {
			continue;
		}
		if rule.from_end.is_some_and(|end| episode > end) {
			continue;
		}
		return (rule.to_id, episode - rule.from_start + rule.to_start);
	}
	(id, episode)
}

fn redirect_if_out_of_range(candidate: &Candidate, episode: i32, rules: &[RelationRule]) -> (i64, i32) {
	if candidate.episodes <= 0 || episode <= candidate.episodes {
		return (candidate.id, episode);
	}
	apply_relation_rule(candidate.id, episode, rules)
}

fn unique_redirect(episode: i32, candidates: &[&Candidate], rules: &[RelationRule]) -> Option<(i64, i32)> {
	let mut dest: Vec<(i64, i32)> = Vec::new();
	for candidate in candidates {
		let redirected = redirect_if_out_of_range(candidate, episode, rules);
		if redirected.0 == candidate.id && redirected.1 == episode {
			continue;
		}
		if dest.iter().any(|(id, ep)| *id == redirected.0 && *ep != redirected.1) {
			return None;
		}
		if !dest.iter().any(|(id, _)| *id == redirected.0) {
			dest.push(redirected);
		}
	}
	if dest.len() == 1 {
		Some(dest[0])
	} else {
		None
	}
}

fn relation_hop_candidates<'a>(parsed: &Parsed, pool: &[&'a Candidate]) -> Vec<&'a Candidate> {
	let ranked = rank_parsed(parsed, pool);
	let base = normalize_title(&parsed.title);
	let extra = if base.is_empty() {
		Vec::new()
	} else {
		let prefix = format!("{base} ");
		pool.iter()
			.copied()
			.filter(|candidate| {
				candidate.names.iter().any(|name| name == &base || name.starts_with(&prefix) || name.starts_with(&format!("{base}:")))
			})
			.collect()
	};
	let mut seen = HashSet::new();
	let mut next = Vec::new();
	for candidate in ranked.into_iter().chain(extra) {
		if seen.insert(candidate.id) {
			next.push(candidate);
		}
	}
	next
}

fn pick_season_compatible<'a>(parsed: &Parsed, pool: &[&'a Candidate]) -> Option<&'a Candidate> {
	if parsed.season.unwrap_or(0) <= 1 {
		return None;
	}
	let fits: Vec<&Candidate> = pool.iter().copied().filter(|candidate| season_compatible(parsed, candidate)).collect();
	match fits.len() {
		0 => None,
		1 => Some(fits[0]),
		_ => rank_parsed(parsed, &fits).into_iter().next(),
	}
}

fn with_redirect(hit: &Candidate, episode: i32, store: &Store) -> (i64, i32) {
	let redirected = redirect_if_out_of_range(hit, episode, &store.relations);
	if redirected.0 == hit.id || store.by_id.contains_key(&redirected.0) {
		redirected
	} else {
		// target unknown: keep the file's own number rather than renumbering it onto `hit`
		(hit.id, episode)
	}
}

/// "1080p" -> 1080, "1920x1080" -> 1080.
fn resolution_height(value: &str) -> Option<i32> {
	let lower = value.to_ascii_lowercase();
	let digits = match lower.split_once('x') {
		Some((_, height)) => height,
		None => lower.strip_suffix('p').unwrap_or(&lower),
	};
	digits.parse().ok()
}

fn resolve_on_pool<'a>(parsed: &Parsed, pool: &[&'a Candidate], store: &'a Store) -> Option<(i64, i32)> {
	let rules = &store.relations;
	if pool.is_empty() {
		return None;
	}
	let query = extend_title(parsed);
	let matched = match_title(&query, pool, parsed.season, store);
	let Some(episode) = parsed.episode else {
		return matched.map(|hit| (hit.id, 1));
	};
	// "Title - 1080 [1080p]": the resolution was read as the episode. Only when the title has a known, smaller count;
	// a long runner (episodes 0 = unknown) can really be at episode 1080
	if matched.is_some_and(|hit| hit.episodes > 0 && episode > hit.episodes && resolution_height(&parsed.video_resolution) == Some(episode)) {
		return None;
	}
	if let Some(hit) = matched {
		if season_compatible(parsed, hit) {
			return Some(with_redirect(hit, episode, store));
		}
	}
	if pool.len() > DICE_POOL_MAX {
		return matched.map(|hit| with_redirect(hit, episode, store));
	}
	if let Some(season_hit) = pick_season_compatible(parsed, pool) {
		return Some(with_redirect(season_hit, episode, store));
	}
	if parsed.season.unwrap_or(0) > 1 {
		if let Some(hopped) = unique_redirect(episode, &relation_hop_candidates(parsed, pool), rules) {
			return Some(hopped);
		}
	}
	let hit = matched?;
	let redirected = with_redirect(hit, episode, store);
	// a season 2+ file on a fuzzy, season-less hit is another season ("Overlord S3" must not land on "Overlord")
	if parsed.season.unwrap_or(0) > 1 && redirected.0 == hit.id && exact_hits(&query, &[hit], store).is_empty() {
		return None;
	}
	Some(redirected)
}

/// A film kept inside its series' folder ("Tamako Market/movie/Tamako Love Story.mkv"): the folder belongs to the series, the name to the film.
/// Exact names of single-episode titles only, and no numbered files: those are the folder's own, whatever they are called.
fn film_by_name(parsed: &Parsed, store: &Store) -> Option<(i64, i32)> {
	if parsed.episode.is_some() {
		return None;
	}
	match store.index.exact(&extend_title(parsed), &store.candidates)[..] {
		[film] if film.episodes == 1 => Some((film.id, 1)),
		_ => None,
	}
}

/// A folder assigned by hand to a title its files do not spell out: "Love Get Chu/Love Get Chu - 01.avi" for "Love Get CHU: Miracle Seiyuu Hakusho".
/// Only files that carry the folder's own name, directly in it or in its "Season 1"; extras and other titles kept there stay out.
fn owner_by_folder_name(parsed: &Parsed, owners: &[&Candidate], path: &str) -> Option<(i64, i32)> {
	let [owner] = owners else {
		return None;
	};
	let episode = parsed.episode?;
	if parsed.season.is_some_and(|season| season != 1) || episode < 1 || (owner.episodes > 0 && episode > owner.episodes) {
		return None;
	}
	let folder = normalize_fs_path(owner.folder.as_deref()?);
	let file = normalize_fs_path(path);
	let inside = file.strip_prefix(&folder)?.trim_start_matches('/');
	if let Some((parent, _)) = inside.rsplit_once('/') {
		if !matches!(parent, "season 1" | "season 01" | "s1" | "s01") {
			return None;
		}
	}
	let name = normalize_title(&parse_filename(folder.rsplit('/').next()?)?.title);
	let title = normalize_title(&parsed.raw_title);
	let rest = name.strip_prefix(&title)?;
	(!title.is_empty() && (rest.is_empty() || rest.starts_with(' '))).then_some((owner.id, episode))
}

pub(crate) fn match_in_store(parsed: &Parsed, store: &Store, path: Option<&str>) -> Option<(i64, i32)> {
	let candidates = &store.candidates;
	let all_refs: Vec<&Candidate> = candidates.iter().collect();
	let (folder_pool, folder_scoped) = if let Some(path) = path {
		pool_for_path(path, store)
	} else {
		(all_refs.clone(), false)
	};
	let mut pool = folder_pool.clone();
	if parsed.season.unwrap_or(0) > 1 {
		let family = relation_hop_candidates(parsed, &all_refs);
		if !family.is_empty() {
			let mut seen: HashSet<i64> = pool.iter().map(|candidate| candidate.id).collect();
			for candidate in family {
				if seen.insert(candidate.id) {
					pool.push(candidate);
				}
			}
		}
	}
	let mut hit = resolve_on_pool(parsed, &pool, store);
	let expanded = pool.len() != folder_pool.len();
	if parsed.season.unwrap_or(0) > 1 && folder_scoped && expanded {
		let season_ok = hit.is_some_and(|(id, _)| {
			store
				.by_id
				.get(&id)
				.is_some_and(|&i| season_compatible(parsed, &candidates[i]))
		});
		if !season_ok {
			hit = resolve_on_pool(parsed, &folder_pool, store);
			if hit.is_none() {
				if let (true, Some(episode), Some(only)) = (folder_pool.len() == 1, parsed.episode, folder_pool.first().copied()) {
					hit = Some(with_redirect(only, episode, store));
				}
			}
		}
	}
	if hit.is_some() {
		return hit;
	}
	if folder_scoped {
		return film_by_name(parsed, store).or_else(|| owner_by_folder_name(parsed, &folder_pool, path?));
	}
	if pool.len() == all_refs.len() {
		return hit;
	}
	resolve_on_pool(parsed, &all_refs, store)
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::parse::parse_file_path;
	use crate::types::Candidate;

	fn match_candidates(parsed: &Parsed, candidates: &[Candidate], path: Option<&str>, rules: &[RelationRule]) -> Option<(i64, i32)> {
		match_in_store(parsed, &Store::new(candidates.to_vec(), rules.to_vec()), path)
	}

	fn candidate(id: i64, name: &str, folder: &str) -> Candidate {
		Candidate {
			id,
			names: vec![name.to_string()],
			episodes: 12,
			folder: Some(folder.to_string()),
			series_season: None,
		}
	}

	#[test]
	fn normalize_title_splits_on_marks_like_ts() {
		assert_eq!(normalize_title("ดัน Foo"), "ด น foo");
		assert_eq!(normalize_title("Re:Zero (TV)"), "re zero");
	}

	#[test]
	fn folder_scope_prevents_cross_show_match() {
		let slime = candidate(10, "tensei shitara slime datta ken 4th season", r"D:\Anime\Tensei Shitara Slime Datta Ken 4th Season");
		let sao = candidate(20, "sword art online season 4", r"D:\Anime\Sword Art Online Season 4");
		let path = r"D:\Anime\Tensei Shitara Slime Datta Ken 4th Season\05.mkv";
		let parsed = parse_file_path(path).expect("parse");
		assert_eq!(match_candidates(&parsed, &[slime, sao], Some(path), &[]).map(|(id, _)| id), Some(10));
	}

	#[test]
	fn film_inside_a_series_folder_matches_its_own_title() {
		let folder = "/anime/Tamako Market";
		let series = candidate(1, "tamako market", folder);
		let mut film = candidate(2, "tamako love story", "");
		film.episodes = 1;
		let matched = |path: &str, list: &[Candidate]| match_candidates(&parse_file_path(path).expect("parse"), list, Some(path), &[]);
		let list = [series.clone(), film.clone()];
		assert_eq!(matched("/anime/Tamako Market/movie/Tamako Love Story.mkv", &list), Some((2, 1)));
		assert_eq!(matched("/anime/Tamako Market/Tamako Market - 03.mkv", &list), Some((1, 3)));
		// a close title is a guess, and the folder already says which anime this is
		assert_eq!(matched("/anime/Tamako Market/movie/Tamako Love Stories.mkv", &list), None);
		// numbered files are the series' own, even when the folder was matched by hand to another name
		assert_eq!(matched("/anime/Tamako Market/Tamako Love Story - 01.mkv", &list), None);
		// two titles with that name: which one is unknown
		let twin = Candidate { id: 3, ..film.clone() };
		assert_eq!(matched("/anime/Tamako Market/movie/Tamako Love Story.mkv", &[series, film, twin]), None);
	}

	#[test]
	fn assigned_folder_keeps_the_files_that_carry_its_name() {
		let folder = "/anime/[Group] Love Get Chu [DVD]";
		let mut show = candidate(1, "love get chu: miracle seiyuu hakusho", folder);
		show.episodes = 25;
		let matched = |file: &str, list: &[Candidate]| {
			let path = format!("{folder}/{file}");
			match_candidates(&parse_file_path(&path).expect("parse"), list, Some(&path), &[])
		};
		let list = [show.clone()];
		assert_eq!(matched("Love Get Chu - 07.avi", &list), Some((1, 7)));
		assert_eq!(matched("Season 1/Love Get Chu - S01E07.avi", &list), Some((1, 7)));
		// another title, an extra, another season, a special, or an episode the anime does not have
		assert_eq!(matched("Love Get Chu Festa - 01.avi", &list), None);
		assert_eq!(matched("Extras/Love Get Chu - 01.avi", &list), None);
		assert_eq!(matched("Love Get Chu - S02E01.avi", &list), None);
		assert_eq!(matched("Love Get Chu - S00E01.avi", &list), None);
		assert_eq!(matched("Love Get Chu - 26.avi", &list), None);
		// two anime share the folder: which one is unknown
		let sequel = candidate(2, "something else", folder);
		assert_eq!(matched("Love Get Chu - 07.avi", &[show, sequel]), None);
	}

	#[test]
	fn lookup_folds_accents_roman_numerals_and_noise_words() {
		assert_eq!(normalize_for_lookup("Mahōka Kōkō no Rettōsei"), normalize_for_lookup("Mahouka Koukou no Rettousei"));
		assert_eq!(normalize_for_lookup("Pokémon Horizons"), normalize_for_lookup("Pokemon Horizons"));
		assert_eq!(normalize_for_lookup("Mob Psycho 100 Season 2"), normalize_for_lookup("Mob Psycho 100 II"));
		assert_eq!(normalize_for_lookup("Overlord Season 3"), normalize_for_lookup("overlord iii"));
		assert_eq!(normalize_for_lookup("Uma Musume Pretty Derby"), normalize_for_lookup("Uma Musume: Pretty Derby (TV)"));
		assert_eq!(normalize_for_lookup("Persona 4 the Animation"), normalize_for_lookup("Persona 4"));
		assert_eq!(normalize_for_lookup("Kono Oto Tomare! Third Season"), normalize_for_lookup("Kono Oto Tomare! 3rd Season"));
		assert_eq!(normalize_for_lookup("Tasogare Otome × Amnesia"), normalize_for_lookup("Tasogare Otome x Amnesia"));
		assert_eq!(normalize_for_lookup("Ore & Tsuki"), normalize_for_lookup("Ore and Tsuki"));
		// whole words only: letters inside words stay put
		assert_eq!(normalize_for_lookup("Vivy: Fluorite Eye's Song"), "vivyfluoriteeyessong");
		assert_eq!(normalize_for_lookup("Re:Zero kara Hajimeru Isekai Seikatsu"), "rezerokarahajimeruisekaiseikatsu");
		assert_eq!(normalize_for_lookup("Mix: Meisei Story"), "mixmeiseistory");
		assert_eq!(normalize_for_lookup("Theatre of Darkness"), "theatreofdarkness");
		assert_ne!(normalize_for_lookup("Vivy"), normalize_for_lookup("6 6"));
	}

	#[test]
	fn roman_numeral_does_not_cross_match_other_titles() {
		let list = [listed(1, &["re:zero kara hajimeru isekai seikatsu"], 25), listed(2, &["vivy: fluorite eye's song"], 13)];
		assert_eq!(match_candidates(&parts("Vivy - Fluorite Eye's Song", 0, 0, 5), &list, None, &[]), Some((2, 5)));
		assert_eq!(match_candidates(&parts("Re:Zero kara Hajimeru Isekai Seikatsu", 0, 0, 5), &list, None, &[]), Some((1, 5)));
	}

	#[test]
	fn season_file_matches_roman_sequel_not_first_season() {
		let first = listed(1, &["overlord"], 13);
		let third = listed(3, &["overlord iii"], 13);
		let file = parts("Overlord", 3, 0, 5);
		assert_eq!(match_candidates(&file, &[first.clone(), third.clone()], None, &[]), Some((3, 5)));
		assert_eq!(match_candidates(&file, &[third], None, &[]), Some((3, 5)));
		assert_eq!(match_candidates(&file, &[first], None, &[]), None);
	}

	#[test]
	fn lookup_keeps_season_seven() {
		assert_eq!(normalize_for_lookup("Foo 7th Season"), normalize_for_lookup("Foo Season 7"));
		assert_eq!(normalize_for_lookup("Foo S07"), normalize_for_lookup("Foo 7th season"));
	}

	#[test]
	fn lookup_keys_cjk_does_not_panic() {
		assert_eq!(lookup_keys("占領区域特別行政区"), vec![normalize_for_lookup("占領区域特別行政区")]);
	}

	#[test]
	fn lookup_keys_strips_trailing_year() {
		assert_eq!(
			lookup_keys("Foo 2016"),
			vec![normalize_for_lookup("Foo 2016"), normalize_for_lookup("Foo")]
		);
	}

	#[test]
	fn folder_scope_matches_windows_extended_prefix() {
		let slime = candidate(10, "tensei shitara slime datta ken 4th season", r"D:\Anime\Tensei Shitara Slime Datta Ken 4th Season");
		let sao = candidate(20, "sword art online season 4", r"D:\Anime\Sword Art Online Season 4");
		let parsed = parse_file_path(r"D:\Anime\Tensei Shitara Slime Datta Ken 4th Season\05.mkv").expect("parse");
		let path = r"\\?\D:\Anime\Tensei Shitara Slime Datta Ken 4th Season\05.mkv";
		assert_eq!(match_candidates(&parsed, &[slime, sao], Some(path), &[]).map(|(id, _)| id), Some(10));
	}

	fn rezero(id: i64, name: &str, episodes: i32, folder: &str) -> Candidate {
		Candidate {
			id,
			names: vec![name.to_string()],
			episodes,
			folder: Some(folder.to_string()),
			series_season: None,
		}
	}

	#[test]
	fn shared_folder_s04e15_matches_season_four() {
		let folder = r"Z:\anime\Re - ZERO, Starting Life in Another World (2016) [tvdbid-305089]";
		let s3 = rezero(3, "re:zero kara hajimeru isekai seikatsu 3rd season", 16, folder);
		let s4 = rezero(4, "re:zero kara hajimeru isekai seikatsu 4th season", 16, folder);
		let path = format!(
			r"{folder}\Re - ZERO, Starting Life in Another World (2016) - S04E15 - 081 - TBA [WEBDL-1080p].mkv"
		);
		let parsed = parse_file_path(&path).expect("parse");
		assert_eq!(parsed.season, Some(4));
		assert_eq!(parsed.episode, Some(15));
		assert_eq!(match_candidates(&parsed, &[s3, s4], Some(&path), &[]).map(|(id, _)| id), Some(4));
	}

	#[test]
	fn shared_folder_s03e16_does_not_match_season_four() {
		let folder = r"Z:\anime\Re - ZERO, Starting Life in Another World (2016) [tvdbid-305089]";
		let s3 = rezero(3, "re:zero kara hajimeru isekai seikatsu 3rd season", 16, folder);
		let s4 = rezero(4, "re:zero kara hajimeru isekai seikatsu 4th season", 16, folder);
		let path = format!(
			r"{folder}\Re - ZERO, Starting Life in Another World (2016) - S03E16 - 065 - TBA [WEBDL-1080p].mkv"
		);
		let parsed = parse_file_path(&path).expect("parse");
		assert_eq!(match_candidates(&parsed, &[s3, s4], Some(&path), &[]).map(|(id, _)| id), Some(3));
	}

	#[test]
	fn shared_folder_s04_matches_arc_title_via_series_season() {
		let folder = r"Z:\anime\Tokyo Revengers (2021) [tvdbid-393478]";
		let s1 = Candidate {
			id: 1,
			names: vec!["tokyo revengers".into()],
			episodes: 24,
			folder: Some(folder.to_string()),
			series_season: Some(1),
		};
		let s4 = Candidate {
			id: 4,
			names: vec!["tokyo revengers: santen sensou-hen".into()],
			episodes: 13,
			folder: None,
			series_season: Some(4),
		};
		let path = format!(
			r"{folder}\Tokyo Revengers (2021) - S04E04 - 054 - Give Me a Hand [WEBDL-1080p].mkv"
		);
		let parsed = parse_file_path(&path).expect("parse");
		assert_eq!(parsed.season, Some(4));
		assert_eq!(parsed.episode, Some(4));
		assert_eq!(match_candidates(&parsed, &[s1, s4], Some(&path), &[]), Some((4, 4)));
	}

	#[test]
	fn standalone_cour_folder_keeps_arc_title_when_siblings_are_ambiguous() {
		let s1 = Candidate {
			id: 1,
			names: vec!["tokyo revengers".into()],
			episodes: 24,
			folder: Some(r"D:\Anime\Tokyo Revengers".into()),
			series_season: Some(1),
		};
		let s4_folder = r"D:\Anime\Tokyo Revengers Santen Sensou-hen";
		let s4 = Candidate {
			id: 4,
			names: vec!["tokyo revengers: santen sensou-hen".into()],
			episodes: 13,
			folder: Some(s4_folder.into()),
			series_season: Some(1),
		};
		let path = format!(r"{s4_folder}\Tokyo Revengers (2021) - S04E04 - 054.mkv");
		let parsed = parse_file_path(&path).expect("parse");
		assert_eq!(match_candidates(&parsed, &[s1, s4], Some(&path), &[]).map(|(id, _)| id), Some(4));
	}

	fn listed(id: i64, names: &[&str], episodes: i32) -> Candidate {
		Candidate {
			id,
			names: names.iter().map(|name| name.to_string()).collect(),
			episodes,
			folder: None,
			series_season: None,
		}
	}

	fn parts(title: &str, season: i32, year: i32, episode: i32) -> Parsed {
		Parsed {
			title: title.into(),
			raw_title: title.into(),
			season: Some(season),
			year: Some(year),
			episode: Some(episode),
			episode_low: Some(episode),
			episode_high: Some(episode),
			group: None,
			video_resolution: String::new(),
			video_term: String::new(),
			release_version: 1,
			file_extension: String::new(),
			extra: false,
		}
	}

	#[test]
	fn keeps_episode_number_when_redirect_target_is_not_a_candidate() {
		let rules = [RelationRule {
			from_id: 10,
			from_start: 13,
			from_end: None,
			to_id: 11,
			to_start: 1,
		}];
		let show = candidate(10, "magic knight rayearth", r"D:\Anime\Magic Knight Rayearth");
		let path = r"D:\Anime\Magic Knight Rayearth\Magic Knight Rayearth - 15.mkv";
		let parsed = parse_file_path(path).expect("parse");
		assert_eq!(match_candidates(&parsed, &[show.clone()], Some(path), &rules), Some((10, 15)));
		let sequel = candidate(11, "magic knight rayearth part 2", r"D:\Other");
		assert_eq!(match_candidates(&parsed, &[show, sequel], Some(path), &rules), Some((11, 3)));
	}

	#[test]
	fn hops_bleach_s17e47_to_calamity() {
		let rules = [
			RelationRule {
				from_id: 116674,
				from_start: 41,
				from_end: Some(50),
				to_id: 185874,
				to_start: 1,
			},
			RelationRule {
				from_id: 185874,
				from_start: 41,
				from_end: Some(50),
				to_id: 185874,
				to_start: 1,
			},
		];
		let list = [
			listed(269, &["bleach"], 366),
			listed(185874, &["bleach thousand year blood war the calamity"], 10),
		];
		assert_eq!(
			match_candidates(&parts("Bleach", 17, 2004, 47), &list, None, &rules),
			Some((185874, 7))
		);
	}

	#[test]
	fn keeps_rezero_s04e16_on_fourth_season() {
		let rules = [
			RelationRule {
				from_id: 2,
				from_start: 14,
				from_end: Some(25),
				to_id: 3,
				to_start: 1,
			},
			RelationRule {
				from_id: 3,
				from_start: 14,
				from_end: Some(25),
				to_id: 3,
				to_start: 1,
			},
		];
		let list = [
			listed(
				2,
				&["re:zero kara hajimeru isekai seikatsu 2nd season", "re - zero, starting life in another world 2nd season"],
				13,
			),
			listed(
				3,
				&[
					"re:zero kara hajimeru isekai seikatsu 2nd season part 2",
					"re - zero, starting life in another world 2nd season part 2",
				],
				12,
			),
			listed(
				4,
				&["re:zero kara hajimeru isekai seikatsu 4th season", "re - zero, starting life in another world 4th season"],
				12,
			),
		];
		assert_eq!(
			match_candidates(&parts("Re - ZERO, Starting Life in Another World", 4, 2016, 16), &list, None, &rules),
			Some((4, 16))
		);
	}
	#[test]
	fn resolution_is_not_read_as_an_episode_of_a_short_show() {
		let show = candidate(10, "title", r"D:\Anime\Title");
		let parsed = crate::parse::parse_filename("[Group] Title - 1080 [1080p].mkv").unwrap();
		assert_eq!(match_candidates(&parsed, &[show.clone()], None, &[]), None);
		let parsed = crate::parse::parse_filename("[Group] Title - 05 [1080p].mkv").unwrap();
		assert_eq!(match_candidates(&parsed, &[show], None, &[]), Some((10, 5)));
		// a long runner with no fixed count keeps episode 1080
		let mut long = candidate(30, "long show", r"D:\Anime\Long Show");
		long.episodes = 0;
		let parsed = crate::parse::parse_filename("[Group] Long Show - 1080 [1080p].mkv").unwrap();
		assert_eq!(match_candidates(&parsed, &[long], None, &[]), Some((30, 1080)));
	}
}
