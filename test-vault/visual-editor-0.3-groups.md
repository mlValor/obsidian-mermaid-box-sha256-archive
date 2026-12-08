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

```mermaid
flowchart TB
  subgraph ingress["入口与校验"]
    request["用户请求"]
    gateway["API Gateway"]
    auth{"身份有效?"}
    quota{"配额充足?"}
    reject["返回 401"]
    throttle["返回 429"]
  end

  subgraph processing["异步处理"]
    queue[("任务队列")]
    worker["Worker Pool"]
    enrich["补充上下文"]
    policy{"策略检查"}
    risk["风险评分"]
  end

  subgraph delivery["交付"]
    cache[("结果缓存")]
    notify["发送通知"]
    audit[("审计日志")]
    response["返回任务 ID"]
    failed["进入失败队列"]
  end

  request --> gateway --> auth
  auth -- 否 --> reject
  auth -- 是 --> quota
  quota -- 否 --> throttle
  queue --> worker --> enrich --> policy
  policy -- 拒绝 --> failed
  policy -- 通过 --> risk
  risk --> cache
  risk --> notify
  risk --> audit
  cache --> response
  response -. 异步回查 .-> cache
  throttle --> queue
```

The preceding block exercises the cross-group `throttle --> queue` hit target
used in the real Obsidian regression. Click the connector in addition to the
node shapes to verify that group containers do not steal the pointer event.
