/*
 * SYR Water Devices adapter
 */
import * as utils from "@iobroker/adapter-core";
import { getSyrDeviceModel, type SyrDeviceModelId } from "./lib/deviceCapabilities";
import { DEFAULT_API_REQUEST_INTERVAL_MS, validateSyrAdapterConfig } from "./lib/deviceConfiguration";
import { createDeviceUnreachableStateObject } from "./lib/deviceStatus";
import { SyrDeviceApiClient } from "./lib/syrDeviceApiClient";

interface ManagedDevice {
	readonly client: SyrDeviceApiClient;
	readonly modelId: SyrDeviceModelId;
	readonly host: string;
	readonly name: string;
	timer: ioBroker.Timeout | undefined;
	failureLogged: boolean;
	connected: boolean;
	serialNumber: string | undefined;
	unreachableStateInitialized: boolean;
}

/** ioBroker adapter for SYR water devices using their local HTTP API. */
class Syrwater extends utils.Adapter {
	private readonly managedDevices = new Map<string, ManagedDevice>();
	private unloading = false;

	public constructor(options: Partial<utils.AdapterOptions> = {}) {
		super({ ...options, name: "syrwater" });
		this.on("ready", this.onReady.bind(this));
		this.on("unload", this.onUnload.bind(this));
	}

	/**
	 * Validates configuration and starts one independent polling loop per configured device.
	 */
	private async onReady(): Promise<void> {
		const errors = validateSyrAdapterConfig(this.config);
		if (errors.length > 0) {
			for (const error of errors) {
				this.log.error(error);
			}
			return;
		}

		await this.updateInstanceConnectionState();

		for (const configuredDevice of this.config.devices) {
			const host = configuredDevice.host.trim();
			const model = getSyrDeviceModel(configuredDevice.model);
			if (model.bulkRead !== "supported" || model.needsAdmForProtectedValues) {
				this.log.warn(
					`Polling for ${model.name} is not available yet because its bulk-read or ADM behavior is not implemented for this initial connection step.`,
				);
				continue;
			}
			const client = new SyrDeviceApiClient({
				host,
				apiPath: model.apiPath,
				timeoutMs: this.config.apiTimeout * 1_000,
				minimumRequestIntervalMs: DEFAULT_API_REQUEST_INTERVAL_MS,
				wait: milliseconds =>
					new Promise(resolve => {
						this.setTimeout(resolve, milliseconds);
					}),
			});

			const managed: ManagedDevice = {
				client,
				modelId: configuredDevice.model,
				host,
				name: configuredDevice.name.trim() || model.name,
				timer: undefined,
				failureLogged: false,
				connected: false,
				serialNumber: undefined,
				unreachableStateInitialized: false,
			};
			this.managedDevices.set(host, managed);
			void this.pollDevice(host, managed);
		}
	}

	/**
	 * Reads one device and schedules its next poll only after the current cycle completes.
	 *
	 * @param configuredHost - Configured device host used to find the runtime entry
	 * @param device - Runtime state for this device
	 */
	private async pollDevice(configuredHost: string, device: ManagedDevice): Promise<void> {
		if (this.isUnloading()) {
			return;
		}

		try {
			const result = await device.client.getAll();
			const serialNumber = result.serialNumber.replace(/[.\s]+/g, "_");
			if (!/^[A-Za-z0-9_-]+$/.test(serialNumber)) {
				throw new Error("The device returned a serial number that cannot be used as an ioBroker object ID.");
			}

			const deviceId = serialNumber;
			device.serialNumber = deviceId;
			await this.setObjectNotExistsAsync(deviceId, {
				type: "device",
				common: {
					name: device.name,
				},
				native: {
					host: device.host,
					manufacturer: "SYR",
					model: device.modelId,
				},
			});
			await this.setObjectNotExistsAsync(`${deviceId}.info`, {
				type: "channel",
				common: { name: "Device information" },
				native: {},
			});
			if (!device.unreachableStateInitialized) {
				await this.setObjectNotExistsAsync(`${deviceId}.info.unreachable`, createDeviceUnreachableStateObject());
				// Remove the device-level connection state created by earlier development builds.
				await this.delObjectAsync(`${deviceId}.info.connection`);
				device.unreachableStateInitialized = true;
			}
			await this.setObjectNotExistsAsync(`${deviceId}.info.serialNumber`, {
				type: "state",
				common: {
					name: "Serial number",
					type: "string",
					role: "text",
					read: true,
					write: false,
				},
				native: {},
			});
			await this.setObjectNotExistsAsync(`${deviceId}.info.firmwareVersion`, {
				type: "state",
				common: {
					name: "Firmware version",
					type: "string",
					role: "text",
					read: true,
					write: false,
				},
				native: {},
			});

			await this.setStateChangedAsync(`${deviceId}.info.unreachable`, false, true);
			await this.setStateChangedAsync(`${deviceId}.info.serialNumber`, result.serialNumber, true);
			if (result.firmwareVersion !== null) {
				await this.setStateChangedAsync(`${deviceId}.info.firmwareVersion`, result.firmwareVersion, true);
			}
			if (!device.connected) {
				this.log.info(`Connected to SYR device ${device.name} (${result.serialNumber}).`);
			}
			device.connected = true;
			device.failureLogged = false;
			await this.updateInstanceConnectionState();
		} catch (error) {
			device.connected = false;
			await this.updateInstanceConnectionState();
			if (device.serialNumber) {
				try {
					await this.setStateChangedAsync(`${device.serialNumber}.info.unreachable`, true, true);
				} catch (stateError) {
					this.log.debug(
						`Could not update unreachable state for ${device.name}: ${stateError instanceof Error ? stateError.message : String(stateError)}`,
					);
				}
			}
			if (!device.failureLogged) {
				this.log.warn(
					`Communication with SYR device at ${device.host} failed: ${error instanceof Error ? error.message : String(error)}`,
				);
				device.failureLogged = true;
			}
		} finally {
			if (!this.isUnloading()) {
				device.timer = this.setTimeout(() => {
					void this.pollDevice(configuredHost, device);
				}, this.config.pollInterval * 1_000);
			}
		}
	}

	/**
	 * Checks whether the adapter is being unloaded.
	 *
	 * The value can change while an asynchronous polling cycle is running.
	 *
	 * @returns True when polling must stop
	 */
	private isUnloading(): boolean {
		return this.unloading;
	}

	/**
	 * Updates the adapter instance connection state when at least one device is reachable.
	 */
	private async updateInstanceConnectionState(): Promise<void> {
		const connected = [...this.managedDevices.values()].some(device => device.connected);
		try {
			await this.setStateChangedAsync("info.connection", connected, true);
		} catch (error) {
			this.log.warn(
				`Could not update adapter connection state: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}

	/**
	 * Stops all scheduled polling when the adapter instance is unloaded.
	 *
	 * @param callback - ioBroker unload callback
	 */
	private onUnload(callback: () => void): void {
		this.unloading = true;
		try {
			for (const device of this.managedDevices.values()) {
				if (device.timer !== undefined) {
					this.clearTimeout(device.timer);
					device.timer = undefined;
				}
			}
			this.managedDevices.clear();
		} finally {
			callback();
		}
	}
}

if (require.main !== module) {
	module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Syrwater(options);
} else {
	(() => new Syrwater())();
}
