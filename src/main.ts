/*
 * SYR Water Devices adapter
 */
import * as utils from "@iobroker/adapter-core";
import { getSyrDeviceModel, type SyrDeviceModelId } from "./lib/deviceCapabilities";
import { validateSyrAdapterConfig } from "./lib/deviceConfiguration";
import { DEFAULT_API_REQUEST_INTERVAL_MS } from "./lib/deviceConfiguration";
import { SyrDeviceApiClient } from "./lib/syrDeviceApiClient";

interface ManagedDevice {
	readonly client: SyrDeviceApiClient;
	readonly modelId: SyrDeviceModelId;
	readonly ip: string;
	readonly name: string;
	timer: ReturnType<typeof setTimeout> | undefined;
	failureLogged: boolean;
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

		for (const configuredDevice of this.config.devices) {
			const model = getSyrDeviceModel(configuredDevice.model);
			const client = new SyrDeviceApiClient({
				ip: configuredDevice.ip,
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
				ip: configuredDevice.ip,
				name: configuredDevice.name?.trim() || model.name,
				timer: undefined,
				failureLogged: false,
			};
			this.managedDevices.set(configuredDevice.ip, managed);
			void this.pollDevice(configuredDevice.ip, managed);
		}
	}

	/**
	 * Reads one device and schedules its next poll only after the current cycle completes.
	 *
	 * @param configuredIp - Configured device address used to find the runtime entry
	 * @param device - Runtime state for this device
	 */
	private async pollDevice(configuredIp: string, device: ManagedDevice): Promise<void> {
		if (this.unloading) {
			return;
		}

		try {
			const result = await device.client.getAll();
			const serialNumber = result.serialNumber.replace(/[.\s]+/g, "_");
			if (!/^[A-Za-z0-9_-]+$/.test(serialNumber)) {
				throw new Error("The device returned a serial number that cannot be used as an ioBroker object ID.");
			}

			const deviceId = serialNumber;
			await this.setObjectNotExistsAsync(deviceId, {
				type: "device",
				common: {
					name: device.name,
					model: getSyrDeviceModel(device.modelId).name,
					manufacturer: "SYR",
				},
				native: {
					ip: device.ip,
					model: device.modelId,
				},
			});
			await this.setObjectNotExistsAsync(`${deviceId}.info`, {
				type: "channel",
				common: { name: "Device information" },
				native: {},
			});
			await this.setObjectNotExistsAsync(`${deviceId}.info.connection`, {
				type: "state",
				common: {
					name: "Connection",
					type: "boolean",
					role: "indicator.connected",
					read: true,
					write: false,
				},
				native: {},
			});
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

			await this.setStateChangedAsync(`${deviceId}.info.connection`, true, true);
			await this.setStateChangedAsync(`${deviceId}.info.serialNumber`, result.serialNumber, true);
			if (result.firmwareVersion !== null) {
				await this.setStateChangedAsync(`${deviceId}.info.firmwareVersion`, result.firmwareVersion, true);
			}
			device.failureLogged = false;
			this.log.debug(`Connected to SYR device ${device.name} (${result.serialNumber}).`);
		} catch (error) {
			if (!device.failureLogged) {
				this.log.warn(
					`Communication with SYR device at ${device.ip} failed: ${error instanceof Error ? error.message : String(error)}`,
				);
				device.failureLogged = true;
			}
		} finally {
			if (!this.unloading) {
				device.timer = this.setTimeout(() => {
					void this.pollDevice(configuredIp, device);
				}, this.config.pollInterval * 1_000);
			}
		}
	}

	/**
	 * Stops all scheduled polling when the adapter instance is unloaded.
	 *
	 * @param callback - ioBroker unload callback
	 */
	private onUnload(callback: () => void): void {
		this.unloading = true;
		for (const device of this.managedDevices.values()) {
			if (device.timer !== undefined) {
				this.clearTimeout(device.timer);
				device.timer = undefined;
			}
		}
		this.managedDevices.clear();
		callback();
	}
}

if (require.main !== module) {
	module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Syrwater(options);
} else {
	(() => new Syrwater())();
}
