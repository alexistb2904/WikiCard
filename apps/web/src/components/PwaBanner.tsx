import { BellRing, Download, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
	enablePushNotifications,
	getPushNotificationState,
	getPwaInstallState,
	promptPwaInstall,
	subscribePushState,
	subscribePwaInstall,
	type PushNotificationState,
} from "../lib/pwa";

type BannerKind = "install" | "push";
const DISMISS_FOR_MS = 2 * 24 * 60 * 60 * 1000;

function dismissalKey(kind: BannerKind) {
	return `wikicard:pwa-banner:${kind}:v2`;
}

function isDismissed(kind: BannerKind) {
	try {
		const dismissedAt = Number(localStorage.getItem(dismissalKey(kind)) ?? "0");
		if (!Number.isFinite(dismissedAt) || dismissedAt <= 0) return false;
		if (Date.now() - dismissedAt < DISMISS_FOR_MS) return true;
		localStorage.removeItem(dismissalKey(kind));
		return false;
	} catch {
		return false;
	}
}

function rememberDismissal(kind: BannerKind) {
	try {
		localStorage.setItem(dismissalKey(kind), String(Date.now()));
	} catch {
		// Storage may be unavailable in private/hardened contexts.
	}
}

export function PwaBanner() {
	const [installState, setInstallState] = useState(() => getPwaInstallState());
	const [pushState, setPushState] = useState<PushNotificationState>("unsupported");
	const [dismissedInstall, setDismissedInstall] = useState(() => isDismissed("install"));
	const [dismissedPush, setDismissedPush] = useState(() => isDismissed("push"));
	const [busy, setBusy] = useState(false);

	useEffect(() => subscribePwaInstall(() => setInstallState(getPwaInstallState())), []);

	useEffect(() => {
		const refresh = () =>
			void getPushNotificationState()
				.then(setPushState)
				.catch(() => setPushState("unsupported"));
		refresh();
		return subscribePushState(refresh);
	}, []);

	const kind = useMemo<BannerKind | null>(() => {
		if (installState === "available" && !dismissedInstall) return "install";
		if (installState === "installed" && pushState === "available" && !dismissedPush) return "push";
		return null;
	}, [dismissedInstall, dismissedPush, installState, pushState]);

	if (!kind) return null;

	const dismiss = () => {
		rememberDismissal(kind);
		if (kind === "install") setDismissedInstall(true);
		else setDismissedPush(true);
	};

	const act = async () => {
		setBusy(true);
		try {
			if (kind === "install") {
				const outcome = await promptPwaInstall();
				if (outcome !== "unavailable") dismiss();
			} else {
				const state = await enablePushNotifications();
				setPushState(state);
				if (state === "subscribed" || state === "denied") dismiss();
			}
		} catch {
			// Keep the banner available so the user can retry or use the Profile controls.
		} finally {
			setBusy(false);
		}
	};

	return (
		<aside className="pwa-banner" data-kind={kind} aria-label={kind === "install" ? "Installer WikiCard" : "Activer les notifications"}>
			<span className="pwa-banner-icon" aria-hidden="true">
				{kind === "install" ? <Download size={15} /> : <BellRing size={15} />}
			</span>
			<span className="pwa-banner-copy">
				<strong>{kind === "install" ? "Installer WikiCard" : "Notifications WikiCard"}</strong>
				<small>{kind === "install" ? "Accès rapide en plein écran." : "Défis, échanges et enchères, même app fermée."}</small>
			</span>
			<button type="button" className="pwa-banner-action" onClick={() => void act()} disabled={busy}>
				{busy ? "…" : kind === "install" ? "Installer" : "Activer"}
			</button>
			<button type="button" className="pwa-banner-close" onClick={dismiss} aria-label="Masquer" title="Masquer">
				<X size={15} />
			</button>
		</aside>
	);
}
