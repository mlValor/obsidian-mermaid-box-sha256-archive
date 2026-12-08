# Visual Editor 0.3: Protected Syntax

```mermaid
flowchart LR
  classDef accent fill:#eef,stroke:#66f
  A[Styled]:::accent --> B[Target]
  class A accent
```

`classDef` and `class` are preserved verbatim while unrelated node and edge edits
remain available.

```mermaid
flowchart LR
  A --> B --> C
  style A fill:#f00
  click B "https://example.com"
```

This block is expected to remain viewable but become read-only because it contains
protected structural or interaction statements.
