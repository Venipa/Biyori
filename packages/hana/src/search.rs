use crate::identify::rank_scored;
use crate::store::Store;
use crate::types::{Parsed, ScoredHit};
use std::collections::HashSet;
use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

const FUZZY_FLOOR: f64 = 0.5;
const FUZZY_CAP: f64 = 0.5;

fn restrict<'a>(store: &'a Store, ids: &Option<Vec<i64>>) -> Vec<&'a crate::types::Candidate> {
	let keep: Option<HashSet<i64>> = ids.as_ref().map(|ids| ids.iter().copied().collect());
	store.candidates.iter().filter(|c| keep.as_ref().is_none_or(|keep| keep.contains(&c.id))).collect()
}

/// Similar-titles list for a parsed file title, scored like the matcher but over the whole pool.
pub fn rank(store: &Store, parsed: &Parsed, ids: &Option<Vec<i64>>) -> Vec<ScoredHit> {
	let mut parsed = parsed.clone();
	parsed.title = parsed.title.trim().to_string();
	if parsed.title.is_empty() {
		return Vec::new();
	}
	rank_scored(&parsed, &restrict(store, ids)).into_iter().map(|(c, score)| ScoredHit { id: c.id, score: score as f64 }).collect()
}

/// Like the TS foldText: NFKD, marks dropped, lowercase, punctuation to single spaces.
pub fn fold_text(value: &str) -> String {
	let mut out = String::new();
	for ch in value.nfkd().filter(|ch| !is_combining_mark(*ch)).flat_map(char::to_lowercase) {
		if ch.is_alphanumeric() {
			out.push(ch);
		} else if !out.is_empty() && !out.ends_with(' ') {
			out.push(' ');
		}
	}
	out.trim().to_string()
}

fn dice(left: &str, right: &str) -> f64 {
	if left == right {
		return 1.0;
	}
	let (l, r): (Vec<char>, Vec<char>) = (left.chars().collect(), right.chars().collect());
	if l.len() < 2 || r.len() < 2 {
		return 0.0;
	}
	let grams: HashSet<(char, char)> = r.windows(2).map(|p| (p[0], p[1])).collect();
	let hits = l.windows(2).filter(|p| grams.contains(&(p[0], p[1]))).count();
	(2 * hits) as f64 / ((l.len() - 1) as f64 + grams.len() as f64)
}

/// A stored name folded once (in Store::new) instead of on every keystroke.
pub struct SearchName {
	folded: String,
	compact: String,
	compact_len: usize,
	words: Vec<String>,
}

impl SearchName {
	pub fn new(name: &str) -> Self {
		let folded = fold_text(name);
		let compact = folded.replace(' ', "");
		let compact_len = compact.chars().count().max(1);
		let words = folded.split(' ').map(str::to_owned).collect();
		Self { folded, compact, compact_len, words }
	}
}

struct Query<'a> {
	text: &'a str,
	compact: &'a str,
	compact_len: usize,
	tokens: Vec<&'a str>,
}

// tiers: exact > prefix > word prefix > any-order words > substring; bonus favours shorter titles; 0 when none
fn solid_score(name: &SearchName, query: &Query) -> f64 {
	let bonus = 0.04 * query.compact_len as f64 / name.compact_len as f64;
	if name.folded == query.text || name.compact == query.compact {
		return 1.0;
	}
	if name.folded.starts_with(query.text) || name.compact.starts_with(query.compact) {
		return 0.9 + bonus;
	}
	if name.folded.contains(&format!(" {}", query.text)) {
		return 0.8 + bonus;
	}
	if query.tokens.iter().all(|token| name.words.iter().any(|word| word.starts_with(token))) {
		return 0.7 + bonus;
	}
	if name.compact.contains(query.compact) {
		return 0.6 + bonus;
	}
	0.0
}

