"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  LogOut,
  ShieldCheck,
  X,
} from "lucide-react";
import type { Workspace } from "@/lib/types";
import { errorText, getData, perform, setSandboxRole } from "@/lib/client";
import { AdminArea, type AdminData } from "./PartnerArea";
import { Brand } from "./ui";

export default function OwnerPortalScreen({
  autoSandboxLogin = false,
  initialAdminData = null,
}: {
  autoSandboxLogin?: boolean;
  initialAdminData?: AdminData | null;
}) {
  const [state, setState] = useState<Workspace | null>(null);
  const [loading, setLoading] = useState(!autoSandboxLogin);
  const [toast, setToast] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const booted = useRef(false);

  const notify = useCallback((message: string, error = false) => {
    setToast({ message, error });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), error ? 7000 : 4200);
  }, []);

  const refresh = useCallback(async () => {
    if (autoSandboxLogin) setSandboxRole("admin");
    const ws = await getData<Workspace>("state");
    setState(ws);
    return ws;
  }, [autoSandboxLogin]);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      try {
        await refresh();
      } catch (e) {
        if (!autoSandboxLogin) notify(errorText(e), true);
      } finally {
        setLoading(false);
      }
    })();
  }, [autoSandboxLogin, notify, refresh]);

  return (
    <div className="site-shell">
      <header className="site-header">
        <div className="container header-inner">
          <a href="/" className="brand-button" aria-label="TransPort — на сайт">
            <Brand />
          </a>

          <div className="owner-portal-badge">
            <ShieldCheck size={15} />
            <span>Закрытый портал владельца · /tp-owner</span>
          </div>

          <div className="header-actions">
            <a href="/" className="btn btn-secondary btn-small">
              <ArrowLeft size={14} />
              На витрину сайта
            </a>
            {!autoSandboxLogin && state?.account.role === "admin" && (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                onClick={async () => {
                  try {
                    await perform("logout");
                    await refresh();
                    notify("Сеанс владельца завершён");
                  } catch (e) {
                    notify(errorText(e), true);
                  }
                }}
              >
                <LogOut size={14} />
                Выйти
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="container main-content">
        {loading ? (
          <div
            className="content-panel"
            style={{ textAlign: "center", padding: "42px 20px" }}
          >
            <p className="help-text">
              Открываем защищённый кабинет владельца TransPort…
            </p>
          </div>
        ) : (
          <AdminArea
            state={state}
            initialData={initialAdminData}
            forceOpen={autoSandboxLogin}
            refresh={async () => {
              await refresh();
            }}
            notify={notify}
            toSearch={() => {
              window.location.assign("/");
            }}
          />
        )}
      </main>

      {toast && (
        <div
          className={`toast ${toast.error ? "error" : ""}`}
          role={toast.error ? "alert" : "status"}
        >
          {toast.error ? <CircleAlert size={18} /> : <CircleCheck size={18} />}
          <span>{toast.message}</span>
          <button
            aria-label="Закрыть уведомление"
            onClick={() => setToast(null)}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  );
}
