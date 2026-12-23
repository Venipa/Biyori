use crate::types::{NowPlaying, NowPlayingInput, VIDEO_EXT};
use std::io::{BufRead, BufReader, Read, Write};
use std::sync::mpsc;
use std::thread;
use std::time::Duration;

pub fn process_key(name: &str) -> String {
	let key = name.to_ascii_lowercase().trim_end_matches(".exe").to_string();
	// macOS app process names -> the keys Windows and Linux use
	match key.as_str() {
		"google chrome" => "chrome".into(),
		"brave browser" => "brave".into(),
		"microsoft edge" => "msedge".into(),
		_ => key,
	}
}

fn is_ignored_host(key: &str) -> bool {
	key == "teams" || key.starts_with("ms-teams") || key == "applicationframehost"
}

fn process_matches(key: &str, want: &str) -> bool {
	if want.is_empty() {
		return false;
	}
	if key == want {
		return true;
	}
	let Some(rest) = key.strip_prefix(want) else {
		return false;
	};
	!rest.is_empty() && rest.chars().all(|ch| ch.is_ascii_digit() || ch == '-' || ch == '_')
}

pub fn name_allowed(process: &str, allowed: &[String]) -> bool {
	let key = process_key(process);
	if is_ignored_host(&key) {
		return false;
	}
	allowed.iter().any(|item| process_matches(&key, &process_key(item)))
}

pub fn classify_player(name: &str, input: &NowPlayingInput) -> Option<(String, bool)> {
	let key = process_key(name);
	if is_ignored_host(&key) {
		return None;
	}
	let browsers = input.browser_names.as_deref().unwrap_or(&[]);
	if key.contains("webview") {
		if browsers.is_empty() {
			return None;
		}
		return Some(("msedge".into(), true));
	}
	if !name_allowed(name, &input.process_names) {
		return None;
	}
	let is_browser = browsers.iter().any(|item| key == process_key(item));
	Some((key, is_browser))
}

pub fn haystack_matches(haystack: &str, needles: &[String]) -> bool {
	let lower = haystack.to_ascii_lowercase();
	needles
		.iter()
		.any(|needle| !needle.is_empty() && contains_word(&lower, &needle.to_ascii_lowercase()))
}

/// Whole-word only, so "Plex" doesn't match "Perplexity" and "ADN" not "Sadness".
fn contains_word(hay: &str, needle: &str) -> bool {
	let edge = |c: Option<char>| c.map_or(true, |c| !c.is_alphanumeric());
	let mut from = 0;
	while let Some(pos) = hay[from..].find(needle) {
		let start = from + pos;
		let end = start + needle.len();
		if edge(hay[..start].chars().next_back()) && edge(hay[end..].chars().next()) {
			return true;
		}
		from = start + hay[start..].chars().next().map_or(1, char::len_utf8);
	}
	false
}

/** A player window with no media open: its caption is only the player's name ("mpv.net", "VLC media player", "SMPlayer" for smplayer.exe) or "No file - mpv". */
pub fn is_idle_player_title(title: &str, process: &str) -> bool {
	let rest = crate::parse::strip_player_suffix(title).to_ascii_lowercase();
	let squashed: String = rest.chars().filter(char::is_ascii_alphanumeric).collect();
	rest.is_empty()
		|| rest == "no file"
		|| crate::parse::player_markers().any(|marker| rest == marker)
		// prefix so "PotPlayer" covers potplayermini64; 4+ chars so a short show title ("K") is never taken for kmplayer
		|| (squashed.len() >= 4 && process_key(process).replace(|ch: char| !ch.is_ascii_alphanumeric(), "").starts_with(&squashed))
}

/** Local path of an MPRIS `xesam:url` ("file:///home/a/%5BSub%5D%20Show%20-%2001.mkv"); None for streams (http, dvd...). */
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn file_url_to_path(url: &str) -> Option<String> {
	let rest = url.strip_prefix("file://")?;
	let rest = rest.strip_prefix("localhost").unwrap_or(rest);
	let bytes = rest.as_bytes();
	let mut out = Vec::with_capacity(bytes.len());
	let mut i = 0;
	while i < bytes.len() {
		let hex = (bytes[i] == b'%' && i + 2 < bytes.len())
			.then(|| std::str::from_utf8(&bytes[i + 1..i + 3]).ok().and_then(|h| u8::from_str_radix(h, 16).ok()))
			.flatten();
		if let Some(byte) = hex {
			out.push(byte);
			i += 3;
		} else {
			out.push(bytes[i]);
			i += 1;
		}
	}
	let path = String::from_utf8_lossy(&out).into_owned();
	path.starts_with('/').then_some(path)
}

