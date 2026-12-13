use super::shared::{
	browser_media_ok, browser_title_ok, choose_browser_title, classify_player, extract_file_path, is_idle_player_title, file_path_from_cmd,
	open_media_file, pick_hit, query_unix_mpv,
};
use crate::types::{NowPlaying, NowPlayingInput};
use core_foundation::base::{CFType, TCFType};
use core_foundation::dictionary::CFDictionary;
use core_foundation::number::CFNumber;
use core_foundation::string::{CFString, CFStringRef};
use core_graphics::window::{
	copy_window_info, kCGNullWindowID, kCGWindowLayer, kCGWindowListExcludeDesktopElements,
	kCGWindowListOptionOnScreenOnly, kCGWindowName, kCGWindowNumber, kCGWindowOwnerPID,
};
use std::collections::HashSet;
use std::ffi::c_void;
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

fn dict_i64(dict: &CFDictionary<CFString, CFType>, key: CFStringRef) -> Option<i64> {
	let key = unsafe { CFString::wrap_under_get_rule(key) };
	let value = dict.find(&key)?;
	value.downcast::<CFNumber>()?.to_i64()
}

fn dict_string(dict: &CFDictionary<CFString, CFType>, key: CFStringRef) -> Option<String> {
	let key = unsafe { CFString::wrap_under_get_rule(key) };
	let value = dict.find(&key)?;
	Some(value.downcast::<CFString>()?.to_string())
}

struct MacWindow {
	id: i64,
	pid: u32,
	title: String,
	foreground: bool,
}

/// Titled windows plus the pid of the frontmost app. Titles need Screen Recording permission; owner pid and
/// layer do not, so the front app is taken before untitled windows are dropped (else focus is never seen, issue #10).
fn list_windows() -> (Vec<MacWindow>, Option<u32>) {
	let options = kCGWindowListOptionOnScreenOnly | kCGWindowListExcludeDesktopElements;
	let Some(info) = copy_window_info(options, kCGNullWindowID) else {
		return (Vec::new(), None);
	};
	let mut rows = Vec::new();
	let mut fg_pid: Option<u32> = None;
	for entry in info.iter() {
		let dict: CFDictionary<CFString, CFType> =
			unsafe { TCFType::wrap_under_get_rule(*entry as *const c_void as *const _) };
		let Some(id) = dict_i64(&dict, unsafe { kCGWindowNumber }) else {
			continue;
		};
		let Some(pid) = dict_i64(&dict, unsafe { kCGWindowOwnerPID }) else {
			continue;
		};
		// on-screen windows come front to back: the first normal-layer one belongs to the focused app
		let layer = dict_i64(&dict, unsafe { kCGWindowLayer }).unwrap_or(1);
		if fg_pid.is_none() && layer == 0 {
			fg_pid = Some(pid as u32);
		}
		let title = dict_string(&dict, unsafe { kCGWindowName }).unwrap_or_default();
		if title.trim().is_empty() {
			continue;
		}
		rows.push(MacWindow {
			id,
			pid: pid as u32,
			title,
			foreground: fg_pid == Some(pid as u32),
		});
	}
	(rows, fg_pid)
}

/// Browsers that answer Apple Events for their active tab (Chromium scripting dictionary), by process key.
const SCRIPTABLE_BROWSERS: &[(&str, &str)] = &[
	("chrome", "com.google.Chrome"),
	("brave", "com.brave.Browser"),
	("msedge", "com.microsoft.edgemac"),
	("helium", "net.imput.helium"),
	("chromium", "org.chromium.Chromium"),
];

/// Browsers without tab scripting; read from the system Now Playing info (their media session) instead.
const MEDIA_SESSION_BROWSERS: &[(&str, &str)] = &[("firefox", "org.mozilla.firefox"), ("zen", "app.zen-browser.zen")];

/// MediaRemote only answers Apple-signed processes (macOS 15.4+), so osascript reads it. Prints "bundle id\ntitle".
const MEDIA_SESSION_JXA: &str = r#"ObjC.import('Foundation');
$.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/MediaRemote.framework/').load;
const R = $.NSClassFromString('MRNowPlayingRequest');
const path = R.localNowPlayingPlayerPath;
const item = R.localNowPlayingItem;
const bundle = path && path.client ? ObjC.unwrap(path.client.bundleIdentifier) : '';
const title = item && item.nowPlayingInfo ? ObjC.unwrap(item.nowPlayingInfo.objectForKey('kMRMediaRemoteNowPlayingInfoTitle')) : '';
(bundle || '') + '\n' + (title || '');"#;

