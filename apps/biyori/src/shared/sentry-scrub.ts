// Bearer values may span pasted line breaks, which appear as literal "\n" inside the JSON text.
const BEARER = /Bearer(?:\s|\\n)+(?:[\w\-.~+/=]|\\n)+/g;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const TOKEN_PARAM = /\b(access_token|refresh_token|code|token)=[^&\s"#\\]+/g;

/** Removes access tokens from an event before it leaves the app. */
export function scrubSentryEvent<T>(event: T): T {
	const json = JSON.stringify(event).replace(BEARER, "Bearer [Filtered]").replace(JWT, "[Filtered]").replace(TOKEN_PARAM, "$1=[Filtered]");
	return JSON.parse(json) as T;
}
