"use client";
import { useState } from "react";
import {
  AlertTriangle,
  Baby,
  Check,
  Download,
  FileCheck2,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from "lucide-react";
import {
  GAI_STATUS_LABELS,
  evaluateChildrenTripRules,
} from "@/lib/children-opgd";
import type { Booking } from "@/lib/types";
import {
  downloadGaiPackage,
  errorText,
  perform,
  type Notify,
} from "@/lib/client";
import { Button, Field } from "./ui";

export function OpgdInspectorBox({
  origin,
  destination,
  date,
  time,
  passengers,
  busSeats,
  childrenUnder7,
  onToggleUnder7,
  chaperonesCount,
  onChangeChaperones,
}: {
  origin: string;
  destination: string;
  date: string;
  time?: string;
  passengers: number;
  busSeats?: number;
  childrenUnder7: boolean;
  onToggleUnder7: (v: boolean) => void;
  chaperonesCount: number;
  onChangeChaperones: (n: number) => void;
}) {
  const rules = evaluateChildrenTripRules({
    origin,
    destination,
    date,
    time,
    passengers,
    busSeats,
    childrenUnder7,
  });

  const warnings = [
    rules.deadlineWarning,
    rules.nightWarning,
    rules.convoyWarning,
    rules.under7Warning,
  ].filter(Boolean) as string[];

  return (
    <div className="opgd-inspector-box">
      <div className="opgd-inspector-head">
        <span className="opgd-badge-pill">
          <Siren size={14} />
          КОНТРОЛЬ ОПГД · ПОСТАНОВЛЕНИЕ № 1527 И ГОСАВТОИНСПЕКЦИЯ
        </span>
        <span className="opgd-bus-calc">
          Расчёт: {rules.estimatedBuses} авт. · мин. {rules.minChaperones} сопр.
        </span>
      </div>

      <div className="form-grid opgd-extra-controls">
        <label className="check-row opgd-under7-toggle">
          <input
            type="checkbox"
            checked={childrenUnder7}
            onChange={(e) => onToggleUnder7(e.target.checked)}
          />
          <span>В группе есть дети младше 7 лет (маршрут до 4 ч)</span>
        </label>

        <Field
          label={`Сопровождающих взрослых (мин. ${rules.minChaperones})`}
          hint="По закону — у каждой двери автобуса"
        >
          <input
            type="number"
            min={rules.minChaperones}
            max={50}
            value={Math.max(rules.minChaperones, chaperonesCount)}
            onChange={(e) =>
              onChangeChaperones(
                Math.max(rules.minChaperones, Number(e.target.value)),
              )
            }
          />
        </Field>
      </div>

      {warnings.length > 0 && (
        <div className="opgd-warnings-stack" role="alert">
          {warnings.map((w) => (
            <div className="opgd-warning-item" key={w}>
              <AlertTriangle size={15} />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      <div className="opgd-rules-columns">
        <div>
          <strong>Госавтоинспекция и документы:</strong>
          <ul>
            <li>
              <ShieldAlert size={13} />
              <span>
                <b>{rules.gaiActionTitle}</b>
              </span>
            </li>
            <li>
              <Check size={13} />
              <span>
                Список детей (ФИО, дата рождения, телефоны родителей) + список
                сопровождающих и схема рассадки
              </span>
            </li>
            <li>
              <Check size={13} />
              <span>
                Договор фрахтования и программа маршрута (при пути &gt; 3 ч —
                вода и сухие пайки; &gt; 12 ч — 2 водителя)
              </span>
            </li>
          </ul>
        </div>

        <div>
          <strong>Обязательные знаки и оснащение автобуса:</strong>
          <ul>
            {rules.requiredBusSigns.map((item) => (
              <li key={item}>
                <Check size={13} />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function DealChatOpgdCard({
  b,
  provider,
  reloadDetail,
  onRefresh,
  notify,
}: {
  b: Booking;
  provider: boolean;
  reloadDetail: () => Promise<void>;
  onRefresh: () => Promise<void>;
  notify: Notify;
}) {
  const [editingGai, setEditingGai] = useState(false);
  const [gaiStatus, setGaiStatus] = useState(b.gaiStatus || "submitted");
  const [gaiRegNumber, setGaiRegNumber] = useState(b.gaiRegNumber || "");
  const [busy, setBusy] = useState(false);

  if (!b.isChildrenTrip) return null;

  const rules = evaluateChildrenTripRules({
    origin: b.origin,
    destination: b.destination,
    date: b.date,
    time: b.time,
    passengers: b.passengers,
    childrenUnder7: b.childrenUnder7,
  });

  const isConfirmed =
    b.gaiStatus === "confirmed" || b.gaiStatus === "submitted";

  return (
    <div className={`deal-opgd-card ${isConfirmed ? "is-ready" : ""}`}>
      <div className="deal-opgd-top">
        <div className="deal-opgd-title">
          <Baby size={17} />
          <div>
            <strong>
              Организованная перевозка группы детей (ОПГД · ПП РФ № 1527)
            </strong>
            <span>
              {GAI_STATUS_LABELS[b.gaiStatus || "preparing"] ||
                "Подготовка документов для ГАИ"}
              {b.gaiRegNumber ? ` · Рег. № ${b.gaiRegNumber}` : ""}
            </span>
          </div>
        </div>

        <div className="deal-opgd-actions">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() =>
              downloadGaiPackage(b.id).catch((e) => notify(errorText(e), true))
            }
          >
            <Download size={13} />
            Бланк ГАИ + список детей
          </button>

          {!["cancelled", "declined"].includes(b.status) && (
            <button
              type="button"
              className="btn btn-primary btn-small"
              onClick={() => setEditingGai(!editingGai)}
            >
              <FileCheck2 size={13} />
              {provider ? "Отметить подачу в ГАИ" : "Статус ГАИ"}
            </button>
          )}
        </div>
      </div>

      <div className="deal-opgd-pills">
        <span>Знаки «Перевозка детей» + «60 км/ч»</span>
        <span>Жёлтый маячок 360°</span>
        <span>
          Сопровождающих: {Math.max(rules.minChaperones, b.chaperonesCount || 0)}{" "}
          взр.
        </span>
        {b.childrenUnder7 && <span>Дети до 7 лет (рейс ≤ 4 ч)</span>}
        {b.carrierGaiSupport && (
          <span className="gai-turnkey-tag">
            <ShieldCheck size={12} /> Перевозчик подаёт в ГАИ под ключ
          </span>
        )}
      </div>

      {(rules.deadlineWarning || rules.nightWarning || rules.convoyWarning) && (
        <div className="deal-opgd-inline-warn">
          <AlertTriangle size={14} />
          <span>
            {rules.deadlineWarning || rules.nightWarning || rules.convoyWarning}
          </span>
        </div>
      )}

      {editingGai && (
        <form
          className="deal-opgd-form"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await perform("updateGaiStatus", {
                id: b.id,
                asProvider: provider,
                gaiStatus,
                gaiRegNumber,
              });
              setEditingGai(false);
              await reloadDetail();
              await onRefresh();
              notify("Статус уведомления Госавтоинспекции обновлён!");
            } catch (err) {
              notify(errorText(err), true);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-grid">
            <Field label="Статус обращения в Госавтоинспекцию">
              <select
                value={gaiStatus}
                onChange={(e) => setGaiStatus(e.target.value)}
              >
                <option value="preparing">Готовим списки и уведомление</option>
                <option value="submitted">
                  Подано уведомление в Госавтоинспекцию
                </option>
                <option value="escort_requested">
                  Подана заявка на сопровождение колонны (3+ авт.)
                </option>
                <option value="confirmed">
                  Принято ГАИ (присвоен входящий номер)
                </option>
              </select>
            </Field>
            <Field label="Входящий номер уведомления ГАИ / ГИБДД">
              <input
                value={gaiRegNumber}
                onChange={(e) => setGaiRegNumber(e.target.value)}
                placeholder="Например: УВ-78-10425"
                maxLength={60}
              />
            </Field>
          </div>
          <div className="secure-dialog-actions">
            <Button
              secondary
              type="button"
              onClick={() => setEditingGai(false)}
            >
              Отмена
            </Button>
            <Button type="submit" busy={busy}>
              Сохранить статус ГАИ
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
