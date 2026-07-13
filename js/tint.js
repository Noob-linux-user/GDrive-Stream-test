// ═══════════════════════════════════════════════════════════════
//  TINT — Extract dominant color from album art
// ═══════════════════════════════════════════════════════════════

const canvas = document.createElement('canvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });
canvas.width = 1;
canvas.height = 1;

function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

function hexToHsl(hex) {
  hex = hex.replace(/^#/, '');
  if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
  const r = parseInt(hex.substring(0, 2), 16) || 0;
  const g = parseInt(hex.substring(2, 4), 16) || 0;
  const b = parseInt(hex.substring(4, 6), 16) || 0;
  return rgbToHsl(r, g, b);
}

/**
 * Extract dominant color from an image element or data URL.
 * Returns { h, s, l } or null.
 */
export function extractColor(imgSrc) {
  return new Promise((resolve) => {
    if (!imgSrc) { resolve(null); return; }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        ctx.drawImage(img, 0, 0, 1, 1);
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
        const hsl = rgbToHsl(r, g, b);
        // Clamp saturation and lightness for pleasant backgrounds
        hsl.s = Math.max(25, Math.min(60, hsl.s));
        hsl.l = Math.max(12, Math.min(28, hsl.l));
        resolve(hsl);
      } catch (e) { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = imgSrc;
  });
}

/**
 * Apply tint to the document root as CSS custom properties.
 */
export async function applyTint(imgSrc = null) {
  const mode = localStorage.getItem('ds_theme_mode') || 'dynamic';
  let hsl = null;

  if (mode === 'custom') {
    const customHex = localStorage.getItem('ds_theme_color') || '#1db954';
    hsl = hexToHsl(customHex);
    // Don't clamp custom colors heavily, let them be what they picked.
  } else if (mode === 'dynamic' && imgSrc) {
    hsl = await extractColor(imgSrc);
  }

  const root = document.documentElement;
  if (hsl) {
    root.style.setProperty('--tint-h', hsl.h);
    root.style.setProperty('--tint-s', hsl.s + '%');
    root.style.setProperty('--tint-l', hsl.l + '%');
    root.style.setProperty('--tint', `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`);
    // Much softer glows so the screen isn't overwhelmed by color
    root.style.setProperty('--tint-glow', `hsla(${hsl.h}, ${hsl.s}%, 50%, 0.05)`);
    
    // For custom mode, we want the exact color for accent, not darkened
    if (mode === 'custom') {
       root.style.setProperty('--tint-accent', `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`);
    } else {
       root.style.setProperty('--tint-accent', `hsl(${hsl.h}, ${Math.min(hsl.s + 15, 70)}%, 55%)`);
    }
    // Very subtle background tint
    root.style.setProperty('--bg-surface-tint', `hsla(${hsl.h}, ${Math.min(hsl.s, 40)}%, 30%, 0.02)`);
  } else {
    // Reset to default generic accent (green)
    root.style.removeProperty('--tint-h');
    root.style.removeProperty('--tint-s');
    root.style.removeProperty('--tint-l');
    root.style.removeProperty('--tint');
    root.style.removeProperty('--tint-glow');
    root.style.removeProperty('--tint-accent');
    root.style.removeProperty('--bg-surface-tint');
  }
}
