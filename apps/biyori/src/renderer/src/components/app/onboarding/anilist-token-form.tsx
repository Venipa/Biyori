import { useTranslation } from "@biyori/translations/react";
import { revalidateLogic, useForm } from "@tanstack/react-form";
import { type ReactNode, useId } from "react";
import { type AnilistTokenInput, anilistTokenSchema } from "@/lib/schemas/anilist-token";
import { Button } from "@/mainview/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/mainview/components/ui/field";
import { Textarea } from "@/mainview/components/ui/textarea";
import { cn } from "@/mainview/lib/utils";
import { trpc } from "@/mainview/trpc";

/** Paste-an-AniList-token form, shared by onboarding and Settings > Services. */
export function AnilistTokenForm({
	rows,
	hint,
	buttonEnd,
	className,
	onConnected,
}: {
	rows: number;
	hint?: ReactNode;
	buttonEnd?: boolean;
	className?: string;
	onConnected?: () => void;
}) {
	const { t } = useTranslation();
	const tokenId = useId();
	const utils = trpc.useUtils();
	const connect = trpc.anilist.connectWithToken.useMutation({
		onSuccess: async () => {
			form.reset();
			onConnected?.();
			await utils.anilist.status.invalidate();
		},
	});
	const form = useForm({
		defaultValues: { token: "" } as AnilistTokenInput,
		// RHF-like: validate on connect, then on every change
		validationLogic: revalidateLogic(),
		validators: { onDynamic: anilistTokenSchema },
		onSubmit: ({ value }) => {
			connect.mutate(anilistTokenSchema.parse(value));
		},
	});

	return (
		<div className={cn("flex w-full flex-col gap-3", className)}>
			<form.Field name='token'>
				{(field) => {
					const invalid = field.state.meta.errors.length > 0;
					return (
						<Field data-invalid={invalid || undefined}>
							<FieldLabel htmlFor={tokenId}>{t("onboarding.accessToken")}</FieldLabel>
							<Textarea
								id={tokenId}
								rows={rows}
								placeholder={t("onboarding.tokenPlaceholder")}
								aria-invalid={invalid || undefined}
								name={field.name}
								value={typeof field.state.value === "string" ? field.state.value : ""}
								onBlur={field.handleBlur}
								onChange={(event) => {
									field.handleChange(event.target.value);
								}}
							/>
							<FieldError errors={field.state.meta.errors as Array<{ message?: string }>} />
						</Field>
					);
				}}
			</form.Field>
			<div className={cn("flex", buttonEnd && "justify-end")}>
				<Button
					type='button'
					disabled={connect.isPending}
					onClick={() => {
						void form.handleSubmit();
					}}>
					{t("onboarding.connect")}
				</Button>
			</div>
			{hint}
			{connect.error ? <p className='text-sm text-destructive'>{connect.error.message}</p> : null}
		</div>
	);
}
