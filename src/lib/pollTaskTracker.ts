/** Tracks active asynchronous polling tasks so adapter shutdown can await them. */
export class PollTaskTracker {
	private readonly tasks = new Set<Promise<unknown>>();

	/**
	 * Registers a task and removes it from the active set on either outcome.
	 *
	 * @param task - Polling task to track.
	 * @returns The original task.
	 */
	public track<T>(task: Promise<T>): Promise<T> {
		this.tasks.add(task);
		void task.then(
			() => this.tasks.delete(task),
			() => this.tasks.delete(task),
		);
		return task;
	}

	/**
	 * Waits until all currently active tasks have settled.
	 *
	 * The loop also covers tasks added while a previous batch is settling.
	 */
	public async waitForAll(): Promise<void> {
		while (this.tasks.size > 0) {
			await Promise.allSettled([...this.tasks]);
		}
	}
}
