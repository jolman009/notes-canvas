// Roomful brand: the logo mark (a stack of notes, the front one with a face)
// and the wordmark (the "oo" drawn as two little notes).

export const BRAND_NAME = "Roomful";

export const BRAND_COLORS = {
	ink: "#1B1626",
	paper: "#FBF7EE",
	marigold: "#FFB224",
	marigoldShade: "#D9850B",
	coral: "#FF7A59",
	sky: "#7CC4FF",
} as const;

type BrandMarkProps = {
	className?: string;
	/** Colour of the eyes. Ink by default; it stays on the marigold note. */
	eyeColor?: string;
};

export function BrandMark({
	className = "h-8 w-8",
	eyeColor = BRAND_COLORS.ink,
}: BrandMarkProps) {
	return (
		<svg
			viewBox="0 0 64 64"
			className={className}
			aria-hidden="true"
			focusable="false"
		>
			<rect
				x="15"
				y="8"
				width="34"
				height="34"
				rx="7"
				fill={BRAND_COLORS.sky}
				transform="rotate(-16 32 25)"
			/>
			<rect
				x="15"
				y="12"
				width="34"
				height="34"
				rx="7"
				fill={BRAND_COLORS.coral}
				transform="rotate(9 32 29)"
			/>
			<g transform="rotate(-3 32 37)">
				<path
					d="M21 20h22a7 7 0 0 1 7 7v16L38 55H21a7 7 0 0 1-7-7V27a7 7 0 0 1 7-7z"
					fill={BRAND_COLORS.marigold}
				/>
				<path
					d="M50 43 38 55v-8a4 4 0 0 1 4-4z"
					fill={BRAND_COLORS.marigoldShade}
				/>
				<circle cx="26.5" cy="35" r="2.8" fill={eyeColor} />
				<circle cx="37.5" cy="35" r="2.8" fill={eyeColor} />
			</g>
		</svg>
	);
}

type WordmarkProps = {
	className?: string;
	/** Fill of the first "o" note. Use ink when the wordmark sits on marigold. */
	firstNoteColor?: string;
};

export function Wordmark({
	className = "text-xl",
	firstNoteColor = BRAND_COLORS.marigold,
}: WordmarkProps) {
	const note =
		"inline-block h-[0.5em] w-[0.5em] rounded-[0.12em] align-[0.02em] mx-[0.03em]";
	return (
		<span
			className={`font-display font-extrabold tracking-[-0.04em] leading-none whitespace-nowrap ${className}`}
		>
			<span className="sr-only">{BRAND_NAME}</span>
			<span aria-hidden="true">
				r
				<span
					className={`${note} -rotate-6`}
					style={{ backgroundColor: firstNoteColor }}
				/>
				<span
					className={`${note} rotate-[8deg]`}
					style={{ backgroundColor: BRAND_COLORS.coral }}
				/>
				mful
			</span>
		</span>
	);
}

/** Mark and wordmark side by side, used in page headers. */
export function BrandLockup({ className = "" }: { className?: string }) {
	return (
		<span className={`inline-flex items-center gap-2 ${className}`}>
			<BrandMark className="h-8 w-8" />
			<Wordmark className="text-[1.4rem]" />
		</span>
	);
}
