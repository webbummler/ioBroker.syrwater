/**
 * Creates the standard read-only ioBroker state definition for device reachability.
 *
 * The state is true when the device cannot be reached and false after a successful API response.
 *
 * @returns Object definition for the device's info.unreachable state
 */
export function createDeviceUnreachableStateObject(): {
	type: "state";
	common: {
		name: string;
		type: "boolean";
		role: string;
		read: boolean;
		write: boolean;
	};
	native: Record<string, never>;
} {
	return {
		type: "state" as const,
		common: {
			name: "Device unreachable",
			type: "boolean" as const,
			role: "indicator.maintenance.unreach",
			read: true,
			write: false,
		},
		native: {},
	};
}
