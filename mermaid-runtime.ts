import type { MermaidConfig } from "mermaid";
import { getStrings, type LanguageSetting } from "./i18n";
import {
  createMermaidConfig as createCoreMermaidConfig,
  renderMermaidSvg,
  type DiagramColorTheme,
  type ObsidianPaletteSnapshot
} from "./src/core/renderer";
import { parseMermaidSvg } from "./src/ui/mermaid/svg";
import { createBrowserMermaidValidationCallbacks } from "./src/ui/mermaid/validation";

export type { DiagramColorTheme } from "./src/core/renderer";

export const MERMAID_VERSION = "12.4.0";

export function createObsidianMermaidValidationCallbacks(
  colorTheme: DiagramColorTheme
) {
  return createBrowserMermaidValidationCallbacks(readMermaidConfig(colorTheme));
}
export class OfficialMermaidRenderer {
  private renderVersion = 0;
  private destroyed = false;
  private readonly element: HTMLElement;
  private source: string;
  private readonly getLanguage: () => LanguageSetting;
  private readonly getColorTheme: () => DiagramColorTheme;

  constructor(
    element: HTMLElement,
    source: string,
    getLanguage: () => LanguageSetting,
    getColorTheme: () => DiagramColorTheme
  ) {
    this.element = element;
    this.source = source;
    this.getLanguage = getLanguage;
    this.getColorTheme = getColorTheme;
  }

  async refresh(): Promise<void> {
    const version = ++this.renderVersion;
    const language = this.getLanguage();
    const text = getStrings(language);

    this.element.classList.remove("mermaid-box-error");
    this.element.classList.add("mermaid-box-official");

    if (!this.source.trim()) {
      if (version !== this.renderVersion || this.destroyed) {
        return;
      }

      showError(this.element, text.emptyDiagramError, text.renderErrorTitle);
      return;
    }

    try {
      const result = await renderMermaidSvg(
        this.source.trim(),
        readMermaidConfig(this.getColorTheme())
      );

      if (version !== this.renderVersion || this.destroyed) {
        return;
      }

      const svg = parseMermaidSvg(result.svg);
      svg.setAttribute("data-mermaid-box-version", MERMAID_VERSION);
      this.element.dataset.mermaidBoxVersion = MERMAID_VERSION;
      this.element.replaceChildren(svg);
      this.element.classList.remove("mermaid-box-error");
      result.bindFunctions?.(this.element);
    } catch (error) {
      if (version !== this.renderVersion || this.destroyed) {
        return;
      }

      console.error("MermaidBox: failed to render Mermaid diagram", error);
      const message = error instanceof Error ? error.message : String(error);
      showError(this.element, message, text.renderErrorTitle);
    }
  }

  setSource(source: string): void {
    this.source = source;
  }

  destroy(): void {
    this.destroyed = true;
    this.renderVersion++;
    this.element.replaceChildren();
  }
}

function readMermaidConfig(colorTheme: DiagramColorTheme): MermaidConfig {
  const dark = document.body.classList.contains("theme-dark");
  const palette =
    colorTheme === "obsidian" ? readObsidianPalette(dark) : undefined;

  return createCoreMermaidConfig(colorTheme, {
    dark,
    fontFamily: readCssFontFamily(),
    palette
  });
}

interface ObsidianPalette extends ObsidianPaletteSnapshot {
  signature: string;
}

let paletteCache: ObsidianPalette | null = null;

const COLOR_VARIABLES = [
  "--background-primary",
  "--background-primary-alt",
  "--background-secondary",
  "--background-secondary-alt",
  "--background-modifier-border",
  "--background-modifier-hover",
  "--text-normal",
  "--text-muted",
  "--text-faint",
  "--text-error",
  "--text-warning",
  "--text-on-accent",
  "--interactive-accent",
  "--color-red",
  "--color-orange",
  "--color-yellow",
  "--color-green",
  "--color-cyan",
  "--color-blue",
  "--color-purple",
  "--color-pink"
] as const;

