import type { ReactNode } from "react";
import type { BooleanSetting } from "@/mainview/components/app/settings/settings-checkbox";
import { useSettingsPageCard } from "@/mainview/components/app/settings/settings-page-nav";
import { SettingsCardSwitch } from "@/mainview/components/app/settings/settings-switch";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/mainview/components/ui/card";
import { FieldGroup } from "@/mainview/components/ui/field";
import { settingsCardElementId } from "@/mainview/lib/settings-nav";

type SettingsSectionCardProps = {
	id?: string;
	title: string;
	badge?: ReactNode;
	/** the setting that turns the whole card on and off; the header becomes its switch */
	toggle?: BooleanSetting;
	description?: string;
	children: ReactNode;
	footer?: ReactNode;
};

export function SettingsSectionCard({ id, title, badge, toggle, description, children, footer }: SettingsSectionCardProps) {
	useSettingsPageCard(id, title);
	return (
		<Card id={id ? settingsCardElementId(id) : undefined} className={id ? "scroll-mt-16" : undefined}>
			<CardHeader>
				{toggle ? (
					<SettingsCardSwitch name={toggle} label={title} badge={badge} description={description} />
				) : (
					<>
						<CardTitle className={badge ? "flex items-center gap-2" : undefined}>
							{title}
							{badge}
						</CardTitle>
						{description ? <CardDescription>{description}</CardDescription> : null}
					</>
				)}
			</CardHeader>
			<CardContent>
				{/* one broken card must not unmount the whole form and its unsaved edits */}
				<PanelBoundary>
					<FieldGroup>{children}</FieldGroup>
				</PanelBoundary>
			</CardContent>
			{footer ? <CardFooter>{footer}</CardFooter> : null}
		</Card>
	);
}
