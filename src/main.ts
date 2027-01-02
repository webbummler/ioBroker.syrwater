/*
 * SYR Water Devices adapter
 */
import * as utils from "@iobroker/adapter-core";
import { getSyrDeviceModel, supportsSyrDeviceFeature, type SyrDeviceModelId } from "./lib/deviceCapabilities";
import {
	DEFAULT_API_REQUEST_INTERVAL_SECONDS,
	MAX_CONCURRENT_API_REQUESTS,
	validateSyrAdapterConfig,
} from "./lib/deviceConfiguration";
import { shouldRefreshSyrAdm } from "./lib/accessModeSession";
import { createDeviceUnreachableStateObject } from "./lib/deviceStatus";
import { SyrDeviceApiClient, type SyrDeviceReadResult } from "./lib/syrDeviceApiClient";
import { SyrDeviceIdentityRegistry } from "./lib/deviceIdentityRegistry";
import { reconcileObjectMetadata } from "./lib/objectMetadata";
import { PollTaskTracker } from "./lib/pollTaskTracker";
import { SyrDeviceRequestLimiter } from "./lib/syrDeviceRequestLimiter";
import { getAbortError, sanitizeLogMessage } from "./lib/utils";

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
	persistenceFailureLogged: boolean;
	sleepFailureLogged: boolean;
	identityConflictLogged: boolean;
	connected: boolean;
	serialNumber: string | undefined;
	objectsInitializedFor: string | undefined;
}

interface DeviceApiPollResult {
	readonly result: SyrDeviceReadResult;
	readonly deviceId: string;
}

const DEVICE_COMMON_KEYS = ["name"] as const;
const DEVICE_NATIVE_KEYS = ["host", "manufacturer", "model"] as const;
const CHANNEL_COMMON_KEYS = ["name"] as const;
const STATE_COMMON_KEYS = [
	"name",
	"type",
	"role",
	"read",
	"write",
	"unit",
	"min",
	"max",
	"step",
	"states",
	"def",
] as const;

/** ioBroker adapter for SYR water devices using their local HTTP API. */
class Syrwater extends utils.Adapter {
	private readonly managedDevices = new Map<string, ManagedDevice>();
	private readonly identityRegistry = new SyrDeviceIdentityRegistry();
	private readonly pollTasks = new PollTaskTracker();
	private readonly requestLimiter = new SyrDeviceRequestLimiter(MAX_CONCURRENT_API_REQUESTS);
	private unloading = false;
	private connectionStateFailureLogged = false;

	public constructor(options: Partial<utils.AdapterOptions> = {}) {
		super({
			...options,
			name: "syrwater",
			ready: () => this.onReady(),
		});
		this.on("unload", callback => this.onUnload(callback));
	}

	/**
	 * Validates configuration and starts one independent polling loop per configured device.
	 */
	private async onReady(): Promise<void> {
		await this.setState("info.connection", false, true);
		if (this.isUnloading()) {
			return;
		}

		const errors = validateSyrAdapterConfig(this.config);
		if (errors.length > 0) {
			for (const error of errors) {
				this.log.error(error);
			}
			this.terminate("Invalid SYR adapter configuration.", utils.EXIT_CODES.INVALID_ADAPTER_CONFIG);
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
				requestLimiter: this.requestLimiter,
				wait: (milliseconds, signal) => this.waitForRequestInterval(milliseconds, signal),
			});

