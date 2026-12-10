import { loadAppSettings, subscribeSettings } from "../settings";
import { restartHttpServer } from "../share/http";
import { webhookSettingsChanged } from "../share/webhook";
import { Service } from "./service";

export default class HttpService extends Service {
	readonly name = "http";
	readonly order = 20;

	async onInit(): Promise<void> {
		const settings = loadAppSettings();
		restartHttpServer(settings);
		subscribeSettings((next) => {
			restartHttpServer(next);
			webhookSettingsChanged(next);
		});
	}
}