// typo tier; dice passes 1 on a token with a repeated letter pair ("hunterxhunter"), lifting it over FUZZY_CAP
fn fuzzy_score(name: &SearchName, query: &Query) -> f64 {
	let fuzzy = query.tokens.iter().map(|token| name.words.iter().map(|word| dice(token, word)).fold(0.0, f64::max)).sum::<f64>() / query.tokens.len() as f64;
	if fuzzy >= FUZZY_FLOOR { fuzzy * FUZZY_CAP } else { 0.0 }
}

fn any_score(name: &SearchName, query: &Query) -> f64 {
	match solid_score(name, query) {
		0.0 => fuzzy_score(name, query),
		solid => solid,
	}
}

fn has_repeated_pair(token: &str) -> bool {
	let chars: Vec<char> = token.chars().collect();
	let mut seen = HashSet::new();
	chars.windows(2).any(|pair| !seen.insert((pair[0], pair[1])))
}

/// For typed queries.
pub fn search(store: &Store, raw_query: &str, limit: usize, ids: &Option<Vec<i64>>) -> Vec<ScoredHit> {
	let query = fold_text(raw_query);
	if query.is_empty() {
		return Vec::new();
	}
	let compact = query.replace(' ', "");
	let query = Query { text: &query, compact: &compact, compact_len: compact.chars().count(), tokens: query.split(' ').collect() };
	let keep: Option<HashSet<i64>> = ids.as_ref().map(|ids| ids.iter().copied().collect());
	let pool: Vec<(i64, &[SearchName])> = store
		.candidates
		.iter()
		.zip(&store.search_names)
		.filter(|(c, _)| keep.as_ref().is_none_or(|keep| keep.contains(&c.id)))
		.map(|(c, names)| (c.id, names.as_slice()))
		.collect();
	let score_all = |score: fn(&SearchName, &Query) -> f64| -> Vec<ScoredHit> {
		pool.iter()
			.map(|(id, names)| ScoredHit { id: *id, score: names.iter().map(|name| score(name, &query)).fold(0.0, f64::max) })
			.filter(|hit| hit.score > 0.0)
			.collect()
	};
	// typo matches show only when nothing scored above FUZZY_CAP; they can pass it only on a repeated letter pair,
	// so otherwise the typo pass (most of the cost) runs only when the solid pass found nothing
	let mut ranked = if query.tokens.iter().any(|token| has_repeated_pair(token)) { score_all(any_score) } else { score_all(solid_score) };
	if ranked.is_empty() {
		ranked = score_all(fuzzy_score);
	}
	ranked.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
	let solid = ranked.iter().filter(|hit| hit.score > FUZZY_CAP).count();
	ranked.truncate(if solid > 0 { solid.min(limit) } else { limit });
	ranked
}

#[cfg(test)]
mod tests {
	use super::*;
	use crate::types::Candidate;

	fn store() -> Store {
		let names = ["One Piece Film Red", "One Punch Man", "Jujutsu Kaisen", "Pokémon Horizons", "Re:Zero kara Hajimeru Isekai Seikatsu", "Kaguya-sama wa Kokurasetai"];
		Store::new(names.iter().enumerate().map(|(i, n)| Candidate { id: i as i64, names: vec![n.to_string()], episodes: 12, folder: None, series_season: None }).collect(), vec![])
	}

	#[test]
	fn search_tiers_and_ids() {
		let s = store();
		let top = |q: &str| search(&s, q, 10, &None).first().map(|h| h.id);
		assert_eq!(top("rezero"), Some(4));
		assert_eq!(top("pokemon"), Some(3));
		assert_eq!(top("kaguya sama"), Some(5));
		assert_eq!(top("jujustu"), Some(2));
		assert!(search(&s, "one", 10, &None).iter().map(|h| h.id).collect::<Vec<_>>().starts_with(&[1, 0]));
		assert!(search(&s, "one", 10, &Some(vec![0])).iter().all(|h| h.id == 0));
		assert!(search(&s, "  ", 10, &None).is_empty());
		// typo pass only when nothing else matched, unless a repeated letter pair can lift a typo past the cap
		assert_eq!(top("jujustu"), Some(2));
		assert!(has_repeated_pair("hunterxhunter") && !has_repeated_pair("frieren"));
	}
}
