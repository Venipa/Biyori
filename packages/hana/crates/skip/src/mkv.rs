//! Reads what the search needs from an MKV: the sound of a time range, found through the index (cues). Video is skipped, never decoded.

use std::fs::File;
use std::io::{BufReader, Error, ErrorKind, Read, Result, Seek, SeekFrom};
use std::path::Path;

use symphonia_codec_aac::AacDecoder;
use symphonia_core::audio::SampleBuffer;
use symphonia_core::codecs::{CodecParameters, Decoder, DecoderOptions, CODEC_TYPE_AAC};
use symphonia_core::formats::Packet;

const SEGMENT: u32 = 0x1853_8067;
const SEEK_HEAD: u32 = 0x114D_9B74;
const INFO: u32 = 0x1549_A966;
const TRACKS: u32 = 0x1654_AE6B;
const CUES: u32 = 0x1C53_BB6B;
const CLUSTER: u32 = 0x1F43_B675;
/** the headers read into memory; a real index is well under 1 MB */
const MAX_HEADER: u64 = 32 * 1024 * 1024;

/** longer than any episode or film; a damaged file can claim anything, and memory is reserved by it */
const MAX_DURATION: f64 = 24.0 * 3600.0;

/** Seconds, and where the cluster with that moment starts in the file. */
struct Cue {
	time: f64,
	cluster: u64,
}

pub struct Mkv {
	/** seconds */
	pub duration: f64,
	cues: Vec<Cue>,
	reader: BufReader<File>,
	/** seconds per timestamp unit */
	scale: f64,
	audio: Track,
}

/** Mono sound starting at `start` seconds. */
pub struct Pcm {
	pub start: f64,
	pub rate: u32,
	pub samples: Vec<i16>,
}

#[derive(Default, Clone)]
struct Track {
	number: u64,
	kind: u64,
	codec: String,
	setup: Vec<u8>,
	rate: u32,
	packed: bool,
}

fn broken(message: &str) -> Error {
	Error::new(ErrorKind::InvalidData, message)
}

/** An EBML number: the leading zeros say how many bytes it has. `keep` leaves the length bit in, as in element ids. */
fn number(reader: &mut impl Read, keep: bool) -> Result<(u64, u32)> {
	let mut byte = [0];
	reader.read_exact(&mut byte)?;
	let length = byte[0].leading_zeros() + 1;
	if length > 8 {
		return Err(broken("not an EBML number"));
	}
	let mut value = if keep { u64::from(byte[0]) } else { u64::from(byte[0]) & ((1 << (8 - length)) - 1) };
	for _ in 1..length {
		reader.read_exact(&mut byte)?;
		value = value << 8 | u64::from(byte[0]);
	}
	Ok((value, length))
}

fn header(reader: &mut impl Read) -> Result<(u32, u64)> {
	let id = u32::try_from(number(reader, true)?.0).map_err(|_| broken("element id too long"))?;
	Ok((id, number(reader, false)?.0))
}

/** The elements inside `data`; stops at the first damaged one. */
fn children(mut data: &[u8]) -> impl Iterator<Item = (u32, &[u8])> {
	std::iter::from_fn(move || {
		let (id, size) = header(&mut data).ok()?;
		let (body, rest) = data.split_at_checked(usize::try_from(size).ok()?)?;
		data = rest;
		Some((id, body))
	})
}

fn uint(data: &[u8]) -> u64 {
	data.iter().fold(0, |value, &byte| value << 8 | u64::from(byte))
}

fn float(data: &[u8]) -> f64 {
	match data.len() {
		4 => f64::from(f32::from_bits(uint(data) as u32)),
		8 => f64::from_bits(uint(data)),
		_ => 0.0,
	}
}

