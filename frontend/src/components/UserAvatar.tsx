import React from "react";

export const AVATAR_LIST: string[] = Array.from(
  { length: 25 },
  (_, i) => `/avatars/avatar-${String(i + 1).padStart(2, "0")}.svg`
);

export function isAvatarImage(value?: string | null): boolean {
  if (!value) return false;
  return value.startsWith("/avatars/") || value.startsWith("http") || value.startsWith("data:");
}

export function resolveAvatarSrc(value: string): string {
  if (value.startsWith("/avatars/") && value.endsWith(".png")) {
    return value.replace(/\.png$/, ".svg");
  }
  return value;
}

interface UserAvatarProps {
  name: string;
  avatar?: string | null;
  size?: number;
}

export const UserAvatar: React.FC<UserAvatarProps> = ({ name, avatar, size = 32 }) => {
  if (isAvatarImage(avatar)) {
    return (
      <img
        src={resolveAvatarSrc(avatar!)}
        alt={name}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
          display: "block",
        }}
      />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: avatar || "#334155",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: Math.max(11, Math.round(size * 0.42)),
        fontWeight: 700,
        color: "#ffffff",
        flexShrink: 0,
      }}
    >
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
};
