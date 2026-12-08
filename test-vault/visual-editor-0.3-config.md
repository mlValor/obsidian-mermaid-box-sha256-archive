# Visual Editor 0.3: YAML Frontmatter

```mermaid
---
config:
  layout: elk
  flowchart:
    curve: rounded
---
flowchart LR
  A[Start] --> B[Validate] --> C[Publish]
```

Use the graph Inspector to change or remove only `config.flowchart.curve`.
`layout: elk`, indentation and every other frontmatter line must remain unchanged.
Because Mermaid 12.4 uses ELK by default and ELK ignores `flowchart.curve`, the
curve control stays disabled until the layout engine is switched to Dagre.

```mermaid
---
config:
  layout: dagre
---
flowchart LR
  A[Start] --> B[Validate] --> C[Publish]
```

Select this second diagram, switch its graph layout to Dagre in the Inspector,
then change `curve`. The edge paths should update and the YAML frontmatter should
contain exactly one explicit `config.layout: dagre`.
