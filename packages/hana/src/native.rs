use crate::detect::now_playing;
use crate::identify::match_in_store;
use crate::parse::{parse_query, parse_together_query, player_markers, recognize_filenames};
use crate::scan::{find_episode, scan_library};
use crate::search;
use crate::store::{self, Store};
use crate::types::{
	FindEpisodeInput, MatchHit, MatchInput, NowPlaying, NowPlayingInput, ParseInput, Parsed, ParseTogetherInput,
	RankInput, RecognizeHit, RecognizeInput, ScanInput, ScoredHit, SearchInput, SetCandidatesInput, ScanProgress, ScanResult,
};
use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ErrorStrategy, ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi_derive::napi;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::sync::Arc;

type ProgressFn = ThreadsafeFunction<ScanProgress, ErrorStrategy::CalleeHandled>;

fn panic_to_err<T: Send>(work: impl FnOnce() -> T + Send) -> Result<T> {
	catch_unwind(AssertUnwindSafe(work)).map_err(|_| Error::from_reason("hana panicked"))
}

/// Taken when the call is made, so a later `setCandidates` does not change a task already queued.
fn snapshot_if(candidates: &Option<Vec<crate::types::Candidate>>) -> Option<Arc<Store>> {
	if candidates.is_some() { None } else { store::snapshot() }
}

pub struct SetCandidatesTask {
	input: SetCandidatesInput,
}

#[napi]
impl Task for SetCandidatesTask {
	type Output = u32;
	type JsValue = u32;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = std::mem::take(&mut self.input);
		panic_to_err(move || store::set_candidates(input.candidates, input.relations.unwrap_or_default()))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

/// Resolves to the new generation number.
#[napi(js_name = "setCandidates")]
pub fn set_candidates_js(input: SetCandidatesInput) -> AsyncTask<SetCandidatesTask> {
	AsyncTask::new(SetCandidatesTask { input })
}

pub struct ParseTask {
	input: ParseInput,
}

#[napi]
impl Task for ParseTask {
	type Output = Option<Parsed>;
	type JsValue = Option<Parsed>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = std::mem::take(&mut self.input);
		panic_to_err(move || parse_query(&input))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi]
pub fn parse(input: ParseInput) -> AsyncTask<ParseTask> {
	AsyncTask::new(ParseTask { input })
}

pub struct ParseTogetherTask {
	input: ParseTogetherInput,
}

#[napi]
impl Task for ParseTogetherTask {
	type Output = Vec<Option<Parsed>>;
	type JsValue = Vec<Option<Parsed>>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = std::mem::take(&mut self.input);
		panic_to_err(move || parse_together_query(&input))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "parseTogether")]
pub fn parse_together_js(input: ParseTogetherInput) -> AsyncTask<ParseTogetherTask> {
	AsyncTask::new(ParseTogetherTask { input })
}

pub struct ScanTask {
	input: ScanInput,
	snapshot: Option<Arc<Store>>,
	progress: Option<ProgressFn>,
}

#[napi]
impl Task for ScanTask {
	type Output = ScanResult;
	type JsValue = ScanResult;

