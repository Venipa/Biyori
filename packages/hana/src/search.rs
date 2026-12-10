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

// tiers: exact > prefix > word prefix > any-order words > substring > typo; bonus favours shorter titles
fn name_score(name: &str, query: &str, query_compact: &str, tokens: &[&str]) -> f64 {
	let folded = fold_text(name);
	let compact = folded.replace(' ', "");
	let bonus = 0.04 * query_compact.chars().count() as f64 / compact.chars().count().max(1) as f64;
	if folded == query || compact == query_compact {
		return 1.0;
	}
	if folded.starts_with(query) || compact.starts_with(query_compact) {
		return 0.9 + bonus;
	}
	if folded.contains(&format!(" {query}")) {
		return 0.8 + bonus;
	}
	let words: Vec<&str> = folded.split(' ').collect();
	if tokens.iter().all(|token| words.iter().any(|word| word.starts_with(token))) {
		return 0.7 + bonus;
	}
	if compact.contains(query_compact) {
		return 0.6 + bonus;
	}
	let fuzzy = tokens.iter().map(|token| words.iter().map(|word| dice(token, word)).fold(0.0, f64::max)).sum::<f64>() / tokens.len() as f64;
	if fuzzy >= FUZZY_FLOOR { fuzzy * FUZZY_CAP } else { 0.0 }
}

/// For typed queries.
pub fn search(store: &Store, raw_query: &str, limit: usize, ids: &Option<Vec<i64>>) -> Vec<ScoredHit> {
	let query = fold_text(raw_query);
	if query.is_empty() {
		return Vec::new();
	}
	let query_compact = query.replace(' ', "");
	let tokens: Vec<&str> = query.split(' ').collect();
	let mut ranked: Vec<ScoredHit> = restrict(store, ids)
		.into_iter()
		.map(|c| ScoredHit { id: c.id, score: c.names.iter().map(|name| name_score(name, &query, &query_compact, &tokens)).fold(0.0, f64::max) })
		.filter(|hit| hit.score > 0.0)
		.collect();
	ranked.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
	// typo matches top out at 0.5: only show them when nothing matched the text itself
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
	}
}
