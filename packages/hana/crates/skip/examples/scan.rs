//! cargo run --release -p hana-skip --example scan -- <folder, or files>
//! Prints the opening and ending of every episode, each compared with its four neighbours.

use std::path::PathBuf;
use std::time::Instant;

use hana_skip::{Episode, Section};

fn main() -> std::io::Result<()> {
	let mut files: Vec<PathBuf> = std::env::args_os().skip(1).map(PathBuf::from).collect();
	if files.first().expect("a folder with episodes, or files").is_dir() {
		files = std::fs::read_dir(&files[0])?.filter_map(|entry| Some(entry.ok()?.path())).filter(|path| path.extension().is_some_and(|ext| ext == "mkv")).collect();
		files.sort();
	}
	let mut episodes = Vec::new();
	for file in files {
		let name = file.file_name().unwrap_or_default().to_string_lossy().into_owned();
		let clock = Instant::now();
		match Episode::read(&file) {
			Ok(episode) => episodes.push((name, episode, clock.elapsed())),
			Err(error) => println!("{name}\t{error}"),
		}
	}
	let show = |section: Option<Section>| section.map_or("none".into(), |found| format!("{:.2}-{:.2}{}", found.start, found.end, if found.exact { "" } else { " (voted)" }));
	for (at, (name, episode, read)) in episodes.iter().enumerate() {
		let mut others: Vec<(usize, &Episode)> = episodes.iter().enumerate().filter(|other| other.0 != at).map(|other| (other.0, &other.1 .1)).collect();
		others.sort_by_key(|other| other.0.abs_diff(at));
		let others: Vec<&Episode> = others.into_iter().take(4).map(|other| other.1).collect();
		let found = hana_skip::find(episode, &others);
		println!("{name}\topening {}\tending {}\tread in {:.1} s", show(found.opening), show(found.ending), read.as_secs_f64());
	}
	Ok(())
}