/// Stdout of a command that exited 0, or None once `limit` passes (the child is killed so it can't hold the tick).
fn output_within(cmd: &mut Command, limit: Duration) -> Option<Vec<u8>> {
	let mut child = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn().ok()?;
	let deadline = Instant::now() + limit;
	loop {
		match child.try_wait().ok()? {
			Some(status) if status.success() => {
				let mut out = Vec::new();
				child.stdout.take()?.read_to_end(&mut out).ok()?;
				return Some(out);
			}
			Some(_) => return None,
			None if Instant::now() >= deadline => {
				let _ = child.kill();
				let _ = child.wait();
				return None;
			}
			None => std::thread::sleep(Duration::from_millis(10)),
		}
	}
}

/// osascript output "title\nurl" -> (title, url); the url is the last line, so a title with a line break stays whole.
fn parse_active_tab(out: &str) -> Option<(String, String)> {
	let (title, url) = out.trim_end_matches(['\n', '\r']).rsplit_once('\n')?;
	(!title.trim().is_empty() && !url.is_empty()).then(|| (title.to_string(), url.to_string()))
}

/// Active tab title and URL over Apple Events. Needs no Screen Recording; macOS asks once per browser for Automation.
/// Only called for a browser whose process runs: `tell application id` would launch a closed one.
/// shortcut: one osascript per tick per running browser (~165 ms, on hana's worker thread; NSAppleScript is main-thread
/// only), move to an in-process AESendMessage if the detection interval drops to ~1 s.
fn active_tab(bundle_id: &str) -> Option<(String, String)> {
	let script = format!(
		"tell application id \"{bundle_id}\"\nif (count of windows) is 0 then return \"\"\nset t to active tab of front window\nreturn (title of t) & linefeed & (URL of t)\nend tell"
	);
	// 2 s: the first call waits for the Automation prompt; it stays up and is saved even if this one gives up
	let out = output_within(Command::new("/usr/bin/osascript").args(["-e", &script]), Duration::from_secs(2))?;
	parse_active_tab(&String::from_utf8_lossy(&out))
}

/// osascript output "bundle id\ntitle" -> (bundle id, title).
fn parse_media_session(out: &str) -> Option<(String, String)> {
	let (bundle, title) = out.trim_end_matches(['\n', '\r']).split_once('\n')?;
	(!bundle.is_empty() && !title.trim().is_empty()).then(|| (bundle.to_string(), title.to_string()))
}

/// Title the given browser publishes as the system's current media session; None when another app owns it.
/// shortcut: one osascript per tick per running Firefox/Zen (~110 ms), and MediaRemote is private API that Apple may
/// close to osascript too; then only the Screen Recording window title is left.
fn media_session_title(bundle_id: &str) -> Option<String> {
	let out = output_within(Command::new("/usr/bin/osascript").args(["-l", "JavaScript", "-e", MEDIA_SESSION_JXA]), Duration::from_secs(2))?;
	let (owner, title) = parse_media_session(&String::from_utf8_lossy(&out))?;
	(owner == bundle_id).then_some(title)
}

fn browser_tab_hit(key: &str, pid: u32, fg_pid: Option<u32>, input: &NowPlayingInput) -> Option<NowPlaying> {
	let (title, url) = if let Some((_, bundle_id)) = SCRIPTABLE_BROWSERS.iter().find(|(name, _)| *name == key) {
		let (title, url) = active_tab(bundle_id)?;
		(title, Some(url))
	} else {
		let (_, bundle_id) = MEDIA_SESSION_BROWSERS.iter().find(|(name, _)| *name == key)?;
		(media_session_title(bundle_id)?, None)
	};
	if !browser_media_ok(&title, url.as_deref(), &[], input) {
		return None;
	}
	Some(NowPlaying {
		player: key.to_string(),
		window_id: pid.to_string(),
		title: choose_browser_title(&title, &[], input),
		file_path: None,
		url,
		foreground: fg_pid == Some(pid),
		browser: Some(true),
	})
}

