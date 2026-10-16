"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

export type ThemeMode = "light" | "dark";

const subscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

type ThemeToggleProps = {
	className: string;
	iconClassName?: string;
	showLabel?: boolean;
};

export default function ThemeToggle({
	className,
	iconClassName = "size-5",
	showLabel = false,
}: ThemeToggleProps) {
	const { resolvedTheme, setTheme } = useTheme();
	const mounted = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

	const isDark = mounted && resolvedTheme === "dark";
	const nextTheme: ThemeMode = isDark ? "light" : "dark";

	return (
		<button
			aria-label={`Switch to ${nextTheme} mode`}
			className={className}
			onClick={() => setTheme(nextTheme)}
			title={`Switch to ${nextTheme} mode`}
			type="button"
		>
			{isDark ? <Moon className={iconClassName} /> : <Sun className={iconClassName} />}
			{showLabel && <span>{isDark ? "Dark mode" : "Light mode"}</span>}
		</button>
	);
}