/** The frames packed into one block, after its track number, time and flags. */
fn frames(flags: u8, mut data: &[u8]) -> Result<Vec<&[u8]>> {
	let lacing = flags >> 1 & 3;
	if lacing == 0 {
		return Ok(vec![data]);
	}
	let mut byte = [0];
	data.read_exact(&mut byte)?;
	let more = usize::from(byte[0]);
	let mut sizes = Vec::with_capacity(more);
	match lacing {
		// all the same size
		2 => sizes = vec![data.len() / (more + 1); more],
		// sizes as sums of 255
		1 => {
			for _ in 0..more {
				let mut size = 0;
				loop {
					data.read_exact(&mut byte)?;
					size += usize::from(byte[0]);
					if byte[0] != 255 {
						break;
					}
				}
				sizes.push(size);
			}
		}
		// the first size, then differences
		_ => {
			let mut size = 0;
			for i in 0..more {
				let (value, length) = number(&mut data, false)?;
				size = if i == 0 { value as i64 } else { size + value as i64 - ((1 << (7 * length - 1)) - 1) };
				sizes.push(usize::try_from(size).map_err(|_| broken("negative frame size"))?);
			}
		}
	}
	let mut frames = Vec::with_capacity(more + 1);
	for size in sizes {
		let (frame, rest) = data.split_at_checked(size).ok_or_else(|| broken("frame past its block"))?;
		frames.push(frame);
		data = rest;
	}
	frames.push(data);
	Ok(frames)
}

fn track(data: &[u8]) -> Track {
	let mut track = Track::default();
	for (id, body) in children(data) {
		match id {
			0xD7 => track.number = uint(body),
			0x83 => track.kind = uint(body),
			0x86 => track.codec = String::from_utf8_lossy(body).into_owned(),
			0x63A2 => track.setup = body.to_vec(),
			0x6D80 => track.packed = true,
			0xE1 => track.rate = children(body).find(|child| child.0 == 0xB5).map_or(8000, |child| float(child.1) as u32),
			_ => {}
		}
	}
	track
}

impl Mkv {
	pub fn open(path: &Path) -> Result<Self> {
		// large enough to skip most video frames without another read, which matters on a network drive
		let mut reader = BufReader::with_capacity(1024 * 1024, File::open(path)?);
		let (_, size) = header(&mut reader)?;
		reader.seek_relative(i64::try_from(size).map_err(|_| broken("header too long"))?)?;
		if header(&mut reader)?.0 != SEGMENT {
			return Err(broken("not an MKV file"));
		}
		let base = reader.stream_position()?;
		let (mut info, mut tracks, mut cues) = (Vec::new(), Vec::new(), Vec::new());
		let mut elsewhere = Vec::new();
		let mut take = |reader: &mut BufReader<File>, elsewhere: &mut Vec<u64>| -> Result<bool> {
			let (id, size) = header(reader)?;
			if id == CLUSTER {
				return Ok(false);
			}
			if !matches!(id, SEEK_HEAD | INFO | TRACKS | CUES) {
				reader.seek_relative(i64::try_from(size).map_err(|_| broken("element too long"))?)?;
				return Ok(true);
			}
			if size > MAX_HEADER {
				return Err(broken("header too long"));
			}
			let mut body = vec![0; size as usize];
			reader.read_exact(&mut body)?;
			match id {
				INFO => info = body,
				TRACKS => tracks = body,
				CUES => cues = body,
				_ => elsewhere.extend(children(&body).filter(|child| child.0 == 0x4DBB).filter_map(|(_, entry)| {
					let wanted = children(entry).any(|(id, body)| id == 0x53AB && matches!(uint(body) as u32, SEEK_HEAD | INFO | TRACKS | CUES));
					children(entry).find(|child| wanted && child.0 == 0x53AC).map(|child| uint(child.1))
				})),
			}
			Ok(true)
		};
		// everything before the first cluster, then what the seek head lists behind them (usually the index)
		while take(&mut reader, &mut elsewhere)? {}
		let read_to = reader.stream_position()?;
		for position in elsewhere.clone().into_iter().map(|position| base + position).filter(|&position| position > read_to) {
			reader.seek(SeekFrom::Start(position))?;
			take(&mut reader, &mut elsewhere)?;
		}

		let field = |id| children(&info).find(|child| child.0 == id).map(|child| child.1);
		let scale = field(0x2A_D7B1).map_or(1_000_000, uint) as f64 / 1e9;
		let duration = field(0x4489).map_or(0.0, float) * scale;
		let tracks: Vec<Track> = children(&tracks).filter(|child| child.0 == 0xAE).map(|child| track(child.1)).collect();
		let video = tracks.iter().find(|track| track.kind == 1).map_or(0, |track| track.number);
		let audio = tracks.iter().find(|track| track.kind == 2).ok_or_else(|| broken("no sound"))?;
		let mut index = Vec::new();
		for (_, point) in children(&cues).filter(|child| child.0 == 0xBB) {
			let time = children(point).find(|child| child.0 == 0xB3).map_or(0, |child| uint(child.1)) as f64 * scale;
			for (_, place) in children(point).filter(|child| child.0 == 0xB7) {
				let field = |id| children(place).find(|child| child.0 == id).map_or(0, |child| uint(child.1));
				if field(0xF7) == video {
					index.push(Cue { time, cluster: base.saturating_add(field(0xF1)) });
				}
			}
		}
		if index.is_empty() {
			return Err(broken("no index"));
		}
		if !(duration > 0.0 && duration <= MAX_DURATION) {
			return Err(broken("impossible length"));
		}
		if !(8000..=192_000).contains(&audio.rate) {
			return Err(broken("impossible sample rate"));
		}
		Ok(Self { duration, cues: index, scale, audio: audio.clone(), reader })
	}

