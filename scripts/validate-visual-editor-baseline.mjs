import { access, readFile } from "node:fs/promises";
import path from "node:path";
import {
  createMermaidParser,
  extractMermaidBlocks
} from "./mermaid-test-environment.mjs";

const root = path.resolve("test-vault");
const requiredFiles = [
  "visual-editor-0.2-baseline-simple.md",
  "visual-editor-0.2-baseline-tall.md",
  "visual-editor-0.2-baseline-comments.md",
  "visual-editor-0.2-baseline-unsupported.md",
  "visual-editor-0.2-baseline-invalid.md",
  "visual-editor-0.2-baseline-manual.md",
  "visual-editor-0.2-baseline-variants.json",
  "visual-editor-0.3-shapes.md",
  "visual-editor-0.3-all-shapes.md",
  "visual-editor-0.3-edges.md",
  "visual-editor-0.3-groups.md",
  "visual-editor-0.3-config.md",
  "visual-editor-0.3-protected.md",
  "visual-editor-0.3-manual.md",
  "visual-editor-0.3-performance.json"
];

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

for (const file of requiredFiles) {
  await access(path.join(root, file));
}

const styles = await readFile(path.join("styles.css"), "utf8");
for (const [selector, row] of [
  [".mermaid-box-visual-editor-toolbar", "1"],
  [".mermaid-box-visual-editor-body", "2"],
  [".mermaid-box-visual-editor-resize-handle--bottom", "3"],
  [".mermaid-box-visual-editor-source", "4"],
  [".mermaid-box-visual-editor-status", "5"]
]) {
  const rule = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[^}]*grid-row:\\s*${row};`,
    "s"
  );
  assert(
    rule.test(styles),
    `${selector} must pin grid-row: ${row} so hidden controls cannot collapse the viewer`
  );
}

for (const [selector, zIndex] of [
  [".mermaid-box-visual-editor-hit--group", "1"],
  [".mermaid-box-visual-editor-hit--edge", "3"],
  [".mermaid-box-visual-editor-hit--node", "4"]
]) {
  const rule = new RegExp(
    `${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\{[^}]*z-index:\\s*${zIndex};`,
    "s"
  );
  assert(
    rule.test(styles),
    `${selector} must keep its explicit hit-testing layer`
  );
}
assert(
  styles.includes(".mermaid-box-visual-editor-membership-ghost"),
  "membership dragging must expose a visible drag ghost"
);
assert(
  /\.mermaid-box-visual-editor-hit--group\s*\{[^}]*pointer-events:\s*auto;/s.test(
    styles
  ) && !styles.includes(".mermaid-box-visual-editor-group-handle"),
  "group backgrounds must remain selectable below the higher edge and node hit layers"
);
assert(
  styles.includes(".mermaid-box-error__copy"),
  "render errors must expose a copy action"
);
assert(
  styles.includes(".mermaid-box-viewer-grid-enabled"),
  "viewer must provide the toggleable dot grid background"
);
assert(
  styles.includes(".mermaid-box-visual-mode-modal .modal-titlebar"),
  "visual mode modal titlebar must expose drag affordance"
);

const mermaid = await createMermaidParser();
assert(
  mermaid.mermaidAPI.getConfig().layout === "elk",
  "Mermaid 12.4 must retain its ELK default so curve availability matches the host renderer"
);
const simpleFile = "visual-editor-0.2-baseline-simple.md";
const commentsFile = "visual-editor-0.2-baseline-comments.md";
const tallFile = "visual-editor-0.2-baseline-tall.md";
const unsupportedFile = "visual-editor-0.2-baseline-unsupported.md";
const invalidFile = "visual-editor-0.2-baseline-invalid.md";
const protectedFile = "visual-editor-0.3-protected.md";
const performanceFile = "visual-editor-0.3-performance.json";

const fixtureTexts = new Map();
for (const file of [
  simpleFile,
  tallFile,
  commentsFile,
  unsupportedFile,
  invalidFile,
  "visual-editor-0.3-shapes.md",
  "visual-editor-0.3-all-shapes.md",
  "visual-editor-0.3-edges.md",
  "visual-editor-0.3-groups.md",
  "visual-editor-0.3-config.md",
  protectedFile
]) {
  const text = await readFile(path.join(root, file), "utf8");
  fixtureTexts.set(file, text);
  const blocks = extractMermaidBlocks(text);
  assert(blocks.length > 0, `${file} must contain at least one Mermaid block`);

  if (file === invalidFile) {
    assert(
      text.includes("<!-- mermaid-box-test: expected-invalid -->"),
      `${invalidFile} must declare itself as expected-invalid`
    );
    for (const [index, source] of blocks.entries()) {
      let rejected = false;
      try {
        await mermaid.parse(source);
      } catch {
        rejected = true;
      }
      assert(rejected, `${invalidFile} block #${index + 1} should be rejected`);
    }
    continue;
  }

  for (const [index, source] of blocks.entries()) {
    await mermaid.parse(source).catch((error) => {
      throw new Error(
        `${file} block #${index + 1} should parse: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    });
  }
}

const comments = fixtureTexts.get(commentsFile) ?? "";
assert(comments.includes("%%"), "comments fixture must include Mermaid comments");
assert(/\r?\n\s*\r?\n/.test(comments), "comments fixture must include blank lines");

const unsupported = fixtureTexts.get(unsupportedFile) ?? "";
assert(unsupported.includes("subgraph"), "unsupported fixture must include subgraph");
assert(unsupported.includes("classDef"), "unsupported fixture must include classDef");
assert(unsupported.includes("%%{init"), "unsupported fixture must include init");

const protectedText = fixtureTexts.get(protectedFile) ?? "";
assert(
  protectedText.includes("classDef") && protectedText.includes("click"),
  "0.3 protected fixture must cover class and interaction statements"
);

const variantsPath = path.join(
  root,
  "visual-editor-0.2-baseline-variants.json"
);
const variants = JSON.parse(await readFile(variantsPath, "utf8"));
for (const [name, source] of Object.entries(variants.sources)) {
  assert(typeof source === "string", `variants.sources.${name} must be a string`);
  await mermaid.parse(source);
}
assert(
  variants.sources.crlf.includes("\r\n"),
  "crlf variant must contain CRLF line endings"
);
assert(
  /[ \t]+\r?\n/.test(variants.sources.trailingWhitespace),
  "trailingWhitespace variant must contain trailing spaces"
);

const performance = JSON.parse(
  await readFile(path.join(root, performanceFile), "utf8")
);
for (const size of performance.sizes) {
  const source = createPerformanceFlowchart(size.nodes, size.edges);
  await mermaid.parse(source).catch((error) => {
    throw new Error(
      `Generated ${size.nodes}-node/${size.edges}-edge flowchart should parse: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  });
}

const connectorStarts = {
  none: "",
  arrow: "<",
  circle: "o",
  cross: "x"
};
const connectorEnds = {
  normal: {
    none: "-",
    arrow: ">",
    circle: "o",
    cross: "x"
  },
  dotted: {
    none: "-",
    arrow: "->",
    circle: "-o",
    cross: "-x"
  },
  thick: {
    none: "=",
    arrow: ">",
    circle: "o",
    cross: "x"
  }
};
const connectorBodies = {
  normal: "--",
  dotted: "-.",
  thick: "=="
};
for (const stroke of Object.keys(connectorBodies)) {
  for (const [startMarker, startToken] of Object.entries(connectorStarts)) {
    for (const [endMarker, endToken] of Object.entries(
      connectorEnds[stroke]
    )) {
      const connector =
        `${startToken}${connectorBodies[stroke]}${endToken}`;
      await mermaid.parse(`flowchart LR\nA ${connector} B`).catch((error) => {
        throw new Error(
          `${stroke}/${startMarker}/${endMarker} connector ${connector} should parse: ${
            error instanceof Error ? error.message : String(error)
          }`
        );
      });
    }
  }
}

const pairedMarkerDiagram = await mermaid.mermaidAPI.getDiagramFromText(
  "flowchart LR\nA o-.-o B"
);
assert(
  pairedMarkerDiagram.db.getEdges()[0]?.type === "double_arrow_circle",
  "Mermaid must preserve a start marker only when both endpoints share marker type"
);

const tbDirection = await mermaid.mermaidAPI.getDiagramFromText(
  "flowchart TB\nA --> B"
);
const tdDirection = await mermaid.mermaidAPI.getDiagramFromText(
  "flowchart TD\nA --> B"
);
assert(
  tbDirection.db.getDirection() === "TB" &&
    tdDirection.db.getDirection() === "TB",
  "Mermaid must normalize TD to TB because they are top-down aliases"
);

for (const curve of [
  "basis",
  "bumpX",
  "bumpY",
  "cardinal",
  "catmullRom",
  "linear",
  "monotoneX",
  "monotoneY",
  "natural",
  "step",
  "stepAfter",
  "stepBefore",
  "rounded"
]) {
  await mermaid.parse(
    `---\nconfig:\n  flowchart:\n    curve: ${curve}\n---\nflowchart LR\nA --> B`
  );
}

console.log(
  `PASS visual editor 0.2/0.3 baselines: ${requiredFiles.length} fixtures, ` +
    `${Object.keys(variants.sources).length} source variants, ` +
    `${performance.sizes.length} generated sizes`
);

function createPerformanceFlowchart(nodeCount, edgeCount) {
  const lines = ["flowchart LR"];
  for (let index = 0; index < nodeCount; index += 1) {
    lines.push(`N${index}[Node ${index}]`);
  }
  for (let index = 0; index < edgeCount; index += 1) {
    const from = index % nodeCount;
    const to = (index * 17 + 1) % nodeCount;
    lines.push(`N${from} --> N${to}`);
  }
  return lines.join("\n");
}
