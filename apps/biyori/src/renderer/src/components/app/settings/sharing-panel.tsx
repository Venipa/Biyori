import { Collapsible } from "@base-ui/react/collapsible";
import { useTranslation } from "@biyori/translations/react";
import { useStore } from "@tanstack/react-form";
import { ChevronRightIcon } from "lucide-react";
import { useId } from "react";
import { type WebhookEvent, webhookBody } from "@/lib/webhook-body";
import { DiscordPreview, DiscordStatus } from "@/mainview/components/app/settings/discord-preview";
import { SettingsCheckbox } from "@/mainview/components/app/settings/settings-checkbox";
import { SettingsFieldError } from "@/mainview/components/app/settings/settings-field-error";
import { useSettingsForm } from "@/mainview/components/app/settings/settings-form-context";
import { SettingsSectionCard } from "@/mainview/components/app/settings/settings-section-card";
import { SettingsSelect } from "@/mainview/components/app/settings/settings-select";
import { serviceLabel, useActiveService } from "@/mainview/components/app/shell/account-avatar";
import { Field, FieldDescription, FieldLabel } from "@/mainview/components/ui/field";
import { Input } from "@/mainview/components/ui/input";
import { ScrollArea } from "@/mainview/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/mainview/components/ui/tabs";
import { numberInputProps, textInputProps } from "@/mainview/lib/form-inputs";

export function SharingPanel() {
	const { t } = useTranslation();
	const presenceId = useId();
	const elapsedId = useId();
	const httpId = useId();
	const portId = useId();
	const clientId = useId();
	const webhookId = useId();
	const { form } = useSettingsForm();
	const buttonId = useId();
	const accountId = useId();
	const statusNameId = useId();
	const service = useActiveService();
	const presenceOn = useStore(form.store, (state) => state.values.updateRichPresence);

	return (
		<>
			<SettingsSectionCard title={t("settings.sharing.discordTitle")} description={t("settings.sharing.discordDescription")}>
				<div className='@container'>
					<div className='grid gap-4 @xl:grid-cols-[minmax(0,1fr)_18.75rem]'>
						<div className='flex flex-col gap-3'>
							<SettingsCheckbox name='updateRichPresence' id={presenceId} label={t("settings.sharing.updatePresence")} />
							{presenceOn ? <DiscordStatus /> : null}
							<form.Field name='discordStatusName'>
								{(field) => (
									<Field>
										<FieldLabel htmlFor={statusNameId}>{t("settings.sharing.statusName")}</FieldLabel>
										<SettingsSelect
											id={statusNameId}
											value={field.state.value === "app" ? "app" : "title"}
											onValueChange={(value) => field.handleChange(value as typeof field.state.value)}
											options={[
												{ value: "title", label: t("settings.sharing.statusNameTitle") },
												{ value: "app", label: t("settings.sharing.statusNameApp") },
											]}
										/>
									</Field>
								)}
							</form.Field>
							<SettingsCheckbox name='showElapsedTime' id={elapsedId} label={t("settings.sharing.elapsed")} />
							<SettingsCheckbox name='discordShowButton' id={buttonId} label={t("settings.sharing.showButton", { service: serviceLabel(service) })} />
							<FieldDescription className='-mt-2 pl-6'>{t("settings.sharing.showButtonHint")}</FieldDescription>
							<SettingsCheckbox name='discordShowAccount' id={accountId} label={t("settings.sharing.showAccount")} />
							<Collapsible.Root>
								<Collapsible.Trigger className='group flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground'>
									<ChevronRightIcon className='size-3.5 transition-transform duration-150 group-data-panel-open:rotate-90' />
									{t("settings.sharing.applicationId")}
								</Collapsible.Trigger>
								<Collapsible.Panel className='pt-2'>
									<Field>
										<FieldLabel htmlFor={clientId} className='sr-only'>
											{t("settings.sharing.applicationId")}
										</FieldLabel>
										<form.Field name='discordApplicationId'>
											{(field) => <Input id={clientId} placeholder={t("settings.sharing.applicationIdPlaceholder")} {...textInputProps(field)} />}
										</form.Field>
										<SettingsFieldError name='discordApplicationId' />
										<FieldDescription>{t("settings.sharing.applicationIdHint")}</FieldDescription>
									</Field>
								</Collapsible.Panel>
							</Collapsible.Root>
						</div>
						<DiscordPreview />
					</div>
				</div>
			</SettingsSectionCard>
			<SettingsSectionCard title={t("settings.sharing.httpTitle")} description={t("settings.sharing.httpDescription")}>
				<SettingsCheckbox name='enableHttp' id={httpId} label={t("settings.sharing.enableHttp")} />
				<Field>
					<FieldLabel htmlFor={portId}>{t("settings.sharing.port")}</FieldLabel>
					<form.Field name='httpPort'>{(field) => <Input id={portId} type='number' className='w-28' {...numberInputProps(field)} />}</form.Field>
					<SettingsFieldError name='httpPort' />
				</Field>
				<FieldDescription>{t("settings.sharing.httpHint")}</FieldDescription>
				<Field>
					<FieldLabel htmlFor={webhookId}>{t("settings.sharing.webhookUrl")}</FieldLabel>
					<form.Field name='webhookUrl'>{(field) => <Input id={webhookId} type='url' placeholder='https://example.com/hook' {...textInputProps(field)} />}</form.Field>
					<SettingsFieldError name='webhookUrl' />
					<FieldDescription>{t("settings.sharing.webhookHint")}</FieldDescription>
					<WebhookExamples />
				</Field>
			</SettingsSectionCard>
		</>
	);
}

const EXAMPLE_EVENTS: WebhookEvent[] = ["playing", "stopped", "updated"];
const EXAMPLE_ANIME = { id: 154587, title: "Sousou no Frieren", episodes: 28, coverUrl: "https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587.jpg" };
const EXAMPLE_NOW = new Date("2026-01-10T20:15:00Z");

// built with the same function the main process posts with, so the examples can't drift from the real payload
function exampleBody(event: WebhookEvent): string {
	const playing = event === "playing";
	const body = webhookBody({
		event,
		service: "anilist",
		anime: EXAMPLE_ANIME,
		entry: event === "stopped" ? undefined : { status: "Currently watching", progress: playing ? 6 : 7, rewatching: false, score: 9 },
		episode: playing ? 7 : undefined,
		now: EXAMPLE_NOW,
	});
	return JSON.stringify(body, null, 2);
}

function WebhookExamples() {
	const { t } = useTranslation();
	return (
		<Collapsible.Root>
			<Collapsible.Trigger className='group/ex inline-flex items-center gap-1 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground'>
				<ChevronRightIcon className='size-3.5 transition-transform group-data-[panel-open]/ex:rotate-90' />
				{t("settings.sharing.webhookExamples")}
			</Collapsible.Trigger>
			<Collapsible.Panel className='pt-2'>
				<Tabs defaultValue='playing'>
					<TabsList>
						{EXAMPLE_EVENTS.map((event) => (
							<TabsTrigger key={event} value={event} className='font-mono text-xs'>
								{event}
							</TabsTrigger>
						))}
					</TabsList>
					{EXAMPLE_EVENTS.map((event) => (
						<TabsContent key={event} value={event}>
							<ScrollArea className='max-h-64 rounded-md border bg-muted/40' viewportClassName='max-h-64'>
								<pre className='p-3 font-mono text-xs leading-5'>{exampleBody(event)}</pre>
							</ScrollArea>
						</TabsContent>
					))}
				</Tabs>
			</Collapsible.Panel>
		</Collapsible.Root>
	);
}
