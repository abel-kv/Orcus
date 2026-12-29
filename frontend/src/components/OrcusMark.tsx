import React from "react";

interface OrcusMarkProps {
  size?: number;
  tone?: "dark" | "light";
}

export const OrcusMark: React.FC<OrcusMarkProps> = ({ size = 28, tone = "dark" }) => {
  const isDark = tone === "dark";
  const stroke = isDark ? "#e4e4e7" : "#0f172a";
  const accent = isDark ? "#c0c4cc" : "#3f3f46";
  const innerFill = isDark ? "rgba(228, 228, 231, 0.08)" : "rgba(15, 23, 42, 0.06)";

  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <path
        d="M16 3L27 7.8V16.2C27 22.1 22.3 26.8 16 29C9.7 26.8 5 22.1 5 16.2V7.8L16 3Z"
        fill={innerFill}
        stroke={stroke}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M16 9.5L21.5 21H10.5L16 9.5Z"
        stroke={accent}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M13 17.5H19" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
};

export const GitHubIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden="true">
    <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
  </svg>
);

export const GoogleIcon: React.FC<{ size?: number }> = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 5.04c1.94 0 3.68.67 5.05 1.98l3.77-3.77C18.54 1.12 15.55 0 12 0 7.31 0 3.25 2.69 1.28 6.61l4.4 3.41C6.72 6.91 9.14 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.87 3.01c2.26-2.09 3.55-5.17 3.55-8.83z"
    />
    <path
      fill="#FBBC05"
      d="M5.68 14.98A7.2 7.2 0 0 1 5.3 12c0-1.04.18-2.04.38-2.98L1.28 5.61A11.98 11.98 0 0 0 0 12c0 1.93.46 3.76 1.28 5.39l4.4-2.41z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.94-2.9l-3.87-3.01c-1.08.72-2.45 1.16-4.07 1.16-2.86 0-5.28-1.87-6.32-4.27l-4.4 2.41C3.25 21.31 7.31 24 12 24z"
    />
  </svg>
);
