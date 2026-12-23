use super::mpris::player_state;
use super::shared::{classify_player, file_path_from_cmd, file_url_to_path, mpris_player_name, pick_hit, query_shared_mpv, query_unix_mpv};
use crate::types::{NowPlaying, NowPlayingInput};
use std::collections::HashMap;
use std::sync::Mutex;
use std::time::Duration;
use sysinfo::{ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};
use zbus::blocking::{connection, fdo::DBusProxy, Connection};
use zvariant::OwnedValue;

/** One session-bus connection for all polls; dropped after an error so the next poll reconnects. */
static SESSION: Mutex<Option<Connection>> = Mutex::new(None);

fn session() -> Option<Connection> {
	let mut slot = SESSION.lock().ok()?;
	if slot.is_none() {
		// a hung player must not stall the poll
		*slot = connection::Builder::session().ok()?.method_timeout(Duration::from_millis(500)).build().ok();
	}
	slot.clone()
}

fn reset_session() {
	if let Ok(mut slot) = SESSION.lock() {
		*slot = None;
	}
}

/** MPRIS players (VLC, mpv with mpv-mpris, Celluloid, SMPlayer...) report the playing file even for playlist items that are not in argv. */
fn mpris_hits(conn: &Connection, input: &NowPlayingInput) -> zbus::Result<Vec<NowPlaying>> {
	let mut hits = Vec::new();
	for bus in DBusProxy::new(conn)?.list_names()? {
		let bus = bus.as_str();
		let Some(name) = mpris_player_name(bus) else {
			continue;
		};
		// browsers expose MPRIS too; streaming is detected from their windows instead
		let Some((key, false)) = classify_player(name, input) else {
			continue;
		};
		let Ok(reply) = conn.call_method(Some(bus), "/org/mpris/MediaPlayer2", Some("org.freedesktop.DBus.Properties"), "GetAll", &("org.mpris.MediaPlayer2.Player",)) else {
			continue;
		};
		let props: HashMap<String, OwnedValue> = reply.body().deserialize()?;
		let state = player_state(&props);
		if state.status == "Stopped" {
			continue;
		}
		let file_path = state.url.as_deref().and_then(file_url_to_path);
		let title = state.title;
		if file_path.is_none() && title.is_none() {
			continue;
		}
		hits.push(NowPlaying {
			player: key,
			window_id: bus.to_string(),
			title,
			file_path,
			url: None,
			// Linux can't see window focus, so "playing" stands in for it: playing beats paused below, and
			// "player must be in focus" (tracker.ts) counts only while playing instead of never; on purpose
			foreground: state.status == "Playing",
			browser: Some(false),
		});
	}
	hits.sort_by_key(|hit| !hit.foreground);
	Ok(hits)
}

pub fn now_playing(input: NowPlayingInput) -> Option<NowPlaying> {
	let mut hits: Vec<NowPlaying> = match session().map(|conn| mpris_hits(&conn, &input)) {
		Some(Ok(hits)) => hits,
		Some(Err(_)) => {
			reset_session();
			Vec::new()
		}
		None => Vec::new(),
	};
	let mut sys = System::new();
	// refresh_processes skips argv; the file fallback reads it from cmd()
	sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cmd(UpdateKind::OnlyIfNotSet));
	for (pid, proc) in sys.processes() {
		let name = proc.name().to_string_lossy().to_string();
		let Some((key, is_browser)) = classify_player(&name, &input) else {
			continue;
		};
		if is_browser {
			continue;
		}
		let pid_u32 = pid.as_u32();
		let is_mpv = key.contains("mpv");
		let ipc = if is_mpv {
			query_unix_mpv(pid_u32)
		} else {
			None
		};
		let file_path = ipc
			.or_else(|| file_path_from_cmd(proc.cmd()))
			.or_else(|| if is_mpv { query_shared_mpv() } else { None });
		// no title on Linux, so without a file there is nothing to recognize (idle player, or one MPRIS already covered)
		if file_path.is_none() {
			continue;
		}
		hits.push(NowPlaying {
			player: key,
			window_id: pid_u32.to_string(),
			title: None,
			file_path,
			url: None,
			foreground: false,
			browser: Some(false),
		});
	}
	pick_hit(hits, input.preferred_window_id.as_deref())
}

#[cfg(test)]
mod tests {
	use super::super::shared::unix_mpv_paths;

	#[test]
	fn linux_mpv_paths_include_runtime_and_tmp() {
		let paths = unix_mpv_paths(7);
		assert!(paths.iter().any(|path| path.ends_with("mpv-7") || path.ends_with("mpv-socket")));
	}
}