/** Player name of an MPRIS bus name: "org.mpris.MediaPlayer2.vlc" -> "vlc", "...firefox.instance_1_42" -> "firefox". */
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn mpris_player_name(bus: &str) -> Option<&str> {
	let rest = bus.strip_prefix("org.mpris.MediaPlayer2.")?;
	rest.split('.').next().filter(|name| !name.is_empty())
}

pub fn looks_like_playback_title(title: &str) -> bool {
	let t = title.trim();
	if t.len() < 8 {
		return false;
	}
	static RE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
	let re = RE.get_or_init(|| {
		regex::RegexBuilder::new(r"S[0-9]+\s*:\s*E[0-9]+|S[0-9]+E[0-9]+|Episode\s+[0-9]+")
			.case_insensitive(true)
			.unicode(false)
			.build()
			.expect("playback title regex")
	});
	re.is_match(t)
}

fn url_matches_patterns(url: &str, patterns: &[String]) -> bool {
	patterns.iter().any(|pattern| {
		if pattern.is_empty() {
			return false;
		}
		regex::RegexBuilder::new(pattern)
			.case_insensitive(true)
			.unicode(false)
			.build()
			.ok()
			.is_some_and(|re| re.is_match(url))
	})
}

pub fn browser_title_ok(title: &str, input: &NowPlayingInput) -> bool {
	haystack_matches(title, input.title_needles.as_deref().unwrap_or(&[]))
}

pub fn browser_media_ok(title: &str, url: Option<&str>, tabs: &[String], input: &NowPlayingInput) -> bool {
	let needles = input.title_needles.as_deref().unwrap_or(&[]);
	let patterns = input.url_patterns.as_deref().unwrap_or(&[]);
	if needles.is_empty() && patterns.is_empty() {
		return false;
	}
	if !needles.is_empty() && browser_title_ok(title, input) {
		return true;
	}
	if let Some(url) = url {
		if !needles.is_empty() && haystack_matches(url, needles) {
			return true;
		}
		if url_matches_patterns(url, patterns) {
			return true;
		}
	}
	if !needles.is_empty() && tabs.iter().any(|tab| haystack_matches(tab, needles)) {
		return true;
	}
	// with site names set, only the season-episode form unbranded players use ("Show - S1:E8 - Episode 8", Jellyfin web);
	// a plain "Episode 12" is also every discussion thread and list page ("Frieren Episode 12 discussion - Reddit")
	let accepts = |text: &str| if needles.is_empty() { looks_like_playback_title(text) } else { has_season_episode(text) };
	accepts(title) || tabs.iter().any(|tab| accepts(tab))
}

fn has_season_episode(title: &str) -> bool {
	static RE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
	RE.get_or_init(|| regex::RegexBuilder::new(r"S[0-9]+\s*:\s*E[0-9]+|S[0-9]+E[0-9]+").case_insensitive(true).unicode(false).build().expect("season episode regex"))
		.is_match(title)
}

pub fn pick_hit(hits: Vec<NowPlaying>, preferred: Option<&str>) -> Option<NowPlaying> {
	if let Some(preferred) = preferred {
		if let Some(hit) = hits.iter().find(|item| item.window_id == preferred) {
			return Some(hit.clone());
		}
	}
	if let Some(hit) = hits.iter().find(|item| item.browser != Some(true) && item.file_path.is_some()) {
		return Some(hit.clone());
	}
	if let Some(hit) = hits.iter().find(|item| item.browser == Some(true) && item.foreground) {
		return Some(hit.clone());
	}
	if let Some(hit) = hits.iter().find(|item| item.browser == Some(true)) {
		return Some(hit.clone());
	}
	if let Some(hit) = hits.iter().find(|item| item.browser != Some(true)) {
		return Some(hit.clone());
	}
	hits.into_iter().next()
}

const BROWSER_TITLE_JUNK: &[&str] = &[
	"blank page",
	"inprivate",
	"new tab",
	"private browsing",
	"problem loading page",
	"speed dial",
	"untitled",
	"google chrome",
	"microsoft edge",
	"mozilla firefox",
];

