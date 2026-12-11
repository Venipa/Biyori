import { useTranslation } from "@biyori/translations/react";
import { useRouterState } from "@tanstack/react-router";
import { CircleAlertIcon } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/mainview/components/ui/button";

type BoundaryProps = { children: ReactNode; resetKey: string; message: string; retryLabel: string };

class Boundary extends Component<BoundaryProps, { error: Error | null }> {
	state: { error: Error | null } = { error: null };

	static getDerivedStateFromError(error: Error) {
		return { error };
	}

	componentDidCatch(error: Error, info: ErrorInfo) {
		console.error("panel crashed", error, info.componentStack);
	}

	componentDidUpdate(prev: BoundaryProps) {
		if (this.state.error && prev.resetKey !== this.props.resetKey) {
			this.setState({ error: null });
		}
	}

	render() {
		if (!this.state.error) {
			return this.props.children;
		}
		return (
			<div role='alert' className='flex h-full min-h-0 flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground'>
				<CircleAlertIcon className='size-5' />
				<p>{this.props.message}</p>
				<Button
					type='button'
					size='sm'
					variant='outline'
					onClick={() => {
						this.setState({ error: null });
					}}>
					{this.props.retryLabel}
				</Button>
			</div>
		);
	}
}

/** Keeps a crash in one panel from blanking the app; shows an inline error with Retry and resets on navigation. */
export function PanelBoundary({ children }: { children: ReactNode }) {
	const { t } = useTranslation();
	const href = useRouterState({ select: (state) => state.location.href });
	return (
		<Boundary resetKey={href} message={t("errorBoundary.message")} retryLabel={t("errorBoundary.retry")}>
			{children}
		</Boundary>
	);
}
