import type { ButtonHTMLAttributes, HTMLAttributes, PropsWithChildren, ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { playTone } from "../stores/audio";

export function Button({ className = "", onPointerDown, disabled, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button
    className={`wc-button ${className}`}
    disabled={disabled}
    onPointerDown={(event) => {
      if (!disabled) playTone("tap");
      onPointerDown?.(event);
    }}
    {...props}
  />;
}

export function Panel({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`wc-panel ${className}`} {...props} />;
}

export function Badge({ children, className = "" }: PropsWithChildren<{ className?: string }>) {
  return <span className={`wc-badge ${className}`}>{children}</span>;
}

export function Progress({ value, max = 100, label }: { value: number; max?: number; label?: string }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  return <div className="wc-progress" aria-label={label} role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}><span style={{ width: `${pct}%` }} /></div>;
}

export function Skeleton({ className = "" }: { className?: string }) { return <div className={`wc-skeleton ${className}`} aria-hidden="true" />; }

export function Modal({ open, onClose, title, children }: PropsWithChildren<{ open: boolean; onClose(): void; title?: string }>) {
  return <AnimatePresence>{open && <motion.div className="wc-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(event) => event.currentTarget === event.target && onClose()}>
    <motion.div className="wc-modal" role="dialog" aria-modal="true" aria-label={title} initial={{ opacity: 0, y: 24, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: .98 }}>
      <div className="wc-modal-head">{title && <strong>{title}</strong>}<button className="icon-button" onClick={onClose} aria-label="Fermer"><X size={18} /></button></div>
      {children}
    </motion.div>
  </motion.div>}</AnimatePresence>;
}

export function Tabs({ items, value, onChange }: { items: Array<{ value: string; label: ReactNode }>; value: string; onChange(value: string): void }) {
  return <div className="wc-tabs" role="tablist">{items.map((item) => <button key={item.value} role="tab" aria-selected={value === item.value} onClick={() => { if (value !== item.value) playTone("tap"); onChange(item.value); }} className={value === item.value ? "active" : ""}>{item.label}</button>)}</div>;
}
