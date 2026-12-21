import * as Sentry from "@sentry/electron/renderer";
import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { scrubSentryEvent } from "../../shared/sentry-scrub";
import { ipcTrpc } from "./desktop-rpc";
import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import "./index.css";
import { initTheme } from "./lib/theme";
import { router } from "./router";
import { TrpcProvider } from "./trpc-provider";

Sentry.init({ beforeSend: scrubSentryEvent, beforeBreadcrumb: scrubSentryEvent });

initTheme();

// `void mutation.mutateAsync()` without a catch would otherwise fail silently
window.addEventListener("unhandledrejection", (event) => {
	if (event.reason instanceof Error && event.reason.name === "AbortError") {
		return;
	}
	const message = event.reason instanceof Error ? event.reason.message : String(event.reason);
	void ipcTrpc.activity.reportError.mutate({ message: message.slice(0, 500) }).catch(() => undefined);
});

const rootEl = document.getElementById("root");
if (!rootEl) {
	throw new Error("Missing #root");
}

createRoot(rootEl).render(
	<StrictMode>
		<TrpcProvider>
			<div className='relative flex h-full min-h-0 flex-1 flex-col overflow-hidden'>
				<RouterProvider router={router} />
			</div>
		</TrpcProvider>
	</StrictMode>,
);
