/**
 * Limits the number of HTTP requests active across all configured SYR devices.
 *
 * Per-device request queues and minimum start intervals remain independent.
 * A limiter slot is held only while the HTTP request and response processing run.
 */
export class SyrDeviceRequestLimiter {
	private activeRequests = 0;
	private readonly waiters: Array<{
		resolve: (release: () => void) => void;
		reject: (reason: unknown) => void;
		signal?: AbortSignal;
		abortHandler?: () => void;
	}> = [];

	/**
	 * Creates a limiter with a fixed maximum number of active requests.
	 *
	 * @param maximumConcurrentRequests - Maximum number of requests allowed at once.
	 */
	public constructor(private readonly maximumConcurrentRequests: number) {
		if (!Number.isInteger(maximumConcurrentRequests) || maximumConcurrentRequests < 1) {
			throw new RangeError("The maximum number of concurrent requests must be a positive integer.");
		}
	}

	/**
	 * Runs an asynchronous operation while holding one global request slot.
	 *
	 * @param operation - HTTP request and response-processing operation.
	 * @param signal - Optional signal used to cancel a request waiting for a slot.
	 * @returns The operation result.
	 */
	public async runExclusive<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
		const release = await this.acquire(signal);
		try {
			if (signal?.aborted) {
				throw getAbortReason(signal);
			}
			return await operation();
		} finally {
			release();
		}
	}

	private acquire(signal?: AbortSignal): Promise<() => void> {
		if (signal?.aborted) {
			return Promise.reject(getAbortReason(signal));
		}
		if (this.activeRequests < this.maximumConcurrentRequests) {
			this.activeRequests++;
			return Promise.resolve(this.createRelease());
		}

		return new Promise((resolve, reject) => {
			const waiter: {
				resolve: (release: () => void) => void;
				reject: (reason: unknown) => void;
				signal?: AbortSignal;
				abortHandler?: () => void;
			} = { resolve, reject, signal };

			if (signal) {
				waiter.abortHandler = () => {
					const index = this.waiters.indexOf(waiter);
					if (index >= 0) {
						this.waiters.splice(index, 1);
					}
					signal.removeEventListener("abort", waiter.abortHandler!);
					reject(getAbortReason(signal));
				};
				signal.addEventListener("abort", waiter.abortHandler, { once: true });
			}
			this.waiters.push(waiter);
		});
	}

	private createRelease(): () => void {
		let released = false;
		return () => {
			if (released) {
				return;
			}
			released = true;
			this.activeRequests--;
			this.dispatchWaiters();
		};
	}

	private dispatchWaiters(): void {
		while (this.activeRequests < this.maximumConcurrentRequests && this.waiters.length > 0) {
			const waiter = this.waiters.shift()!;
			if (waiter.signal && waiter.abortHandler) {
				waiter.signal.removeEventListener("abort", waiter.abortHandler);
			}
			if (waiter.signal?.aborted) {
				waiter.reject(getAbortReason(waiter.signal));
				continue;
			}
			this.activeRequests++;
			waiter.resolve(this.createRelease());
		}
	}
}

/**
 * Returns the reason associated with an aborted operation.
 *
 * @param signal - Aborted signal.
 * @returns Existing abort reason or a standard AbortError.
 */
function getAbortReason(signal: AbortSignal): unknown {
	return signal.reason ?? Object.assign(new Error("The operation was aborted."), { name: "AbortError" });
}