	fn compute(&mut self) -> Result<Self::Output> {
		let mut input = std::mem::take(&mut self.input);
		let progress = self.progress.take();
		let snapshot = self.snapshot.take();
		let store = store::resolve(input.candidates.take(), input.relations.take(), snapshot).map_err(Error::from_reason)?;
		panic_to_err(move || {
			scan_library(input, &store, |update| {
				if let Some(cb) = &progress {
					let _ = cb.call(Ok(update), ThreadsafeFunctionCallMode::NonBlocking);
				}
			})
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi]
pub fn scan(input: ScanInput, on_progress: Option<ProgressFn>) -> AsyncTask<ScanTask> {
	AsyncTask::new(ScanTask {
		snapshot: snapshot_if(&input.candidates),
		input,
		progress: on_progress,
	})
}

pub struct FindEpisodeTask {
	input: FindEpisodeInput,
	snapshot: Option<Arc<Store>>,
}

#[napi]
impl Task for FindEpisodeTask {
	type Output = Option<String>;
	type JsValue = Option<String>;

	fn compute(&mut self) -> Result<Self::Output> {
		let mut input = std::mem::take(&mut self.input);
		let snapshot = self.snapshot.take();
		// without an anime id nothing is matched, so a missing store is not an error
		let store = if input.anime_id.is_none() && input.candidates.is_none() && snapshot.is_none() {
			Arc::new(Store::new(Vec::new(), Vec::new()))
		} else {
			store::resolve(input.candidates.take(), input.relations.take(), snapshot).map_err(Error::from_reason)?
		};
		panic_to_err(move || find_episode(input, &store))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "findEpisode")]
pub fn find_episode_js(input: FindEpisodeInput) -> AsyncTask<FindEpisodeTask> {
	AsyncTask::new(FindEpisodeTask {
		snapshot: snapshot_if(&input.candidates),
		input,
	})
}

pub struct NowPlayingTask {
	input: NowPlayingInput,
}

#[napi]
impl Task for NowPlayingTask {
	type Output = Option<NowPlaying>;
	type JsValue = Option<NowPlaying>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = std::mem::take(&mut self.input);
		panic_to_err(move || now_playing(input))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "nowPlaying")]
pub fn now_playing_js(input: NowPlayingInput) -> AsyncTask<NowPlayingTask> {
	AsyncTask::new(NowPlayingTask { input })
}

fn parsed_for_match(input: &MatchInput) -> Parsed {
	Parsed {
		title: input.title.clone(),
		raw_title: input.title.clone(),
		season: input.season,
		year: input.year,
		episode: input.episode,
		episode_low: input.episode,
		episode_high: input.episode,
		group: None,
		video_resolution: String::new(),
		video_term: String::new(),
		release_version: 1,
		file_extension: String::new(),
		extra: false,
	}
}

pub struct MatchTask {
	input: MatchInput,
	snapshot: Option<Arc<Store>>,
}

#[napi]
impl Task for MatchTask {
	type Output = Option<MatchHit>;
	type JsValue = Option<MatchHit>;

	fn compute(&mut self) -> Result<Self::Output> {
		let mut input = std::mem::take(&mut self.input);
		let snapshot = self.snapshot.take();
		let store = store::resolve(input.candidates.take(), input.relations.take(), snapshot).map_err(Error::from_reason)?;
		panic_to_err(move || {
			let parsed = parsed_for_match(&input);
			match_in_store(&parsed, &store, input.path.as_deref())
				.map(|(anime_id, episode)| MatchHit { anime_id, episode })
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "match")]
pub fn match_js(input: MatchInput) -> AsyncTask<MatchTask> {
	AsyncTask::new(MatchTask {
		snapshot: snapshot_if(&input.candidates),
		input,
	})
}

pub struct RankTask {
	input: RankInput,
	snapshot: Option<Arc<Store>>,
}

#[napi]
impl Task for RankTask {
	type Output = Vec<ScoredHit>;
	type JsValue = Vec<ScoredHit>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = std::mem::take(&mut self.input);
		let store = store::resolve(None, None, self.snapshot.take()).map_err(Error::from_reason)?;
		panic_to_err(move || {
			let parsed = parsed_for_match(&MatchInput { title: input.title, season: input.season, year: input.year, ..Default::default() });
			search::rank(&store, &parsed, &input.ids)
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

/// Similar titles for a parsed file title, best first, from the stored candidates.
#[napi]
pub fn rank(input: RankInput) -> AsyncTask<RankTask> {
	AsyncTask::new(RankTask { input, snapshot: store::snapshot() })
}

pub struct SearchTask {
	input: SearchInput,
	snapshot: Option<Arc<Store>>,
}

#[napi]
impl Task for SearchTask {
	type Output = Vec<ScoredHit>;
	type JsValue = Vec<ScoredHit>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = std::mem::take(&mut self.input);
		let store = store::resolve(None, None, self.snapshot.take()).map_err(Error::from_reason)?;
		panic_to_err(move || search::search(&store, &input.query, input.limit.unwrap_or(10) as usize, &input.ids))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

/// Typed-query search over the stored candidates, best first.
#[napi]
pub fn search(input: SearchInput) -> AsyncTask<SearchTask> {
	AsyncTask::new(SearchTask { input, snapshot: store::snapshot() })
}

pub struct RecognizeTask {
	input: RecognizeInput,
	snapshot: Option<Arc<Store>>,
}

#[napi]
impl Task for RecognizeTask {
	type Output = Vec<RecognizeHit>;
	type JsValue = Vec<RecognizeHit>;

	fn compute(&mut self) -> Result<Self::Output> {
		let mut input = std::mem::take(&mut self.input);
		let snapshot = self.snapshot.take();
		let store = store::resolve(input.candidates.take(), input.relations.take(), snapshot).map_err(Error::from_reason)?;
		panic_to_err(move || {
			let ignored = input.ignored.as_deref().unwrap_or(&[]);
			recognize_filenames(&input.titles, ignored, &store)
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "recognize")]
pub fn recognize_js(input: RecognizeInput) -> AsyncTask<RecognizeTask> {
	AsyncTask::new(RecognizeTask {
		snapshot: snapshot_if(&input.candidates),
		input,
	})
}

pub struct EpisodeSoundTask {
	path: String,
}

#[napi]
impl Task for EpisodeSoundTask {
	type Output = Option<Vec<u8>>;
	type JsValue = Option<Buffer>;

	fn compute(&mut self) -> Result<Self::Output> {
		use std::io::ErrorKind::{InvalidData, Unsupported};
		let path = std::mem::take(&mut self.path);
		match panic_to_err(move || hana_skip::Episode::read(path.as_ref()))? {
			Ok(episode) => Ok(Some(episode.to_bytes())),
			Err(error) if matches!(error.kind(), InvalidData | Unsupported) => Ok(None),
			Err(error) => Err(Error::from_reason(error.to_string())),
		}
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output.map(Buffer::from))
	}
}

/// The sound of an episode's first and last minutes as bytes to store and compare; null when the file is no MKV with AAC sound. Reads for seconds.
#[napi]
pub fn episode_sound(path: String) -> AsyncTask<EpisodeSoundTask> {
	AsyncTask::new(EpisodeSoundTask { path })
}

#[napi(object)]
pub struct SkipSection {
	/// Seconds into the episode.
	pub start: f64,
	pub end: f64,
}

#[napi(object)]
pub struct SkipSections {
	pub opening: Option<SkipSection>,
	pub ending: Option<SkipSection>,
}

pub struct FindSectionsTask {
	episode: Vec<u8>,
	others: Vec<Vec<u8>>,
}

#[napi]
impl Task for FindSectionsTask {
	type Output = SkipSections;
	type JsValue = SkipSections;

	fn compute(&mut self) -> Result<Self::Output> {
		let (episode, others) = (std::mem::take(&mut self.episode), std::mem::take(&mut self.others));
		panic_to_err(move || {
			let Some(episode) = hana_skip::Episode::from_bytes(&episode) else {
				return SkipSections { opening: None, ending: None };
			};
			let others: Vec<_> = others.iter().filter_map(|other| hana_skip::Episode::from_bytes(other)).collect();
			let found = hana_skip::find(&episode, &others.iter().collect::<Vec<_>>());
			let section = |section: hana_skip::Section| SkipSection { start: section.start, end: section.end };
			SkipSections { opening: found.opening.map(section), ending: found.ending.map(section) }
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

/// Opening and ending of an episode, from the `episodeSound` bytes of it and of others of the same show, nearest first.
#[napi]
pub fn find_sections(episode: Buffer, others: Vec<Buffer>) -> AsyncTask<FindSectionsTask> {
	AsyncTask::new(FindSectionsTask { episode: episode.to_vec(), others: others.iter().map(|other| other.to_vec()).collect() })
}

#[napi]
pub fn version() -> String {
	crate::VERSION.into()
}

#[cfg(target_os = "macos")]
#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
	fn CGRequestScreenCaptureAccess() -> bool;
}

/// macOS: true when Screen Recording is granted; when undecided, also shows the OS prompt (macOS asks once per app).
/// Electron's desktopCapturer can't do this: it gives up on "denied" before macOS ever prompts (issue #10).
#[napi(js_name = "requestScreenCapture")]
pub fn request_screen_capture_js() -> bool {
	#[cfg(target_os = "macos")]
	return unsafe { CGRequestScreenCaptureAccess() };
	#[cfg(not(target_os = "macos"))]
	true
}

#[napi(js_name = "playerMarkers")]
pub fn player_markers_js() -> Vec<String> {
	player_markers().map(str::to_string).collect()
}

#[napi(object)]
pub struct ScrollGestureEvent {
	/// `began` (fingers start scrolling), `ended` (fingers lifted) or `cancelled`.
	pub phase: String,
	pub natural: bool,
	pub swipe_enabled: bool,
}

type ScrollGestureFn = ThreadsafeFunction<ScrollGestureEvent, ErrorStrategy::CalleeHandled>;

/// macOS: trackpad scroll phases of this app's windows, for swipe navigation. Does nothing elsewhere.
#[napi]
pub struct ScrollGestureMonitor {
	#[cfg(target_os = "macos")]
	inner: Option<crate::scroll_gesture::Monitor>,
}

#[napi]
impl ScrollGestureMonitor {
	/// Call on the main thread (Electron's main process).
	#[napi(constructor)]
	pub fn new(on_phase: ScrollGestureFn) -> Self {
		#[cfg(target_os = "macos")]
		{
			let inner = crate::scroll_gesture::Monitor::start(move |event| {
				let event = ScrollGestureEvent { phase: event.phase.into(), natural: event.natural, swipe_enabled: event.swipe_enabled };
				on_phase.call(Ok(event), ThreadsafeFunctionCallMode::NonBlocking);
			});
			Self { inner: Some(inner) }
		}
		#[cfg(not(target_os = "macos"))]
		{
			let _ = on_phase;
			Self {}
		}
	}

	#[napi]
	pub fn close(&mut self) {
		#[cfg(target_os = "macos")]
		self.inner.take();
	}
}

#[napi(object)]
pub struct LibraryWatchEvent {
	/// `change`, `polling` or `unwatched`.
	pub kind: String,
	pub root: String,
	pub paths: Vec<String>,
	pub reason: Option<String>,
}

type WatchFn = ThreadsafeFunction<LibraryWatchEvent, ErrorStrategy::CalleeHandled>;

/// Recursive watch over library roots; roots whose native watcher fails get a shallow poll.
#[napi]
pub struct LibraryWatcher {
	inner: Option<crate::watch::LibraryWatch>,
}

#[napi]
impl LibraryWatcher {
	#[napi(constructor)]
	pub fn new(roots: Vec<String>, poll_interval_ms: u32, on_event: WatchFn) -> Self {
		let interval = std::time::Duration::from_millis(u64::from(poll_interval_ms.max(1000)));
		let inner = crate::watch::LibraryWatch::start(roots, interval, move |event| {
			let event = match event {
				crate::watch::WatchEvent::Change { root, paths } => LibraryWatchEvent { kind: "change".into(), root, paths, reason: None },
				crate::watch::WatchEvent::Polling { root, reason } => LibraryWatchEvent { kind: "polling".into(), root, paths: Vec::new(), reason: Some(reason) },
				crate::watch::WatchEvent::Unwatched { root, reason } => LibraryWatchEvent { kind: "unwatched".into(), root, paths: Vec::new(), reason: Some(reason) },
			};
			on_event.call(Ok(event), ThreadsafeFunctionCallMode::NonBlocking);
		});
		Self { inner: Some(inner) }
	}

	#[napi]
	pub fn close(&mut self) {
		self.inner.take();
	}
}
