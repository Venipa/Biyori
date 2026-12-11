import Link from "fumadocs-core/link";
import { cn } from "@/lib/cn";
import { assetPath } from "@/lib/paths";
import { appName } from "@/lib/shared";

/** App logo plus the name; the brand of the floating pill and the curtain. */
export function Seal({ className, onClick }: { className?: string; onClick?: () => void }) {
	return (
		<Link href='/' onClick={onClick} className={cn("inline-flex items-center gap-2 rounded-full py-1 pe-2 text-[0.9375rem] font-bold", className)}>
			<img src={assetPath("/logo.svg")} alt='' width={28} height={28} className='size-7' />
			{appName}
		</Link>
	);
}