const BROWSER_TITLE_SUFFIXES: &[&str] = &[
	" - audio muted",
	" - audio playing",
	" - google chrome",
	" - microsoft edge",
	" - mozilla firefox",
	" — mozilla firefox",
	" - mozilla firefox private browsing",
	" — mozilla firefox private browsing",
	" — firefox developer edition",
	" - firefox developer edition",
	" — zen",
	" (incognito)",
	" (private)",
	" - [inprivate]",
	" - zen",
	" - brave",
	" - opera",
	" - chromium",
	" - helium",
	" | netflix",
	" - netflix",
	" | youtube",
	" - youtube",
	" | crunchyroll",
	" - crunchyroll",
	" | plex",
	" - plex",
	" | jellyfin",
	" - jellyfin",
];

pub fn normalize_browser_title(title: &str) -> String {
	// Edge writes "Microsoft<U+200B> Edge"; drop invisible marks before matching suffixes.
	let mut out: String = title
		.chars()
		.filter(|c| !matches!(c, '\u{200B}' | '\u{200E}' | '\u{200F}' | '\u{FEFF}'))
		.collect::<String>()
		.trim()
		.to_string();
	let lower = out.to_ascii_lowercase();
	if lower.starts_with("http://") || lower.starts_with("https://") {
		return String::new();
	}
	// Unread counters: "(47) YouTube".
	if let Some(rest) = out.strip_prefix('(').and_then(|rest| rest.split_once(") ")) {
		let count = rest.0.strip_suffix('+').unwrap_or(rest.0);
		// 1-3 digits: a 4-digit "(2019)" is a year, not a counter.
		if (1..=3).contains(&count.len()) && count.bytes().all(|b| b.is_ascii_digit()) {
			out = rest.1.trim_start().to_string();
		}
	}
	loop {
		let current = out.to_ascii_lowercase();
		let mut cut = None;
		for suffix in BROWSER_TITLE_SUFFIXES {
			if current.ends_with(suffix) {
				cut = Some((out.len() - suffix.len(), *suffix == " - microsoft edge"));
				break;
			}
		}
		let Some((end, edge)) = cut else {
			break;
		};
		out.truncate(end);
		out = out.trim_end().to_string();
		if edge {
			strip_edge_profile(&mut out);
		}
		strip_more_pages(&mut out);
	}
	if BROWSER_TITLE_JUNK.contains(&out.to_ascii_lowercase().as_str()) {
		return String::new();
	}
	out
}

/// Edge: "Page - Personal - Microsoft Edge". Keeps segments with digits ("Episode 7") unless "Profile N".
fn strip_edge_profile(out: &mut String) {
	let Some(at) = out.rfind(" - ") else {
		return;
	};
	let seg = out[at + 3..].trim();
	let lower = seg.to_ascii_lowercase();
	let profile = !seg.is_empty()
		&& seg.split_whitespace().count() <= 3
		&& (!seg.chars().any(|c| c.is_ascii_digit()) || lower.starts_with("profile "));
	if profile {
		out.truncate(at);
	}
}

/// Edge collapsed window: "Page and 3 more pages".
fn strip_more_pages(out: &mut String) {
	static RE: std::sync::OnceLock<regex::Regex> = std::sync::OnceLock::new();
	let re = RE.get_or_init(|| regex::RegexBuilder::new(r" +and [0-9]+ more pages?$").case_insensitive(true).unicode(false).build().expect("more pages regex"));
	if let Some(m) = re.find(out) {
		let start = m.start();
		out.truncate(start);
	}
}

pub fn is_brand_only_title(title: &str, needles: &[String]) -> bool {
	let t = title.trim();
	if t.is_empty() {
		return true;
	}
	needles.iter().any(|needle| t.eq_ignore_ascii_case(needle))
}

pub fn is_noise_ui_label(title: &str) -> bool {
	const NOISE: &[&str] = &[
		"audio & subtitles",
		"back",
		"episodes",
		"exit full screen",
		"full screen",
		"games",
		"home",
		"kids",
		"more info",
		"movies",
		"my list",
		"next episode",
		"pause",
		"play",
		"play something",
		"search",
		"series",
		"skip intro",
		"skip recap",
		"trailers & more",
		"tv shows",
	];
	let t = title.trim().to_ascii_lowercase();
	if t.is_empty() || t.len() < 3 || t.len() > 120 {
		return true;
	}
	if t.split_whitespace().count() > 16 {
		return true;
	}
	NOISE.iter().any(|item| t == *item)
}

pub fn looks_like_spoken_line(title: &str) -> bool {
	let t = title.trim();
	t.ends_with('.')
		|| t.ends_with('!')
		|| t.ends_with('?')
		|| t.ends_with('。')
		|| t.ends_with('！')
		|| t.ends_with('？')
}

