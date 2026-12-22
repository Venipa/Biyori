import type { ReactNode } from "react";
import { useSettingsPageCard } from "@/mainview/components/app/settings/settings-page-nav";
import { PanelBoundary } from "@/mainview/components/app/shared/panel-boundary";
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/mainview/components/ui/card";
import { FieldGroup } from "@/mainview/components/ui/field";
import { settingsCardElementId } from "@/mainview/lib/settings-nav";

type SettingsSectionCardProps = {
	id?: string;
	title: string;
	badge?: ReactNode;
	/** top right, such as the switch of the whole card */
	action?: ReactNode;
	description?: string;
	children: ReactNode;
	footer?: ReactNode;
};

export function SettingsSectionCard({ id, title, badge, action, description, children, footer }: SettingsSectionCardProps) {
	useSettingsPageCard(id, title);
	return (
		<Card id={id ? settingsCardElementId(id) : undefined} className={id ? "scroll-mt-16" : undefined}>
			<CardHeader>
				<CardTitle className={badge ? "flex items-center gap-2" : undefined}>
					{title}
					{badge}
				</CardTitle>
				{description ? <CardDescription>{description}</CardDescription> : null}
				{action ? <CardAction>{action}</CardAction> : null}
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
