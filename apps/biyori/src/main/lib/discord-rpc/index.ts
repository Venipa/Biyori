import { randomUUID } from "node:crypto";
import EventEmitter from "node:events";
import type { DiscordActivity } from "./discord-rpc";
import IPCClient, { OPCode } from "./ipc";
import { getIPCPath } from "./ipc-path";

const PROCESS_PID = process.pid ?? 0;
const MAX_CONNECTION_ITERATIONS = 10;

function stringLimit(str: string, limit: number, minimum: number) {
	if (str.length > limit) {
		return `${str.substring(0, limit - 3)}...`;
	}
	if (str.length < minimum) {
		return str.padEnd(minimum, "\u200b");
	}
	return str;
}

/** Discord rejects activity text over 128 characters. */
function limitActivityText(activity: DiscordActivity) {
	if (activity.details) {
		activity.details = stringLimit(activity.details, 128, 2);
	}
	if (activity.state) {
		activity.state = stringLimit(activity.state, 128, 2);
	}
	if (activity.assets) {
		if (activity.assets.large_text) {
			activity.assets.large_text = stringLimit(activity.assets.large_text, 128, 2);
		}
		if (activity.assets.small_text) {
			activity.assets.small_text = stringLimit(activity.assets.small_text, 128, 2);
		}
	}
	return activity;
}

export default class DiscordClient extends EventEmitter {
	private clientId: string | null = null;
	private connectionPromise: Promise<void> | null = null;
	private ipcClient = new IPCClient();
	private connected = false;
	private destroyed = false;
	private abortConnect = false;
	private lastSent: string | null = null;

	get isConnected() {
		return this.connected && !this.destroyed;
	}

	constructor(clientId: string) {
		super();
		this.clientId = clientId;
	}

	public connect() {
		if (this.destroyed) {
			return Promise.reject(new Error("DiscordClient destroyed"));
		}
		if (this.connected) {
			return Promise.resolve();
		}
		if (this.connectionPromise) {
			return this.connectionPromise;
		}

		this.abortConnect = false;
		this.ipcClient.removeAllListeners();

		this.connectionPromise = new Promise((resolve, reject) => {
			void (async () => {
				let id = 0;
				while (id < MAX_CONNECTION_ITERATIONS) {
					if (this.abortConnect || this.destroyed) {
						this.connectionPromise = null;
						reject(new Error("DiscordClient connect aborted"));
						return;
					}
					try {
						await new Promise<void>((ipcResolve, ipcReject) => {
							const ipcPath = getIPCPath(id);
							this.ipcClient.once("close", () => {
								this.ipcClient.removeAllListeners();
								ipcReject(new Error("closed"));
							});
							this.ipcClient.once("error", () => {
								/* wait for close */
							});
							this.ipcClient.once("connect", () => {
								this.ipcClient.removeAllListeners();
								ipcResolve();
							});
							this.ipcClient.connect(ipcPath);
						});

						if (this.abortConnect || this.destroyed) {
							this.ipcClient.destroy();
							this.connectionPromise = null;
							reject(new Error("DiscordClient connect aborted"));
							return;
						}

						this.connected = true;
						this.lastSent = null;
						this.ipcClient.send(
							{
								v: 1,
								client_id: this.clientId,
							},
							OPCode.HANDSHAKE,
						);
						this.emit("connect");

						this.ipcClient.on("close", () => {
							this.connected = false;
							this.emit("close");
						});
						this.ipcClient.on("error", (error) => {
							this.emit("error", error);
						});
						this.ipcClient.on("data", (payload: { op: OPCode; json: unknown }) => {
							if (payload?.op === OPCode.PING) {
								this.ipcClient.send(payload.json, OPCode.PONG);
							}
						});

						this.connectionPromise = null;
						resolve();
						return;
					} catch {
						id += 1;
					}
				}

				this.connectionPromise = null;
				reject(new Error("Failed to connect to Discord IPC"));
			})();
		});

		return this.connectionPromise;
	}

	public close() {
		this.abortConnect = true;
		this.connectionPromise = null;
		if (this.connected) {
			this.ipcClient.once("close", () => {
				this.ipcClient.removeAllListeners();
			});
			this.ipcClient.close();
		}
		this.connected = false;
	}

	public destroy() {
		this.abortConnect = true;
		this.destroyed = true;
		this.connected = false;
		this.connectionPromise = null;
		this.removeAllListeners();
		this.ipcClient.destroy();
	}

	public setActivity(activity: DiscordActivity) {
		if (!this.isConnected) {
			return;
		}
		// Discord allows about 5 updates per 20 s: an unchanged activity would use them up
		limitActivityText(activity);
		const sent = JSON.stringify(activity);
		if (sent === this.lastSent) {
			return;
		}
		this.lastSent = sent;
		try {
			this.ipcClient.send({
				cmd: "SET_ACTIVITY",
				args: {
					pid: PROCESS_PID,
					activity,
				},
				nonce: randomUUID(),
			});
		} catch {
			/* ignore */
		}
	}

	public clearActivity() {
		this.lastSent = null;
		if (!this.isConnected) {
			return;
		}
		try {
			this.ipcClient.send({
				cmd: "SET_ACTIVITY",
				args: {
					pid: PROCESS_PID,
				},
				nonce: randomUUID(),
			});
		} catch {
			/* ignore */
		}
	}
}
