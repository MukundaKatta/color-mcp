#!/usr/bin/env node
/**
 * color MCP server. Two tools: `convert` and `contrast`.
 *
 * `convert` produces hex / rgb / hsl forms from any of the three.
 * `contrast` computes a WCAG 2.x contrast ratio between two colors and
 * reports whether it passes AA/AAA thresholds for normal and large text.
 */

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const VERSION = '0.1.0';

export interface RGB { r: number; g: number; b: number }
export interface HSL { h: number; s: number; l: number }

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/** Parse `#fff`, `#ffffff`, `rgb(...)`, or `hsl(...)` into RGB. */
export function parseColor(input: string): RGB {
  const s = input.trim().toLowerCase();
  // #fff or #ffffff
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) {
    const [r, g, b] = m[1].split('').map((c) => parseInt(c + c, 16));
    return { r, g, b };
  }
  m = s.match(/^#([0-9a-f]{6})$/);
  if (m) {
    const r = parseInt(m[1].slice(0, 2), 16);
    const g = parseInt(m[1].slice(2, 4), 16);
    const b = parseInt(m[1].slice(4, 6), 16);
    return { r, g, b };
  }
  m = s.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (m) {
    return { r: clamp(+m[1], 0, 255), g: clamp(+m[2], 0, 255), b: clamp(+m[3], 0, 255) };
  }
  m = s.match(/^hsl\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%\s*\)$/);
  if (m) {
    return hslToRgb({ h: +m[1], s: +m[2], l: +m[3] });
  }
  throw new Error('cannot parse color: ' + input);
}

export function rgbToHex({ r, g, b }: RGB): string {
  const h = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}

export function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }
  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb({ h, s, l }: HSL): RGB {
  const hn = ((h % 360) + 360) % 360 / 360;
  const sn = clamp(s, 0, 100) / 100;
  const ln = clamp(l, 0, 100) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return { r: v, g: v, b: v };
  }
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  const f = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return {
    r: Math.round(f(hn + 1 / 3) * 255),
    g: Math.round(f(hn) * 255),
    b: Math.round(f(hn - 1 / 3) * 255),
  };
}

export interface ConvertResult {
  hex: string;
  rgb: RGB;
  hsl: HSL;
  rgb_string: string;
  hsl_string: string;
}

export function convertColor(input: string): ConvertResult {
  const rgb = parseColor(input);
  const hsl = rgbToHsl(rgb);
  return {
    hex: rgbToHex(rgb),
    rgb,
    hsl,
    rgb_string: `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`,
    hsl_string: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)`,
  };
}

/** Relative luminance per WCAG 2.x. */
function relativeLuminance({ r, g, b }: RGB): number {
  const f = (c: number) => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export interface ContrastResult {
  ratio: number;
  aa_normal: boolean;
  aa_large: boolean;
  aaa_normal: boolean;
  aaa_large: boolean;
}

export function contrastRatio(a: string, b: string): ContrastResult {
  const la = relativeLuminance(parseColor(a));
  const lb = relativeLuminance(parseColor(b));
  const ratio = (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  const rounded = Math.round(ratio * 100) / 100;
  return {
    ratio: rounded,
    aa_normal: ratio >= 4.5,
    aa_large: ratio >= 3,
    aaa_normal: ratio >= 7,
    aaa_large: ratio >= 4.5,
  };
}

const server = new Server({ name: 'color', version: VERSION }, { capabilities: { tools: {} } });

const TOOLS = [
  {
    name: 'convert',
    description:
      'Parse a color (hex, rgb(), or hsl()) and return hex, RGB, and HSL forms together.',
    inputSchema: {
      type: 'object',
      properties: { color: { type: 'string', description: '#fff / #ffffff / rgb(r,g,b) / hsl(h,s%,l%)' } },
      required: ['color'],
    },
  },
  {
    name: 'contrast',
    description:
      'Compute the WCAG 2.x contrast ratio between two colors. Reports AA/AAA pass for normal and large text.',
    inputSchema: {
      type: 'object',
      properties: {
        foreground: { type: 'string' },
        background: { type: 'string' },
      },
      required: ['foreground', 'background'],
    },
  },
] as const;

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;
  try {
    if (name === 'convert') {
      const a = args as unknown as { color: string };
      return jsonResult(convertColor(a.color));
    }
    if (name === 'contrast') {
      const a = args as unknown as { foreground: string; background: string };
      return jsonResult(contrastRatio(a.foreground, a.background));
    }
    return errorResult('unknown tool: ' + name);
  } catch (err) {
    return errorResult('color tool failed: ' + (err as Error).message);
  }
});

function jsonResult(value: unknown) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }] };
}
function errorResult(message: string) {
  return { isError: true, content: [{ type: 'text', text: message }] };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  process.stderr.write(`color MCP server v${VERSION} ready on stdio\n`);
}
