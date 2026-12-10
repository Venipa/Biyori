use crate::detect::now_playing;
use crate::identify::match_candidates;
use crate::parse::{parse_query, parse_together_query, player_markers, recognize_filenames};
use crate::scan::{find_episode, scan_library};
use crate::types::{
	FindEpisodeInput, MatchHit, MatchInput, NowPlaying, NowPlayingInput, ParseInput, Parsed, ParseTogetherInput,
	RecognizeHit, RecognizeInput, ScanInput, ScanProgress, ScanResult,
};
use napi::bindgen_prelude::*;
use napi::threadsafe_function::{ErrorStrategy, ThreadsafeFunction, ThreadsafeFunctionCallMode};
use napi_derive::napi;
use std::panic::{catch_unwind, AssertUnwindSafe};

type ProgressFn = ThreadsafeFunction<ScanProgress, ErrorStrategy::CalleeHandled>;

fn panic_to_err<T: Send>(work: impl FnOnce() -> T + Send) -> Result<T> {
	catch_unwind(AssertUnwindSafe(work)).map_err(|_| Error::from_reason("hana panicked"))
}

pub struct ParseTask {
	input: ParseInput,
}

#[napi]
impl Task for ParseTask {
	type Output = Option<Parsed>;
	type JsValue = Option<Parsed>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = self.input.clone();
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
		let input = self.input.clone();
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
	progress: Option<ProgressFn>,
}

#[napi]
impl Task for ScanTask {
	type Output = ScanResult;
	type JsValue = ScanResult;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = self.input.clone();
		let progress = self.progress.clone();
		panic_to_err(move || {
			scan_library(input, |update| {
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
		input,
		progress: on_progress,
	})
}

pub struct FindEpisodeTask {
	input: FindEpisodeInput,
}

#[napi]
impl Task for FindEpisodeTask {
	type Output = Option<String>;
	type JsValue = Option<String>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = self.input.clone();
		panic_to_err(move || find_episode(input))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "findEpisode")]
pub fn find_episode_js(input: FindEpisodeInput) -> AsyncTask<FindEpisodeTask> {
	AsyncTask::new(FindEpisodeTask { input })
}

pub struct NowPlayingTask {
	input: NowPlayingInput,
}

#[napi]
impl Task for NowPlayingTask {
	type Output = Option<NowPlaying>;
	type JsValue = Option<NowPlaying>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = self.input.clone();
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
}

#[napi]
impl Task for MatchTask {
	type Output = Option<MatchHit>;
	type JsValue = Option<MatchHit>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = self.input.clone();
		panic_to_err(move || {
			let parsed = parsed_for_match(&input);
			let relations = input.relations.as_deref().unwrap_or(&[]);
			match_candidates(&parsed, &input.candidates, input.path.as_deref(), relations)
				.map(|(anime_id, episode)| MatchHit { anime_id, episode })
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "match")]
pub fn match_js(input: MatchInput) -> AsyncTask<MatchTask> {
	AsyncTask::new(MatchTask { input })
}

pub struct RecognizeTask {
	input: RecognizeInput,
}

#[napi]
impl Task for RecognizeTask {
	type Output = Vec<RecognizeHit>;
	type JsValue = Vec<RecognizeHit>;

	fn compute(&mut self) -> Result<Self::Output> {
		let input = self.input.clone();
		panic_to_err(move || {
			let ignored = input.ignored.as_deref().unwrap_or(&[]);
			let relations = input.relations.as_deref().unwrap_or(&[]);
			recognize_filenames(&input.titles, ignored, &input.candidates, relations)
		})
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(output)
	}
}

#[napi(js_name = "recognize")]
pub fn recognize_js(input: RecognizeInput) -> AsyncTask<RecognizeTask> {
	AsyncTask::new(RecognizeTask { input })
}

#[napi]
pub fn version() -> String {
	crate::VERSION.into()
}

#[napi(js_name = "playerMarkers")]
pub fn player_markers_js() -> Vec<String> {
	player_markers().map(str::to_string).collect()
}

#[napi(object)]
pub struct LibraryWatchEvent {
	/// `change` or `polling`.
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
