/** How long the SYR access mode is reused before it is renewed. */
export const SYR_ACCESS_MODE_REFRESH_INTERVAL_MS = 30 * 60 * 1_000;

/**
 * Determines whether the device's required access mode must be set again.
 *
 * The local API integration syr_connect renews ADM after 30 minutes. A caller must
 * pass undefined after a device is put to sleep or a polling request fails, because
 * either event may have invalidated the active access mode.
 *
 * @param lastSetAt - Timestamp of the last successful access-mode request
 * @param now - Current timestamp
 * @returns True when the access mode must be set again
 */
export function shouldRefreshSyrAccessMode(lastSetAt: number | undefined, now: number): boolean {
	return lastSetAt === undefined || now < lastSetAt || now - lastSetAt >= SYR_ACCESS_MODE_REFRESH_INTERVAL_MS;
}