pub fn choose_browser_title(caption: &str, tabs: &[String], input: &NowPlayingInput) -> Option<String> {
	let needles = input.title_needles.as_deref().unwrap_or(&[]);
	let mut candidates: Vec<String> = Vec::new();
	for raw in std::iter::once(caption).chain(tabs.iter().map(String::as_str)) {
		let n = normalize_browser_title(raw);
		// the length cap is for stray UI labels; a long light-novel title with "S1:E1" is still the episode
		let noise = is_noise_ui_label(&n) && !looks_like_playback_title(&n);
		if n.is_empty() || is_brand_only_title(&n, needles) || noise || looks_like_spoken_line(&n) {
			continue;
		}
		if !candidates.iter().any(|item| item.eq_ignore_ascii_case(&n)) {
			candidates.push(n);
		}
	}
	if let Some(hit) = candidates.iter().find(|item| looks_like_playback_title(item)) {
		return Some(hit.clone());
	}
	candidates
		.iter()
		.filter(|item| item.split_whitespace().count() <= 8)
		.max_by_key(|item| item.len())
		.cloned()
		.or_else(|| candidates.into_iter().max_by_key(|item| item.len()))
}

pub fn normalize_media_path(value: &str) -> String {
	let trimmed = value.trim();
	if let Some(rest) = trimmed.strip_prefix("file:///") {
		#[cfg(windows)]
		{
			return rest.replace('/', "\\");
		}
		#[cfg(not(windows))]
		{
			return format!("/{rest}");
		}
	}
	if let Some(rest) = trimmed.strip_prefix("file://") {
		return rest.to_string();
	}
	trimmed.to_string()
}

pub fn query_mpv_json<S>(stream: S) -> Option<String>
where
	S: Read + Write + Send + 'static,
{
	let mut stream = stream;
	// mpv sends events ({"event":"pause"}) to every client: read until the reply that carries our request_id
	stream.write_all(b"{\"command\":[\"get_property\",\"path\"],\"request_id\":7}\n").ok()?;
	let (tx, rx) = mpsc::channel();
	thread::spawn(move || {
		let mut reader = BufReader::new(stream);
		for _ in 0..32 {
			let mut line = String::new();
			if reader.read_line(&mut line).unwrap_or(0) == 0 {
				return;
			}
			let Ok(value) = serde_json::from_str::<serde_json::Value>(&line) else {
				continue;
			};
			if value.get("request_id").and_then(|id| id.as_i64()) == Some(7) || value.get("event").is_none() {
				let _ = tx.send(value);
				return;
			}
		}
	});
	let value = rx.recv_timeout(Duration::from_millis(250)).ok()?;
	if value.get("error").and_then(|item| item.as_str()) != Some("success") {
		return None;
	}
	value
		.get("data")
		.and_then(|item| item.as_str())
		.filter(|item| !item.is_empty())
		.map(normalize_media_path)
}

fn is_video_path(path: &str) -> bool {
	let lower = path.to_ascii_lowercase();
	VIDEO_EXT.iter().any(|ext| lower.ends_with(&format!(".{ext}")))
}

#[cfg_attr(not(unix), allow(dead_code))]
pub fn file_path_from_cmd(cmd: &[impl AsRef<std::ffi::OsStr>]) -> Option<String> {
	for arg in cmd.iter().skip(1) {
		let s = arg.as_ref().to_string_lossy();
		if s.starts_with('-') {
			continue;
		}
		if is_video_path(&s) {
			return Some(normalize_media_path(&s));
		}
	}
	None
}

fn is_path_char(ch: char) -> bool {
	ch != ':' && ch != '*' && ch != '?' && ch != '"' && ch != '<' && ch != '>' && ch != '|' && ch != '\n'
}

pub fn extract_file_path(title: &str) -> Option<String> {
	let lower = title.to_ascii_lowercase();
	let mut end: Option<usize> = None;
	for ext in VIDEO_EXT {
		let needle = format!(".{ext}");
		if let Some(idx) = lower.rfind(&needle) {
			let stop = idx + needle.len();
			if end.map(|cur| stop > cur).unwrap_or(true) {
				end = Some(stop);
			}
		}
	}
	let end = end?;
	let prefix = &title[..end];
	if let Some(idx) = prefix.rfind(":\\") {
		if idx > 0 {
			let start = idx - 1;
			if prefix.as_bytes().get(start).is_some_and(|b| b.is_ascii_alphabetic()) {
				return Some(prefix[start..].to_string());
			}
		}
	}
	if let Some(idx) = prefix.rfind("\\\\") {
		return Some(prefix[idx..].to_string());
	}
	// "D:/Anime/x.mkv": a drive with forward slashes, before the unix branch strips the "D:"
	if let Some(idx) = prefix.rfind(":/") {
		if idx > 0 {
			let start = idx - 1;
			let before_ok = start == 0 || !prefix[..start].ends_with(|ch: char| ch.is_ascii_alphanumeric());
			if before_ok && prefix.as_bytes().get(start).is_some_and(|b| b.is_ascii_alphabetic()) {
				return Some(prefix[start..].to_string());
			}
		}
	}
	if let Some(idx) = prefix.rfind('/') {
		let start = prefix[..idx].rfind(|ch: char| !is_path_char(ch)).map(|i| i + 1).unwrap_or(0);
		let path = &prefix[start..];
		if path.starts_with('/') {
			return Some(path.to_string());
		}
	}
	None
}

