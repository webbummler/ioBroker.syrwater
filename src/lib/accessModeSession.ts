import type { SyrDeviceAccessMode } from "./deviceCapabilities";

/** How long the SYR FACTORY access mode is reused before it is renewed. */
export const SYR_FACTORY_ACCESS_MODE_REFRESH_INTERVAL_MS = 30 * 60 * 1_000;

/**
 * Determines whether the device's required access mode must be set again.
 *
 * syr_connect refreshes ADM/(2)f (FACTORY) after 30 minutes. WAMO sets ADM/(1)
 * (SERVICE) around protected reads and clears it afterwards, so no 30-minute
 * SERVICE lifetime is assumed here.
 *
 * @param mode - Required access mode from the device profile
 * @param lastSetAt - Timestamp of the last successful access-mode request
 * @param now - Current timestamp
 * @returns True when the access mode must be set again
 */
export function shouldRefreshSyrAccessMode(
	mode: Exclude<SyrDeviceAccessMode, "none">,
	lastSetAt: number | undefined,
	now: number,
): boolean {
	if (mode === "service") {
		return true;
	}

	return (
		lastSetAt === undefined ||
		now < lastSetAt ||
		now - lastSetAt >= SYR_FACTORY_ACCESS_MODE_REFRESH_INTERVAL_MS
	);
}
