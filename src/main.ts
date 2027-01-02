/*
 * SYR Water Devices adapter
 */
import * as utils from "@iobroker/adapter-core";
import {
	getSyrDeviceModel,
	supportsSyrDeviceFeature,
	type SyrDeviceAccessMode,
	type SyrDeviceModelId,
} from "./lib/deviceCapabilities";
import { DEFAULT_API_REQUEST_INTERVAL_SECONDS, validateSyrAdapterConfig } from "./lib/deviceConfiguration";
import { shouldRefreshSyrAccessMode } from "./lib/accessModeSession";
import { createDeviceUnreachableStateObject } from "./lib/deviceStatus";
import { SyrDeviceApiClient } from "./lib/syrDeviceApiClient";

interface ManagedDevice {
	readonly client: SyrDeviceApiClient;
	readonly modelId: SyrDeviceModelId;
	readonly readAccessMode: SyrDeviceAccessMode;
	readonly supportsSleepManagement: boolean;
	readonly keepOnline: boolean;
	readonly host: string;
	lastAccessModeSetAt: number | undefined;
	readonly name: string;
	timer: ioBroker.Timeout | undefined;
	failureLogged: boolean;
	sleepFailureLogged: boolean;
	connected: boolean;
	serialNumber: string | undefined;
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
			const client = new SyrDeviceApiClient({
				host,
				apiPath: model.apiPath,
				timeoutMs: this.config.apiTimeout * 1_000,
				minimumRequestIntervalMs:
					(configuredDevice.minimumRequestInterval ?? DEFAULT_API_REQUEST_INTERVAL_SECONDS) * 1_000,
				wait: milliseconds =>
					new Promise(resolve => {
						this.setTimeout(resolve, milliseconds);
					}),
			});

			const managed: ManagedDevice = {
				client,
				modelId: configuredDevice.model,
				readAccessMode: model.readAccessMode,
				supportsSleepManagement: supportsSyrDeviceFeature(configuredDevice.model, "sleepManagement"),
				keepOnline: configuredDevice.keepOnline === true,
				host,
				name: configuredDevice.name.trim() || model.name,
				timer: undefined,
				failureLogged: false,
				sleepFailureLogged: false,
				connected: false,
				serialNumber: undefined,
				lastAccessModeSetAt: undefined,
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
			if (
				device.readAccessMode !== "none" &&
				shouldRefreshSyrAccessMode(device.readAccessMode, device.lastAccessModeSetAt, Date.now())
			) {
				// Retry on the next poll if the access-mode request fails.
				device.lastAccessModeSetAt = undefined;
				await device.client.setAccessMode(device.readAccessMode);
				device.lastAccessModeSetAt = Date.now();
			}

			const result = await device.client.getAll();
			if (device.supportsSleepManagement && !device.keepOnline) {
				try {
					await device.client.setSleepMode();
					device.sleepFailureLogged = false;
				} catch (sleepError) {
					if (!device.sleepFailureLogged) {
						this.log.warn(
							`Could not send SYR device ${device.name} to sleep: ${sleepError instanceof Error ? sleepError.message : String(sleepError)}`,
						);
						device.sleepFailureLogged = true;
					}
				} finally {
					// Sleeping may end the active access mode; request it again before the next poll.
					device.lastAccessModeSetAt = undefined;
				}
			}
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
			await this.setObjectNotExistsAsync(`${deviceId}.info.unreachable`, createDeviceUnreachableStateObject());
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
			// A failed poll may indicate that the device no longer accepts the cached access mode.
			if (device.readAccessMode !== "none") {
				device.lastAccessModeSetAt = undefined;
			}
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
