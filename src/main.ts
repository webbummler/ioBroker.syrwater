/*
 * SYR Water Devices adapter
 */
import * as utils from "@iobroker/adapter-core";
import { getSyrDeviceModel, supportsSyrDeviceFeature, type SyrDeviceModelId } from "./lib/deviceCapabilities";
import { DEFAULT_API_REQUEST_INTERVAL_SECONDS, validateSyrAdapterConfig } from "./lib/deviceConfiguration";
import { shouldRefreshSyrAdm } from "./lib/accessModeSession";
import { createDeviceUnreachableStateObject } from "./lib/deviceStatus";
import { SyrDeviceApiClient } from "./lib/syrDeviceApiClient";
import { sanitizeLogMessage } from "./lib/utils";

interface ManagedDevice {
	readonly client: SyrDeviceApiClient;
	readonly modelId: SyrDeviceModelId;
	admRequired: boolean;
	readonly supportsSleepManagement: boolean;
	readonly keepOnline: boolean;
	readonly host: string;
	lastAdmSetAt: number | undefined;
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
		super({
			...options,
			name: "syrwater",
			ready: () => this.onReady(),
		});
		this.on("unload", this.onUnload.bind(this));
	}

	/**
	 * Validates configuration and starts one independent polling loop per configured device.
	 */
	private async onReady(): Promise<void> {
		await this.setState("info.connection", false, true);

		const errors = validateSyrAdapterConfig(this.config);
		if (errors.length > 0) {
			for (const error of errors) {
				this.log.error(error);
			}
			return;
		}

		const initialPolls: Promise<void>[] = [];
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
				admRequired: model.requiresAdm,
				supportsSleepManagement: supportsSyrDeviceFeature(configuredDevice.model, "sleepManagement"),
				keepOnline: configuredDevice.keepOnline === true,
				host,
				name: configuredDevice.name.trim() || model.name,
				timer: undefined,
				failureLogged: false,
				sleepFailureLogged: false,
				connected: false,
				serialNumber: undefined,
				lastAdmSetAt: undefined,
			};
			this.managedDevices.set(host, managed);
			initialPolls.push(this.pollDevice(host, managed));
		}

		// Complete the first device initialization before reporting the adapter as ready.
		await Promise.all(initialPolls);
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
			if (device.admRequired && shouldRefreshSyrAdm(device.lastAdmSetAt, Date.now())) {
				// ADM is optional on newer firmware; remember when the endpoint is absent.
				device.lastAdmSetAt = undefined;
				device.admRequired = await device.client.setAdmMode();
				if (device.admRequired) {
					device.lastAdmSetAt = Date.now();
				}
			}

			const result = await device.client.getAll();
			if (device.supportsSleepManagement && !device.keepOnline) {
				try {
					await device.client.setSleepMode();
					device.sleepFailureLogged = false;
				} catch (sleepError) {
					if (!device.sleepFailureLogged) {
						this.log.warn(
							sanitizeLogMessage(
								`Could not send SYR device ${device.name} to sleep: ${sleepError instanceof Error ? sleepError.message : String(sleepError)}`,
							),
						);
						device.sleepFailureLogged = true;
					}
				} finally {
					// Sleeping may end ADM access; request it again before the next poll.
					device.lastAdmSetAt = undefined;
				}
			}
			const serialNumber = result.serialNumber.replace(/[.\s]+/g, "_");
			if (!/^[A-Za-z0-9_-]+$/.test(serialNumber)) {
				throw new Error("The device returned a serial number that cannot be used as an ioBroker object ID.");
			}

			const deviceId = serialNumber;
			device.serialNumber = deviceId;
			await this.setObjectNotExists(deviceId, {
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
			await this.setObjectNotExists(`${deviceId}.info`, {
				type: "channel",
				common: { name: "Device information" },
				native: {},
			});
			await this.setObjectNotExists(`${deviceId}.info.unreachable`, createDeviceUnreachableStateObject());
			await this.setObjectNotExists(`${deviceId}.info.serialNumber`, {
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
			await this.setObjectNotExists(`${deviceId}.info.firmwareVersion`, {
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

			await this.setStateChangedAndWait(`${deviceId}.info.unreachable`, false);
			await this.setStateChangedAndWait(`${deviceId}.info.serialNumber`, result.serialNumber);
			if (result.firmwareVersion !== null) {
				await this.setStateChangedAndWait(`${deviceId}.info.firmwareVersion`, result.firmwareVersion);
			}
			if (!device.connected) {
				this.log.info(sanitizeLogMessage(`Connected to SYR device ${device.name} (${result.serialNumber}).`));
			}
			device.connected = true;
			device.failureLogged = false;
			await this.updateInstanceConnectionState();
		} catch (error) {
			// A failed poll may indicate that the device no longer accepts the cached access mode.
			if (device.admRequired) {
				device.lastAdmSetAt = undefined;
			}
			device.connected = false;
			await this.updateInstanceConnectionState();
			if (device.serialNumber) {
				await this.setStateChangedAndWait(`${device.serialNumber}.info.unreachable`, true);
			}
			if (!device.failureLogged) {
				this.log.warn(
					sanitizeLogMessage(
						`Communication with SYR device at ${device.host} failed: ${error instanceof Error ? error.message : String(error)}`,
					),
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
	 * Writes a state only when its value has changed and waits for the database callback.
	 *
	 * @param id - State ID relative to this adapter instance
	 * @param value - Acknowledged value to write
	 * @returns Resolves after the state write callback has completed
	 */
	private setStateChangedAndWait(id: string, value: ioBroker.StateValue): Promise<void> {
		return new Promise(resolve => {
			this.setStateChanged(id, value, true, error => {
				if (error) {
					this.log.warn(sanitizeLogMessage(`Failed to update state ${id}: ${error.message}`));
				}
				resolve();
			});
		});
	}

	/**
	 * Updates the adapter instance connection state when at least one device is reachable.
	 */
	private async updateInstanceConnectionState(): Promise<void> {
		const connected = [...this.managedDevices.values()].some(device => device.connected);
		await this.setStateChangedAndWait("info.connection", connected);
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
