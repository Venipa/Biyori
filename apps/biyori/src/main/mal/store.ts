import { createTokenStore, type ServiceAuth } from "../accounts/token-store";
import { MalApiError } from "./client";
import { refreshMalToken } from "./oauth";

export type MalAuth = ServiceAuth;

export const {
	read: readMalAuth,
	write: writeMalAuth,
	withToken: withMalToken,
} = createTokenStore({ service: "myanimelist", label: "MyAnimeList", scoreFormat: "POINT_10", refresh: (token) => refreshMalToken(token), ApiError: MalApiError });
