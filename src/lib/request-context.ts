import "server-only";
import { headers } from "next/headers";

export interface RequestMetadata {
  ip: string;
  userAgent: string | null;
  deviceSummary: string;
}

const SYSTEM_METADATA: RequestMetadata = {
  ip: "system",
  userAgent: null,
  deviceSummary: "Sistema/Test",
};

function detectOS(ua: string, platformHint: string | null): string {
  const hint = platformHint?.replace(/"/g, "").trim();
  if (hint) {
    if (/android/i.test(hint)) return "Android";
    if (/ios|iphone|ipad/i.test(hint)) return "iOS";
    if (/windows/i.test(hint)) return "Windows";
    if (/mac/i.test(hint)) return "macOS";
    if (/linux/i.test(hint)) return "Linux";
    if (/chrome\s*os/i.test(hint)) return "ChromeOS";
  }

  if (/Android/i.test(ua)) return "Android";
  if (/iPhone|iPad|iPod/i.test(ua)) return "iOS";
  if (/Windows NT/i.test(ua)) return "Windows";
  if (/Mac OS X|Macintosh/i.test(ua)) return "macOS";
  if (/CrOS/i.test(ua)) return "ChromeOS";
  if (/Linux/i.test(ua)) return "Linux";
  return "SO desconocido";
}

function detectBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return "Edge";
  if (/OPR\/|Opera/i.test(ua)) return "Opera";
  if (/SamsungBrowser/i.test(ua)) return "Samsung Internet";
  if (/Firefox\/|FxiOS/i.test(ua)) return "Firefox";
  if (/Chrome\/|CriOS/i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua)) return "Safari";
  return "Navegador";
}

function detectFormFactor(ua: string, mobileHint: string | null): string {
  if (mobileHint === "?1") return "Móvil";
  if (/iPad|Tablet/i.test(ua)) return "Tablet";
  if (/Mobi|Android.*Mobile|iPhone|iPod/i.test(ua)) return "Móvil";
  return "Escritorio";
}

export function formatDeviceSummary(
  userAgent: string | null,
  platformHint: string | null = null,
  mobileHint: string | null = null
): string {
  if (!userAgent) return "Desconocido";
  const os = detectOS(userAgent, platformHint);
  const browser = detectBrowser(userAgent);
  const formFactor = detectFormFactor(userAgent, mobileHint);
  return `${os} · ${browser} · ${formFactor}`;
}

export function extractClientIp(forwardedFor: string | null, realIp: string | null): string {
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }
  if (realIp?.trim()) return realIp.trim();
  return "local";
}

/**
 * Obtiene IP, User-Agent y un resumen legible del dispositivo desde los headers de Next.js.
 * Fuera de un request HTTP (scripts CLI o tests Vitest) retorna valores seguros de sistema.
 */
export async function getRequestMetadata(): Promise<RequestMetadata> {
  try {
    const h = await headers();
    const forwardedFor = h.get("x-forwarded-for");
    const realIp = h.get("x-real-ip");
    const userAgent = h.get("user-agent")?.slice(0, 500) ?? null;
    const platformHint = h.get("sec-ch-ua-platform");
    const mobileHint = h.get("sec-ch-ua-mobile");

    return {
      ip: extractClientIp(forwardedFor, realIp),
      userAgent,
      deviceSummary: formatDeviceSummary(userAgent, platformHint, mobileHint),
    };
  } catch {
    return SYSTEM_METADATA;
  }
}
