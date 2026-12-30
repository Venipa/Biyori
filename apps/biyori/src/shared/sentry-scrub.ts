// Bearer values may span pasted line breaks, which appear as literal "\n" inside the JSON text.
const BEARER = /Bearer(?:\s|\\n)+(?:[\w\-.~+/=]|\\n)+/g;
const JWT = /eyJ[\w-]+\.[\w-]+\.[\w-]+/g;
const TOKEN_PARAM = /\b(access_token|refresh_token|code|token)=[^&\s"#\\]+/g;
// A service's user id is public and leads to the profile, so it counts as a name.
const USER_ID_PARAM = /(filter(?:\[|%5B)userId(?:\]|%5D)=)\d+/gi;
const ACCOUNT_KEY = /\b(anilist|myanimelist|kitsu):\d+/g;
// Profile pages, and avatar and banner files, whose names hold the id. "@me" names nobody.
const PROFILE_URL = /((?:anilist\.co|myanimelist\.net|kitsu\.(?:app|io)|backblazeb2\.com)(?:\/[\w.-]+)*?\/(?:users?|profile|userimages)\/)(?!@me\b)[^\s"\\?#&]+/g;

/** Removes access tokens and anything that identifies the account from an event before it leaves the app. */
export function scrubSentryEvent<T>(event: T): T {
	const json = JSON.stringify(event)
		.replace(BEARER, "Bearer [Filtered]")
		.replace(JWT, "[Filtered]")
		.replace(TOKEN_PARAM, "$1=[Filtered]")
		.replace(USER_ID_PARAM, "$1[Filtered]")
		.replace(ACCOUNT_KEY, "$1:[Filtered]")
		.replace(PROFILE_URL, "$1[Filtered]");
	return JSON.parse(json) as T;
}