pub fn now_playing(input: NowPlayingInput) -> Option<NowPlaying> {
	let mut sys = System::new();
	// refresh_processes skips argv; the file fallback reads it from cmd()
	sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cmd(UpdateKind::OnlyIfNotSet));
	let mut hits: Vec<NowPlaying> = Vec::new();
	let mut seen: HashSet<u32> = HashSet::new();
	let (windows, fg_pid) = list_windows();
	for row in windows {
		let Some(proc) = sys.process(sysinfo::Pid::from_u32(row.pid)) else {
			continue;
		};
		let name = proc.name().to_string_lossy().to_string();
		let Some((key, is_browser)) = classify_player(&name, &input) else {
			continue;
		};
		if is_browser && !browser_title_ok(&row.title, &input) {
			continue;
		}
		seen.insert(row.pid);
		let ipc = if key.contains("mpv") {
			query_unix_mpv(row.pid)
		} else {
			None
		};
		let file_path = if is_browser {
			None
		} else {
			ipc.or_else(|| extract_file_path(&row.title))
				.or_else(|| file_path_from_cmd(proc.cmd()))
				.or_else(|| open_media_file(row.pid))
		};
		let title = (is_browser || !is_idle_player_title(&row.title, &name)).then_some(row.title);
		// idle player (no file open): nothing to recognize
		if title.is_none() && file_path.is_none() {
			continue;
		}
		hits.push(NowPlaying {
			player: key,
			window_id: row.id.to_string(),
			title,
			file_path,
			url: None,
			foreground: row.foreground,
			browser: Some(is_browser),
		});
	}
	for (pid, proc) in sys.processes() {
		let pid_u32 = pid.as_u32();
		if seen.contains(&pid_u32) {
			continue;
		}
		let name = proc.name().to_string_lossy().to_string();
		let Some((key, is_browser)) = classify_player(&name, &input) else {
			continue;
		};
		if is_browser {
			// no titled window (no Screen Recording) or its title didn't match: ask the browser for its tab
			hits.extend(browser_tab_hit(&key, pid_u32, fg_pid, &input));
			continue;
		}
		let ipc = if key.contains("mpv") {
			query_unix_mpv(pid_u32)
		} else {
			None
		};
		let file_path = ipc
			.or_else(|| file_path_from_cmd(proc.cmd()))
			.or_else(|| open_media_file(pid_u32));
		if file_path.is_none() {
			continue;
		}
		hits.push(NowPlaying {
			player: key,
			window_id: pid_u32.to_string(),
			title: None,
			file_path,
			url: None,
			// found without a window title (no Screen Recording permission): focus still comes from the owner pid
			foreground: fg_pid == Some(pid_u32),
			browser: Some(false),
		});
	}
	pick_hit(hits, input.preferred_window_id.as_deref())
}

#[cfg(test)]
mod tests {
	use super::super::shared::unix_mpv_paths;

	#[test]
	fn output_within_kills_a_stuck_child() {
		let started = std::time::Instant::now();
		let out = super::output_within(std::process::Command::new("/bin/sleep").arg("5"), std::time::Duration::from_millis(100));
		assert_eq!(out, None);
		assert!(started.elapsed() < std::time::Duration::from_secs(2), "must not wait for the child");
		let ok = super::output_within(std::process::Command::new("/bin/echo").arg("hi"), std::time::Duration::from_secs(2));
		assert_eq!(ok.as_deref(), Some(&b"hi\n"[..]));
	}

	#[test]
	fn media_session_splits_owner_from_title() {
		let out = "org.mozilla.firefox\nShow - S1:E2 - Title\n";
		assert_eq!(super::parse_media_session(out), Some(("org.mozilla.firefox".into(), "Show - S1:E2 - Title".into())));
		assert_eq!(super::parse_media_session("\n\n"), None, "nothing playing");
		assert_eq!(super::parse_media_session("org.mozilla.firefox\n\n"), None, "no title");
	}

	#[test]
	fn mac_browser_process_names_map_to_keys() {
		use super::super::shared::process_key;
		assert_eq!(process_key("Google Chrome"), "chrome");
		assert_eq!(process_key("Brave Browser"), "brave");
		assert_eq!(process_key("Microsoft Edge"), "msedge");
		assert_eq!(process_key("Google Chrome Helper (Renderer)"), "google chrome helper (renderer)");
	}

	#[test]
	fn active_tab_splits_title_from_url() {
		let tab = super::parse_active_tab("Show - S1:E1 - Pilot\nhttp://jellyfin.home.local/web/#/video\n");
		assert_eq!(tab, Some(("Show - S1:E1 - Pilot".into(), "http://jellyfin.home.local/web/#/video".into())));
		let two_line = super::parse_active_tab("Line one\nline two\nhttps://x.test/watch\n").unwrap();
		assert_eq!(two_line.0, "Line one\nline two");
		assert_eq!(super::parse_active_tab("\n"), None, "no window: empty output");
		assert_eq!(super::parse_active_tab("Title only\n"), None);
	}

	#[test]
	fn macos_mpv_paths_include_app_support() {
		let paths = unix_mpv_paths(9);
		assert!(paths
			.iter()
			.any(|path| path.to_string_lossy().contains("Application Support/mpv/socket")
				|| path.to_string_lossy().contains("mpv-9")));
	}
}
