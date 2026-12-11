import { useTranslation } from "@biyori/translations/react";
import { useEffect, useState } from "react";
import { KitsuSignInDialog } from "@/mainview/components/app/settings/kitsu-sign-in-dialog";
import { serviceLabel } from "@/mainview/components/app/shell/account-avatar";
import { Button } from "@/mainview/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/mainview/components/ui/dialog";
import { trpc } from "@/mainview/trpc";

/** Asks the user to sign in again when the active service rejected our credentials. */
export function ReauthDialog() {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const status = trpc.account.status.useQuery().data;
	const [dismissed, setDismissed] = useState(false);
	const [kitsuOpen, setKitsuOpen] = useState(false);
	const authorizeAnilist = trpc.anilist.authorize.useMutation();
	const connectMal = trpc.account.connectMal.useMutation();
	trpc.account.onReauth.useSubscription(undefined, {
		onData: () => {
			setDismissed(false);
			void utils.account.status.invalidate();
		},
	});
	const needsReauth = Boolean(status?.needsReauth);
	// a later outage must open the dialog again
	useEffect(() => {
		if (!needsReauth) {
			setDismissed(false);
		}
	}, [needsReauth]);

	if (!status) {
		return null;
	}
	const service = status.service;
	const label = serviceLabel(service);
	const pending = authorizeAnilist.isPending || connectMal.isPending;

	async function signIn(): Promise<void> {
		if (service === "kitsu") {
			setDismissed(true);
			setKitsuOpen(true);
			return;
		}
		await (service === "myanimelist" ? connectMal.mutateAsync() : authorizeAnilist.mutateAsync());
		setDismissed(true);
	}

	return (
		<>
			<Dialog
				open={needsReauth && !dismissed}
				onOpenChange={(open) => {
					if (!open && !pending) {
						setDismissed(true);
					}
				}}>
				<DialogContent className='sm:max-w-md'>
					<DialogHeader>
						<DialogTitle>{t("reauth.title", { service: label })}</DialogTitle>
						<DialogDescription>{t("reauth.description", { service: label })}</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button type='button' variant='outline' disabled={pending} onClick={() => setDismissed(true)}>
							{t("reauth.later")}
						</Button>
						<Button
							type='button'
							loading={pending}
							onClick={() => {
								void signIn();
							}}>
							{t("reauth.signIn")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<KitsuSignInDialog open={kitsuOpen} onOpenChange={setKitsuOpen} title={t("reauth.title", { service: label })} confirmLabel={t("reauth.signIn")} />
		</>
	);
}