#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn media_from_lsof(output: &str) -> Option<String> {
	output
		.lines()
		.filter_map(|line| line.strip_prefix('n'))
		.find(|path| is_video_path(path))
		.map(normalize_media_path)
}

// Finder-launched mpv has no file in argv, no IPC socket, and window titles need Screen Recording.
#[cfg(target_os = "macos")]
pub fn open_media_file(pid: u32) -> Option<String> {
	let out = std::process::Command::new("lsof")
		.args(["-p", &pid.to_string(), "-Fn"])
		.output()
		.ok()?;
	media_from_lsof(&String::from_utf8_lossy(&out.stdout))
}

#[cfg(unix)]
pub fn unix_mpv_paths(pid: u32) -> Vec<std::path::PathBuf> {
	use std::path::PathBuf;
	let mut paths = vec![
		PathBuf::from(format!("/tmp/mpv-{pid}")),
		PathBuf::from("/tmp/mpv-socket"),
	];
	if let Some(home) = std::env::var_os("HOME") {
		paths.push(PathBuf::from(home).join("Library/Application Support/mpv/socket"));
	}
	if let Ok(xdg) = std::env::var("XDG_RUNTIME_DIR") {
		let dir = PathBuf::from(xdg);
		paths.push(dir.join("mpv"));
		paths.push(dir.join(format!("mpv-{pid}")));
	}
	paths
}

/// Sockets any mpv may own: the setup line Biyori shows, and Syncplay's, whose folder is random per run.
#[cfg(unix)]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn shared_mpv_paths(runtime_dir: &std::path::Path) -> Vec<std::path::PathBuf> {
	let mut paths = vec![std::path::PathBuf::from("/tmp/mpvsocket")];
	if let Ok(entries) = std::fs::read_dir(runtime_dir) {
		paths.extend(
			entries
				.flatten()
				.filter(|entry| entry.file_name().to_string_lossy().starts_with("syncplay-"))
				.map(|entry| entry.path().join("mpv-socket")),
		);
	}
	paths
}

/// Last resort for an mpv without a file in argv (Syncplay loads it over IPC): the socket is not tied to a pid.
#[cfg(unix)]
#[cfg_attr(not(target_os = "linux"), allow(dead_code))]
pub fn query_shared_mpv() -> Option<String> {
	let runtime_dir = std::env::var_os("XDG_RUNTIME_DIR")
		.filter(|dir| !dir.is_empty())
		.map(std::path::PathBuf::from)
		.unwrap_or_else(std::env::temp_dir);
	query_mpv_sockets(shared_mpv_paths(&runtime_dir))
}

#[cfg(unix)]
pub fn query_unix_mpv(pid: u32) -> Option<String> {
	query_mpv_sockets(unix_mpv_paths(pid))
}

#[cfg(unix)]
fn query_mpv_sockets(paths: Vec<std::path::PathBuf>) -> Option<String> {
	use std::os::unix::net::UnixStream;
	for path in paths {
		let Ok(stream) = UnixStream::connect(&path) else {
			continue;
		};
		let _ = stream.set_read_timeout(Some(Duration::from_millis(250)));
		let _ = stream.set_write_timeout(Some(Duration::from_millis(250)));
		if let Some(media) = query_mpv_json(stream) {
			return Some(media);
		}
	}
	None
}

