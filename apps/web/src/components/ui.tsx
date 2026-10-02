import { useEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type PropsWithChildren, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { playTone } from "../stores/audio";

export function Button({ className = "", onPointerDown, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
	return (
		<button
			className={`wc-button ${className}`}
			disabled={disabled}
			onPointerDown={(event) => {
				if (!disabled) playTone("tap");
				onPointerDown?.(event);
			}}
			{...props}
		/>
	);
}

export function Panel({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={`wc-panel ${className}`} {...props} />;
}

export function Badge({ children, className = "" }: PropsWithChildren<{ className?: string }>) {
	return <span className={`wc-badge ${className}`}>{children}</span>;
}

export function Progress({ value, max = 100, label }: { value: number; max?: number; label?: string }) {
	const pct = Math.max(0, Math.min(100, (value / max) * 100));
	return (
		<div className="wc-progress" aria-label={label} role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
			<span style={{ width: `${pct}%` }} />
		</div>
	);
}

export function Skeleton({ className = "" }: { className?: string }) {
	return <div className={`wc-skeleton ${className}`} aria-hidden="true" />;
}

export function Modal({
	open,
	onClose,
	title,
	children,
	className = "",
	hideTitle = false,
}: PropsWithChildren<{
	open: boolean;
	onClose(): void;
	title?: string;
	className?: string;
	hideTitle?: boolean;
}>) {
	const closeRef = useRef<HTMLButtonElement>(null);
	const onCloseRef = useRef(onClose);
	onCloseRef.current = onClose;

	useEffect(() => {
		if (!open || typeof document === "undefined") return;
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		const frame = window.requestAnimationFrame(() => closeRef.current?.focus());
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") return;
			event.preventDefault();
			onCloseRef.current();
		};
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.cancelAnimationFrame(frame);
			window.removeEventListener("keydown", onKeyDown);
			document.body.style.overflow = previousOverflow;
		};
	}, [open]);

	if (typeof document === "undefined") return null;

	return createPortal(
		<AnimatePresence>
			{open && (
				<motion.div
					className="wc-modal-backdrop"
					initial={{ opacity: 0 }}
					animate={{ opacity: 1 }}
					exit={{ opacity: 0 }}
					transition={{ duration: 0.16 }}
					onMouseDown={(event) => event.currentTarget === event.target && onClose()}>
					<motion.div
						className={`wc-modal ${className}`.trim()}
						role="dialog"
						aria-modal="true"
						aria-label={title ?? "Fenêtre"}
						initial={{ opacity: 0, y: 18, scale: 0.985 }}
						animate={{ opacity: 1, y: 0, scale: 1 }}
						exit={{ opacity: 0, y: 10, scale: 0.99 }}
						transition={{ type: "spring", stiffness: 410, damping: 34, mass: 0.72 }}>
						<div className="wc-modal-head">
							{title && !hideTitle && <strong>{title}</strong>}
							<button ref={closeRef} className="icon-button" onClick={onClose} aria-label="Fermer">
								<X size={18} />
							</button>
						</div>
						<div className="wc-modal-body">{children}</div>
					</motion.div>
				</motion.div>
			)}
		</AnimatePresence>,
		document.body
	);
}

export function Tabs({ items, value, onChange }: { items: Array<{ value: string; label: ReactNode }>; value: string; onChange(value: string): void }) {
	return (
		<div className="wc-tabs" role="tablist">
			{items.map((item) => (
				<button
					key={item.value}
					role="tab"
					aria-selected={value === item.value}
					onClick={() => {
						if (value !== item.value) playTone("tap");
						onChange(item.value);
					}}
					className={value === item.value ? "active" : ""}>
					{item.label}
				</button>
			))}
		</div>
	);
}
