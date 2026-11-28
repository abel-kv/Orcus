import React from "react";

interface AtheonLogoProps {
  size?: number;
  showWordmark?: boolean;
  subtitle?: string;
}

export const AtheonLogo: React.FC<AtheonLogoProps> = ({
  size = 34,
  showWordmark = false,
  subtitle,
}) => {
  const shieldGrad = `atheon-shield-${size}`;
  const aGrad = `atheon-a-${size}`;
  const bgGrad = `atheon-bg-${size}`;

  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 100 110"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        style={{
          flexShrink: 0,
          filter: "drop-shadow(0 4px 14px rgba(56, 189, 248, 0.35))",
        }}
      >
        <defs>
          <linearGradient id={shieldGrad} x1="12" y1="8" x2="88" y2="102" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="45%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#ec4899" />
          </linearGradient>
          <linearGradient id={aGrad} x1="50" y1="26" x2="50" y2="72" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#a5f3fc" />
            <stop offset="55%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#3b82f6" />
          </linearGradient>
          <radialGradient id={bgGrad} cx="50%" cy="42%" r="60%">
            <stop offset="0%" stopColor="#0f294a" />
            <stop offset="100%" stopColor="#070b14" />
          </radialGradient>
        </defs>

        {/* Outer Shield */}
        <path
          d="M50 6L90 20V52C90 77 72 95 50 104C28 95 10 77 10 52V20L50 6Z"
          fill={`url(#${bgGrad})`}
          stroke={`url(#${shieldGrad})`}
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
        {/* Inner Shield Hairline */}
        <path
          d="M50 12L84 24V52C84 73 68 89 50 97C32 89 16 73 16 52V24L50 12Z"
          stroke={`url(#${shieldGrad})`}
          strokeWidth="1.2"
          strokeOpacity="0.45"
          strokeLinejoin="round"
        />

        {/* Apex AI Circuit Nodes */}
        <g stroke="#7dd3fc" strokeWidth="1.5" strokeLinecap="round">
          <line x1="42" y1="28" x2="36" y2="21" />
          <line x1="46" y1="25" x2="43" y2="17" />
          <line x1="50" y1="24" x2="50" y2="15" />
          <line x1="54" y1="25" x2="57" y2="17" />
          <line x1="58" y1="28" x2="64" y2="21" />
        </g>
        <g fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1">
          <circle cx="35" cy="20" r="1.8" />
          <circle cx="43" cy="16" r="1.8" />
          <circle cx="50" cy="14" r="2" />
          <circle cx="57" cy="16" r="1.8" />
          <circle cx="65" cy="20" r="1.8" />
        </g>

        {/* Top-Left Code Icon {/} */}
        <text
          x="21"
          y="40"
          fill="#60a5fa"
          fontSize="13"
          fontWeight="700"
          fontFamily="Consolas, monospace"
        >
          {"{/}"}
        </text>

        {/* Top-Right Git Branch Icon */}
        <g stroke="#60a5fa" strokeWidth="1.8" fill="none" strokeLinecap="round">
          <rect x="67" y="28" width="4.5" height="4.5" rx="0.8" />
          <circle cx="77" cy="30" r="2.3" />
          <circle cx="72" cy="43" r="2.3" />
          <path d="M69.2 33V36C69.2 38 72 39 72 40.7M77 32.3V35.5C77 38 72 39 72 40.7" />
        </g>

        {/* Glowing 'A' with Branching Crossbar */}
        <path
          d="M50 28L30 68M50 28L70 68"
          stroke={`url(#${aGrad})`}
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M36 57C41 51 48 51 57 51"
          stroke="#7dd3fc"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Bottom Cloud with Code Lines */}
        <path
          d="M38 83H62C65.5 83 68 80.5 68 77.2C68 74.2 65.8 71.8 62.8 71.5C61.8 67.2 58 64 53.5 64C49.5 64 46.2 66.4 44.8 70C41 70.3 38 73.2 38 77C38 80.3 40.5 83 38 83Z"
          fill="#09162b"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <g stroke="#7dd3fc" strokeWidth="1.6" strokeLinecap="round">
          <line x1="45" y1="74" x2="51" y2="74" />
          <line x1="54" y1="74" x2="58" y2="74" />
          <line x1="47" y1="78" x2="56" y2="78" />
        </g>
      </svg>

      {showWordmark && (
        <div style={{ lineHeight: 1.15 }}>
          <div
            style={{
              fontSize: size >= 36 ? 19 : 16,
              fontWeight: 800,
              letterSpacing: 0.9,
              background: "linear-gradient(90deg, #f8fafc, #93c5fd)",
              WebkitBackgroundClip: "text",
              WebkitTextFillColor: "transparent",
            }}
          >
            ATHEON
          </div>
          {subtitle && (
            <div style={{ fontSize: 11, color: "#94a3b8", marginTop: 1 }}>{subtitle}</div>
          )}
        </div>
      )}
    </div>
  );
};