	/** The sound between two times, both in seconds. */
	pub fn audio(&mut self, from: f64, to: f64) -> Result<Pcm> {
		// shortcut: AAC only (what the web releases use), add symphonia's other decoders when a library needs them
		if !self.audio.codec.starts_with("A_AAC") || self.audio.packed {
			return Err(Error::new(ErrorKind::Unsupported, format!("sound format {}", self.audio.codec)));
		}
		let mut setup = CodecParameters::new();
		setup.for_codec(CODEC_TYPE_AAC).with_sample_rate(self.audio.rate).with_extra_data(self.audio.setup.clone().into_boxed_slice());
		let mut decoder = AacDecoder::try_new(&setup, &DecoderOptions::default()).map_err(|error| Error::new(ErrorKind::Unsupported, error))?;
		let mut pcm = Pcm { start: -1.0, rate: self.audio.rate, samples: Vec::with_capacity(((to - from) * f64::from(self.audio.rate)) as usize) };

		let cue = self.cues.partition_point(|cue| cue.time <= from).saturating_sub(1);
		self.reader.seek(SeekFrom::Start(self.cues[cue].cluster))?;
		let mut cluster_time = 0;
		loop {
			let (id, size) = match header(&mut self.reader) {
				Err(error) if error.kind() == ErrorKind::UnexpectedEof => break,
				other => other?,
			};
			match id {
				// their content follows as elements of its own
				CLUSTER | 0xA0 => {}
				0xE7 => {
					let mut body = vec![0; size.min(8) as usize];
					self.reader.read_exact(&mut body)?;
					cluster_time = uint(&body) as i64;
				}
				0xA3 | 0xA1 => {
					let (track, length) = number(&mut self.reader, false)?;
					let mut head = [0; 3];
					self.reader.read_exact(&mut head)?;
					let time = (cluster_time + i64::from(i16::from_be_bytes([head[0], head[1]]))) as f64 * self.scale;
					let left = size.checked_sub(u64::from(length) + 3).filter(|&left| left < MAX_HEADER).ok_or_else(|| broken("damaged block"))?;
					let wanted = track == self.audio.number;
					// only the sound says when it is over: video frames are stored out of order, some ahead of it
					if wanted && time > to {
						break;
					}
					if !wanted || time < from {
						self.reader.seek_relative(left as i64)?;
						continue;
					}
					let mut body = vec![0; left as usize];
					self.reader.read_exact(&mut body)?;
					if pcm.start < 0.0 {
						pcm.start = time;
					}
					for frame in frames(head[2], &body)? {
						// a damaged frame leaves a gap of its own length, so later times stay right
						match decoder.decode(&Packet::new_from_slice(0, 0, 1024, frame)) {
							Ok(decoded) => {
								let channels = decoded.spec().channels.count().max(1);
								let mut samples = SampleBuffer::<i16>::new(decoded.capacity() as u64, *decoded.spec());
								samples.copy_interleaved_ref(decoded);
								pcm.samples.extend(samples.samples().chunks(channels).map(|all| (all.iter().map(|&one| i32::from(one)).sum::<i32>() / channels as i32) as i16));
							}
							Err(_) => pcm.samples.extend([0; 1024]),
						}
					}
				}
				_ => self.reader.seek_relative(i64::try_from(size).map_err(|_| broken("element too long"))?)?,
			}
		}
		if pcm.samples.is_empty() {
			return Err(broken("no sound in this range"));
		}
		Ok(pcm)
	}
}

