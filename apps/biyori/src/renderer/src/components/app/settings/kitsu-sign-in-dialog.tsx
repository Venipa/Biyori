import { useTranslation } from "@biyori/translations/react";
import { useId, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { Button } from "@/mainview/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/mainview/components/ui/dialog";
import { Field, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { trpc } from "@/mainview/trpc";

/** Kitsu has no browser login: the password is exchanged once for tokens in the main process and never stored. */
export function KitsuSignInDialog({
	open,
	onOpenChange,
	title,
	description,
	confirmLabel,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description?: string;
	confirmLabel: string;
}) {
	const { t } = useTranslation();
	const utils = trpc.useUtils();
	const userId = useId();
	const passwordId = useId();
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const connect = trpc.account.connectKitsu.useMutation({
		onSuccess: async (result) => {
			setPassword("");
			if (!result.relaunching) {
				onOpenChange(false);
				await utils.account.status.invalidate();
			}
		},
	});
	const error = connect.error ? (connect.error.data?.code === "UNAUTHORIZED" ? t("settings.services.kitsuWrongLogin") : connect.error.message) : null;

	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (connect.isPending && !next) {
					return;
				}
				if (!next) {
					setPassword("");
					connect.reset();
				}
				onOpenChange(next);
			}}>
			<DialogContent className='sm:max-w-md'>
				<form
					className='flex flex-col gap-4'
					onSubmit={(event) => {
						event.preventDefault();
						if (username.trim() && password) {
							connect.mutate({ username: username.trim(), password });
						}
					}}>
					<DialogHeader>
						<DialogTitle>{title}</DialogTitle>
						{description ? <DialogDescription>{description}</DialogDescription> : null}
					</DialogHeader>
					<Field>
						<FieldLabel htmlFor={userId}>{t("settings.services.kitsuIdentifier")}</FieldLabel>
						<Input id={userId} autoComplete='username' autoFocus value={username} disabled={connect.isPending} onChange={(event) => setUsername(event.target.value)} />
					</Field>
					<Field data-invalid={error ? true : undefined}>
						<FieldLabel htmlFor={passwordId}>{t("settings.services.kitsuPassword")}</FieldLabel>
						<Input
							id={passwordId}
							type='password'
							autoComplete='current-password'
							value={password}
							disabled={connect.isPending}
							aria-invalid={error ? true : undefined}
							onChange={(event) => setPassword(event.target.value)}
						/>
						{error ? <p className='text-sm text-destructive'>{error}</p> : null}
					</Field>
					<p className='text-xs text-muted-foreground'>
						{t("settings.services.kitsuSocialHint")}{" "}
						<button
							type='button'
							className='underline underline-offset-2 hover:text-foreground'
							onClick={() => {
								void desktopRpc.request.openExternal({ url: "https://kitsu.app/settings" });
							}}>
							{t("settings.services.kitsuSetPassword")}
						</button>
					</p>
					<p className='text-xs text-muted-foreground'>{t("settings.services.kitsuPasswordNote")}</p>
					<DialogFooter>
						<Button type='button' variant='outline' disabled={connect.isPending} onClick={() => onOpenChange(false)}>
							{t("common.cancel")}
						</Button>
						<Button type='submit' loading={connect.isPending} disabled={!username.trim() || !password}>
							{connect.isPending ? t("settings.services.kitsuSigningIn") : confirmLabel}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
