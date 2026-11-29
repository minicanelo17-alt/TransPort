let csrf: string | null = null;
let previewSession: string | null = null;
let sandboxRoleOverride: "customer" | "carrier" | "admin" = "customer";

const PREVIEW_KEY = "tp_preview_session";

export function setSandboxRole(role: "customer" | "carrier" | "admin") {
  sandboxRoleOverride = role;
}

export function getSandboxRole() {
  return sandboxRoleOverride;
}

function readPreviewSession() {
  if (previewSession) return previewSession;
  if (typeof window !== "undefined") {
    try {
      previewSession = window.sessionStorage.getItem(PREVIEW_KEY);
    } catch {
      // sessionStorage can be restricted in strict sandboxed frames
    }
  }
  return previewSession;
}

function savePreviewSession(value: string | null) {
  previewSession = value || null;
  if (typeof window !== "undefined") {
    try {
      if (previewSession) {
        window.sessionStorage.setItem(PREVIEW_KEY, previewSession);
      } else {
        window.sessionStorage.removeItem(PREVIEW_KEY);
      }
    } catch {
      // Ignore storage restrictions
    }
  }
}

function previewHeaders(): Record<string, string> {
  const sealed = readPreviewSession();
  return sealed ? { "X-TransPace-Preview-Session": sealed } : {};
}

async function result<T>(r: Response): Promise<T> {
  const data = await r.json();
  const fresh =
    (typeof data?._tpCsrf === "string" && data._tpCsrf) ||
    r.headers.get("x-transpace-csrf");
  if (fresh) csrf = fresh;

  if (typeof data?._tpPreviewSession === "string") {
    savePreviewSession(data._tpPreviewSession || null);
  } else {
    const freshPreview = r.headers.get("x-transpace-preview-session");
    if (freshPreview !== null) {
      savePreviewSession(freshPreview || null);
    }
  }

  if (!r.ok) {
    if (data.code === "SESSION_CHANGED" || data.code === "SESSION_EXPIRED") {
      csrf = null;
      if (data.code === "SESSION_EXPIRED") savePreviewSession(null);
    }
    const err = new Error(
      data.error || "Не удалось выполнить запрос.",
    ) as Error & {
      code?: string;
    };
    err.code = data.code;
    throw err;
  }
  return data as T;
}

export async function getData<T>(
  mode = "state",
  params: Record<string, string> = {},
): Promise<T> {
  const sealed = readPreviewSession();
  const query = new URLSearchParams({
    ...params,
    mode,
    ...(sandboxRoleOverride !== "customer"
      ? { _role: sandboxRoleOverride }
      : {}),
    ...(sealed ? { _tp: sealed } : {}),
  });
  return result<T>(
    await fetch(`/api/platform?${query}`, {
      cache: "no-store",
      credentials: "same-origin",
      headers: previewHeaders(),
    }),
  );
}

export async function perform<T = Record<string, unknown>>(
  action: string,
  fields: Record<string, unknown> = {},
  retried = false,
): Promise<T> {
  const sealed = readPreviewSession();
  const r = await fetch("/api/platform", {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      ...(csrf ? { "X-TransPace-CSRF": csrf } : {}),
      ...previewHeaders(),
    },
    credentials: "same-origin",
    body: JSON.stringify({
      ...fields,
      action,
      ...(sandboxRoleOverride !== "customer"
        ? { _role: sandboxRoleOverride }
        : {}),
      ...(csrf ? { _tpCsrf: csrf } : {}),
      ...(sealed ? { _tpSession: sealed } : {}),
    }),
  });
  try {
    const data = await result<T>(r);
    if (action === "logout") {
      csrf = null;
      savePreviewSession(null);
    }
    return data;
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (
      !retried &&
      (code === "SESSION_CHANGED" || code === "SESSION_EXPIRED")
    ) {
      csrf = null;
      await getData("session");
      return perform<T>(action, fields, true);
    }
    throw e;
  }
}

