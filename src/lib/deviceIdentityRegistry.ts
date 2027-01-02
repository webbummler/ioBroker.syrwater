/** Result of attempting to claim a serial-number-based device object ID. */
export interface SyrDeviceIdentityRegistration {
	/** Whether the configured host successfully owns the device ID. */
	readonly accepted: boolean;
	/** Current owner when another configured host already claimed the ID. */
	readonly ownerHost?: string;
}

/**
 * Tracks which configured host owns each normalized serial-number-based device ID.
 *
 * The registry prevents two configured endpoints from writing to the same ioBroker
 * device tree when devices report duplicate serial numbers.
 */
export class SyrDeviceIdentityRegistry {
	private readonly owners = new Map<string, string>();

	/**
	 * Claims a device ID for a host, optionally releasing its previous ID.
	 *
	 * @param configuredHost - Configured device host.
	 * @param deviceId - Validated ioBroker device ID derived from the serial number.
	 * @param previousDeviceId - Previously registered ID for this host.
	 * @returns Whether the claim was accepted and, on conflict, the existing owner.
	 */
	public register(
		configuredHost: string,
		deviceId: string,
		previousDeviceId?: string,
	): SyrDeviceIdentityRegistration {
		const normalizedHost = configuredHost.trim().toLowerCase();
		const currentOwner = this.owners.get(deviceId);
		if (currentOwner !== undefined && currentOwner !== normalizedHost) {
			return { accepted: false, ownerHost: currentOwner };
		}

		if (previousDeviceId && previousDeviceId !== deviceId && this.owners.get(previousDeviceId) === normalizedHost) {
			this.owners.delete(previousDeviceId);
		}
		this.owners.set(deviceId, normalizedHost);
		return { accepted: true };
	}
}
