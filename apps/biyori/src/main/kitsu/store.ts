import { createTokenStore, type ServiceAuth } from "../accounts/token-store";
import { KitsuApiError } from "./client";
import { refreshKitsuToken } from "./oauth";

export type KitsuAuth = ServiceAuth;

export const {
	read: readKitsuAuth,
	write: writeKitsuAuth,
	withToken: withKitsuToken,
} = createTokenStore({ service: "kitsu", label: "Kitsu", scoreFormat: "POINT_10_DECIMAL", refresh: (token) => refreshKitsuToken(token), ApiError: KitsuApiError });
