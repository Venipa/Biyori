import { useTranslation } from "@biyori/translations/react";
import { type ComponentType, type ReactNode, useEffect, useId, useState } from "react";
import { desktopRpc } from "@/desktop-rpc";
import { Button } from "@/mainview/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/mainview/components/ui/dialog";
import { Field, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { trpc } from "@/mainview/trpc";

function InlineFooter({ children }: { children: ReactNode }) {
	return <div className='flex justify-end gap-2'>{children}</div>;
}

/** Kitsu has no browser login: the password is exchanged once for tokens in the main process and never stored. */
export function KitsuSignInForm({
	confirmLabel,
	onCancel,
	onDone,
	onPendingChange,
	header,
	Footer = InlineFooter,
}: {
	confirmLabel: string;
	onCancel: () => void;
	/** signed in without a relaunch (a switch relaunches the app instead) */
	onDone: () => void;
	onPendingChange?: (pending: boolean) => void;
	header?: ReactNode;
	Footer?: ComponentType<{ children: ReactNode }>;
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
				onDone();
				await utils.account.status.invalidate();
			}
		},
	});
	const pending = connect.isPending;
	useEffect(() => {
		onPendingChange?.(pending);
	}, [pending, onPendingChange]);
	const error = connect.error ? (connect.error.data?.code === "UNAUTHORIZED" ? t("settings.services.kitsuWrongLogin") : connect.error.message) : null;

	return (
		<form
			className='flex flex-col gap-4'
			onSubmit={(event) => {
				event.preventDefault();
				if (username.trim() && password) {
					connect.mutate({ username: username.trim(), password });
				}
			}}>
			{header}
			<Field>
				<FieldLabel htmlFor={userId}>{t("settings.services.kitsuIdentifier")}</FieldLabel>
				<Input id={userId} autoComplete='username' autoFocus value={username} disabled={pending} onChange={(event) => setUsername(event.target.value)} />
			</Field>
			<Field data-invalid={error ? true : undefined}>
				<FieldLabel htmlFor={passwordId}>{t("settings.services.kitsuPassword")}</FieldLabel>
				<Input
					id={passwordId}
					type='password'
					autoComplete='current-password'
					value={password}
					disabled={pending}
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
			<Footer>
				<Button type='button' variant='outline' disabled={pending} onClick={onCancel}>
					{t("common.cancel")}
				</Button>
				<Button type='submit' loading={pending} disabled={!username.trim() || !password}>
					{pending ? t("settings.services.kitsuSigningIn") : confirmLabel}
				</Button>
			</Footer>
		</form>
	);
}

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
	const [pending, setPending] = useState(false);
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				// a sign-in in flight finishes first
				if (pending && !next) {
					return;
				}
				onOpenChange(next);
			}}>
			<DialogContent className='sm:max-w-md'>
				<KitsuSignInForm
					confirmLabel={confirmLabel}
					onCancel={() => onOpenChange(false)}
					onDone={() => onOpenChange(false)}
					onPendingChange={setPending}
					Footer={DialogFooter}
					header={
						<DialogHeader>
							<DialogTitle>{title}</DialogTitle>
							{description ? <DialogDescription>{description}</DialogDescription> : null}
						</DialogHeader>
					}
				/>
			</DialogContent>
		</Dialog>
	);
}
