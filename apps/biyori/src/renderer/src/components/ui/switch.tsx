import { Switch as SwitchPrimitive } from "@base-ui/react/switch";
import { cn } from "@/mainview/lib/utils";

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
	return (
		<SwitchPrimitive.Root
			data-slot='switch'
			className={cn(
				"peer relative inline-flex h-4.5 w-7.5 shrink-0 items-center rounded-full bg-input p-0.5 transition-colors duration-150 outline-none after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:bg-primary",
				className,
			)}
			{...props}>
			<SwitchPrimitive.Thumb
				data-slot='switch-thumb'
				className='size-3.5 rounded-full bg-background transition-transform duration-150 ease-out data-checked:translate-x-3 motion-reduce:transition-none dark:bg-foreground dark:data-checked:bg-primary-foreground'
			/>
		</SwitchPrimitive.Root>
	);
}

export { Switch };
