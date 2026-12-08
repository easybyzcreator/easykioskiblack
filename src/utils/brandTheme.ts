import { Settings } from '../types';
import { getContrastText } from './orderUtils';

interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseColorToRgb(input: string | undefined, fallback: RGB): RGB {
  if (!input || typeof input !== 'string') return fallback;
  const trimmed = input.trim();

  // Hex (#RGB, #RRGGBB, #RRGGBBAA)
  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split('')
        .map((c) => c + c)
        .join('');
    }
    if (hex.length >= 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b };
      }
    }
  }

  // rgb(...) or rgba(...)
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return {
      r: Math.min(255, Math.max(0, Number(rgbMatch[1]))),
      g: Math.min(255, Math.max(0, Number(rgbMatch[2]))),
      b: Math.min(255, Math.max(0, Number(rgbMatch[3]))),
    };
  }

  return fallback;
}

function toRgba(rgb: RGB, alpha: number): string {
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

function mixRgb(base: RGB, tint: RGB, weight: number): RGB {
  const w = Math.min(1, Math.max(0, weight));
  return {
    r: Math.round(base.r * (1 - w) + tint.r * w),
    g: Math.round(base.g * (1 - w) + tint.g * w),
    b: Math.round(base.b * (1 - w) + tint.b * w),
  };
}

function rgbToHex(rgb: RGB): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

function getRelativeLuminance(rgb: RGB): number {
  return (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
}

export interface BrandTheme {
  isDark: boolean;
  primary: string;
  primaryContrast: string;
  buttonBg: string;
  buttonContrast: string;
  primaryTint05: string;
  primaryTint08: string;
  primaryTint12: string;
  primaryTint18: string;
  primaryBorder: string;
  primaryBorderStrong: string;
  cardBorder: string;
  cardBorderHover: string;
  primaryShadow: string;

  glassRaw: string;
  glassOverlay: string;
  overlayVignette: string;
  overlayBlur: string;
  cardBg: string;
  cardBgSolid: string;
  headerBg: string;
  modalBg: string;
  surfaceBg: string;
  pillBg: string;
  inputBg: string;
  inputBorder: string;
  inputText: string;

  text: string;
  textMuted: string;
  textSoft: string;
  textDivider: string;

  categoryText: string;
  brandText: string;
  price: string;
  details: string;
  detailsTint: string;
  detailsBorder: string;
}

export function getBrandTheme(settings?: Partial<Settings>): BrandTheme {
  const isDark = Boolean(settings?.darkMode);
  const primary = settings?.primaryColor?.trim() || '#865d39';
  const buttonBg = settings?.buttonColor?.trim() || primary;
  const defaultGlass = isDark ? '#161210' : '#ffffff';
  const glassRaw = settings?.glassColor?.trim() || defaultGlass;
  const text = settings?.textColor?.trim() || (isDark ? '#f5f0ea' : '#000000');
  const categoryText = settings?.categoryTextColor?.trim() || (isDark ? '#e6c79c' : primary);
  const brandText = settings?.brandTextColor?.trim() || (isDark ? '#ffffff' : primary);
  const price = settings?.priceColor?.trim() || (isDark ? '#d4a373' : primary);
  const details = settings?.detailsColor?.trim() || price;

  const primaryRgb = parseColorToRgb(primary, { r: 134, g: 93, b: 57 });
  const parsedGlassRgb = parseColorToRgb(
    glassRaw,
    isDark ? { r: 22, g: 18, b: 16 } : { r: 255, g: 255, b: 255 }
  );

  // If Dark Mode is active but glassColor is still very bright (e.g. legacy #ffffff),
  // automatically use a deep espresso smoked glass base so cards never wash out.
  const glassRgb =
    isDark && getRelativeLuminance(parsedGlassRgb) > 0.62
      ? { r: 22, g: 18, b: 16 }
      : parsedGlassRgb;

  const textRgb = parseColorToRgb(text, isDark ? { r: 245, g: 240, b: 234 } : { r: 0, g: 0, b: 0 });
  const detailsRgb = parseColorToRgb(details, primaryRgb);

  // Subtle brand-harmonized surface derived from glassColor + subtle primary warmth
  const tintedSurfaceRgb = mixRgb(glassRgb, primaryRgb, isDark ? 0.06 : 0.03);
  const modalSurfaceRgb = mixRgb(glassRgb, primaryRgb, isDark ? 0.05 : 0.025);

  const glassOverlay = glassRaw.startsWith('rgba(')
    ? glassRaw
    : toRgba(glassRgb, isDark ? 0.22 : 0.24);

  // Subtle espresso vignette lets custom background photos (coffee beans, dark wood) shine clearly while grounding readability
  const overlayVignette =
    'radial-gradient(ellipse at center, rgba(10, 8, 7, 0.10) 0%, rgba(10, 8, 7, 0.36) 100%)';
  const overlayBlur = isDark ? 'blur(0.5px)' : 'blur(2.5px)';

  return {
    isDark,
    primary,
    primaryContrast: getContrastText(primary),
    buttonBg,
    buttonContrast: getContrastText(buttonBg),
    primaryTint05: toRgba(primaryRgb, isDark ? 0.12 : 0.05),
    primaryTint08: toRgba(primaryRgb, isDark ? 0.18 : 0.08),
    primaryTint12: toRgba(primaryRgb, isDark ? 0.24 : 0.12),
    primaryTint18: toRgba(primaryRgb, isDark ? 0.32 : 0.18),
    primaryBorder: isDark ? 'rgba(255, 245, 230, 0.16)' : toRgba(primaryRgb, 0.16),
    primaryBorderStrong: isDark ? 'rgba(255, 245, 230, 0.30)' : toRgba(primaryRgb, 0.36),
    cardBorder: isDark ? 'rgba(255, 245, 230, 0.29)' : toRgba(primaryRgb, 0.31),
    cardBorderHover: isDark ? 'rgba(255, 245, 230, 0.44)' : toRgba(primaryRgb, 0.46),
    primaryShadow: isDark ? 'rgba(0, 0, 0, 0.55)' : toRgba(primaryRgb, 0.14),

    glassRaw,
    glassOverlay,
    overlayVignette,
    overlayBlur,
    cardBg: toRgba(glassRgb, isDark ? 0.52 : 0.74),
    cardBgSolid: rgbToHex(glassRgb),
    headerBg: toRgba(glassRgb, isDark ? 0.60 : 0.82),
    modalBg: toRgba(modalSurfaceRgb, isDark ? 0.90 : 0.95),
    surfaceBg: isDark ? '#0e0b0a' : rgbToHex(tintedSurfaceRgb),
    pillBg: toRgba(glassRgb, isDark ? 0.58 : 0.78),
    inputBg: isDark ? 'rgba(255, 255, 255, 0.08)' : '#ffffff',
    inputBorder: isDark ? 'rgba(255, 245, 230, 0.22)' : 'rgba(0, 0, 0, 0.14)',
    inputText: isDark ? '#ffffff' : '#1c1917',

    text,
    textMuted: toRgba(textRgb, isDark ? 0.76 : 0.68),
    textSoft: toRgba(textRgb, isDark ? 0.54 : 0.45),
    textDivider: toRgba(textRgb, isDark ? 0.16 : 0.12),

    categoryText,
    brandText,
    price,
    details,
    detailsTint: toRgba(detailsRgb, isDark ? 0.16 : 0.1),
    detailsBorder: toRgba(detailsRgb, isDark ? 0.34 : 0.24),
  };
}