#[cfg(test)]
mod tests {
	#[test]
	fn mpris_file_urls_decode_to_paths() {
		assert_eq!(
			super::file_url_to_path("file:///home/a/Anime/%5BKuramanime%5D%20Mushoku%20no%20Eiyuu%3A%20Betsu%20-%2001.mkv").as_deref(),
			Some("/home/a/Anime/[Kuramanime] Mushoku no Eiyuu: Betsu - 01.mkv")
		);
		assert_eq!(super::file_url_to_path("file://localhost/tmp/a%20b.mkv").as_deref(), Some("/tmp/a b.mkv"));
		assert_eq!(super::file_url_to_path("file:///tmp/100%.mkv").as_deref(), Some("/tmp/100%.mkv"));
		assert_eq!(super::file_url_to_path("file:///tmp/%E3%83%95.mkv").as_deref(), Some("/tmp/フ.mkv"));
		assert_eq!(super::file_url_to_path("https://example.com/a.mkv"), None);
	}

	#[test]
	fn mpris_bus_names_map_to_players() {
		assert_eq!(super::mpris_player_name("org.mpris.MediaPlayer2.vlc"), Some("vlc"));
		assert_eq!(super::mpris_player_name("org.mpris.MediaPlayer2.firefox.instance_1_42"), Some("firefox"));
		assert_eq!(super::mpris_player_name("org.freedesktop.DBus"), None);
	}

	#[test]
	fn idle_player_captions_have_no_title() {
		for (idle, process) in [
			("mpv.net", "mpvnet.exe"),
			("mpv", "mpv"),
			("No file - mpv", "mpv"),
			("VLC media player", "vlc.exe"),
			("  ", "vlc"),
			("MPC-HC", "mpc-hc64"),
			("SMPlayer", "smplayer.exe"),
			("Zoom Player", "zoomplayer"),
			("Jellyfin Media Player", "JellyfinMediaPlayer.exe"),
			("PotPlayer", "PotPlayerMini64.exe"),
		] {
			assert!(super::is_idle_player_title(idle, process), "{idle}");
		}
		for playing in ["[Erai-raws] Show - 05.mkv - mpv.net", "Show 05 - VLC media player", "Frieren - 07", "Plex"] {
			assert!(!super::is_idle_player_title(playing, "smplayer"), "{playing}");
		}
		assert!(!super::is_idle_player_title("K", "kmplayer"));
	}

	use super::{
		browser_media_ok, choose_browser_title, extract_file_path, file_path_from_cmd,
		looks_like_playback_title, name_allowed, normalize_browser_title, pick_hit,
	};
	use crate::types::{NowPlaying, NowPlayingInput};

	fn np(window_id: &str, browser: bool, foreground: bool, file: Option<&str>) -> NowPlaying {
		NowPlaying {
			player: "p".into(),
			window_id: window_id.into(),
			title: Some("t".into()),
			file_path: file.map(str::to_string),
			url: None,
			foreground,
			browser: Some(browser),
		}
	}

	fn input_needles(needles: &[&str]) -> NowPlayingInput {
		NowPlayingInput {
			process_names: vec![],
			browser_names: None,
			title_needles: Some(needles.iter().map(|item| item.to_string()).collect()),
			url_patterns: None,
			preferred_window_id: None,
		}
	}

	#[test]
	fn normalizes_real_edge_titles() {
		let zw = '\u{200B}';
		let edge = |page: &str| format!("{page} - Personal - Microsoft{zw} Edge");
		assert_eq!(normalize_browser_title(&edge("Frieren - Crunchyroll")), "Frieren");
		assert_eq!(normalize_browser_title(&edge("Crunchyroll")), "Crunchyroll");
		assert_eq!(normalize_browser_title(&edge("New tab and 15 more pages")), "");
		assert_eq!(normalize_browser_title(&edge("Frieren Episode 7 - Crunchyroll and 3 more pages")), "Frieren Episode 7");
		assert_eq!(normalize_browser_title(&format!("Frieren - Episode 7 - Microsoft{zw} Edge")), "Frieren - Episode 7");
		assert_eq!(normalize_browser_title("Frieren Episode 7 — Mozilla Firefox Private Browsing"), "Frieren Episode 7");
		assert_eq!(normalize_browser_title("Frieren Episode 7 (Incognito) - Google Chrome"), "Frieren Episode 7");
		assert_eq!(normalize_browser_title("(47) Some video - YouTube - Helium"), "Some video");
		assert_eq!(normalize_browser_title("(47) YouTube - Helium"), "YouTube");
		assert_eq!(normalize_browser_title("(2019) Movie - YouTube"), "(2019) Movie");
	}

	#[test]
	fn needles_match_whole_words_only() {
		let needles = vec!["Plex".to_string(), "ADN".to_string(), "Crunchyroll".to_string()];
		assert!(!super::haystack_matches("Perplexity - Google Chrome", &needles));
		assert!(!super::haystack_matches("Sadness Episode 3", &needles));
		assert!(super::haystack_matches("Frieren - Plex", &needles));
		assert!(super::haystack_matches("https://www.crunchyroll.com/watch/x", &needles));
		assert!(!super::haystack_matches("perplexity.ai/search", &needles));
	}

