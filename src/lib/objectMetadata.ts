import { isDeepStrictEqual } from "node:util";

/** Result of reconciling adapter-managed metadata fields. */
export interface ReconciledObjectMetadata {
	/** Merged common metadata. */
	readonly common: Record<string, unknown>;
	/** Merged native metadata. */
	readonly native: Record<string, unknown>;
	/** Whether any managed field changed. */
	readonly changed: boolean;
}

/**
 * Reconciles only explicitly adapter-managed common and native metadata fields.
 *
 * Existing custom fields and all fields not listed as managed are preserved.
 * Managed fields absent from the expected definition are removed, which also
 * allows obsolete adapter-owned metadata to be cleaned up deliberately.
 *
 * @param existingCommon - Current common metadata.
 * @param existingNative - Current native metadata.
 * @param expectedCommon - Metadata currently declared by the adapter.
 * @param expectedNative - Native metadata currently declared by the adapter.
 * @param managedCommonKeys - Common fields controlled by the adapter.
 * @param managedNativeKeys - Native fields controlled by the adapter.
 * @returns Reconciled metadata and whether an update is required.
 */
export function reconcileObjectMetadata(
	existingCommon: Record<string, unknown>,
	existingNative: Record<string, unknown>,
	expectedCommon: Record<string, unknown>,
	expectedNative: Record<string, unknown>,
	managedCommonKeys: readonly string[],
	managedNativeKeys: readonly string[],
): ReconciledObjectMetadata {
	const common = reconcileManagedProperties(existingCommon, expectedCommon, managedCommonKeys);
	const native = reconcileManagedProperties(existingNative, expectedNative, managedNativeKeys);
	return {
		common: common.value,
		native: native.value,
		changed: common.changed || native.changed,
	};
}

function reconcileManagedProperties(
	existing: Record<string, unknown>,
	expected: Record<string, unknown>,
	managedKeys: readonly string[],
): { value: Record<string, unknown>; changed: boolean } {
	const value = { ...existing };
	let changed = false;

	for (const key of managedKeys) {
		if (Object.prototype.hasOwnProperty.call(expected, key)) {
			if (!isDeepStrictEqual(existing[key], expected[key])) {
				value[key] = expected[key];
				changed = true;
			}
		} else if (Object.prototype.hasOwnProperty.call(value, key)) {
			delete value[key];
			changed = true;
		}
	}

	return { value, changed };
}
