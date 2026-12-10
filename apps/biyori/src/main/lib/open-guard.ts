import { resolve } from "node:path";
import { pathUnderRoot } from "@biyori/recognition";

/** True when `path` (after resolving `..`) is one of `roots` or inside one. */
export function isPathInsideAny(path: string, roots: string[]): boolean {
	const target = resolve(path);
	return roots.some((root) => root.trim() !== "" && pathUnderRoot(target, resolve(root)));
}

/** Feed links are untrusted: only magnet and http(s) may reach the shell or a torrent client. */
export function isTorrentLink(link: string): boolean {
	return /^(magnet:|https?:\/\/)/i.test(link.trim());
}
