# Klook Workspace 后端接口清单与实施说明

更新日期：2026-08-08  
对应前端分支：`agent/klook-workspace-mvp`

## 1. 当前产品流程

```text
游客进入 → Klook 员工 Claim → 游客对话 → AI Summary
→ 发游客确认 / AI 推荐供应商 → 人工查看 Details
→ 向一个或多个供应商发送询价 → Klook 与各供应商独立私聊
→ Assign 一个供应商 → Klook 监管 → Cancel Assign（可选）
```

约束：

- 游客沟通、供应商询价、供应商私聊、Assign 和 Cancel Assign 都必须由当前 Claim 人操作。
- 一个游客同时只能 Assign 给一个供应商。
- AI Summary 只能读取游客公开对话，绝不能读取 Klook 与供应商私聊。
- Assign 后关闭该游客的询价入口；Cancel Assign 后恢复未分配状态和 WTG 等待时间。
- `Take Control` / `Return to Supplier` 已从产品流程移除，不再需要前端接口。

## 2. 接口状态

- `EXISTING`：仓库原型已有，但生产环境仍需数据库、认证、授权和审计。
- `REQUIRED`：当前前端使用 Mock，后端需要新增。
- 所有时间使用 ISO 8601 UTC；列表接口必须支持游标分页。
- 生产环境禁止使用原型的 `x-user-id`，必须使用 Session 或 JWT。

## 3. 核心接口清单

### 3.1 Workspace 与游客

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| EXISTING | GET | `/api/bootstrap` | 当前员工、游客、供应商初始数据 |
| REQUIRED | GET | `/api/cases` | 游客列表、筛选、排序、分页 |
| REQUIRED | GET | `/api/cases/{caseId}` | 单个游客与业务状态 |
| EXISTING | POST | `/api/cases/{caseId}/claim` | Claim 游客 |
| EXISTING | POST | `/api/cases/{caseId}/release` | Release 游客 |
| EXISTING | PATCH | `/api/cases/{caseId}/details` | Order Number 等资料 |
| REQUIRED | POST | `/api/cases/{caseId}/read` | 更新游客公开消息已读状态 |

Claim 权限规则：

- Claim 成功后返回 `claimedByUserId`、`claimedByUserName`、`claimedAt`。
- 非 Claim 人发送消息、询价或更改 Assign 时返回 `409 CASE_LOCKED`。
- Supervisor 是否允许强制 Release，应由 RBAC 单独配置并写审计日志。

### 3.2 游客对话

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| EXISTING | GET | `/api/cases/{caseId}/messages?channel=CUSTOMER` | 游客公开对话 |
| EXISTING | POST | `/api/cases/{caseId}/messages` | 向游客发送消息 |

发送游客消息：

```json
{
  "tab": "CUSTOMER_CHAT",
  "kind": "CHAT",
  "text": "Which dates would you prefer?"
}
```

### 3.3 AI Summary

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| EXISTING | GET | `/api/cases/{caseId}/summary` | 获取当前 Summary |
| EXISTING | POST | `/api/cases/{caseId}/summary/generate` | 生成或刷新 Summary |
| EXISTING | PUT | `/api/cases/{caseId}/summary` | 保存人工编辑 |
| EXISTING | POST | `/api/cases/{caseId}/messages` | 使用 `SUMMARY_TO_CUSTOMER` 发游客确认 |

强制隐私要求：

- Summary 输入只能来自 `CUSTOMER_CHAT` 且游客可见的消息。
- Supplier Conversation、内部备注、报价、支付和折扣内容不得进入模型上下文。
- 每次生成记录 `sourceMessageIds`、模型版本、生成时间和操作人。

### 3.4 AI 供应商推荐

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| REQUIRED | POST | `/api/cases/{caseId}/supplier-matches` | 根据已确认 Summary 推荐并排序供应商 |

请求：

```json
{
  "summaryVersion": "summary-version-id"
}
```

响应：

```json
{
  "matches": [
    {
      "supplierId": "s1",
      "score": 97,
      "reasons": ["Covers Tokyo", "繁體中文 support", "Available now"],
      "responseTimeMinutes": 3,
      "completedTours": 128,
      "rating": 4.9,
      "available": true
    }
  ]
}
```

AI 只推荐排序，不能自动发送询价或自动 Assign。无语言数据时不得计算语言加分。

### 3.5 供应商询价

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| REQUIRED | POST | `/api/cases/{caseId}/supplier-inquiries` | 人工向一个供应商发送询价 |
| REQUIRED | GET | `/api/cases/{caseId}/supplier-inquiries` | 获取该游客全部询价 |
| REQUIRED | GET | `/api/suppliers/{supplierId}/inquiries` | Supplier Inbox |

请求：

```json
{
  "supplierId": "s1",
  "summaryVersion": "summary-version-id",
  "customerName": "Emma Chen",
  "content": "Destination: Tokyo\nInterests: Family-friendly"
}
```

响应必须包含稳定编号：

```json
{
  "id": "inquiry-id",
  "inquiryNumber": "INQ-20260808-091",
  "caseId": "case-id",
  "supplierId": "s1",
  "customerName": "Emma Chen",
  "content": "...",
  "sentByUserId": "u-klook-1",
  "sentAt": "2026-08-08T08:35:00.000Z"
}
```

同一游客允许向多个供应商发送；Assign 后接口返回 `409 CASE_ALREADY_ASSIGNED`。

