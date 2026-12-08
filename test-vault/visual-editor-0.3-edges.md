# Visual Editor 0.3: Edge Presets

```mermaid
flowchart TB
  A -->|Solid arrow| B
  B -.->|Dotted arrow| C
  C ==>|Thick arrow| D
  D <--> E
  E o--o F
  F --x G
  G --- H
  H -- Middle label --> I
  I == Thick label ==> J
  J -. Dotted label .-> K
```

```mermaid
flowchart LR
  A --> B
  A --> B
  B --> B
  classDef hot fill:#fff4d6,stroke:#d97706
  class A,B hot;
  linkStyle default stroke-width:1.5px
```

The second block exercises duplicate-edge, self-loop, class-reference and
default-link-style identities.

```mermaid
flowchart LR
  A --> B -->|Next| C --> D
  D -.-> E ==> F
```

The third block exercises physical edge identities inside node chains.

```mermaid
flowchart TB
  subgraph ingress["入口与校验"]
    request["用户请求"]
    gateway["API Gateway"]
    auth{"身份有效?"}
  end
  request --> gateway --> auth
  auth -- 否 --> rejected["返回 401"]
```

The fourth block combines one-level groups with chained edges and non-pipe labels.

```mermaid
flowchart TB
  subgraph ingress["Ingress"]
    request["Request"]
    validate["Validate"]
  end
  subgraph delivery["Delivery"]
    queue[("Queue")]
    worker["Worker"]
  end
  request --> validate
  validate -.-> queue
  queue -.-o worker
```

The fifth block exercises a dotted connector with independent start/end markers
and a cross-group edge whose hit target must stay above both group containers.