			const managed: ManagedDevice = {
				client,
				modelId: configuredDevice.model,
				admRequired: model.requiresAdm,
				supportsSleepManagement: supportsSyrDeviceFeature(configuredDevice.model, "sleepManagement"),
				keepOnline: configuredDevice.keepOnline === true,
				host,
				name: configuredDevice.name?.trim() || model.name,
				timer: undefined,
				failureLogged: false,
				persistenceFailureLogged: false,
				sleepFailureLogged: false,
				identityConflictLogged: false,
				connected: false,
				serialNumber: undefined,
				objectsInitializedFor: undefined,
				lastAdmSetAt: undefined,
			};
			this.managedDevices.set(host, managed);
			initialPolls.push(this.startPoll(host, managed));
		}

		// Complete the first device initialization before reporting the adapter as ready.
		await Promise.all(initialPolls);
	}

	/**
	 * Registers a polling task so shutdown can wait for it.
	 *
	 * @param configuredHost - Configured host used to find the runtime entry.
	 * @param device - Runtime state for the configured device.
	 * @returns The tracked polling task.
	 */
	private startPoll(configuredHost: string, device: ManagedDevice): Promise<void> {
		return this.pollTasks.track(
			this.pollDevice(configuredHost, device).catch(error => {
				this.log.error(
					sanitizeLogMessage(
						`Unexpected polling error for SYR device ${device.name} (${device.host}): ${errorMessage(error)}`,
					),
				);
			}),
		);
	}

	/**
	 * Reads one device, separates transport failures from database failures and schedules its next poll.
	 *
	 * @param configuredHost - Configured device host used to find the runtime entry.
	 * @param device - Runtime state for this device.
	 */
	private async pollDevice(configuredHost: string, device: ManagedDevice): Promise<void> {
		if (this.isUnloading()) {
			return;
		}

		try {
			let apiResult: DeviceApiPollResult | undefined;
			try {
				apiResult = await this.readDeviceFromApi(device);
			} catch (error) {
				if (!this.isUnloading()) {
					await this.handleApiFailure(device, error);
				}
				return;
			}

			if (!apiResult || this.isUnloading()) {
				return;
			}

			const wasConnected = device.connected;
			device.connected = true;
			device.failureLogged = false;
			await this.updateInstanceConnectionStateSafely();
			if (this.isUnloading()) {
				return;
			}

			const registration = this.identityRegistry.register(
				configuredHost,
				apiResult.deviceId,
				device.serialNumber,
			);
			if (!registration.accepted) {
				if (!device.identityConflictLogged) {
					this.log.error(
						`SYR device at ${device.host} reported serial number ${apiResult.result.serialNumber}, but that identity is already owned by ${registration.ownerHost}. Refusing to write to the shared device tree.`,
					);
					device.identityConflictLogged = true;
				}
				return;
			}
			device.identityConflictLogged = false;
			const previousDeviceId = device.serialNumber;
			device.serialNumber = apiResult.deviceId;
			if (previousDeviceId && previousDeviceId !== apiResult.deviceId && !this.isUnloading()) {
				await this.markPreviousIdentityUnreachable(previousDeviceId);
			}
			if (this.isUnloading()) {
				return;
			}

			try {
				await this.persistDeviceReadResult(device, apiResult);
				device.persistenceFailureLogged = false;
			} catch (error) {
				device.objectsInitializedFor = undefined;
				if (!this.isUnloading() && !device.persistenceFailureLogged) {
					this.log.error(
						sanitizeLogMessage(
							`SYR device ${device.name} (${device.host}) responded successfully, but its data could not be stored in the ioBroker object/state database: ${errorMessage(error)}`,
						),
					);
					device.persistenceFailureLogged = true;
				}
			}

			if (!wasConnected && !this.isUnloading()) {
				this.log.info(
					sanitizeLogMessage(`Connected to SYR device ${device.name} (${apiResult.result.serialNumber}).`),
				);
			}
		} finally {
			if (!this.isUnloading()) {
				device.timer = this.setTimeout(() => {
					device.timer = undefined;
					void this.startPoll(configuredHost, device);
				}, this.config.pollInterval * 1_000);
			}
		}
	}

	/**
	 * Performs only SYR API operations and validates the returned device identity.
	 *
	 * Database and ioBroker object/state operations deliberately live elsewhere so their failures
	 * cannot incorrectly mark a reachable physical device as offline.
	 *
	 * @param device - Runtime state for the configured device.
	 * @returns Parsed API response and its normalized ioBroker device ID.
	 */
	private async readDeviceFromApi(device: ManagedDevice): Promise<DeviceApiPollResult | undefined> {
		if (device.admRequired && shouldRefreshSyrAdm(device.lastAdmSetAt, Date.now())) {
			device.lastAdmSetAt = undefined;
			device.admRequired = await device.client.setAdmMode();
			if (this.isUnloading()) {
				return undefined;
			}
			if (device.admRequired) {
				device.lastAdmSetAt = Date.now();
			}
		}

		const result = await device.client.getAll();
		if (this.isUnloading()) {
			return undefined;
		}

		const deviceId = result.serialNumber.replace(/[.\s]+/g, "_");
		if (!/^[A-Za-z0-9_-]+$/.test(deviceId)) {
			throw new Error("The device returned a serial number that cannot be used as an ioBroker object ID.");
		}

		if (device.supportsSleepManagement && !device.keepOnline && !this.isUnloading()) {
			try {
				await device.client.setSleepMode();
				device.sleepFailureLogged = false;
			} catch (sleepError) {
				if (!this.isUnloading() && !device.sleepFailureLogged) {
					this.log.warn(
						sanitizeLogMessage(
							`Could not send SYR device ${device.name} to sleep: ${errorMessage(sleepError)}`,
						),
					);
					device.sleepFailureLogged = true;
				}
			} finally {
				// Sleeping may end ADM access; request it again before the next poll.
				device.lastAdmSetAt = undefined;
			}
		}
		return { result, deviceId };
	}

	/**
	 * Marks an API failure without treating later database-write failures as communication errors.
	 *
	 * @param device - Runtime state for the configured device.
	 * @param error - Error returned by the SYR API client.
	 */
	private async handleApiFailure(device: ManagedDevice, error: unknown): Promise<void> {
		if (this.isUnloading()) {
			return;
		}
		if (device.admRequired) {
			device.lastAdmSetAt = undefined;
		}
		device.connected = false;
		await this.updateInstanceConnectionStateSafely();
		if (this.isUnloading()) {
			return;
		}

		if (device.serialNumber) {
			try {
				await this.setStateChangedAndWait(`${device.serialNumber}.info.unreachable`, true);
			} catch (stateError) {
				this.log.error(
					sanitizeLogMessage(
						`Could not persist unreachable status for SYR device ${device.name}: ${errorMessage(stateError)}`,
					),
				);
			}
		}

		if (!device.failureLogged) {
			this.log.warn(
				sanitizeLogMessage(`Communication with SYR device at ${device.host} failed: ${errorMessage(error)}`),
			);
			device.failureLogged = true;
		}
	}

	/**
	 * Marks the previously registered device tree unreachable after a host reports a different serial number.
	 *
	 * @param previousDeviceId - Previous normalized serial-number-based object ID.
	 */
	private async markPreviousIdentityUnreachable(previousDeviceId: string): Promise<void> {
		const stateId = `${previousDeviceId}.info.unreachable`;
		try {
			const stateObject = await this.getObjectAsync(stateId);
			if (this.isUnloading() || !stateObject) {
				return;
			}
			await this.setStateChangedAndWait(stateId, true);
		} catch (error) {
			if (!this.isUnloading()) {
				this.log.error(
					sanitizeLogMessage(
						`Could not mark the previous SYR device tree ${previousDeviceId} as unreachable: ${errorMessage(error)}`,
					),
				);
			}
		}
	}

	/**
	 * Creates or reconciles device objects, then stores the latest API values.
	 *
	 * @param device - Runtime state for the configured device.
	 * @param apiResult - Validated result returned by the SYR API.
	 */
	private async persistDeviceReadResult(device: ManagedDevice, apiResult: DeviceApiPollResult): Promise<void> {
		if (this.isUnloading()) {
			return;
		}

		const deviceId = apiResult.deviceId;
		if (device.objectsInitializedFor !== deviceId) {
			await this.ensureManagedObject(
				deviceId,
				{
					type: "device",
					common: { name: device.name },
					native: { host: device.host, manufacturer: "SYR", model: device.modelId },
				},
				DEVICE_COMMON_KEYS,
				DEVICE_NATIVE_KEYS,
			);
			if (this.isUnloading()) {
				return;
			}

			await this.ensureManagedObject(
				`${deviceId}.info`,
				{ type: "channel", common: { name: "Device information" }, native: {} },
				CHANNEL_COMMON_KEYS,
			);
			if (this.isUnloading()) {
				return;
			}

			await this.ensureManagedObject(
				`${deviceId}.info.unreachable`,
				createDeviceUnreachableStateObject(),
				STATE_COMMON_KEYS,
			);
			if (this.isUnloading()) {
				return;
			}

			await this.ensureManagedObject(
				`${deviceId}.info.serialNumber`,
				{
					type: "state",
					common: { name: "Serial number", type: "string", role: "text", read: true, write: false },
					native: {},
				},
				STATE_COMMON_KEYS,
			);
			if (this.isUnloading()) {
				return;
			}

			await this.ensureManagedObject(
				`${deviceId}.info.firmwareVersion`,
				{
					type: "state",
					common: { name: "Firmware version", type: "string", role: "text", read: true, write: false },
					native: {},
				},
				STATE_COMMON_KEYS,
			);
			if (this.isUnloading()) {
				return;
			}
			device.objectsInitializedFor = deviceId;
		}

		await this.setStateChangedAndWait(`${deviceId}.info.unreachable`, false);
		if (this.isUnloading()) {
			return;
		}
		await this.setStateChangedAndWait(`${deviceId}.info.serialNumber`, apiResult.result.serialNumber);
		if (this.isUnloading()) {
			return;
		}
		if (apiResult.result.firmwareVersion !== null) {
			await this.setStateChangedAndWait(`${deviceId}.info.firmwareVersion`, apiResult.result.firmwareVersion);
		}
	}

	/**
	 * Creates a missing object or updates only fields explicitly managed by this adapter.
	 *
	 * Existing custom common metadata, unrelated native fields and all state values are preserved.
	 *
	 * @param id - Object ID relative to this adapter instance.
	 * @param definition - Current object definition supplied by the adapter.
	 * @param managedCommonKeys - Common metadata fields controlled by the adapter.
	 * @param managedNativeKeys - Native metadata fields controlled by the adapter.
	 */
	private async ensureManagedObject(
		id: string,
		definition: ioBroker.SettableObject,
		managedCommonKeys: readonly string[],
		managedNativeKeys: readonly string[] = [],
	): Promise<void> {
		const existing = await this.getObjectAsync(id);
		if (this.isUnloading()) {
			return;
		}
		if (!existing) {
			await this.setObjectNotExists(id, definition);
			return;
		}

		if (existing.type !== definition.type) {
			throw new Error(`Object ${id} exists with type ${existing.type}; expected ${definition.type}.`);
		}

		const existingCommon = existing.common as unknown as Record<string, unknown>;
		const existingNative = existing.native as Record<string, unknown>;
		const expectedCommon = definition.common as unknown as Record<string, unknown>;
		const expectedNative = definition.native as Record<string, unknown>;
		const reconciled = reconcileObjectMetadata(
			existingCommon,
			existingNative,
			expectedCommon,
			expectedNative,
			managedCommonKeys,
			managedNativeKeys,
		);
		if (!reconciled.changed || this.isUnloading()) {
			return;
		}

		await this.setObject(id, {
			...existing,
			common: reconciled.common,
			native: reconciled.native,
		} as ioBroker.SettableObject);
	}

	/**
	 * Waits for the configured per-device request interval and cancels the wait during unload.
	 *
	 * @param milliseconds - Remaining interval to wait.
	 * @param signal - Device-client shutdown signal.
	 * @returns Resolves after the delay or rejects when the client is aborted.
	 */
	private waitForRequestInterval(milliseconds: number, signal: AbortSignal): Promise<void> {
		return new Promise((resolve, reject) => {
			if (signal.aborted) {
				reject(getAbortError(signal));
				return;
			}

			const timerRef: { current?: ioBroker.Timeout } = {};
			const onAbort = (): void => {
				if (timerRef.current !== undefined) {
					this.clearTimeout(timerRef.current);
					timerRef.current = undefined;
				}
				signal.removeEventListener("abort", onAbort);
				reject(getAbortError(signal));
			};

			signal.addEventListener("abort", onAbort, { once: true });
			timerRef.current = this.setTimeout(() => {
				timerRef.current = undefined;
				signal.removeEventListener("abort", onAbort);
				resolve();
			}, milliseconds);
		});
	}

	/**
	 * Checks whether the adapter is being unloaded.
	 *
	 * @returns True when polling and database writes must stop.
	 */
	private isUnloading(): boolean {
		return this.unloading;
	}

	/**
	 * Writes a state only when its value has changed and rejects on database callback errors.
	 *
	 * @param id - State ID relative to this adapter instance.
	 * @param value - Acknowledged value to write.
	 * @returns Resolves after the state write callback has completed.
	 */
	private setStateChangedAndWait(id: string, value: ioBroker.StateValue): Promise<void> {
		return new Promise((resolve, reject) => {
			this.setStateChanged(id, value, true, error => {
				if (error) {
					reject(error);
				} else {
					resolve();
				}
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
	 * Persists aggregate connection state separately from API communication handling.
	 */
	private async updateInstanceConnectionStateSafely(): Promise<void> {
		try {
			await this.updateInstanceConnectionState();
			this.connectionStateFailureLogged = false;
		} catch (error) {
			if (!this.connectionStateFailureLogged && !this.isUnloading()) {
				this.log.error(
					sanitizeLogMessage(`Could not persist adapter connection state: ${errorMessage(error)}`),
				);
				this.connectionStateFailureLogged = true;
			}
		}
	}

	/**
	 * Stops new polling, aborts active API requests and waits for every in-flight poll to settle.
	 *
	 * @param callback - ioBroker unload callback.
	 */
	private onUnload(callback: () => void): void {
		this.unloading = true;
		for (const device of this.managedDevices.values()) {
			if (device.timer !== undefined) {
				this.clearTimeout(device.timer);
				device.timer = undefined;
			}
			device.client.abort();
		}

		void this.pollTasks.waitForAll().then(() => {
			this.managedDevices.clear();
			callback();
		});
	}
}

/**
 * Converts an unknown error value into a loggable message.
 *
 * @param error - Error or other rejection value.
 * @returns Human-readable error message.
 */
function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

if (require.main !== module) {
	module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Syrwater(options);
} else {
	(() => new Syrwater())();
}
