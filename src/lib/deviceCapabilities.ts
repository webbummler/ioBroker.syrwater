/** Shared local HTTP API port used by all supported SYR device families. */
export const SYR_API_PORT = 5333;

/** API command used to read the stable device serial number. */
export const SYR_SERIAL_NUMBER_COMMAND = "SRN";

/**
 * Product capabilities and documented telemetry support of SYR local-API devices.
 *
 * Keep this as the single source of truth for model-specific object creation. A key
 * missing from a device's support matrix must not be created with a placeholder value.
 */

/** Stable internal IDs for the nine products listed in the public SYR API reference. */
export const SYR_PUBLIC_API_MODEL_IDS = [
	"trioLock",
	"safeTechLock",
	"ac3200",
	"ac3228",
	"rsa",
	"trioDfrLs",
	"safeTechPlus",
	"neoSoft2500",
	"neoSoft5000",
] as const;

/** Additional profiles not listed in the current public API reference. */
export const SYR_ADDITIONAL_MODEL_IDS = ["safeTechConnect2422", "polygonvatro", "safeFloorConnect"] as const;

/** All device profiles supported by the adapter. */
export const SYR_DEVICE_MODEL_IDS = [...SYR_PUBLIC_API_MODEL_IDS, ...SYR_ADDITIONAL_MODEL_IDS] as const;

/** Supported SYR product or accessory model. */
export type SyrDeviceModelId = (typeof SYR_DEVICE_MODEL_IDS)[number];

/** Product-specific functions that can be enabled for a model. */
export type SyrDeviceFeature =
	| "network"
	| "alarmHandling"
	| "leakProtection"
	| "leakProfiles"
	| "microLeakTest"
	| "selfLearning"
	| "temporaryLeakProtectionDisable"
	| "heatingFilling"
	| "fillingCycleMonitor"
	| "backwash"
	| "softening"
	| "regenerationSettings"
	| "waterMeasurement"
	| "waterQualitySensors"
	| "floorSensorAssociation"
	| "floorLeakDetection"
	| "batteryMonitoring"
	| "sleepManagement";

/** Metadata used to select the API path and the model-specific feature set. */
export interface SyrDeviceModelDefinition {
	/** Stable model ID used by the adapter configuration. */
	readonly id: SyrDeviceModelId;
	/** Product name shown to users. */
	readonly name: string;
	/** API path segment used by the device family. */
	readonly apiPath: "trio" | "neosoft" | "safe-tec" | "floorsensor";
	/** Whether ADM mode is required to read protected values from this device. */
	readonly needsAdmForProtectedValues: boolean;
	/** Whether a bulk /get/all request is known to be supported. */
	readonly bulkRead: "supported" | "not-used" | "unverified";
	/** Minimum firmware version stated in the SYR API reference, or unknown for additional profiles. */
	readonly minimumFirmware: string | null;
	/** Functions documented for this product. */
	readonly features: readonly SyrDeviceFeature[];
	/** Model-specific behavior that should be visible in the documentation. */
	readonly notes?: readonly string[];
}

const COMMON_FEATURES = ["network", "alarmHandling"] as const satisfies readonly SyrDeviceFeature[];
const LEAK_PROTECTION_FEATURES = [
	...COMMON_FEATURES,
	"leakProtection",
	"leakProfiles",
	"microLeakTest",
	"selfLearning",
	"temporaryLeakProtectionDisable",
] as const satisfies readonly SyrDeviceFeature[];
const HEATING_FILLING_FEATURES = [
	...COMMON_FEATURES,
	"heatingFilling",
	"fillingCycleMonitor",
] as const satisfies readonly SyrDeviceFeature[];
const ADDITIONAL_LEAK_PROTECTION_FEATURES = [
	...LEAK_PROTECTION_FEATURES,
	"waterMeasurement",
	"floorSensorAssociation",
] as const satisfies readonly SyrDeviceFeature[];

