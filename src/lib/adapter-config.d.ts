// This file extends the AdapterConfig type from "@iobroker/types"

/** One manually configured SYR device in the adapter instance settings. */
interface SyrConfiguredDeviceConfig {
	name: string;
	host: string;
	model: import("./deviceCapabilities").SyrDeviceModelId;
	/** Minimum time between API request starts for this device, in seconds. */
	minimumRequestInterval?: number;
	/** Keep a sleep-capable device online instead of sending it to sleep after polling. */
	keepOnline?: boolean;
}

// Augment the globally declared type ioBroker.AdapterConfig
declare global {
	namespace ioBroker {
		interface AdapterConfig {
			devices: SyrConfiguredDeviceConfig[];
			apiTimeout: number;
			pollInterval: number;
		}
	}
}

// this is required so the above AdapterConfig is found by TypeScript / type checking
export {};
