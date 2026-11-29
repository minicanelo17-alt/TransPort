"use client";
import { useState } from "react";
import {
  Check,
  Cloud,
  Copy,
  Download,
  Globe,
  KeyRound,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { Carrier } from "@/lib/types";
import type { Notify } from "@/lib/client";
import { Button, Field, Notice } from "./ui";

function generateHexKey32() {
  const bytes = new Uint8Array(32);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 32; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export default function PublicLaunchPanel({
  fleet,
  notify,
}: {
  fleet: Carrier[];
  notify: Notify;
}) {
  const [mode, setMode] = useState<"paas" | "vps" | "vercel">("paas");
  const [domain, setDomain] = useState("https://transport-tp.ru");
  const [keys, setKeys] = useState(() => ({
    dataKey: generateHexKey32(),
    indexKey: generateHexKey32(),
    adminKey: generateHexKey32(),
  }));
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = (id: string, text: string, label: string) => {
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedId(id);
        notify(`${label} скопировано в буфер обмена`);
        setTimeout(() => setCopiedId(null), 2500);
      })
      .catch(() => {});
  };

  const cleanDomainHost = domain
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/.*$/, "");

  const envBlock = [
    `NODE_ENV=production`,
    `TRUST_PROXY=true`,
    `APP_URL=${cleanDomainHost ? `https://${cleanDomainHost}` : ""}`,
    `DATABASE_URL=postgresql://postgres:PASSWORD@HOST:5432/transport_db`,
    `TRANSPACE_DATA_KEY=${keys.dataKey}`,
    `TRANSPACE_INDEX_KEY=${keys.indexKey}`,
    `PLATFORM_ADMIN_KEY=${keys.adminKey}`,
    `# Опционально (для онлайн-эквайринга подписок 4 990 ₽ через ЮKassa):`,
    `YOOKASSA_SHOP_ID=`,
    `YOOKASSA_SECRET_KEY=`,
  ].join("\n");

  const vpsCommand = cleanDomainHost
    ? `bash deploy.sh ${cleanDomainHost}`
    : `bash deploy.sh`;

  const exportCarriersCsv = () => {
    const header =
      "company;model;kind;seats;fleetSize;experienceYears;licenseNumber;price;phone;email;cities;inn;year;image_url";
    const lines = fleet.map((c) =>
      [
        c.name,
        c.model,
        c.kind,
        c.seats,
        c.fleetSize || 1,
        c.experienceYears || 5,
        c.licenseNumber || "",
        c.price,
        c.phone,
        c.email,
        `"${(c.cities || []).join(", ")}"`,
        c.inn || "",
        c.year || 2023,
        c.image.startsWith("https://") ? c.image : "",
      ].join(";"),
    );
    const csv = "\uFEFF" + [header, ...lines].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "transport-carriers-backup.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    notify("База перевозчиков выгружена в CSV");
  };

  return (
    <div className="stack-form">
      <div className="content-panel launch-hero-card">
        <div className="intro-with-action">
          <div>
            <span className="eyebrow dark-eyebrow">
              <Globe size={13} />
              ВЫХОД В ИНТЕРНЕТ И ПУБЛИЧНАЯ ССЫЛКА (24/7)
            </span>
            <h3>Готовый запуск TransPort (TP) на публичном адресе</h3>
            <p>
              Сейчас площадка работает в закрытой облачной песочнице разработки.
              В проект уже встроены <b>Dockerfile</b>,{" "}
              <b>docker-compose.yml</b>, автосоздание всех 16 таблиц PostgreSQL
              и скрипт <b>deploy.sh</b> — скачайте проект кнопкой{" "}
              <b>«Download»</b> в правом верхнем углу экрана и запустите
              круглосуточную публичную ссылку за 5 минут.
            </p>
          </div>
          <Button secondary onClick={exportCarriersCsv}>
            <Download size={15} />
            Скачать базу перевозчиков (.csv)
          </Button>
        </div>
      </div>

      <div className="segment">
        <button
          type="button"
          className={mode === "paas" ? "active" : ""}
          onClick={() => setMode("paas")}
        >
          1. Облако с готовой ссылкой (без настройки сервера)
        </button>
        <button
          type="button"
          className={mode === "vps" ? "active" : ""}
          onClick={() => setMode("vps")}
        >
          2. Свой VPS в РФ (1 команда · свой домен .RU)
        </button>
        <button
          type="button"
          className={mode === "vercel" ? "active" : ""}
          onClick={() => setMode("vercel")}
        >
          3. Vercel + облачная PostgreSQL
        </button>
      </div>

      {mode === "paas" && (
        <div className="content-panel launch-steps-panel">
          <div className="panel-title">
            <div className="panel-icon">
              <Cloud size={21} />
            </div>
            <div>
              <h3>
                Самый быстрый способ: Amvera Cloud / Timeweb Cloud Apps /
                Railway / Render
              </h3>
              <p>
                Платформа сама выдаёт бесплатную публичную HTTPS-ссылку (например,{" "}
                <code>https://transport-tp.amvera.io</code>) и соблюдает{" "}
                <b>152-ФЗ</b> при выборе российского облака.
              </p>
            </div>
          </div>

          <ol className="launch-ordered-steps">
            <li>
              <b>Скачайте архив проекта</b> кнопкой <b>«Download»</b> справа
              сверху над окном предпросмотра (или загрузите папку в закрытый
              репозиторий на GitHub / GitFlic).
            </li>
            <li>
              В панели <b>Timeweb Cloud (App Platform)</b>, <b>Amvera Cloud</b>{" "}
              или <b>Railway</b> нажмите <b>«Создать проект»</b> → добавьте базу{" "}
              <b>PostgreSQL</b> и сервис из вашего репозитория (конфигурации{" "}
              <code>Dockerfile</code>, <code>amvera.yml</code> и{" "}
              <code>render.yaml</code> уже лежат в корне проекта!).
            </li>
            <li>
              Вставьте переменные окружения из генератора ниже (все 16 таблиц,
              стартовый каталог и реклама создадутся <b>автоматически</b> при
              первом открытии ссылки — ничего вводить в консоли не нужно!).
            </li>
          </ol>
        </div>
      )}

      {mode === "vps" && (
        <div className="content-panel launch-steps-panel">
          <div className="panel-title">
            <div className="panel-icon">
              <Server size={21} />
            </div>
            <div>
              <h3>
                Запуск в 1 команду на любом VPS в РФ (Timeweb, Reg.ru, Beget,
                Selectel)
              </h3>
              <p>
                Автоматически поднимает сайт, базу PostgreSQL 16 и выпускает
                бесплатный SSL-сертификат HTTPS (или сразу открывает сайт по
                IP-адресу сервера, если домена ещё нет).
              </p>
            </div>
          </div>

          <ol className="launch-ordered-steps">
            <li>
              Арендуйте базовый сервер Ubuntu 22.04 / 24.04 (от ~400 ₽/мес) и
              при желании направьте A-запись вашего домена <code>.ru</code> на
              IP-адрес сервера.
            </li>
            <li>
              Нажмите <b>«Download»</b> справа сверху, загрузите распакованную
              папку проекта на сервер и выполните всего <b>одну команду</b>:
            </li>
          </ol>

          <div className="launch-code-box">
            <code>{vpsCommand}</code>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={() => copyText("vps", vpsCommand, "Команда запуска")}
            >
              {copiedId === "vps" ? <Check size={14} /> : <Copy size={14} />}
              Скопировать
            </button>
          </div>

          <Notice>
            <ShieldCheck size={15} /> Скрипт <code>deploy.sh</code> сам поставит
            Docker, сгенерирует ключи шифрования, запустит PostgreSQL + Caddy
            HTTPS и выведет на экран вашу <b>публичную ссылку</b> и секретный
            ключ владельца!
          </Notice>
        </div>
      )}

      {mode === "vercel" && (
        <div className="content-panel launch-steps-panel">
          <div className="panel-title">
            <div className="panel-icon">
              <Sparkles size={21} />
            </div>
            <div>
              <h3>Мгновенная ссылка `*.vercel.app` (Vercel + Neon / Supabase)</h3>
              <p>
                Подходит, если вы хотите за 2 минуты получить бесплатную ссылку
                для демонстрации партнёрам и инвесторам.
              </p>
            </div>
          </div>

          <ol className="launch-ordered-steps">
            <li>
              Нажмите <b>«Download»</b> справа сверху и загрузите код в свой
              GitHub-репозиторий.
            </li>
            <li>
              Зайдите на <b>vercel.com/new</b>, выберите репозиторий, подключите
              бесплатную базу <b>Neon Postgres</b> во вкладке Storage и вставьте
              сгенерированные ниже ключи в Environment Variables.
            </li>
            <li>
              Нажмите <b>Deploy</b> — через 60 секунд вы получите публичную
              ссылку вида <code>https://transport-tp.vercel.app</code>, которая
              открывается на любом телефоне и компьютере!
            </li>
          </ol>
        </div>
      )}

      <div className="content-panel">
        <div className="intro-with-action" style={{ marginBottom: 14 }}>
          <div className="panel-title">
            <div className="panel-icon">
              <KeyRound size={20} />
            </div>
            <div>
              <h3>Генератор боевых ключей шифрования и `.env`</h3>
              <p>
                Готовые уникальные 256-битные ключи для вашего публичного
                запуска. Сохраните их — <code>PLATFORM_ADMIN_KEY</code> будет
                вашим паролем для входа в этот кабинет владельца.
              </p>
            </div>
          </div>
          <Button
            secondary
            type="button"
            onClick={() => {
              setKeys({
                dataKey: generateHexKey32(),
                indexKey: generateHexKey32(),
                adminKey: generateHexKey32(),
              });
              notify("Сгенерирован новый комплект криптографических ключей");
            }}
          >
            <RefreshCw size={14} />
            Сгенерировать новые ключи
          </Button>
        </div>

        <Field
          label="Ваш будущий публичный домен или поддомен (для подстановки в APP_URL)"
          hint="Если пока запускаете без домена по IP или тестовой ссылке, оставьте пустым и впишите после получения адреса"
        >
          <input
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder="https://transport-tp.ru"
          />
        </Field>

        <pre className="launch-env-pre">{envBlock}</pre>

        <div className="secure-dialog-actions">
          <Button
            type="button"
            onClick={() =>
              copyText("env", envBlock, "Переменные окружения .env")
            }
          >
            {copiedId === "env" ? <Check size={15} /> : <Copy size={15} />}
            Скопировать готовый .env
          </Button>
        </div>
      </div>
    </div>
  );
}
