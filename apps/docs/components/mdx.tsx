import { Image, type ImageProps } from "fumadocs-core/framework";
import defaultMdxComponents from "fumadocs-ui/mdx";
import type { MDXComponents } from "mdx/types";
import type { ImgHTMLAttributes } from "react";
import { ChapterMap } from "@/components/chapter-map";
import { Zoomable } from "@/components/zoomable";
import { cn } from "@/lib/cn";
import { assetPath } from "@/lib/paths";

type MdxImgProps = ImgHTMLAttributes<HTMLImageElement>;

function resolveMdxImageSrc(src: MdxImgProps["src"]): ImageProps["src"] {
	if (typeof src === "string") {
		if (src.length === 0) return undefined;
		if (/^(https?:|data:|blob:)/i.test(src)) return src;
		return assetPath(src);
	}

	// Static imports from the MDX compiler (typed loosely as img src).
	const value: unknown = src;
	if (value && typeof value === "object" && !(value instanceof Blob)) {
		return value as ImageProps["src"];
	}

	return undefined;
}

function MdxImage({ className, src, alt, ...props }: MdxImgProps) {
	const resolved = resolveMdxImageSrc(src);
	const image = <Image sizes='(max-width: 768px) 100vw, (max-width: 1200px) 70vw, 900px' {...props} src={resolved} alt={alt ?? ""} className={cn("rounded-lg", className)} />;
	// shortcut: only string paths zoom (all docs images today); static imports render plain
	if (typeof resolved !== "string") return image;
	return (
		<Zoomable src={resolved} alt={alt ?? ""} className='rounded-lg'>
			{image}
		</Zoomable>
	);
}

export function getMDXComponents(components?: MDXComponents): MDXComponents {
	return {
		...defaultMdxComponents,
		img: MdxImage,
		ChapterMap,
		...components,
	};
}

export const useMDXComponents = getMDXComponents;

declare global {
	type MDXProvidedComponents = ReturnType<typeof getMDXComponents>;
}