/** Capability catalogue for all products in the public API reference. */
export const SYR_DEVICE_MODELS = {
	trioLock: {
		id: "trioLock",
		name: "TRIO Lock",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "2.24",
		features: LEAK_PROTECTION_FEATURES,
	},
	safeTechLock: {
		id: "safeTechLock",
		name: "SafeTech Lock",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "2.24",
		features: LEAK_PROTECTION_FEATURES,
	},
	ac3200: {
		id: "ac3200",
		name: "AC 3200",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "2.24",
		features: HEATING_FILLING_FEATURES,
	},
	ac3228: {
		id: "ac3228",
		name: "AC 3228",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "2.24",
		features: HEATING_FILLING_FEATURES,
	},
	rsa: {
		id: "rsa",
		name: "RSA",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "2.24",
		features: [...COMMON_FEATURES, "backwash"],
	},
	trioDfrLs: {
		id: "trioDfrLs",
		name: "TRIO DFR LS",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "134",
		features: LEAK_PROTECTION_FEATURES,
	},
	safeTechPlus: {
		id: "safeTechPlus",
		name: "SafeTech+",
		apiPath: "trio",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "134",
		features: LEAK_PROTECTION_FEATURES,
	},
	neoSoft2500: {
		id: "neoSoft2500",
		name: "NeoSoft 2500",
		apiPath: "neosoft",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "1.026",
		features: [...COMMON_FEATURES, "softening", "regenerationSettings"],
		notes: ["Single-column softener: only bottle reserve RE1 is available."],
	},
	neoSoft5000: {
		id: "neoSoft5000",
		name: "NeoSoft 5000",
		apiPath: "neosoft",
		needsAdmForProtectedValues: false,
		bulkRead: "unverified",
		minimumFirmware: "1.060",
		features: [...COMMON_FEATURES, "softening", "regenerationSettings"],
		notes: [
			"Dual-column softener: bottle reserves RE1 and RE2 are available.",
			"The documented RPD and RTM settings do not affect automatic regeneration on this model.",
		],
	},
	safeTechConnect2422: {
		id: "safeTechConnect2422",
		name: "SafeTech Connect 2422",
		apiPath: "safe-tec",
		needsAdmForProtectedValues: true,
		bulkRead: "supported",
		minimumFirmware: null,
		features: ADDITIONAL_LEAK_PROTECTION_FEATURES,
		notes: [
			"SafeTech-family JSON API profile documented by the community and used by ioBroker.wamo.",
			"ADM mode is required before protected values can be read.",
		],
	},
	polygonvatro: {
		id: "polygonvatro",
		name: "POLYGONVATRO Water Monitor",
		apiPath: "safe-tec",
		needsAdmForProtectedValues: true,
		bulkRead: "supported",
		minimumFirmware: null,
		features: [...LEAK_PROTECTION_FEATURES, "waterMeasurement", "floorSensorAssociation"],
		notes: [
			"Based on the SafeTech Connect 2422 hardware family.",
			"WAMO documents missing pressure, temperature and conductivity sensors; do not create BAR, CEL or CND states for this profile.",
		],
	},
	safeFloorConnect: {
		id: "safeFloorConnect",
		name: "SafeFloor Connect (accessory)",
		apiPath: "floorsensor",
		needsAdmForProtectedValues: false,
		bulkRead: "not-used",
		minimumFirmware: null,
		features: ["floorLeakDetection", "batteryMonitoring", "sleepManagement"],
		notes: [
			"Separate accessory endpoint; WAMO polls individual fields rather than /get/all.",
			"No mandatory ADM requirement is established for this accessory profile; firmware-specific behavior must be verified.",
			"Keep-online operation can significantly reduce battery life; it must not be enabled by default.",
		],
	},
} as const satisfies Record<SyrDeviceModelId, SyrDeviceModelDefinition>;

/** Data types used by the telemetry commands in the SYR API reference. */
export type SyrApiDataType = "boolean" | "integer" | "long" | "string" | "unknown";

/**
 * A telemetry command and the products for which the SYR reference lists it.
 *
 * `scale` converts the raw API value into the displayed unit. It is intentionally
 * separate from the API data type so the parser can retain the original value first.
 */
export interface SyrTelemetryCommandDefinition {
	/** Three-character command from the SYR API. */
	readonly command: string;
	/** Short, user-facing description. */
	readonly description: string;
	/** Data type stated in the API reference, or unknown if the reference omits it. */
	readonly dataType: SyrApiDataType;
	/** Display unit, when specified. */
	readonly unit?: string;
	/** Optional multiplier applied to the raw value for the displayed unit. */
	readonly scale?: number;
	/** Whether the command can be read. */
	readonly get: true;
	/** Whether the command can be written. */
	readonly set: boolean;
	/** Products for which the API reference marks the command as supported. */
	readonly supportedBy: readonly SyrDeviceModelId[];
}

const ALL_MODELS = SYR_PUBLIC_API_MODEL_IDS;
const FILL_MODELS = ["ac3200", "ac3228"] as const;
const SOFTENER_MODELS = ["neoSoft2500", "neoSoft5000"] as const;

/**
 * API command groups for the product-specific functions. These names are the raw
 * command mnemonics; read/write direction and value validation are defined separately.
 */
