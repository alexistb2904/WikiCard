/** The server owns the deadline; only elapsed time is measured on the client. */
export function remainingArenaSeconds(deadline: string | null, serverNow: string, localReceivedAt: number, localNow: number): number {
	if (!deadline) return 0;
	return Math.max(0, Math.ceil((Date.parse(deadline) - Date.parse(serverNow) - (localNow - localReceivedAt)) / 1000));
}
