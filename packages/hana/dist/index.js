const { existsSync } = require("node:fs");
const { join } = require("node:path");

function bindingName() {
	const { platform, arch } = process;
	if (platform === "win32") {
		return `hana.win32-${arch}-msvc.node`;
	}
	if (platform === "darwin") {
		return `hana.darwin-${arch}.node`;
	}
	if (platform === "linux") {
		return `hana.linux-${arch}-gnu.node`;
	}
	throw new Error(`Hana has no native binding for ${platform}-${arch}`);
}

function loadNative() {
	const file = join(__dirname, bindingName());
	if (!existsSync(file)) {
		throw new Error(`Hana native binding missing: ${file}. Run bun run --cwd packages/hana build`);
	}
	return require(file);
}

/** @type {ReturnType<typeof loadNative> | null} */
let native = null;

function binding() {
	if (!native) {
		native = loadNative();
	}
	return native;
}

function toError(error) {
	if (error instanceof Error) {
		return error;
	}
	return new Error(String(error));
}

class Hana {
	async parse(input) {
		try {
			return await binding().parse(input);
		} catch (error) {
			throw toError(error);
		}
	}

	async parseTogether(input) {
		try {
			return await binding().parseTogether(input);
		} catch (error) {
			throw toError(error);
		}
	}

	async scan(input, onProgress) {
		try {
			const progress =
				typeof onProgress === "function"
					? (err, update) => {
							if (!err) {
								onProgress(update);
							}
						}
					: undefined;
			return await binding().scan(input, progress);
		} catch (error) {
			throw toError(error);
		}
	}

	/** Replaces the process-wide candidate set; resolves to the new generation number. */
	async setCandidates(input) {
		try {
			return await binding().setCandidates(input);
		} catch (error) {
			throw toError(error);
		}
	}

	/** Similar titles for a parsed file title, from the stored candidates. */
	async rank(input) {
		try {
			return await binding().rank(input);
		} catch (error) {
			throw toError(error);
		}
	}

	/** Typed-query search over the stored candidates. */
	async search(input) {
		try {
			return await binding().search(input);
		} catch (error) {
			throw toError(error);
		}
	}

	async findEpisode(input) {
		try {
			return await binding().findEpisode(input);
		} catch (error) {
			throw toError(error);
		}
	}

	async nowPlaying(input) {
		try {
			return await binding().nowPlaying(input);
		} catch (error) {
			throw toError(error);
		}
	}

	async match(input) {
		try {
			return await binding().match(input);
		} catch (error) {
			throw toError(error);
		}
	}

	async recognize(input) {
		try {
			return await binding().recognize(input);
		} catch (error) {
			throw toError(error);
		}
	}

	/** Sound of an episode's first and last minutes, to store and compare; null when it is no MKV with AAC sound. Reads for seconds. */
	async episodeSound(path) {
		return binding().episodeSound(path);
	}

	/** Opening and ending of an episode; `others` are of the same show, nearest first. */
	async findSections(episode, others) {
		return binding().findSections(episode, others);
	}

	/** Recursive watch; network drives and failed native watchers fall back to polling. */
	watch(roots, pollIntervalMs, onEvent) {
		const watcher = new (binding().LibraryWatcher)(roots, pollIntervalMs, (err, event) => {
			if (!err) {
				onEvent(event);
			}
		});
		return { close: () => watcher.close() };
	}}

const hana = new Hana();

function readVersion() {
	try {
		const native = binding();
		const value = typeof native.version === "function" ? native.version() : native.version;
		if (typeof value === "string" && value) {
			return value;
		}
	} catch {
		// addon missing in unit tests
	}
	return require("../package.json").version;
}

const version = readVersion();

function playerMarkers() {
	try {
		const native = binding();
		const value = native.playerMarkers();
		if (Array.isArray(value) && value.length) {
			return value;
		}
	} catch {
		// addon missing in unit tests
	}
	return [];
}

/** macOS: true when Screen Recording is granted, and asks for it once while undecided. Elsewhere true. */
function requestScreenCapture() {
	return binding().requestScreenCapture();
}

/** macOS: trackpad scroll phases (began / ended / cancelled) of this app; a no-op elsewhere. Call from the main process. */
function watchScrollGestures(onPhase) {
	const monitor = new (binding().ScrollGestureMonitor)((err, event) => {
		if (!err) {
			onPhase(event);
		}
	});
	return { close: () => monitor.close() };
}

module.exports = { Hana, hana, version, playerMarkers, requestScreenCapture, watchScrollGestures };