export const SYR_FEATURE_COMMANDS = {
	leakProtection: ["AB", "VLV"],
	leakProfiles: ["PAx", "PVx", "PTx", "PFx", "PMx", "PWx", "PBx", "PRx", "PRF"],
	microLeakTest: ["DEX", "DMA", "DRP", "DSV", "DTT"],
	selfLearning: ["SLP", "SLV", "SLT", "SLF", "SLD", "SLE"],
	temporaryLeakProtectionDisable: ["TMP"],
	heatingFilling: ["STA", "PRC", "LRC", "DFI", "RMT", "RVT"],
	fillingCycleMonitor: ["RCC", "RCD", "RCN", "RMN"],
	backwash: ["COA", "COM", "RSA", "RSD", "RSE", "SSA", "SSE"],
	softening: ["IWH", "OWH", "SS1", "SV1", "RE1", "RE2", "RG1", "RTI", "SRH", "SRV"],
	regenerationSettings: ["RMO", "RPD", "RTM"],
	waterMeasurement: ["AVO", "FLO", "LTV", "VOL"],
	waterQualitySensors: ["BAR", "CEL", "CND"],
	floorSensorAssociation: ["FSL", "FSA"],
	floorLeakDetection: ["ALA", "BAT"],
	batteryMonitoring: ["BAT"],
	sleepManagement: ["SLP"],
	network: ["WFC", "WFD", "WFK", "WFL", "WFR", "WFS", "WIP", "WGW", "EIP", "EGW", "MAC1", "MAC2"],
	alarmHandling: ["ALA", "ALM", "WRN", "ALW", "NOT", "ALN"],
} as const satisfies Record<SyrDeviceFeature, readonly string[]>;

/**
 * Device-specific telemetry matrix transcribed from the SYR "Sensorik & Statuswerte"
 * validity table. CFT and CFV are listed as supported, but their type/description is
 * missing from the command table in the public reference and is therefore left unknown.
 */
export const SYR_TELEMETRY_COMMANDS = [
	{
		command: "AVO",
		description: "Current draw volume",
		dataType: "integer",
		unit: "ml",
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock", "trioDfrLs", "safeTechPlus", ...SOFTENER_MODELS],
	},
	{
		command: "BAR",
		description: "Inlet pressure",
		dataType: "integer",
		unit: "mbar",
		get: true,
		set: false,
		supportedBy: ["ac3228", "neoSoft5000"],
	},
	{
		command: "BAR2",
		description: "Outlet pressure",
		dataType: "integer",
		unit: "mbar",
		get: true,
		set: false,
		supportedBy: ["trioLock", "ac3200", "ac3228", "safeTechPlus"],
	},
	{
		command: "BAT",
		description: "Battery voltage",
		dataType: "integer",
		unit: "V",
		scale: 0.01,
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock", "ac3200", "ac3228", "rsa", "trioDfrLs", "safeTechPlus"],
	},
	{
		command: "BUZ",
		description: "Alarm buzzer",
		dataType: "boolean",
		get: true,
		set: true,
		supportedBy: ALL_MODELS,
	},
	{
		command: "CEL",
		description: "Temperature",
		dataType: "integer",
		unit: "°C",
		get: true,
		set: false,
		supportedBy: ["safeTechPlus", "neoSoft5000"],
	},
	{
		command: "CFT",
		description: "CFT (not described in the public command table)",
		dataType: "unknown",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "CFV",
		description: "CFV (not described in the public command table)",
		dataType: "unknown",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "CND",
		description: "Conductivity",
		dataType: "integer",
		unit: "µS/cm",
		get: true,
		set: false,
		supportedBy: ["ac3200", "ac3228", "safeTechPlus", "neoSoft5000"],
	},
	{
		command: "FLO",
		description: "Current flow rate",
		dataType: "integer",
		unit: "l/h",
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock", "ac3200", "ac3228", "trioDfrLs", "safeTechPlus", ...SOFTENER_MODELS],
	},
	{
		command: "LFT",
		description: "Duration of the last refill",
		dataType: "integer",
		unit: "s",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "LFV",
		description: "Volume of the last refill",
		dataType: "integer",
		unit: "l",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "LTV",
		description: "Volume of the last water draw",
		dataType: "integer",
		unit: "l",
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock", "trioDfrLs", "safeTechPlus", ...SOFTENER_MODELS],
	},
	{
		command: "NMT",
		description: "Days until valve self-test",
		dataType: "integer",
		unit: "d",
		get: true,
		set: true,
		supportedBy: ["trioLock", "safeTechLock"],
	},
	{
		command: "NPT",
		description: "Days until flow sensor alarm A8",
		dataType: "integer",
		unit: "d",
		get: true,
		set: true,
		supportedBy: ["trioLock", "safeTechLock"],
	},
	{
		command: "NMS",
		description: "Time since last valve movement",
		dataType: "long",
		unit: "s",
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock"],
	},
	{
		command: "NPS",
		description: "Time since last turbine impulse",
		dataType: "long",
		unit: "s",
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock", "trioDfrLs", "safeTechPlus"],
	},
	{
		command: "NRT",
		description: "Time since last refill",
		dataType: "integer",
		unit: "s",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "SRN",
		description: "Device serial number",
		dataType: "string",
		get: true,
		set: false,
		supportedBy: ALL_MODELS,
	},
	{
		command: "TRT",
		description: "Cumulative refill duration",
		dataType: "integer",
		unit: "s",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "TRV",
		description: "Cumulative refilled volume",
		dataType: "integer",
		unit: "l",
		get: true,
		set: false,
		supportedBy: FILL_MODELS,
	},
	{
		command: "VER",
		description: "Device firmware version",
		dataType: "string",
		get: true,
		set: false,
		supportedBy: ALL_MODELS,
	},
	{
		command: "VOL",
		description: "Cumulative water consumption",
		dataType: "integer",
		unit: "l",
		get: true,
		set: false,
		supportedBy: ["trioLock", "safeTechLock", "trioDfrLs", "safeTechPlus", ...SOFTENER_MODELS],
	},
	{
		command: "VPS1",
		description: "Time without turbine impulses at control head 1",
		dataType: "integer",
		unit: "s",
		get: true,
		set: false,
		supportedBy: SOFTENER_MODELS,
	},
	{
		command: "VPS2",
		description: "Time without turbine impulses at control head 2",
		dataType: "integer",
		unit: "s",
		get: true,
		set: false,
		supportedBy: ["neoSoft5000"],
	},
] as const satisfies readonly SyrTelemetryCommandDefinition[];

