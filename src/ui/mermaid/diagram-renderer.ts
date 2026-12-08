import type { MermaidConfig } from "mermaid";
import type { PluginStrings } from "../../core/i18n";
import { renderMermaidSvg } from "../../core/renderer";
import { copyTextToClipboard } from "../clipboard";
import { parseMermaidSvg } from "./svg";

export interface MermaidDiagramRendererOptions {
  readonly getConfig: () => MermaidConfig;
  readonly getStrings: () => PluginStrings;
  readonly version: string;
}

/**
 * Host-neutral Mermaid SVG renderer. Platform adapters provide configuration
 * and localized labels so this component can also run outside Obsidian.
 */
export class MermaidDiagramRenderer {
  private renderVersion = 0;
  private destroyed = false;
  private readonly element: HTMLElement;
  private readonly options: MermaidDiagramRendererOptions;
  private source: string;

  constructor(
    element: HTMLElement,
    source: string,
    options: MermaidDiagramRendererOptions
  ) {
    this.element = element;
    this.source = source;
    this.options = options;
  }

  async refresh(): Promise<void> {
    const version = ++this.renderVersion;
    const text = this.options.getStrings();

    this.element.classList.remove("mermaid-box-error");
    this.element.classList.add("mermaid-box-official");

    if (!this.source.trim()) {
      if (version !== this.renderVersion || this.destroyed) {
        return;
      }

      showRenderError(
        this.element,
        text.emptyDiagramError,
        text.renderErrorTitle,
        text
      );
      return;
    }

    try {
      const result = await renderMermaidSvg(
        this.source.trim(),
        this.options.getConfig()
      );

      if (version !== this.renderVersion || this.destroyed) {
        return;
      }

      const svg = parseMermaidSvg(result.svg);
      svg.setAttribute("data-mermaid-box-version", this.options.version);
      this.element.dataset.mermaidBoxVersion = this.options.version;
      this.element.replaceChildren(svg);
      this.element.classList.remove("mermaid-box-error");
      result.bindFunctions?.(this.element);
    } catch (error) {
      if (version !== this.renderVersion || this.destroyed) {
        return;
      }

      console.error("MermaidBox: failed to render Mermaid diagram", error);
      const message = error instanceof Error ? error.message : String(error);
      showRenderError(this.element, message, text.renderErrorTitle, text);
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

function showRenderError(
  element: HTMLElement,
  message: string,
  title: string,
  labels: PluginStrings
): void {
  element.replaceChildren();
  element.classList.add("mermaid-box-error");

  const header = document.createElement("div");
  header.className = "mermaid-box-error__header";
  const heading = document.createElement("div");
  heading.className = "mermaid-box-error__title";
  heading.textContent = title;
  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "mermaid-box-error__copy";
  copyButton.textContent = labels.renderErrorCopy;
  copyButton.addEventListener("click", () => {
    void copyTextToClipboard(message).then((copied) => {
      copyButton.textContent = copied
        ? labels.renderErrorCopied
        : labels.renderErrorCopyFailed;
      copyButton.classList.toggle("is-success", copied);
      copyButton.classList.toggle("is-error", !copied);
    });
  });
  header.append(heading, copyButton);

  const pre = document.createElement("pre");
  const code = document.createElement("code");
  code.textContent = message;
  pre.append(code);
  element.append(header, pre);
}
