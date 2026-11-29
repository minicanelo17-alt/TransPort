"use client";
import { useState } from "react";
import {
  BarChart3,
  BusFront,
  EyeOff,
  Sparkles,
  UserRound,
} from "lucide-react";
import { setSandboxRole } from "@/lib/client";

export default function PreviewRoleDock({
  visible,
  activeMode,
  onSelectCustomer,
  onSelectCarrier,
  onSelectAdmin,
}: {
  visible?: boolean;
  activeMode: "customer" | "carrier" | "admin";
  onSelectCustomer: () => void;
  onSelectCarrier: () => void;
  onSelectAdmin: () => void;
}) {
  const [minimized, setMinimized] = useState(false);

  if (!visible) return null;

  if (minimized) {
    return (
      <button
        type="button"
        className="preview-dock-minimized"
        onClick={() => setMinimized(false)}
        title="Открыть переключатель кабинетов (только в режиме предпросмотра)"
      >
        <Sparkles size={14} />
        <span>Кабинеты</span>
      </button>
    );
  }

  return (
    <div
      className="preview-role-dock"
      role="region"
      aria-label="Мгновенное переключение кабинетов для просмотра"
    >
      <div className="preview-dock-label">
        <Sparkles size={13} />
        <span>Просмотр кабинетов:</span>
      </div>

      <div className="preview-dock-buttons">
        <button
          type="button"
          className={activeMode === "customer" ? "active" : ""}
          onClick={() => {
            setSandboxRole("customer");
            onSelectCustomer();
          }}
        >
          <UserRound size={14} />
          <span>Витрина клиента</span>
        </button>

        <button
          type="button"
          className={activeMode === "carrier" ? "active" : ""}
          onClick={() => {
            setSandboxRole("carrier");
            onSelectCarrier();
          }}
        >
          <BusFront size={14} />
          <span>Кабинет перевозчика (после регистрации)</span>
        </button>

        <button
          type="button"
          className={activeMode === "admin" ? "active" : ""}
          onClick={() => {
            setSandboxRole("admin");
            onSelectAdmin();
          }}
        >
          <BarChart3 size={14} />
          <span>Кабинет администратора</span>
        </button>
      </div>

      <button
        type="button"
        className="preview-dock-hide"
        onClick={() => setMinimized(true)}
        title="Свернуть панель"
        aria-label="Свернуть панель"
      >
        <EyeOff size={14} />
      </button>
    </div>
  );
}
