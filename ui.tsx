"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  X,
  LoaderCircle,
  CircleAlert,
  Info,
  ArrowUpRight,
  Route,
  Check,
} from "lucide-react";

export function TPMark({
  size = 42,
  className = "tp-mark",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
    >
      <rect width="64" height="64" rx="16" fill="#0E291E" />
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="14"
        stroke="#A6FF6B"
        strokeOpacity="0.68"
        strokeWidth="1.8"
      />
      <g transform="translate(2 0) skewX(-9)">
        <path
          d="M12 17H33V23.4H25.9V47H18.9V23.4H12V17Z"
          fill="#F7FAF8"
        />
        <path
          d="M35.5 17H47.6C53.6 17 57.2 20.4 57.2 26.2C57.2 32.1 53.3 35.8 47.1 35.8H42.4V47H35.5V17ZM42.4 23.1V29.8H46.8C49.2 29.8 50.5 28.5 50.5 26.4C50.5 24.3 49.2 23.1 46.8 23.1H42.4Z"
          fill="#A6FF6B"
        />
      </g>
      <path
        d="M13 52.5H51"
        stroke="#A6FF6B"
        strokeOpacity="0.72"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray="5 4"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <span className="brand tp-brand">
      <TPMark />
      <span className="tp-wordmark">
        Trans<span>Port</span>
      </span>
    </span>
  );
}

export function Honeypot() {
  return (
    <input
      type="text"
      name="website_trap"
      tabIndex={-1}
      autoComplete="off"
      className="hp-trap"
      aria-hidden="true"
    />
  );
}

export function Modal({
  title,
  subtitle,
  children,
  onClose,
  wide = false,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const id = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const el = ref.current;
    el?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        close.current();
      }
      if (e.key === "Tab" && el) {
        const items = Array.from(
          el.querySelectorAll<HTMLElement>(
            'button:not(:disabled),a[href],input:not(:disabled),textarea,select,[tabindex="0"]',
          ),
        ).filter((i) => i.offsetParent !== null);
        const first = items[0],
          last = items[items.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === el)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
      prev?.focus();
    };
  }, []);
  return createPortal(
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        className={`modal ${wide ? "modal-wide" : ""} ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
      >
        <div className="modal-heading">
          <div>
            <span className="eyebrow dark-eyebrow">
              <TPMark size={16} className="" />
              TRANSPORT · TP
            </span>
            <h2 id={id}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            aria-label="Закрыть"
            className="icon-button close-button"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Button({
  children,
  busy = false,
  secondary = false,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  secondary?: boolean;
}) {
  return (
    <button
      {...props}
      disabled={props.disabled || busy}
      className={`${secondary ? "btn btn-secondary" : "btn btn-primary"} ${props.className || ""}`}
    >
      {busy && <LoaderCircle className="spin" size={16} />} {children}
    </button>
  );
}

export function Field({
  label,
  children,
  full = false,
  hint,
}: {
  label: string;
  children: ReactNode;
  full?: boolean;
  hint?: string;
}) {
  return (
    <label className={`field ${full ? "field-full" : ""}`}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Notice({
  children,
  error = false,
}: {
  children: ReactNode;
  error?: boolean;
}) {
  return (
    <div
      className={`notice ${error ? "notice-error" : ""}`}
      role={error ? "alert" : "note"}
    >
      {error ? <CircleAlert size={17} /> : <Info size={17} />}
      <span>{children}</span>
    </div>
  );
}

export function Verified() {
  return (
    <span
      className="verified-badge"
      title="Проверенный перевозчик TransPort"
      aria-label="Проверенный перевозчик"
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path
          d="m12 1.6 3.1 1.7 3.6.5 1.3 3.4 2.3 2.8-.8 3.6-.2 3.6-3.2 1.8-2.4 2.7-3.7-.6-3.6.6-2.5-2.7-3.2-1.8-.2-3.6-.8-3.6 2.3-2.8 1.3-3.4 3.6-.5L12 1.6Z"
          fill="currentColor"
        />
        <path
          d="m7.9 11.9 2.8 2.8 5.5-5.8"
          fill="none"
          stroke="white"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function EmptyState({
  icon,
  heading,
  text,
  action,
  label,
}: {
  icon?: ReactNode;
  heading: string;
  text: string;
  action?: () => void;
  label?: string;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon || <Route size={32} />}</div>
      <h3>{heading}</h3>
      <p>{text}</p>
      {action && (
        <Button onClick={action}>
          {label || "К поиску транспорта"}
          <ArrowUpRight size={16} />
        </Button>
      )}
    </div>
  );
}

export function Steps({ active }: { active: number }) {
  return (
    <div className="steps">
      {["Заявка", "Договор", "Подтверждено"].map((s, i) => (
        <span className={i <= active ? "step completed" : "step"} key={s}>
          <i>{i < active ? <Check size={11} /> : i + 1}</i>
          {s}
        </span>
      ))}
    </div>
  );
}