### 3.6 Klook 与供应商独立私聊

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| REQUIRED | GET | `/api/cases/{caseId}/supplier-conversations` | 该游客的供应商会话列表 |
| REQUIRED | GET | `/api/supplier-conversations/{conversationId}/messages` | 单一供应商独立消息 |
| REQUIRED | POST | `/api/supplier-conversations/{conversationId}/messages` | 发送供应商私聊消息 |
| REQUIRED | POST | `/api/supplier-conversations/{conversationId}/read` | 清除该供应商未读数 |

发送消息：

```json
{
  "text": "Can you confirm availability today?",
  "inquiryId": "inquiry-id-or-null"
}
```

要求：

- `conversationId` 必须绑定 `caseId + supplierId`，供应商之间完全隔离。
- `inquiryId` 存在时，消息显示为 `@INQ-...` 绑定回复。
- 游客永远不能读取供应商私聊。
- 未 Claim 员工只能读取，不可发送。

### 3.7 Assign、取消与历史统计

| 状态 | 方法 | 地址 | 用途 |
|---|---|---|---|
| EXISTING | POST | `/api/cases/{caseId}/assign` | Assign 唯一供应商 |
| EXISTING | POST | `/api/cases/{caseId}/unassign` | Cancel Assign |
| REQUIRED | GET | `/api/cases/{caseId}/assignments` | 单个游客分配历史 |
| REQUIRED | GET | `/api/suppliers/{supplierId}/assignments` | Supplier Details 每日分配记录 |
| REQUIRED | GET | `/api/suppliers/{supplierId}/stats?window=24h` | 24 小时分配数量 |

Assign 请求：

```json
{
  "supplierId": "s1",
  "sourceInquiryId": "inquiry-id-or-null"
}
```

分配历史记录：

```json
{
  "id": "assignment-id",
  "caseId": "case-id",
  "customerName": "Emma Chen",
  "supplierId": "s1",
  "assignedByUserId": "u-klook-1",
  "assignedAt": "2026-08-08T08:35:00.000Z",
  "cancelledAt": null,
  "sourceInquiry": {
    "id": "inquiry-id",
    "inquiryNumber": "INQ-20260808-091",
    "content": "..."
  }
}
```

数据库要求：

- 使用事务和唯一约束保证每个 active case 只有一个 active assignment。
- Cancel Assign 保留历史记录，不得物理删除。
- Assign/Cancel 只能由当前 Claim 人执行。
- Assign 后关闭新询价；Cancel 后恢复 WTG，建议记录 `waitingSince`。

### 3.8 供应商卡片统计与未读

`GET /api/suppliers` 或 bootstrap 的供应商视图建议返回：

```json
{
  "id": "s1",
  "unreadMessageCount": 3,
  "assignedLast24h": 4,
  "activeCases": 7
}
```

未读数必须由服务端按 Klook 员工或团队维度计算；打开供应商会话后调用 read 接口清零。

## 4. 实时事件

| 事件 | 必要字段 | 前端动作 |
|---|---|---|
| `case.created` | `case` | 新游客平滑插入并重排 |
| `case.updated` | `case` | 更新 Claim、WTG、状态 |
| `case.assigned` | `caseId`, `supplierId`, `assignment` | 退出询价、进入监管、供应商置顶 |
| `case.unassigned` | `caseId`, `supplierId`, `waitingSince` | 恢复 WTG 和未分配排序 |
| `message.created` | `message`, `visibility` | 更新游客对话或独立供应商对话 |
| `supplier.message.created` | `conversationId`, `supplierId`, `message` | 增加供应商卡片未读数字 |
| `supplier.message.read` | `supplierId`, `readerUserId` | 清除对应未读数字 |
| `summary.updated` | `summary`, `sourceMessageIds` | 仅游客对话界面更新 Summary |

服务端必须按可见性加入不同 WebSocket room，不能依赖前端过滤私密消息。

## 5. 前端 Mock 替换位置

| 当前文件 | Mock 内容 | 替换接口 |
|---|---|---|
| `apps/web/src/features/rfq/mockApi.ts` | AI 客户优先级 | `GET /api/cases?sort=priority` 或独立 priority 接口 |
| `apps/web/src/features/rfq/mockApi.ts` | AI 供应商匹配 | `POST /api/cases/{caseId}/supplier-matches` |
| `apps/web/src/App.tsx` `supplierInquiries` | 询价记录 | supplier-inquiries 接口 |
| `apps/web/src/App.tsx` `assignmentRecords` | 每日分配历史 | supplier assignments 接口 |
| `apps/web/src/App.tsx` `readSupplierIds` | 供应商未读清除 | supplier conversation read 接口 |
| `SupplierDirectConversation.tsx` | 独立供应商消息 | supplier-conversations messages 接口与事件 |

## 6. 推荐实施顺序

1. 数据库表：cases、claims、supplier_inquiries、supplier_conversations、messages、assignments、message_reads、audit_logs。
2. Claim 权限中间件和 Assign 事务。
3. 供应商询价及独立会话接口。
4. 未读、24 小时统计和每日历史。
5. WebSocket 可见性隔离与实时事件。
6. AI 推荐与仅游客公开消息 Summary。
7. 集成测试、越权测试和并发 Assign 测试。

## 7. 最低验收用例

- 未 Claim 员工发送游客或供应商消息返回 409。
- 两个员工不能同时 Claim 同一游客。
- 同一游客可向多个供应商询价，但只能 Assign 一个。
- 并发 Assign 不产生两个 active assignment。
- Cancel Assign 后历史仍存在，游客重新显示 WTG。
- 供应商 A 不能读取供应商 B 的会话、询价或附件。
- Supplier 私聊内容永远不进入 AI Summary。
- 新供应商消息实时增加未读数，read 后准确清零。
- Supplier Details 的今日数量、24 小时数量和逐条历史一致。