async function downloadProtectedFile(endpoint: string, fallbackName: string) {
  const sealed = readPreviewSession();
  const extraParams = new URLSearchParams();
  if (sandboxRoleOverride !== "customer") {
    extraParams.set("_role", sandboxRoleOverride);
  }
  if (sealed) {
    extraParams.set("_tp", sealed);
  }
  const qs = extraParams.toString();
  const sep = endpoint.includes("?") ? "&" : "?";
  const urlWithToken = qs ? `${endpoint}${sep}${qs}` : endpoint;
  const r = await fetch(urlWithToken, {
    cache: "no-store",
    credentials: "same-origin",
    headers: previewHeaders(),
  });
  if (!r.ok) {
    const msg = await r.text().catch(() => "");
    throw new Error(msg || "Не удалось скачать файл.");
  }
  const blob = await r.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function downloadDocument(id: number, fallbackName: string) {
  return downloadProtectedFile(
    `/api/documents/${id}`,
    fallbackName || `document-${id}`,
  );
}

export async function downloadGaiPackage(bookingId: number) {
  return downloadProtectedFile(
    `/api/documents/gai/${bookingId}`,
    `Пакет-ГАИ-ОПГД-TP-${bookingId}.txt`,
  );
}

export async function downloadInvoice(id: number, invoiceNumber: string) {
  return downloadProtectedFile(
    `/api/invoices/${id}?kind=invoice`,
    `Счёт-${invoiceNumber}.txt`,
  );
}

export async function downloadClosingAct(id: number, actNumber: string) {
  return downloadProtectedFile(
    `/api/invoices/${id}?kind=act`,
    `Закрывающий-Акт-${actNumber || id}.txt`,
  );
}

export async function downloadAccountingDoc(
  docId: number,
  fallbackName: string,
) {
  return downloadProtectedFile(
    `/api/invoices/1?docId=${docId}`,
    fallbackName || `document-${docId}`,
  );
}

export async function uploadPhotoFile(file: File): Promise<string> {
  if (file.size > 2.5 * 1024 * 1024) {
    throw new Error("Размер фотографии не должен превышать 2,5 МБ.");
  }
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const val = String(reader.result || "");
      const idx = val.indexOf(",");
      resolve(idx >= 0 ? val.slice(idx + 1) : val);
    };
    reader.onerror = () => reject(new Error("Не удалось прочитать фото."));
    reader.readAsDataURL(file);
  });
  const res = await perform<{ url: string }>("uploadCarrierImage", {
    imageBase64: base64,
  });
  return res.url;
}

export const errorText = (e: unknown) =>
  e instanceof Error
    ? e.message
    : "Не удалось сохранить изменения. Проверьте подключение.";

export type Notify = (message: string, error?: boolean) => void;
export type View =
  | "search"
  | "favorites"
  | "orders"
  | "carrier"
  | "admin"
  | "security";

export function readCsv(text: string): Record<string, string>[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .trim()
    .split(/\r?\n/)
    .filter(Boolean);
  if (lines.length < 2)
    throw new Error(
      "В файле должны быть заголовки и хотя бы одна строка с перевозчиком.",
    );
  const delim = lines[0].includes(";") ? ";" : ",";
  const split = (line: string) => {
    const values: string[] = [];
    let value = "",
      quote = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '"') {
        if (quote && line[i + 1] === '"') {
          value += '"';
          i++;
        } else quote = !quote;
      } else if (c === delim && !quote) {
        values.push(value.trim());
        value = "";
      } else value += c;
    }
    if (quote) throw new Error("Проверьте кавычки в CSV-файле.");
    values.push(value.trim());
    return values;
  };
  const cols = split(lines[0]);
  const required = [
    "company",
    "model",
    "kind",
    "seats",
    "price",
    "phone",
    "email",
    "cities",
  ];
  const absent = required.filter((c) => !cols.includes(c));
  if (absent.length)
    throw new Error(
      `Нет столбцов: ${absent.join(", ")}. Используйте шаблон CSV.`,
    );
  if (lines.length > 201)
    throw new Error("За один раз можно загрузить до 200 перевозчиков.");
  return lines.slice(1).map((l, i) => {
    const cells = split(l);
    if (cells.length !== cols.length)
      throw new Error(`Строка ${i + 2}: проверьте количество столбцов.`);
    return Object.fromEntries(cols.map((key, j) => [key, cells[j]]));
  });
}