	#[test]
	fn edge_home_page_is_brand_only() {
		let input = input_needles(&["Crunchyroll"]);
		let title = "Crunchyroll - Personal - Microsoft\u{200B} Edge";
		assert_eq!(choose_browser_title(title, &[], &input), None);
	}

	#[test]
	fn extracts_windows_path_from_title() {
		let title = r"D:\Anime\Show\05.mkv - mpv.net";
		assert_eq!(extract_file_path(title).as_deref(), Some(r"D:\Anime\Show\05.mkv"));
	}

	#[test]
	fn extracts_unix_path_from_title() {
		let title = "/home/user/anime/Show/05.mkv - mpv";
		assert_eq!(
			extract_file_path(title).as_deref(),
			Some("/home/user/anime/Show/05.mkv")
		);
	}

	#[test]
	fn file_path_from_cmd_skips_flags() {
		let cmd = ["mpv", "--force-window", "/home/user/show.mkv"];
		assert_eq!(file_path_from_cmd(&cmd).as_deref(), Some("/home/user/show.mkv"));
	}

	#[test]
	fn media_from_lsof_picks_video() {
		use super::media_from_lsof;
		let out = "p42
n/usr/lib/libmpv.dylib
n/Users/a/Show 05.mkv
";
		assert_eq!(media_from_lsof(out).as_deref(), Some("/Users/a/Show 05.mkv"));
	}

	#[cfg(unix)]
	#[test]
	fn unix_mpv_paths_include_pid() {
		let paths = super::unix_mpv_paths(42);
		assert!(paths.iter().any(|path| path.to_string_lossy().contains("42")));
	}

	#[cfg(unix)]
	#[test]
	fn shared_mpv_paths_find_syncplay_folders() {
		let dir = std::env::temp_dir().join(format!("hana-syncplay-{}", std::process::id()));
		std::fs::create_dir_all(dir.join("syncplay-ab12cd")).unwrap();
		std::fs::create_dir_all(dir.join("other-ab12cd")).unwrap();
		let found = super::shared_mpv_paths(&dir);
		let missing = super::shared_mpv_paths(&dir.join("missing"));
		std::fs::remove_dir_all(&dir).unwrap();
		assert_eq!(found, [std::path::PathBuf::from("/tmp/mpvsocket"), dir.join("syncplay-ab12cd/mpv-socket")]);
		assert_eq!(missing, [std::path::PathBuf::from("/tmp/mpvsocket")]);
	}

	#[test]
	fn strips_chrome_caption_affixes() {
		assert_eq!(
			normalize_browser_title("Show - Crunchyroll - Google Chrome"),
			"Show"
		);
		assert_eq!(normalize_browser_title("New Tab"), "");
	}

	#[test]
	fn prefers_matching_tab_over_generic_caption() {
		let input = input_needles(&["Crunchyroll"]);
		assert_eq!(
			choose_browser_title("Google Chrome", &["Show - Crunchyroll".into()], &input).as_deref(),
			Some("Show")
		);
	}

	#[test]
	fn keeps_long_episode_title() {
		let input = input_needles(&["Jellyfin"]);
		let title = "7th Time Loop: The Villainess Enjoys a Carefree Life Married to Her Worst Enemy! - S1:E1 - The Fiance Who Killed Me (2024)";
		assert_eq!(choose_browser_title(title, &[], &input).as_deref(), Some(title));
		let label = "Click here to read the full terms and conditions before you continue with the purchase of this item today";
		assert_eq!(choose_browser_title(label, &[], &input), None, "long text without an episode is still noise");
	}

	#[test]
	fn skips_netflix_brand_caption_for_show_name() {
		let input = input_needles(&["Netflix"]);
		assert_eq!(choose_browser_title("Netflix", &[], &input), None);
		assert_eq!(
			choose_browser_title("Netflix", &["Jujutsu Kaisen".into()], &input).as_deref(),
			Some("Jujutsu Kaisen")
		);
		assert_eq!(
			choose_browser_title(
				"Netflix",
				&["Jujutsu Kaisen".into(), "I'm going to be okay.".into()],
				&input
			)
			.as_deref(),
			Some("Jujutsu Kaisen")
		);
		assert_eq!(
			normalize_browser_title("Jujutsu Kaisen - Netflix"),
			"Jujutsu Kaisen"
		);
	}

