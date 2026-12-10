export function pathUnderRoot(filePath: string, root: string): boolean {
	if (!root) {
		return false;
	}
	const file = filePath.replaceAll("\\", "/").toLowerCase();
	const folder = root.replaceAll("\\", "/").toLowerCase().replace(/\/+$/, "");
	return Boolean(folder) && (file === folder || file.startsWith(`${folder}/`));
}
