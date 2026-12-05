# Visual Editor 0.3: One-Level Groups

```mermaid
flowchart LR
  subgraph grp[Request group]
    direction TB
    A[Receive]
    B[Validate]
    A --> B
  end
  C[Respond]
  B --> C
```

```mermaid
flowchart LR
  subgraph one[First]
    A[One]
  end
  subgraph two[Second]
    B[Two]
  end
  A --> B
```

Groups may contain nodes and edges. Nested groups are intentionally outside the
0.3 editable whitelist and must degrade safely.
