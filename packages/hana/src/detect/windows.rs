use super::shared::{
	browser_media_ok, choose_browser_title, classify_player, extract_file_path, is_idle_player_title, pick_hit, process_key, query_mpv_json,
};
use crate::types::{NowPlaying, NowPlayingInput};
use std::collections::HashMap;
use std::path::Path;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use windows::Win32::Foundation::{CloseHandle, BOOL, HWND, LPARAM};
use windows::Win32::System::Threading::{
	OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::UI::WindowsAndMessaging::{
	EnumWindows, GetClassNameW, GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
	IsWindowVisible,
};

struct RawWindow {
	hwnd: HWND,
	pid: u32,
	class: String,
	title: String,
	foreground: bool,
}

struct EnumCtx {
	fg: HWND,
	rows: Vec<RawWindow>,
}

fn wide_to_string(buf: &[u16], n: i32) -> String {
	if n <= 0 {
		return String::new();
	}
	String::from_utf16_lossy(&buf[..n as usize])
}

fn window_class(hwnd: HWND) -> String {
	let mut buf = [0u16; 256];
	let n = unsafe { GetClassNameW(hwnd, &mut buf) };
	wide_to_string(&buf, n)
}

fn window_title(hwnd: HWND) -> String {
	let len = unsafe { GetWindowTextLengthW(hwnd) };
	if len <= 0 {
		return String::new();
	}
	let mut buf = vec![0u16; len as usize + 1];
	let written = unsafe { GetWindowTextW(hwnd, &mut buf) };
	wide_to_string(&buf, written)
}

fn process_image_path(pid: u32) -> Option<String> {
	let handle = unsafe { OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) }.ok()?;
	// long-path installs pass MAX_PATH; 32767 is the Windows path limit
	let mut buf = vec![0u16; 32_768];
	let mut size = buf.len() as u32;
	let ok = unsafe { QueryFullProcessImageNameW(handle, PROCESS_NAME_WIN32, windows::core::PWSTR(buf.as_mut_ptr()), &mut size) };
	let _ = unsafe { CloseHandle(handle) };
	ok.ok()?;
	Some(String::from_utf16_lossy(&buf[..size as usize]))
}

fn cached_process_image_path(pid: u32) -> Option<String> {
	static CACHE: OnceLock<Mutex<HashMap<u32, (Instant, Option<String>)>>> = OnceLock::new();
	let mut cache = CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock().ok()?;
	if let Some((at, value)) = cache.get(&pid) {
		if at.elapsed() < Duration::from_secs(8) {
			return value.clone();
		}
	}
	let value = process_image_path(pid);
	cache.retain(|_, (at, _)| at.elapsed() < Duration::from_secs(30));
	cache.insert(pid, (Instant::now(), value.clone()));
	value
}

fn exe_key(path: &str) -> String {
	process_key(
		Path::new(path)
			.file_name()
			.and_then(|name| name.to_str())
			.unwrap_or(path),
	)
}

fn is_browser_widget_class(class: &str) -> bool {
	class == "Chrome_WidgetWin_1" || class == "MozillaWindowClass"
}

unsafe extern "system" fn on_window(hwnd: HWND, lparam: LPARAM) -> BOOL {
	let ctx = unsafe { &mut *(lparam.0 as *mut EnumCtx) };
	if !unsafe { IsWindowVisible(hwnd) }.as_bool() {
		return true.into();
	}
	let class = window_class(hwnd);
	let title = window_title(hwnd);
	if title.trim().is_empty() && !is_browser_widget_class(&class) {
		return true.into();
	}
	let mut pid = 0u32;
	unsafe { GetWindowThreadProcessId(hwnd, Some(&mut pid)) };
	ctx.rows.push(RawWindow {
		hwnd,
		pid,
		class,
		title,
		foreground: hwnd == ctx.fg,
	});
	true.into()
}

/// Browser address bar via UI Automation, like anisthesia: first editable Edit with a value pattern.
mod uia {
	use windows::core::{Interface, VARIANT};
	use windows::Win32::Foundation::HWND;
	use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_INPROC_SERVER, COINIT_MULTITHREADED};
	use windows::Win32::UI::Accessibility::{
		CUIAutomation, IUIAutomation, IUIAutomation2, IUIAutomationValuePattern, TreeScope_Descendants,
		UIA_ControlTypePropertyId, UIA_EditControlTypeId, UIA_IsValuePatternAvailablePropertyId, UIA_ValueIsReadOnlyPropertyId,
		UIA_ValuePatternId,
	};

	thread_local! {
		static UIA: Option<IUIAutomation> = init();
	}

	fn init() -> Option<IUIAutomation> {
		unsafe {
			let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
			let uia: IUIAutomation = CoCreateInstance(&CUIAutomation, None, CLSCTX_INPROC_SERVER).ok()?;
			// A hung browser must not stall the poll.
			if let Ok(uia2) = uia.cast::<IUIAutomation2>() {
				let _ = uia2.SetConnectionTimeout(1000);
				let _ = uia2.SetTransactionTimeout(1000);
			}
			Some(uia)
		}
	}

	pub fn address_bar(hwnd: HWND) -> Option<String> {
		UIA.with(|uia| {
			let uia = uia.as_ref()?;
			unsafe {
				let root = uia.ElementFromHandle(hwnd).ok()?;
				let edit = uia
					.CreatePropertyCondition(UIA_ControlTypePropertyId, &VARIANT::from(UIA_EditControlTypeId.0))
					.ok()?;
				let has_value = uia
					.CreatePropertyCondition(UIA_IsValuePatternAvailablePropertyId, &VARIANT::from(true))
					.ok()?;
				let writable = uia.CreatePropertyCondition(UIA_ValueIsReadOnlyPropertyId, &VARIANT::from(false)).ok()?;
				let cond = uia.CreateAndCondition(&uia.CreateAndCondition(&edit, &has_value).ok()?, &writable).ok()?;
				let element = root.FindFirst(TreeScope_Descendants, &cond).ok()?;
				let pattern: IUIAutomationValuePattern = element.GetCurrentPatternAs(UIA_ValuePatternId).ok()?;
				let value = pattern.CurrentValue().ok()?.to_string().trim().to_string();
				(!value.is_empty()).then_some(value)
			}
		})
	}
}