#[cfg(test)]
mod tests {
	use super::*;

	/** 20 s of video with sound: silence, then a tone from 8 s on */
	const CLIP: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/clip.mkv");

	#[test]
	fn reads_the_sound_of_a_real_file() {
		let mut clip = Mkv::open(Path::new(CLIP)).unwrap();
		assert!((clip.duration - 20.0).abs() < 0.2, "{}", clip.duration);
		let pcm = clip.audio(6.0, 12.0).unwrap();
		assert!((pcm.start - 6.0).abs() < 0.2 && pcm.rate == 8000, "{} {}", pcm.start, pcm.rate);
		assert!((pcm.samples.len() as f64 / 8000.0 - 6.0).abs() < 0.3, "{}", pcm.samples.len());
		let tone = pcm.samples.iter().position(|sample| sample.abs() > 500).unwrap();
		assert!((pcm.start + tone as f64 / 8000.0 - 8.0).abs() < 0.2, "{tone}");
		assert!(clip.audio(18.0, 20.0).unwrap().samples.iter().any(|sample| sample.abs() > 500));
	}

	#[test]
	fn a_damaged_file_is_an_error() {
		let clip = std::fs::read(CLIP).unwrap();
		let folder = tempfile::tempdir().unwrap();
		let open = |bytes: &[u8]| {
			let path = folder.path().join("damaged.mkv");
			std::fs::write(&path, bytes).unwrap();
			Mkv::open(&path)
		};
		let at = clip.windows(3).position(|bytes| bytes == [0x44, 0x89, 0x88]).unwrap() + 3;
		for duration in [1e300, f64::NAN, -1.0] {
			let mut bytes = clip.clone();
			bytes[at..at + 8].copy_from_slice(&duration.to_be_bytes());
			assert!(open(&bytes).is_err(), "{duration}");
		}
		assert!(open(&clip[..clip.len() / 2]).is_err());
		assert!(open(b"").is_err());
	}

	#[test]
	fn reads_ebml_numbers_and_elements() {
		assert_eq!(number(&mut &[0x81][..], false).unwrap(), (1, 1));
		assert_eq!(number(&mut &[0x40, 0x02][..], false).unwrap(), (2, 2));
		assert_eq!(number(&mut &[0x1F, 0x43, 0xB6, 0x75][..], true).unwrap().0, u64::from(CLUSTER));
		assert!(number(&mut &[0x00][..], false).is_err());
		// the second element claims more bytes than there are
		let data = [0xD7, 0x81, 5, 0x83, 0x88, 1];
		assert_eq!(children(&data).collect::<Vec<_>>(), vec![(0xD7, &[5][..])]);
	}

	#[test]
	fn splits_every_kind_of_packed_block() {
		let expected: Vec<&[u8]> = vec![&[1, 1], &[2, 2, 2], &[3]];
		assert_eq!(frames(0, &[1, 2]).unwrap(), vec![&[1, 2][..]]);
		assert_eq!(frames(2, &[2, 2, 3, 1, 1, 2, 2, 2, 3]).unwrap(), expected);
		// second size as a difference of +1: 0x80 | (1 + 63)
		assert_eq!(frames(6, &[2, 0x82, 0xC0, 1, 1, 2, 2, 2, 3]).unwrap(), expected);
		assert_eq!(frames(4, &[1, 1, 1, 2, 2]).unwrap(), vec![&[1, 1][..], &[2, 2]]);
		assert!(frames(2, &[1, 9, 1]).is_err());
	}
}