function readObsidianPalette(dark: boolean): ObsidianPalette {
  const computed = getComputedStyle(document.body);
  const signature = [
    dark ? "dark" : "light",
    ...COLOR_VARIABLES.map((name) => computed.getPropertyValue(name).trim())
  ].join("\u0000");

  if (paletteCache?.dark === dark && paletteCache.signature === signature) {
    return paletteCache;
  }

  const background = readCssColor("--background-primary", "#ffffff", dark);
  const surface = readCssColor("--background-secondary", "#f6f6f6", dark);
  const surfaceAlt = readCssColor(
    "--background-secondary-alt",
    readCssColor("--background-primary-alt", surface, dark),
    dark
  );
  const surfaceHover = readCssColor(
    "--background-modifier-hover",
    "#ececec",
    dark
  );
  const border = readCssColor(
    "--background-modifier-border",
    "#d0d0d0",
    dark
  );
  const text = readCssColor("--text-normal", "#222222", dark);
  const muted = readCssColor("--text-muted", "#666666", dark);
  const faint = readCssColor("--text-faint", "#999999", dark);
  const accent = readCssColor("--interactive-accent", "#7c3aed", dark);
  const accentText = readCssColor("--text-on-accent", "#ffffff", dark);
  const error = readCssColor("--text-error", "#d1242f", dark);
  const warning = readCssColor("--text-warning", "#c69026", dark);
  const colors = [
    accent,
    readCssColor("--color-red", "#e5534b", dark),
    readCssColor("--color-orange", "#e0823d", dark),
    readCssColor("--color-yellow", "#c69026", dark),
    readCssColor("--color-green", "#57ab5a", dark),
    readCssColor("--color-cyan", "#39c5cf", dark),
    readCssColor("--color-blue", "#539bf5", dark),
    readCssColor("--color-purple", "#b083f0", dark),
    readCssColor("--color-pink", "#e275ad", dark)
  ];

  paletteCache = {
    signature,
    dark,
    background,
    surface,
    surfaceAlt,
    surfaceHover,
    border,
    text,
    muted,
    faint,
    accent,
    accentText,
    error,
    warning,
    colors
  };
  return paletteCache;
}

function readCssColor(
  variable: string,
  fallback: string,
  dark: boolean
): string {
  let resolvedFallback = fallback;
  if (fallback.startsWith("--")) {
    resolvedFallback = readCssColor(
      fallback,
      dark ? "#2a2a2a" : "#f6f6f6",
      dark
    );
  }

  if (!getComputedStyle(document.body).getPropertyValue(variable).trim()) {
    return resolvedFallback;
  }

  const probe = document.createElement("span");
  probe.style.position = "fixed";
  probe.style.visibility = "hidden";
  probe.style.pointerEvents = "none";
  probe.style.color = `var(${variable})`;
  document.body.appendChild(probe);
  const resolved = getComputedStyle(probe).color;
  probe.remove();
  return normalizeColor(resolved, resolvedFallback);
}

function normalizeColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    return fallback;
  }

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    return trimmed;
  }

  context.fillStyle = "#010203";
  context.fillStyle = trimmed;
  const normalized = String(context.fillStyle);
  if (/^#[0-9a-f]{6}$/i.test(normalized)) {
    return normalized;
  }

  const rgb = normalized.match(
    /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/
  );
  if (!rgb) {
    return trimmed;
  }

  return `#${[rgb[1], rgb[2], rgb[3]]
    .map((channel) => Number(channel).toString(16).padStart(2, "0"))
    .join("")}`;
}

function readCssFontFamily(): string {
  const computed = getComputedStyle(document.body);
  return (
    computed.getPropertyValue("--font-mermaid").trim() ||
    computed.getPropertyValue("--font-text").trim() ||
    "sans-serif"
  );
}

function showError(element: HTMLElement, message: string, title: string): void {
  element.replaceChildren();
  element.classList.add("mermaid-box-error");
  element.createDiv({ cls: "mermaid-box-error__title", text: title });
  element.createEl("pre").createEl("code", { text: message });
}