/// UI Automation is slow-ish and wakes browser accessibility, so read once per window + caption.
fn cached_address_bar(hwnd: HWND, title: &str) -> Option<String> {
	static CACHE: OnceLock<Mutex<HashMap<isize, (String, Instant, Option<String>)>>> = OnceLock::new();
	let key = hwnd.0 as isize;
	if let Ok(cache) = CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock() {
		if let Some((seen, at, value)) = cache.get(&key) {
			if seen == title && at.elapsed() < Duration::from_secs(30) {
				return value.clone();
			}
		}
	}
	let value = uia::address_bar(hwnd);
	if let Ok(mut cache) = CACHE.get_or_init(|| Mutex::new(HashMap::new())).lock() {
		cache.retain(|_, (_, at, _)| at.elapsed() < Duration::from_secs(60));
		cache.insert(key, (title.to_string(), Instant::now(), value.clone()));
	}
	value
}

fn query_mpv_pipe(name: &str) -> Option<String> {
	let file = std::fs::OpenOptions::new().read(true).write(true).open(name).ok()?;
	query_mpv_json(file)
}

fn mpv_ipc_path(pid: u32) -> Option<String> {
	static CACHE: OnceLock<Mutex<HashMap<u32, (Instant, Option<String>)>>> = OnceLock::new();
	let cache = CACHE.get_or_init(|| Mutex::new(HashMap::new()));
	if let Some((at, value)) = cache.lock().ok().and_then(|cache| cache.get(&pid).cloned()) {
		if at.elapsed() < Duration::from_secs(2) {
			return value;
		}
	}
	// the pipe I/O (up to 6 x 250 ms) runs without the lock, so other players are not held up
	let value = query_mpv_ipc(pid);
	if let Ok(mut cache) = cache.lock() {
		cache.retain(|_, (at, _)| at.elapsed() < Duration::from_secs(10));
		cache.insert(pid, (Instant::now(), value.clone()));
	}
	value
}

fn query_mpv_ipc(pid: u32) -> Option<String> {
	let names = [
		format!(r"\\.\pipe\mpvnet-{pid}"),
		format!(r"\\.\pipe\mpv-{pid}"),
		r"\\.\pipe\mpvnet".to_string(),
		r"\\.\pipe\mpv-pipe".to_string(),
		r"\\.\pipe\mpvsocket".to_string(),
		r"\\.\pipe\mpvpipe".to_string(),
	];
	for name in names {
		if let Some(path) = query_mpv_pipe(&name) {
			return Some(path);
		}
	}
	None
}

pub fn now_playing(input: NowPlayingInput) -> Option<NowPlaying> {
	let mut ctx = EnumCtx {
		fg: unsafe { GetForegroundWindow() },
		rows: Vec::new(),
	};
	unsafe {
		let _ = EnumWindows(Some(on_window), LPARAM(&mut ctx as *mut EnumCtx as isize));
	}

	let preferred = input.preferred_window_id.as_deref();
	let mut hits: Vec<NowPlaying> = Vec::new();
	for row in ctx.rows {
		let Some(image) = cached_process_image_path(row.pid) else {
			continue;
		};
		let name = exe_key(&image);
		let Some((key, is_browser)) = classify_player(&name, &input) else {
			continue;
		};
		if is_browser && !is_browser_widget_class(&row.class) {
			continue;
		}
		if is_browser && row.title.trim().is_empty() && !row.foreground {
			continue;
		}
		let window_id = (row.hwnd.0 as isize).to_string();
		let url = if is_browser && (row.foreground || preferred == Some(window_id.as_str())) {
			cached_address_bar(row.hwnd, &row.title)
		} else {
			None
		};
		if is_browser && !browser_media_ok(&row.title, url.as_deref(), &[], &input) {
			continue;
		}
		let title = if is_browser {
			choose_browser_title(&row.title, &[], &input)
		} else if is_idle_player_title(&row.title, &key) {
			None
		} else {
			Some(row.title.clone())
		};
		let from_title = title.as_deref().and_then(extract_file_path);
		let file_path = if is_browser {
			None
		} else {
			from_title.or_else(|| {
				if key.contains("mpv") {
					mpv_ipc_path(row.pid)
				} else {
					None
				}
			})
		};
		// idle player (no file open): nothing to recognize, so it must not show as "Unknown title"
		if !is_browser && title.is_none() && file_path.is_none() {
			continue;
		}
		hits.push(NowPlaying {
			player: key,
			window_id,
			title,
			file_path,
			url,
			foreground: row.foreground,
			browser: Some(is_browser),
		});
	}
	pick_hit(hits, preferred)
}
