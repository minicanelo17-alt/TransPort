import { HERO_CITY_MAP_DATA_URI } from "@/lib/hero-map-bg";
import { parseAddressEndpoint } from "@/lib/types";

function clipLabel(text: string, max = 24) {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export default function RouteMap({
  origin,
  destination,
}: {
  origin: string;
  destination: string;
}) {
  const from = parseAddressEndpoint(origin);
  const to = parseAddressEndpoint(destination);

  const fromCity = clipLabel(from.city || origin || "Откуда", 24);
  const toCity = clipLabel(to.city || destination || "Куда", 24);
  const fromAddr = from.address ? clipLabel(from.address, 30) : "";
  const toAddr = to.address ? clipLabel(to.address, 30) : "";

  const fromBoxWidth = Math.max(
    162,
    Math.max(fromCity.length * 10.4, fromAddr.length * 7.1) + 42,
  );
  const toBoxWidth = Math.max(
    162,
    Math.max(toCity.length * 10.4, toAddr.length * 7.1) + 42,
  );

  return (
    <div className="emerald-hero-canvas" aria-hidden="true">
      <img
        src={HERO_CITY_MAP_DATA_URI}
        alt=""
        className="emerald-hero-bg-photo"
      />
      <div className="emerald-hero-vignette" />

      <svg
        className="route-map-panoramic"
        viewBox="0 0 1120 265"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
      >
        <defs>
          <linearGradient id="neonRouteBeam" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#DFFFB8" />
            <stop offset="48%" stopColor="#A6FF6B" />
            <stop offset="100%" stopColor="#8BFF52" />
          </linearGradient>

          <linearGradient id="neonPinGrad" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E6FFC4" />
            <stop offset="55%" stopColor="#A6FF6B" />
            <stop offset="100%" stopColor="#46A844" />
          </linearGradient>

          <filter
            id="neonRouteGlow"
            x="-20%"
            y="-40%"
            width="140%"
            height="180%"
          >
            <feGaussianBlur stdDeviation="8" result="blur1" />
            <feGaussianBlur stdDeviation="3" result="blur2" />
            <feMerge>
              <feMergeNode in="blur1" />
              <feMergeNode in="blur2" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          <filter
            id="pillDropShadow"
            x="-30%"
            y="-30%"
            width="160%"
            height="180%"
          >
            <feDropShadow
              dx="0"
              dy="6"
              stdDeviation="8"
              floodColor="#04110B"
              floodOpacity="0.78"
            />
          </filter>
        </defs>

        {/* Outer soft neon aura */}
        <path
          d="M 295 148 C 415 114, 495 160, 610 128 C 700 103, 750 98, 815 112"
          stroke="#A6FF6B"
          strokeOpacity="0.28"
          strokeWidth="15"
          strokeLinecap="round"
        />

        {/* Crisp glowing neon route curve */}
        <path
          d="M 295 148 C 415 114, 495 160, 610 128 C 700 103, 750 98, 815 112"
          stroke="url(#neonRouteBeam)"
          strokeWidth="4.5"
          strokeLinecap="round"
          filter="url(#neonRouteGlow)"
        />

        {/* Bright inner core */}
        <path
          d="M 295 148 C 415 114, 495 160, 610 128 C 700 103, 750 98, 815 112"
          stroke="#F4FFE6"
          strokeOpacity="0.88"
          strokeWidth="1.6"
          strokeLinecap="round"
        />

        {/* Origin Point (Left Pin + Pill) */}
        <g transform="translate(295 148)">
          <ellipse cx="0" cy="3" rx="22" ry="8" fill="#A6FF6B" fillOpacity="0.28" />
          <g transform="translate(-17 -42)" filter="url(#neonRouteGlow)">
            <path
              d="M17 0C7.6 0 0 7.6 0 17c0 11.8 17 26 17 26s17-14.2 17-26C34 7.6 26.4 0 17 0Z"
              fill="url(#neonPinGrad)"
              stroke="#F7FAF8"
              strokeWidth="1.4"
            />
            <circle cx="17" cy="16.5" r="6.5" fill="#0B1F16" />
            <circle cx="17" cy="16.5" r="2.6" fill="#DFFFB8" />
          </g>

          <g
            transform={`translate(${-fromBoxWidth / 2} 14)`}
            filter="url(#pillDropShadow)"
          >
            <rect
              width={fromBoxWidth}
              height={fromAddr ? 48 : 36}
              rx="11"
              fill="#0B1F16"
              fillOpacity="0.88"
              stroke="#A6FF6B"
              strokeOpacity="0.58"
              strokeWidth="1.4"
            />
            <text
              x={fromBoxWidth / 2}
              y={fromAddr ? 20 : 23}
              textAnchor="middle"
              fontFamily="Inter, Manrope, Arial, sans-serif"
              fontSize="15.5"
              fontWeight="700"
              fill="#F7FAF8"
            >
              {fromCity}
            </text>
            {fromAddr && (
              <text
                x={fromBoxWidth / 2}
                y="37"
                textAnchor="middle"
                fontFamily="Inter, Manrope, Arial, sans-serif"
                fontSize="11"
                fontWeight="600"
                fill="#A6FF6B"
              >
                {fromAddr}
              </text>
            )}
          </g>
        </g>

        {/* Destination Point (Right Pin + Pill) */}
        <g transform="translate(815 112)">
          <ellipse cx="0" cy="3" rx="24" ry="9" fill="#A6FF6B" fillOpacity="0.32" />
          <g transform="translate(-19 -46)" filter="url(#neonRouteGlow)">
            <path
              d="M19 0C8.5 0 0 8.5 0 19c0 13.2 19 29 19 29s19-15.8 19-29C38 8.5 29.5 0 19 0Z"
              fill="url(#neonPinGrad)"
              stroke="#F7FAF8"
              strokeWidth="1.5"
            />
            <circle cx="19" cy="18.5" r="7" fill="#0B1F16" />
            <circle cx="19" cy="18.5" r="3" fill="#DFFFB8" />
          </g>

          <g
            transform={`translate(${-toBoxWidth / 2} 14)`}
            filter="url(#pillDropShadow)"
          >
            <rect
              width={toBoxWidth}
              height={toAddr ? 48 : 36}
              rx="11"
              fill="#0B1F16"
              fillOpacity="0.88"
              stroke="#A6FF6B"
              strokeOpacity="0.68"
              strokeWidth="1.4"
            />
            <text
              x={toBoxWidth / 2}
              y={toAddr ? 20 : 23}
              textAnchor="middle"
              fontFamily="Inter, Manrope, Arial, sans-serif"
              fontSize="15.5"
              fontWeight="700"
              fill="#F7FAF8"
            >
              {toCity}
            </text>
            {toAddr && (
              <text
                x={toBoxWidth / 2}
                y="37"
                textAnchor="middle"
                fontFamily="Inter, Manrope, Arial, sans-serif"
                fontSize="11"
                fontWeight="600"
                fill="#A6FF6B"
              >
                {toAddr}
              </text>
            )}
          </g>
        </g>
      </svg>
    </div>
  );
}
