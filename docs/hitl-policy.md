# 人工介入判断与通知契约

## HITL 与完成通知（2026-11-27）

能在既有授权范围内自行查证、修复、重试或验证的工作继续推进，不把技术失败、Agent 停止或普通完成回执当作人工任务。只有确实需要人决定、补材料或验收时添加 HITL。

- `notify`：工作完成且无人工动作。必须给出具体 reason（监控用 summary）；移除进行中，追加“完成通知：”及真实聊天链接，保留 AFK、等待和完成状态。返回 `notify:true` 和 `notification:{status:"ready",delivery:"caller",summary:...}`，由当前宿主通知用户；这不代表消息已送达，也不自动发送给第三方。
- `done`：已有明确验收要求的交付，必须传 `humanAction:{kind:"review",request:"具体请验收什么及标准"}`。不是每项交付都需要验收。
- `needs_human`：确有阻塞，必须传 `humanAction:{kind:"decision"|"material"|"review",request:"具体问题或缺失材料"}`，reason/summary 说明已做工作和阻塞。审批属于 decision。二者均移除进行中、添加 HITL，原备注保留。
- 自己能解决的失败继续处理；仍在执行时保留 start 归属。未确定写入先检查 intent 和持久化证据，禁止为了结束 Hook 而伪造交付或人工请求。
- 通知后的普通任务不会因为还带 AFK 就自动重新领取。明确获准返工时，用新 runId，并在 start 传 `resumeAfterRunId` 指向已通知的旧 run；计划调度只有新的计划日期 occurrence 可再次触发，同一日期已有回执不重复执行。该字段不能代替真实用户授权。
- 监控 `checked` 保持无变化静默、变化才通知。连续查询失败达到 maxFailures 后暂停监控并返回故障通知，不自动 HITL；诊断可自主完成则继续诊断，确需人工行动再明确交接。`notify` 表示监控工作结束并禁用后续检查，不移除等待。
- Stop 只核对本会话归属证据，不生成 notify/done/needs_human。确认 notify 后会话释放。旧 done/needs_human 历史和旧 intent 保留原语义，恢复不会改写历史或自动清除 HITL。

```mermaid
flowchart TD
  A[匹配已授权且可执行的 AFK Action] --> B[start 领取并执行]
  B --> C{下一步能自主完成吗}
  C -->|能| B
  C -->|已有结果| D{确有人工验收要求吗}
  D -->|没有| E[notify 完成通知并释放 不加 HITL]
  D -->|有| F[done + review 请求 加 HITL]
  C -->|需要决定或材料| G[needs_human + 具体请求 加 HITL]
```