	#[test]
	fn webview2_is_edge_when_browsers_enabled() {
		let mut input = input_needles(&["Netflix"]);
		input.process_names = vec!["chrome".into(), "msedge".into()];
		input.browser_names = Some(vec!["chrome".into(), "msedge".into()]);
		assert_eq!(super::classify_player("msedgewebview2.exe", &input), Some(("msedge".into(), true)));
		assert_eq!(super::classify_player("Teams.exe", &input), None);
	}

	#[test]
	fn pick_hit_prefers_sticky_then_local_file_then_foreground_browser() {
		let hits = vec![
			np("1", true, false, None),
			np("2", true, true, None),
			np("3", false, false, Some(r"D:\a.mkv")),
		];
		assert_eq!(pick_hit(hits.clone(), Some("1")).unwrap().window_id, "1");
		assert_eq!(pick_hit(hits.clone(), None).unwrap().window_id, "3");
		let browsers = vec![np("1", true, false, None), np("2", true, true, None)];
		assert_eq!(pick_hit(browsers, None).unwrap().window_id, "2");
	}

	#[test]
	fn ignores_teams_webview_and_keeps_edge64() {
		let allowed = vec!["msedge".into(), "mpc-hc".into(), "chrome".into()];
		assert!(!name_allowed("msedgewebview2.exe", &allowed));
		assert!(!name_allowed("Teams.exe", &allowed));
		assert!(name_allowed("msedge.exe", &allowed));
		assert!(name_allowed("mpc-hc64.exe", &allowed));
		assert!(!name_allowed("chromium.exe", &allowed));
	}

	#[test]
	fn jellyfin_web_title_without_brand_is_playback() {
		let title = "HELL MODE: The Hardcore Gamer Dominates in Another World with Garbage Balancing - S1:E8 - Episode 8 (2026)";
		assert!(looks_like_playback_title(title));
		let input = input_needles(&["Jellyfin"]);
		assert!(browser_media_ok(title, None, &[], &input));
		assert!(!browser_media_ok("Inbox - Gmail", None, &[], &input));
	}

	#[test]
	fn jellyfin_url_pattern_matches_lan_portal() {
		let mut input = input_needles(&["Jellyfin"]);
		input.url_patterns = Some(vec!["jellyfin|:8096|/web/#/".into()]);
		assert!(browser_media_ok(
			"Home",
			Some("http://192.168.1.10:8096/web/#/video"),
			&[],
			&input
		));
	}
	#[test]
	fn a_tab_that_only_looks_like_an_episode_is_not_playback_when_sites_are_set() {
		let input = NowPlayingInput {
			process_names: vec![],
			browser_names: None,
			title_needles: Some(vec!["crunchyroll".into()]),
			url_patterns: None,
			preferred_window_id: None,
		};
		assert!(!browser_media_ok("Frieren Episode 12 discussion - Reddit", None, &[], &input));
		assert!(browser_media_ok("Frieren Episode 12 - Watch on Crunchyroll", None, &[], &input));
	}

	#[test]
	fn forward_slash_windows_path_keeps_its_drive() {
		assert_eq!(extract_file_path("D:/Anime/Show/05.mkv - mpv").as_deref(), Some("D:/Anime/Show/05.mkv"));
		assert_eq!(extract_file_path(r"D:\Anime\Show\05.mkv - mpv").as_deref(), Some(r"D:\Anime\Show\05.mkv"));
		assert_eq!(extract_file_path("/home/a/Show/05.mkv - mpv").as_deref(), Some("/home/a/Show/05.mkv"));
	}

	struct FakePipe {
		reply: std::io::Cursor<Vec<u8>>,
	}
	impl std::io::Read for FakePipe {
		fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
			self.reply.read(buf)
		}
	}
	impl std::io::Write for FakePipe {
		fn write(&mut self, buf: &[u8]) -> std::io::Result<usize> {
			Ok(buf.len())
		}
		fn flush(&mut self) -> std::io::Result<()> {
			Ok(())
		}
	}

	#[test]
	fn mpv_reply_is_found_after_an_event_line() {
		let reply = "{\"event\":\"pause\"}\n{\"data\":\"D:/Anime/Show/05.mkv\",\"error\":\"success\",\"request_id\":7}\n";
		let pipe = FakePipe { reply: std::io::Cursor::new(reply.as_bytes().to_vec()) };
		assert!(super::query_mpv_json(pipe).is_some_and(|path| path.ends_with("05.mkv")));
	}
}