/**
 * Additional SafeTech-family commands observed in community documentation and WAMO.
 * Keep these separate from the public telemetry matrix until types, units and per-firmware
 * availability have been confirmed before creating corresponding states.
 */
export const SYR_ADDITIONAL_API_COMMANDS = [
	"AB",
	"ADM(2)f",
	"ALA",
	"AVO",
	"BAR",
	"BAT",
	"CEL",
	"CND",
	"CNO",
	"FLO",
	"FRN",
	"FSL",
	"LTV",
	"MAC",
	"NET",
	"PRF",
	"PN1",
	"PV1",
	"PT1",
	"PF1",
	"PM1",
	"PR1",
	"PB1",
	"PA1",
	"PW1",
	"SLP",
	"SRN",
	"TYP",
	"UPG",
	"VER",
	"VOL",
	"WFC",
	"WFR",
	"WIP",
	"WGW",
] as const;

/**
 * Checks whether a value is one of the model IDs supported by this adapter.
 *
 * @param value - Untrusted value, for example read from adapter configuration
 * @returns True when the value is a supported model ID
 */
export function isSyrDeviceModelId(value: unknown): value is SyrDeviceModelId {
	return typeof value === "string" && (SYR_DEVICE_MODEL_IDS as readonly string[]).includes(value);
}

/**
 * Returns the static metadata of a supported model.
 *
 * @param modelId - Supported product model
 * @returns Model definition
 */
export function getSyrDeviceModel(modelId: SyrDeviceModelId): SyrDeviceModelDefinition {
	return SYR_DEVICE_MODELS[modelId];
}

/**
 * Checks whether a model implements a product-specific feature.
 *
 * @param modelId - Supported product model
 * @param feature - Function to check
 * @returns True when the SYR reference lists this feature for the model
 */
export function supportsSyrDeviceFeature(modelId: SyrDeviceModelId, feature: SyrDeviceFeature): boolean {
	return (SYR_DEVICE_MODELS[modelId].features as readonly SyrDeviceFeature[]).includes(feature);
}

/**
 * Returns the API commands for a feature only when the selected model supports it.
 *
 * @param modelId - Supported product model
 * @param feature - Function to resolve
 * @returns Command mnemonics, or an empty array when the model does not support it
 */
export function getSupportedSyrFeatureCommands(
	modelId: SyrDeviceModelId,
	feature: SyrDeviceFeature,
): readonly string[] {
	return supportsSyrDeviceFeature(modelId, feature) ? SYR_FEATURE_COMMANDS[feature] : [];
}

/**
 * Returns only the telemetry commands documented for the selected model.
 *
 * @param modelId - Supported product model
 * @returns Supported telemetry command definitions
 */
export function getSupportedSyrTelemetryCommands(modelId: SyrDeviceModelId): readonly SyrTelemetryCommandDefinition[] {
	return SYR_TELEMETRY_COMMANDS.filter(command =>
		command.supportedBy.some(supportedModel => supportedModel === modelId),
	);
}

/**
 * Finds the definition of one documented telemetry command.
 *
 * @param command - Three-character API command, case-insensitive
 * @returns Command definition, or undefined when it is not in the public telemetry table
 */
export function getSyrTelemetryCommand(command: string): SyrTelemetryCommandDefinition | undefined {
	const normalized = command.trim().toUpperCase();
	return SYR_TELEMETRY_COMMANDS.find(definition => definition.command === normalized);
}
