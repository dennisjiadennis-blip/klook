# Klook 定制游 Workspace 接口交接

更新日期：2026-08-01

## 1. 状态说明

- `PROTOTYPE`：当前仓库已有，可用于本地演示，不代表生产安全。
- `BACKEND_REQUIRED`：工程师需要实现的正式接口或能力。
- 当前原型使用 `x-user-id` 模拟身份；生产环境必须替换为 Session/JWT。
- 当前原型使用本地 JSON；生产环境必须替换为数据库、事务和审计日志。

机器可读接口契约见 [`openapi.yaml`](./openapi.yaml)。

## 2. 当前已有接口（PROTOTYPE）

| 方法 | 地址 | 用途 | 主要权限 |
|---|---|---|---|
| GET | `/api/health` | 健康检查 | 公开 |
| GET | `/api/bootstrap` | 当前用户、供应商、案件初始数据 | 已登录用户；供应商必须过滤数据 |
| GET | `/api/cases/{caseId}/messages` | 获取统一消息时间线 | 有案件访问权 |
| POST | `/api/cases/{caseId}/messages` | 发送 Public、Private 或 Summary 消息 | 有案件访问权；案件锁检查 |
| GET | `/api/cases/{caseId}/summary` | 获取 AI Summary | 仅 Klook |
| POST | `/api/cases/{caseId}/summary/generate` | 生成或刷新 Summary | 仅 Klook |
| PUT | `/api/cases/{caseId}/summary` | 保存人工修改 Summary | 仅 Klook |
| POST | `/api/cases/{caseId}/claim` | 认领案件 | 仅 Klook |
| POST | `/api/cases/{caseId}/release` | 释放案件 | 认领人或主管 |
| PATCH | `/api/cases/{caseId}/details` | Order Number、标签、专属客服 | 仅 Klook |
| POST | `/api/cases/{caseId}/notes` | 添加内部备注 | 仅 Klook |
| POST | `/api/cases/{caseId}/assign` | 分配给供应商 | 仅 Klook；禁止重复分配 |
| POST | `/api/cases/{caseId}/unassign` | 取消供应商分配 | 仅 Klook |
| POST | `/api/cases/{caseId}/control` | Supervise、Take Control、Return | 仅 Klook |
| POST | `/api/suppliers` | 创建供应商原型记录 | 仅 Klook |
| POST | `/api/suppliers/{supplierId}/invite` | 生成邀请原型 | 仅 Klook |
| GET | `/api/supplier-invitations/{token}` | 查看邀请信息 | 邀请持有人 |
| POST | `/api/supplier-invitations/{token}/accept` | 接受邀请原型 | 邀请持有人；生产禁止绕过 OTP |

## 3. 正式消息规则

发送消息请求：

```json
{
  "tab": "CUSTOMER_CHAT",
  "text": "Message text",
  "kind": "CHAT"
}
```

- `CUSTOMER_CHAT`：Public，游客可见。
- `INTERNAL_CHAT`：Private，仅 Klook 与当前获授权供应商可见。
- `SUMMARY_TO_CUSTOMER`：发给游客的 Summary。
- `SUMMARY_TO_INTERNAL`：发到内部时间线的 Summary。
- 游客接口和游客 WebSocket 房间绝不能返回 Private 消息。
- 供应商消息出现价格、报价、支付链接、付款或折扣时，后端应生成 `commercial.alert.created`，并增加 Klook 的 `commercialUnread`。

## 4. 正式分配规则

1. 同一个案件同时只能有一个 `assignedSupplierId`。
2. Assign 必须使用数据库事务和唯一约束防止并发重复分配。
3. 分配成功后推送 `case.assigned` 给目标供应商。
4. 取消或改派后，旧供应商必须立即失去 HTTP、搜索、附件和 WebSocket 权限。
5. 每次操作记录操作人、时间、旧供应商、新供应商和原因。
6. Supervise 只改变 Klook 的监控视图，不改变案件归属。

## 5. 工程师待实现接口（BACKEND_REQUIRED）

### 身份认证

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `POST /api/auth/refresh`

### 供应商邀请与 OTP

- `POST /api/suppliers/{supplierId}/invitations`
- `POST /api/supplier-invitations/{token}/otp/send`
- `POST /api/supplier-invitations/{token}/otp/verify`
- `GET /api/suppliers/{supplierId}/members`
- `PATCH /api/supplier-members/{memberId}`

### 案件和分配

- `GET /api/cases`：分页、筛选、排序。
- `GET /api/cases/{caseId}`：案件详情。
- `POST /api/cases/{caseId}/reassign`：原子改派。
- `GET /api/cases/{caseId}/assignments`：分配历史。
- `POST /api/cases/{caseId}/read`：分别更新 Public、Internal、Commercial 已读。

### 附件、行程与报价

- `POST /api/cases/{caseId}/attachments`
- `POST /api/cases/{caseId}/itineraries/generate`
- `GET /api/cases/{caseId}/itineraries`
- `PUT /api/itineraries/{itineraryId}`
- `POST /api/itineraries/{itineraryId}/send`
- `POST /api/cases/{caseId}/quotations`

### 24小时转移

- 后端定时任务把超过24小时且符合规则的未分配案件转入 Localez Public Pool。
- 必须产生审计事件和 `case.public_pool.transferred` 实时事件。

## 6. 实时事件契约

| 事件 | 接收者 | 用途 |
|---|---|---|
| `case.assigned` | Klook、目标供应商 | 新分配 |
| `case.unassigned` | Klook、旧供应商 | 取消/撤销权限 |
| `case.updated` | 有案件权限的用户 | 案件更新 |
| `case.claimed` / `case.released` | Klook | 认领状态 |
| `case.control.changed` | Klook、相关供应商 | 接管/交还 |
| `message.created` | 按消息可见性授权 | 新消息 |
| `message.read` | 相关员工 | 已读状态 |
| `commercial.alert.created` | 仅 Klook | 价格/支付/折扣提醒 |
| `summary.updated` | 仅 Klook | Summary 更新 |
| `supplier.connected` | Klook | 供应商接入成功 |
| `supplier.support.requested` | Klook | 供应商请求官方支持 |

## 7. 通用错误码

| HTTP | code | 含义 |
|---:|---|---|
| 400 | `INVALID_INPUT` | 参数错误 |
| 401 | `AUTH_REQUIRED` | 未登录或登录失效 |
| 403 | `CASE_PERMISSION_DENIED` | 无案件权限 |
| 403 | `KLOOK_ONLY` | 仅 Klook 可操作 |
| 404 | `CASE_NOT_FOUND` | 案件不存在 |
| 404 | `RESOURCE_NOT_FOUND` | 资源不存在 |
| 409 | `CASE_LOCKED` | 其他客服正在处理 |
| 409 | `CASE_ALREADY_ASSIGNED` | 已分配给其他供应商 |
| 409 | `NO_ASSIGNED_SUPPLIER` | 没有可交还的供应商 |
| 410 | `INVITATION_EXPIRED` | 邀请已失效 |
| 429 | `OTP_RATE_LIMITED` | 验证码请求过于频繁 |

## 8. 生产验收重点

- 使用两个不同供应商账号尝试越权读取案件，必须返回403。
- Take Control 后，供应商的接口和 WebSocket 权限必须同时撤销。
- Private 消息不得出现在游客接口、日志响应或游客实时事件中。
- 并发 Assign 不得让一个案件同时属于两家供应商。
- AI Summary 只使用符合条件的 Public 客户消息，不能虚构事实。
- 商业关键词提醒必须由服务端生成，不能只靠前端颜色判断。
