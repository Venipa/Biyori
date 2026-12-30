/**
 * Runs a scan and drops the progress that arrives after it ended. hana queues progress separately from the result,
 * so its last "match" update can come in late and would put the finished job back into the activity center.
 */
export async function withLiveProgress<P, R>(run: (report: (progress: P) => void) => Promise<R>, onProgress: (progress: P) => void): Promise<R> {
	let live = true;
	try {
		return await run((progress) => {
			if (live) {
				onProgress(progress);
			}
		});
	} finally {
		live = false;
	}
}
