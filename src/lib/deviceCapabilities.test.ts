import assert from "node:assert/strict";
import {
	getSupportedSyrFeatureCommands,
	getSupportedSyrTelemetryCommands,
	getSyrDeviceModel,
	getSyrTelemetryCommand,
	isSyrDeviceModelId,
	supportsSyrDeviceFeature,
	SYR_ADDITIONAL_API_COMMANDS,
	SYR_ADDITIONAL_MODEL_IDS,
	SYR_API_PORT,
	SYR_DEVICE_MODEL_IDS,
	SYR_DEVICE_MODELS,
	SYR_PUBLIC_API_MODEL_IDS,
	SYR_SERIAL_NUMBER_COMMAND,
} from "./deviceCapabilities";

describe("SYR device capabilities", () => {
	it("defines the nine public API products and three additional profiles", () => {
		assert.equal(SYR_PUBLIC_API_MODEL_IDS.length, 9);
		assert.equal(SYR_ADDITIONAL_MODEL_IDS.length, 3);
		assert.equal(SYR_DEVICE_MODEL_IDS.length, 12);
		assert.deepEqual(Object.keys(SYR_DEVICE_MODELS), [...SYR_DEVICE_MODEL_IDS]);
	});

	it("uses the documented API path and records bulk-read verification per model", () => {
		for (const id of SYR_DEVICE_MODEL_IDS) {
			const model = getSyrDeviceModel(id);
			assert.equal(typeof model.needsAdmForProtectedValues, "boolean");

			if ((SYR_PUBLIC_API_MODEL_IDS as readonly string[]).includes(id)) {
				assert.equal(model.apiPath, id === "neoSoft2500" || id === "neoSoft5000" ? "neosoft" : "trio");
				assert.ok(model.minimumFirmware);
			} else {
				assert.equal(model.minimumFirmware, null);
			}
		}
		assert.equal(getSyrDeviceModel("trioDfrLs").bulkRead, "supported");
		assert.equal(getSyrDeviceModel("trioLock").bulkRead, "unverified");
	});

	it("uses one shared API port and identifies devices by serial number", () => {
		assert.equal(SYR_API_PORT, 5333);
		assert.equal(SYR_SERIAL_NUMBER_COMMAND, "SRN");
		assert.ok(
			getSupportedSyrTelemetryCommands("trioLock").some(item => item.command === SYR_SERIAL_NUMBER_COMMAND),
		);
		assert.ok(SYR_ADDITIONAL_API_COMMANDS.includes(SYR_SERIAL_NUMBER_COMMAND));
	});

	it("marks ADM requirements only on profiles that need protected-value access", () => {
		for (const id of SYR_PUBLIC_API_MODEL_IDS) {
			assert.equal(getSyrDeviceModel(id).needsAdmForProtectedValues, false);
		}
		assert.equal(getSyrDeviceModel("safeTechConnect2422").needsAdmForProtectedValues, true);
		assert.equal(getSyrDeviceModel("polygonvatro").needsAdmForProtectedValues, true);
	});

	it("reports only documented product-specific functions", () => {
		assert.equal(supportsSyrDeviceFeature("trioLock", "leakProtection"), true);
		assert.equal(supportsSyrDeviceFeature("safeTechPlus", "microLeakTest"), true);
		assert.equal(supportsSyrDeviceFeature("ac3200", "heatingFilling"), true);
		assert.equal(supportsSyrDeviceFeature("ac3228", "fillingCycleMonitor"), true);
		assert.equal(supportsSyrDeviceFeature("rsa", "backwash"), true);
		assert.equal(supportsSyrDeviceFeature("neoSoft2500", "softening"), true);
		assert.equal(supportsSyrDeviceFeature("neoSoft5000", "leakProtection"), false);
		assert.equal(supportsSyrDeviceFeature("rsa", "heatingFilling"), false);
	});

	it("lists common network and alarm support for the main device profiles", () => {
		for (const id of [...SYR_PUBLIC_API_MODEL_IDS, "safeTechConnect2422", "polygonvatro"] as const) {
			assert.equal(supportsSyrDeviceFeature(id, "network"), true);
			assert.equal(supportsSyrDeviceFeature(id, "alarmHandling"), true);
		}
		assert.equal(supportsSyrDeviceFeature("safeFloorConnect", "network"), false);
		assert.ok(getSupportedSyrFeatureCommands("trioLock", "network").includes("WFK"));
		assert.ok(getSupportedSyrFeatureCommands("neoSoft5000", "alarmHandling").includes("ALM"));
	});

	it("returns no feature commands for unsupported product functions", () => {
		assert.deepEqual(getSupportedSyrFeatureCommands("rsa", "leakProtection"), []);
		assert.deepEqual(getSupportedSyrFeatureCommands("ac3200", "backwash"), []);
		assert.deepEqual(getSupportedSyrFeatureCommands("neoSoft2500", "regenerationSettings"), ["RMO", "RPD", "RTM"]);
	});

	it("returns the telemetry commands supported by each model", () => {
		const trio = getSupportedSyrTelemetryCommands("trioLock").map(item => item.command);
		const neoSoft2500 = getSupportedSyrTelemetryCommands("neoSoft2500").map(item => item.command);
		const neoSoft5000 = getSupportedSyrTelemetryCommands("neoSoft5000").map(item => item.command);

		assert.ok(trio.includes("BAR2"));
		assert.ok(!trio.includes("NRT"));
		assert.ok(neoSoft2500.includes("VPS1"));
		assert.ok(!neoSoft2500.includes("VPS2"));
		assert.ok(neoSoft5000.includes("VPS2"));
	});

	it("does not imply that missing or unsupported telemetry values are zero", () => {
		assert.equal(getSyrTelemetryCommand("cft")?.dataType, "unknown");
		assert.equal(getSyrTelemetryCommand("not-a-command"), undefined);
	});

	it("validates model IDs from untrusted configuration values", () => {
		assert.equal(isSyrDeviceModelId("neoSoft5000"), true);
		assert.equal(isSyrDeviceModelId("unknown"), false);
		assert.equal(isSyrDeviceModelId(null), false);
	});

	it("describes the SafeTech-family API profiles independently of the public product matrix", () => {
		const safeTech = getSyrDeviceModel("safeTechConnect2422");
		const polygonvatro = getSyrDeviceModel("polygonvatro");
		assert.equal(safeTech.apiPath, "safe-tec");
		assert.equal(safeTech.needsAdmForProtectedValues, true);
		assert.equal(safeTech.bulkRead, "supported");
		assert.equal(polygonvatro.apiPath, "safe-tec");
		assert.equal(supportsSyrDeviceFeature("polygonvatro", "waterQualitySensors"), false);
		assert.ok(SYR_ADDITIONAL_API_COMMANDS.includes("FSL"));
	});

	it("models SafeFloor as a separate accessory API with individual polling", () => {
		const floorSensor = getSyrDeviceModel("safeFloorConnect");
		assert.equal(floorSensor.apiPath, "floorsensor");
		assert.equal(floorSensor.bulkRead, "not-used");
		assert.equal(floorSensor.needsAdmForProtectedValues, false);
		assert.equal(supportsSyrDeviceFeature("safeFloorConnect", "network"), false);
		assert.equal(supportsSyrDeviceFeature("safeFloorConnect", "batteryMonitoring"), true);
	});

	it("keeps write support explicit for the telemetry commands that allow it", () => {
		assert.equal(getSyrTelemetryCommand("BUZ")?.set, true);
		assert.equal(getSyrTelemetryCommand("NMT")?.set, true);
		assert.equal(getSyrTelemetryCommand("FLO")?.set, false);
	});
});
