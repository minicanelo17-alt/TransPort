import { parseAddressEndpoint } from "./types";

export const CHILDREN_EQUIPMENT: Record<string, string> = {
  yellow_beacon:
    "Проблесковый маячок жёлтого/оранжевого цвета на крыше (обзор 360°)",
  signs_children_60:
    "Знаки «Перевозка детей» (спереди и сзади) и знак «Ограничение 60 км/ч»",
  seatbelts_glonass:
    "Исправные ремни на каждом кресле, тахограф СКЗИ и ЭРА-ГЛОНАСС",
  driver_cat_d:
    "Водители кат. «D» со стажем от 1 года (без лишений прав) и предрейсовым медосмотром",
  epd_gis:
    "Автобус не старше 10 лет, 2 огнетушителя, аптечки и путевой лист в ГИС ЭПД",
};

export const ALL_CHILDREN_EQUIPMENT_KEYS = Object.keys(CHILDREN_EQUIPMENT);

export const GAI_STATUS_LABELS: Record<string, string> = {
  none: "Уведомление в ГАИ ещё не подано",
  preparing: "Готовится пакет документов для ГАИ",
  submitted: "Подано уведомление в Госавтоинспекцию",
  escort_requested: "Подана заявка на сопровождение колонны ГАИ",
  confirmed: "Принято Госавтоинспекцией (номер в реестре)",
};

export type OpgdCheckResult = {
  isIntercity: boolean;
  estimatedBuses: number;
  minChaperones: number;
  gaiActionTitle: string;
  gaiDeadlineHours: number;
  hoursUntilTrip: number;
  deadlineWarning: string | null;
  nightWarning: string | null;
  convoyWarning: string | null;
  under7Warning: string | null;
  mandatoryOnBoardDocs: string[];
  requiredBusSigns: string[];
};

export function evaluateChildrenTripRules(params: {
  origin: string;
  destination: string;
  date: string;
  time?: string;
  passengers: number;
  busSeats?: number;
  childrenUnder7?: boolean;
}): OpgdCheckResult {
  const from = parseAddressEndpoint(params.origin);
  const to = parseAddressEndpoint(params.destination);
  const fromCity = from.city.trim().toLowerCase().replaceAll("ё", "е");
  const toCity = to.city.trim().toLowerCase().replaceAll("ё", "е");
  const isIntercity = Boolean(fromCity && toCity && fromCity !== toCity);

  const seatCap = Math.max(7, params.busSeats || 49);
  const estimatedBuses = Math.max(1, Math.ceil(params.passengers / seatCap));

  // По п. 14 ПП РФ № 1527: если более 20 детей — минимум у каждой двери автобуса (от 2 взрослых на автобус)
  const minChaperones =
    params.passengers <= 20
      ? estimatedBuses
      : Math.max(2, estimatedBuses * 2);

  const isConvoy = estimatedBuses >= 3;
  const gaiDeadlineHours = isConvoy ? 240 : isIntercity ? 48 : 24;
  const gaiActionTitle = isConvoy
    ? "Заявка на сопровождение патрульными автомобилями Госавтоинспекции (3+ автобуса — минимум за 10 дней)"
    : isIntercity
      ? "Уведомление в Госавтоинспекцию (межгород — не позднее чем за 48 часов до выезда)"
      : "Уведомление в Госавтоинспекцию (город / пригород — не позднее чем за 24 часа до выезда)";

  const timeStr =
    params.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(params.time)
      ? params.time
      : "09:00";
  const depTimestamp = new Date(`${params.date}T${timeStr}:00`).getTime();
  const hoursUntilTrip = Number.isFinite(depTimestamp)
    ? Math.round((depTimestamp - Date.now()) / 3600000)
    : 72;

  let deadlineWarning: string | null = null;
  if (isConvoy && hoursUntilTrip < 240) {
    deadlineWarning =
      "Внимание по срокам ГАИ: для колонны от 3 автобусов заявка на сопровождение подаётся минимум за 10 дней до поездки!";
  } else if (!isConvoy && hoursUntilTrip < gaiDeadlineHours) {
    deadlineWarning = isIntercity
      ? `Внимание по срокам ГАИ: до выезда менее 48 часов (${Math.max(0, hoursUntilTrip)} ч). Для междугородней детской поездки уведомление в Госавтоинспекцию подаётся минимум за 48 ч!`
      : `Внимание по срокам ГАИ: до выезда менее 24 часов (${Math.max(0, hoursUntilTrip)} ч). Уведомление в Госавтоинспекцию подаётся минимум за 24 ч!`;
  }

  const hourNum = Number(timeStr.slice(0, 2));
  const nightWarning =
    hourNum >= 23 || hourNum < 6
      ? "Ночное ограничение (23:00–06:00, п. 12 ПП РФ № 1527): ночью перевозка детей разрешена ТОЛЬКО к ж/д вокзалу или аэропорту (и от них) на расстояние не более 100 км!"
      : null;

  const convoyWarning = isConvoy
    ? "Группа на 3 и более автобусов: обязательна заявка на сопровождение ГАИ, нумерованные таблички места автобуса в колонне на лобовом стекле справа, а при поездке > 12 ч — медицинский работник."
    : null;

  const under7Warning = params.childrenUnder7
    ? "Дети младше 7 лет в группе: по нормам безопасности время движения по маршруту с дошкольниками не должно превышать 4 часов."
    : null;

  return {
    isIntercity,
    estimatedBuses,
    minChaperones,
    gaiActionTitle,
    gaiDeadlineHours,
    hoursUntilTrip,
    deadlineWarning,
    nightWarning,
    convoyWarning,
    under7Warning,
    requiredBusSigns: [
      "Знак «Перевозка детей» спереди и сзади кузова",
      "Знак «Ограничение скорости 60 км/ч» сзади слева",
      "Включённый жёлтый/оранжевый проблесковый маячок 360° на крыше",
      "Ремни безопасности на каждом кресле, тахограф СКЗИ и ЭРА-ГЛОНАСС",
    ],
    mandatoryOnBoardDocs: [
      "Копия уведомления в Госавтоинспекцию с отметкой/номером регистрации (или решение по сопровождению ГАИ)",
      "Договор фрахтования автобуса (при заказе у перевозчика)",
      `Список детей (ФИО, дата рождения/возраст, телефоны родителей) и сопровождающих (минимум ${minChaperones} взр.) со схемой рассадки`,
      "Программа маршрута с графиком движения, расчётным временем и местами остановок",
      "Сведения о водителе (кат. D от 1 года из последних 2 лет, без лишений прав) + при пути > 3 ч реестр воды и сухих пайков",
    ],
  };
}
