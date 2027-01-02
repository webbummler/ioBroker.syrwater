/** How long a successful ADM/(2)f activation is reused before it is renewed. */
export const SYR_ADM_REFRESH_INTERVAL_MS = 30 * 60 * 1_000;

/**
 * Determines whether the ADM/(2)f command should be sent again.
 *
 * The local API integration syr_connect reissues ADM/(2)f after 30 minutes.
 * The timestamp is reset after sleep or a failed poll because either event may
 * have invalidated the active access mode.
 *
 * @param lastSetAt - Timestamp of the last successful ADM/(2)f request
 * @param now - Current timestamp
 * @returns True when ADM/(2)f must be sent again
 */
export function shouldRefreshSyrAdm(lastSetAt: number | undefined, now: number): boolean {
	return (
		lastSetAt === undefined ||
		now < lastSetAt ||
		now - lastSetAt >= SYR_ADM_REFRESH_INTERVAL_MS
	);
}
