export const VIDEO_EXT = /^(mkv|mp4|avi|ogm|wmv|flv|ts|m2ts|webm|mov|mpg|mpeg)$/i;

/** Mirrors player-markers.txt, which hana compiles in; the test keeps both in sync. */
export const PLAYER_MARKERS = ["mpv.net", "mpv", "vlc media player", "vlc", "mpc-hc64", "mpc-hc", "mpc-be", "potplayer", "kmplayer", "gom player"] as const;
