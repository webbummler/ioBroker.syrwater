# SYR local API capability matrix

This file records the product/function mapping from the [official SYR device API reference](https://iotsyrpublicapi.z1.web.core.windows.net/). Keep it in sync with `src/lib/deviceCapabilities.ts`.

## API profiles and endpoints

The adapter uses one shared local HTTP API port (`5333`). The URL path depends on the device family; it is not a separate port or a reason to run a network-wide discovery scan. Devices are configured manually by IP address.

| Device profile | API path | ADM required for protected values | Bulk read |
| --- | --- | --- | --- |
| Public TRIO products (7) | `/trio` | No ADM requirement documented | TRIO DFR LS verified; other models pending device tests |
| Public NeoSoft 2500/5000 | `/neosoft` | No ADM requirement documented | Pending device tests |
| SafeTech Connect 2422 | `/safe-tec` | Yes | `/get/all` documented by the community |
| POLYGONVATRO Water Monitor | `/safe-tec` | Yes | `/get/all` documented by the community |
| SafeFloor Connect accessory | `/floorsensor` | No mandatory ADM requirement established | WAMO polls individual commands |

The API path and the ADM requirement are independent profile properties. The HTTP client, request scheduling, polling and state handling should remain shared; only behavior that differs at the protocol boundary belongs in a dedicated handler.

Device identity is based on the serial number (`SRN`), not the configured IP address. MAC address information is retained as device metadata, not used as the primary object ID. If a supported device does not return an `SRN`, that exceptional case must be handled explicitly rather than silently treating a changing IP address as its identity.

## Official products

| Model ID | Product | API path | Minimum firmware | Product-specific functions |
| --- | --- | --- | --- | --- |
| `trioLock` | TRIO Lock | `trio` | 2.24 | Leak protection, profiles, micro-leak test, self-learning, temporary suspension |
| `safeTechLock` | SafeTech Lock | `trio` | 2.24 | Leak protection, profiles, micro-leak test, self-learning, temporary suspension |
| `ac3200` | AC 3200 | `trio` | 2.24 | Heating-system filling and filling-cycle monitoring |
| `ac3228` | AC 3228 | `trio` | 2.24 | Heating-system filling and filling-cycle monitoring |
| `rsa` | RSA | `trio` | 2.24 | Automatic backwash and backwash reminders |
| `trioDfrLs` | TRIO DFR LS | `trio` | 134 | Leak protection, profiles, micro-leak test, self-learning, temporary suspension |
| `safeTechPlus` | SafeTech+ | `trio` | 134 | Leak protection, profiles, micro-leak test, self-learning, temporary suspension |
| `neoSoft2500` | NeoSoft 2500 | `neosoft` | 1.026 | Softening and regeneration settings; single-column system |
| `neoSoft5000` | NeoSoft 5000 | `neosoft` | 1.060 | Softening and regeneration settings; dual-column system |

All nine products have the documented network and alarm/notification interfaces. Minimum firmware versions are taken from the product table in the SYR reference.

## Additional products and accessories

| Profile | Capabilities established by WAMO/community documentation | Known limitations |
| --- | --- | --- |
| SafeTech Connect 2422 | Leak protection, valve control, water-volume/flow values, profiles, alarms, network values, optional paired floor sensors | Protected values require ADM mode. Keep the protocol-specific behavior behind the API boundary, while sharing the common adapter logic. |
| POLYGONVATRO Water Monitor | SafeTech 2422 family, leak protection, valve control, volume/flow, profiles, alarms and network values | WAMO documents missing pressure, temperature and conductivity sensors. Do not create `BAR`, `CEL` or `CND` states. |
| SafeFloor Connect | Floor-leak detection, serial/hardware information, battery and environment information, sleep control | Separate `/floorsensor` endpoint. WAMO reads individual commands. Keeping the sensor online can sharply reduce battery life; never enable this by default. |

The additional command names currently evidenced by the community reference/WAMO are `AB`, `ADM(2)f`, `ALA`, `AVO`, `BAR`, `BAT`, `CEL`, `CND`, `CNO`, `FLO`, `FRN`, `FSL`, `LTV`, `MAC`, `NET`, `PRF`, `SLP`, `TYP`, `UPG`, profile fields (`PAx`, `PNx`, `PVx`, `PTx`, `PFx`, `PMx`, `PRx`, `PBx`, `PWx`), `SRN`, `VER`, `VOL`, `WFC`, `WFR`, `WIP` and `WGW`. This list records observed mnemonics only; it is not yet a complete typed validity matrix. The type, unit, access level and writable behavior of every additional command must be confirmed before adding its state definition.

## Official product-function matrix

`✓` means the public reference lists the function for that product. `—` means it does not.

| Function | TRIO Lock | SafeTech Lock | AC 3200 | AC 3228 | RSA | TRIO DFR LS | SafeTech+ | NeoSoft 2500 | NeoSoft 5000 |
| --- |:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| Network (Wi-Fi/LAN) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Alarm, warning and notification handling | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Shut-off valve and leak protection | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — |
| Leak profiles | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — |
| Micro-leak test | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — |
| Self-learning phase | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — |
| Temporary leak-protection suspension | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — |
| Heating-system filling | — | — | ✓ | ✓ | — | — | — | — | — |
| Filling-cycle monitoring | — | — | ✓ | ✓ | — | — | — | — | — |
| Automatic backwash | — | — | — | — | ✓ | — | — | — | — |
| Softening / regeneration | — | — | — | — | — | — | — | ✓ | ✓ |

### Function command groups

The groups below identify the API commands that will back the corresponding ioBroker channels/states. Read/write access and value validation must be retained per command, not inferred only from the feature name.

| Function | API commands | Availability |
| --- | --- | --- |
| Shut-off valve | `AB` (open/close), `VLV` (position) | Four leak-protection models |
| Leak profiles | `PAx`, `PVx`, `PTx`, `PFx`, `PMx`, `PWx`, `PBx`, `PRx`, `PRF` | Four leak-protection models |
| Micro-leak test | `DEX`, `DMA`, `DRP`, `DSV`, `DTT` | Four leak-protection models |
| Self-learning | `SLP`, `SLV`, `SLT`, `SLF`, `SLD`, `SLE` | Four leak-protection models |
| Temporary suspension | `TMP` | Four leak-protection models |
| Heating fill status and mode | `STA`, `PRC`, `LRC`, `DFI` | AC 3200 and AC 3228 |
| Filling leak protection | `RMT`, `RVT` | AC 3200 and AC 3228 |
| Filling-cycle monitoring | `RCC`, `RCD`, `RCN`, `RMN` | AC 3200 and AC 3228 |
| Backwash and reminders | `COA`, `COM`, `RSA`, `RSD`, `RSE`, `SSA`, `SSE` | RSA |
| Softening status | `IWH`, `OWH`, `SS1`, `SV1`, `RE1`, `RE2`, `RG1`, `RTI`, `SRH`, `SRV` | Both NeoSoft models; `RE2` only on NeoSoft 5000 |
| Regeneration settings | `RMO`, `RPD`, `RTM` | Both NeoSoft models; `RPD` and `RTM` have no effect on NeoSoft 5000 |
| Network | `WFC`, `WFD`, `WFK`, `WFL`, `WFR`, `WFS`, `WIP`, `WGW`, `EIP`, `EGW`, `MAC1`, `MAC2` | All nine products; `EIP`/`EGW` only where LAN is available |
| Alarms, warnings and notifications | `ALA`, `ALM`, `WRN`, `ALW`, `NOT`, `ALN` | All nine products |

`WFK` is a write-only Wi-Fi key and must never be exposed as a readable state or written to logs. When configuring Wi-Fi, the key must be sent before the SSID (`WFC`).

## Official telemetry command matrix

The product columns follow the order used in the public SYR validity table. This matrix is the source for conditional creation of telemetry states.

| Command | Description | TRIO Lock | SafeTech Lock | AC 3200 | AC 3228 | RSA | TRIO DFR LS | SafeTech+ | NeoSoft 2500 | NeoSoft 5000 |
| --- | --- |:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|:---:|
| `AVO` | Current draw volume | ✓ | ✓ | — | — | — | ✓ | ✓ | ✓ | ✓ |
| `BAR` | Inlet pressure | — | — | — | ✓ | — | — | — | — | ✓ |
| `BAR2` | Outlet pressure | ✓ | — | ✓ | ✓ | — | — | ✓ | — | — |
| `BAT` | Battery voltage | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — | — |
| `BUZ` | Alarm buzzer | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `CEL` | Temperature | — | — | — | — | — | — | ✓ | — | ✓ |
| `CFT` | Not described in command table | — | — | ✓ | ✓ | — | — | — | — | — |
| `CFV` | Not described in command table | — | — | ✓ | ✓ | — | — | — | — | — |
| `CND` | Conductivity | — | — | ✓ | ✓ | — | — | ✓ | — | ✓ |
| `FLO` | Current flow rate | ✓ | ✓ | ✓ | ✓ | — | ✓ | ✓ | ✓ | ✓ |
| `LFT` | Duration of last refill | — | — | ✓ | ✓ | — | — | — | — | — |
| `LFV` | Volume of last refill | — | — | ✓ | ✓ | — | — | — | — | — |
| `LTV` | Volume of last water draw | ✓ | ✓ | — | — | — | ✓ | ✓ | ✓ | ✓ |
| `NMT` | Days until valve self-test | ✓ | ✓ | — | — | — | — | — | — | — |
| `NPT` | Days until flow sensor alarm A8 | ✓ | ✓ | — | — | — | — | — | — | — |
| `NMS` | Time since last valve movement | ✓ | ✓ | — | — | — | — | — | — | — |
| `NPS` | Time since last turbine impulse | ✓ | ✓ | — | — | — | ✓ | ✓ | — | — |
| `NRT` | Time since last refill | — | — | ✓ | ✓ | — | — | — | — | — |
| `SRN` | Device serial number | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `TRT` | Cumulative refill duration | — | — | ✓ | ✓ | — | — | — | — | — |
| `TRV` | Cumulative refilled volume | — | — | ✓ | ✓ | — | — | — | — | — |
| `VER` | Firmware version | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `VOL` | Cumulative water consumption | ✓ | ✓ | — | — | — | ✓ | ✓ | ✓ | ✓ |
| `VPS1` | Time without impulses at control head 1 | — | — | — | — | — | — | — | ✓ | ✓ |
| `VPS2` | Time without impulses at control head 2 | — | — | — | — | — | — | — | — | ✓ |

The API reference defines `BAT` in hundredths of a volt; the capability metadata stores the display conversion as `0.01 V`. `CFT` and `CFV` appear in the product-validity table but have no type, unit or description in the corresponding command table. They must therefore remain explicitly unresolved until verified against a device/firmware capture.

## API behavior and implementation constraints

- Local HTTP API default port: `5333`; paths depend on the device family (`trio`, `neosoft`, `safe-tec` or `floorsensor`). Do not add a per-device port setting.
- The documented read route is `/get/{command}` and the write route is `/set/{command}/{value}`. The SYR write operation is still an HTTP GET request.
- SafeTech-family reads may require `GET /set/ADM/(2)f` before polling and `GET /clr/ADM` to leave the mode. These operations must be serialized with all other requests under the same per-device mutex.
- additional SafeFloor is a distinct accessory API. Poll individual supported commands; do not assume `/get/all` works for it.
- SYR recommends at least 10 seconds between requests to a device. Polling and writes must share one per-device request queue/mutex.
- API errors such as `NSC` (unsupported command) and `MIMA` (value out of range) can be returned inside the JSON payload. A successful HTTP status alone does not mean the command succeeded.
- The bulk route `/get/all` is not described in the public API reference. Its support has been verified on the TRIO DFR LS tested for this adapter and is used as the regular polling path for that profile. SafeTech-family support is documented by the community source. Other public models remain unverified until tested. SafeFloor remains on its separate individual-command API. Continue to verify model- and firmware-specific response differences against real device captures.
- A missing or `null` value is not a numeric zero or `false`. It must not be used to overwrite a previously valid state or to create an unsupported object.
- The supplied `/trio/get/all` example contains `getHWV` and `getCCK`, which are not specified in the public command reference. `getHWV` must not become a model-identification rule without verified signatures; `getCCK` must be treated as sensitive and excluded from states and logs.

## Additional real-device compatibility observations

Sources for the additional profiles: [ioBroker.wamo](https://github.com/smarthausleben/ioBroker.wamo), its [SafeTech command definitions](https://github.com/smarthausleben/ioBroker.wamo/blob/main/lib/device-parameters.js) and [SafeFloor command definitions](https://github.com/smarthausleben/ioBroker.wamo/blob/main/lib/device-parametersFS.js), plus the [community SafeTech API description](https://github.com/ahornung/syr-safetech-connect-api). The linked WAMO [discussion #34](https://github.com/smarthausleben/ioBroker.wamo/discussions/34) is an additional community source; its contents still need to be reviewed before using it as protocol evidence.

The Home Assistant [SYR Connect integration](https://github.com/alexhass/syr_connect) maintains a separate list of deviations observed in real device responses, including missing JSON content-type headers, optional ADM login, percent-encoding problems, inconsistent value types and response-key casing. These are useful test cases, not replacements for the official API contract. We should verify each behavior against our own supported firmware before encoding workarounds.
