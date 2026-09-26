import { redis } from "../lib/redis.js";

const WIKIPEDIA_WORKERS_PAUSED_KEY = "wikicard:wikipedia:workers:paused";

export async function areWikipediaWorkersPaused(): Promise<boolean> {
	return (await redis.get(WIKIPEDIA_WORKERS_PAUSED_KEY)) === "1";
}

export async function setWikipediaWorkersPaused(paused: boolean): Promise<void> {
	if (paused) {
		await redis.set(WIKIPEDIA_WORKERS_PAUSED_KEY, "1");
		return;
	}
	await redis.del(WIKIPEDIA_WORKERS_PAUSED_KEY);
}

export async function wikipediaWorkersShouldContinue(): Promise<boolean> {
	return !(await areWikipediaWorkersPaused());
}
