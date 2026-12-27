/** A rejected token (not a rate limit or a missing entry) means the user must sign in again. A `refusable` action can answer 403 with a good token. */
export function rejectsToken(message: string, status: number, refusable = false): boolean {
	return status === 401 || (status === 403 && !refusable) || message === "Invalid token";
}
