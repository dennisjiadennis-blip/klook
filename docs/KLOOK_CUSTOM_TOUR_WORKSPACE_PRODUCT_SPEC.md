# Klook Custom Tour Collaboration Workspace

## 产品与工程交付规格（2026-08-16）

> 本文档记录当前可运行前端原型的产品规则、交互状态、数据隔离要求，以及后端接入时必须实现的约束。
>
> 这是现有 Klook Custom Tour Workspace 的增量升级，不是新应用，也不应重写现有认证、客户会话或供应商数据模块。

## 1. 产品目标

Workspace 用一份持续更新的结构化工作文档连接游客需求、供应商询价、Klook 定价和最终行程交付。聊天不是独立业务主体，而是围绕工作文档补齐、确认和修改信息的沟通渠道。

系统需要同时解决四件事：

1. 游客只在 WhatsApp 或其他 IM 中用自然语言沟通，不要求游客填写表格。
2. Klook 在一个页面内完成需求整理、供应商询价、比价、定价和 PDF 交付。
3. 游客、不同供应商以及 Klook 内部信息必须严格隔离，避免价格或内部文件误发。
4. 最终分配供应商后，供应商负责服务细节，Klook 保持全程监控能力。

## 2. 不可违反的业务原则

### 2.1 一份工作文档，三个阶段

中央工作区始终存在，不折叠，不因为进入聊天或分配供应商而消失：

1. **Edit Travel Plan**：Klook 与游客完善旅行需求。
2. **Edit Supplier RFQ**：Klook 与一个或多个供应商分别询价、比价。
3. **Edit Itinerary Webpage**：价格和服务确认后发布面向游客的正式行程网页。

中央区域上部约 60% 为工作文档，下部为聊天；二者之间有可上下拖动的水平分隔线。

### 2.2 对话对象必须唯一明确

在分配前，一个聊天窗口只能是以下二者之一：

- Klook ↔ 游客；
- Klook ↔ 某一个供应商。

不得把游客对话、供应商对话或 Klook 内部信息混在同一消息流中。切换供应商价格对比只改变价格栏，不得偷偷改变当前聊天对象。

### 2.3 供应商价格绝对隔离

- 同一个游客 RFQ 可以发送给多个供应商。
- 游客需求主体相同，但每个供应商拥有独立的报价上下文。
- A 供应商的底价不得在 B 供应商页面、消息、事件或接口返回中出现。
- 新供应商第一次打开 RFQ 时，供应商底价必须为空。
- 游客总预算默认仅 Klook 可见；Klook 可对当前询价选择 `Show to supplier` 或 `Hide from supplier`。
- 无论预算是否开放，其他供应商底价、Klook 佣金和内部比较数据都不得共享。

### 2.4 Claim 是修改权限的前置条件

客户卡片是 Claim 权限入口：

- 无人 Claim：显示 Waiting time 和 Claim 按钮。
- 当前员工已 Claim：显示负责人和 Release 按钮。
- 其他员工已 Claim：显示负责人和 `Monitor only`。
- 未 Claim 的员工可以查看，但不能修改表格、发送消息、询价、确认价格或分配供应商。
- 后端必须执行同样的权限校验，不能只依赖前端按钮禁用。

### 2.5 分配供应商的硬门槛

只有满足以下全部条件，才能把游客 Assign 给目标供应商：

1. 目标供应商已确认自己的底价；
2. Klook 已确认包含佣金的游客最终价；
3. 两次确认针对同一个 `caseId + supplierId + quoteVersion`；
4. 最终 Itinerary Webpage 已发布，带版本的安全 URL 已发送给游客；
5. 当前员工持有该客户 Claim；
6. 游客尚未分配给其他供应商。

任何一个条件不满足，前端按钮必须禁用，后端 Assign API 必须返回业务错误。

## 3. 页面结构

### 3.1 顶部栏

- 白底。
- 主标题使用 Klook 桔红色大字。
- 显示当前员工姓名、角色和全局语言选择。
- 全局语言切换必须同步工作表标题和操作文字。

### 3.2 左侧：Customer List

客户卡片保持窄而纵向，给中央工作区留出最大宽度。卡片显示：

- 游客姓名；
- AI Priority 与分数；
- 目的地、语言、IM 渠道；
- 优先级原因；
- Claim 状态、负责人或 Waiting time；
- Claim / Release / Monitor only；
- 已分配供应商（如有）。

卡片不显示最后一句聊天，避免长消息和 PDF 元数据占据列表空间。

### 3.3 中央：永久 Worksheet + Conversation

上部工作表和下部聊天始终存在：

- 旅行计划阶段：表格与游客聊天联动。
- 询价阶段：表格与当前供应商私聊联动。
- 最终行程阶段：最终文档与游客对话联动。
- 已分配阶段：最终 Itinerary 仍保留，服务对话在其下方接受 Klook 监控。

聊天区域使用明显更深的太平洋灰，与白色工作表严格区分。新消息到达、发送消息或切换聊天对象时，消息区自动滚动到底部，最新消息始终位于输入框上方。

### 3.4 右侧：Supplier Hub

供应商卡片同样保持窄而纵向，显示：

- 名称、ID、地区、语言；
- 匹配分数或已分配状态；
- Details；
- Chat；
- Send inquiry；
- Assign / Cancel assign；
- 监控入口。

Assign 按钮必须根据当前供应商的双向价格确认和 PDF 阶段单独计算，不能使用全局布尔值解锁所有供应商。

## 4. 游客需求收集与 AI Intake

### 4.1 渠道

游客在 WhatsApp / IM 中自然语言输入。语音仅作为输入法转写来源，系统存储和处理经过确认的文本，不直接把原始语音当结构化事实。

### 4.2 AI Intake Agent

AI Intake 按顺序一次问一个问题，并把答案写入上方 Travel Plan：

1. 目的地；
2. 日期和天数；
3. 出发地与接送点；
4. 成人、儿童人数和儿童年龄；
5. 整团总预算、币种和包含范围；
6. 旅行风格与节奏；
7. 酒店；
8. 交通；
9. 导游与活动；
10. 特殊需求。

AI 只能使用游客可见会话提取需求，不得读取供应商私聊、供应商底价或内部消息。员工可暂停、恢复和人工接管。

### 4.3 Ask customer

点击表格某一行的 `Ask customer`，系统在下方游客输入框准备对应问题，不直接自动发送；员工仍可编辑后发送。

## 5. Travel Plan

Travel Plan 是固定结构，未知内容保持为空并通过颜色表达状态，而不是隐藏字段。主要字段包括：

- Destination & dates；
- Travelers & pace；
- Total trip budget；
- Hotel；
- Daily itinerary；
- Special requirements；
- Language & communication。

总预算为醒目的单行结构。其可见性有两种状态：

- `Klook only`；
- `Shown to supplier`。

Klook 可以预览移动端友好的 Travel Plan Webpage，并通过游客原有 WhatsApp / IM 会话发送安全 URL。游客在网页上确认当前版本后，仍可在 IM 中继续自然语言回复或提出修改，不应要求游客按员工式流程填写正式确认表。

## 6. Supplier RFQ 与比价

### 6.1 创建询价

Klook 判断需求已足够清晰后，可以生成 Supplier RFQ，不需要设置僵硬的游客正式确认门槛。RFQ 必须经过 customer-safe / supplier-safe 数据投影，自动移除：

- 其他供应商身份与底价；
- Klook 内部备注；
- Klook 佣金；
- 游客预算（除非本次询价明确选择开放）；
- 内部附件和历史失效文档。

### 6.2 锚定客户 RFQ

如果员工先点击供应商，系统在中央提示选择要讨论的游客 RFQ。员工点击客户卡片后：

- 上方打开该游客 RFQ；
- 下方进入该供应商私聊；
- 游客卡片仅表示“当前话题目标”，不能与供应商卡片使用同样的强选中颜色。

### 6.3 多供应商比较

发过询价的供应商在 `Compare supplier prices` 中列出。点击供应商名称：

- 只切换该供应商对应的价格栏；
- 当前聊天对象不改变；
- 价格栏执行机场翻牌式整栏动画：旧栏向上退出，新栏从下方顶入；
- 每个供应商读取独立底价、佣金率和确认状态。

### 6.4 返回游客与返回供应商

`Back to customer` 与三步流程不是同一类控件，必须在视觉上独立。返回游客后：

- 页面恢复 Travel Plan 和游客聊天；
- 供应商私聊内容彻底从游客视图移除；
- 原位置出现 `Back to [supplier]`，可回到刚才的供应商对话原地。

## 7. 定价与双向确认

### 7.1 价格计算

供应商填写底价后，Klook 游客价默认自动计算：

```text
customer_price = supplier_base_price × (1 + commission_rate)
```

- 默认佣金率为 20%；
- 佣金率允许按 `supplierId + caseId` 设置；
- 普通 Klook 员工可在供应商 Details 中调整；
- 改变底价或佣金率必须使旧的 Klook 确认失效。

### 7.2 两个确认始终可见

定价栏始终显示：

- Supplier confirm；
- Klook confirm。

未确认时也不能隐藏按钮。供应商确认后，Klook 侧显示绿色勾；Klook 确认同理。只有两者都确认，才能发布 Final Itinerary Webpage。

### 7.3 确认后的数据展示

双方确认后，工作页面只保留一个游客最终价。供应商底价、佣金和确认历史进入后台审计记录，从 Klook 与供应商日常工作页面中移除。

推荐后端将确认记录建模为不可变版本：

```json
{
  "caseId": "case_123",
  "supplierId": "supplier_456",
  "quoteVersion": 3,
  "currency": "JPY",
  "supplierBasePrice": 120000,
  "commissionRate": 20,
  "customerPrice": 144000,
  "supplierConfirmedAt": "2026-08-16T08:00:00Z",
  "klookConfirmedAt": "2026-08-16T08:02:00Z",
  "status": "BOTH_CONFIRMED"
}
```

任何影响价格的修改都必须创建新版本或撤销确认，禁止在已确认版本上静默覆盖。

## 8. 行程网页与游客交付

游客在 WhatsApp 或其他 IM 中收到的是一个带版本的安全 URL，不是 PDF，也不是把完整方案拆成多条聊天消息。网页必须适配手机，并至少支持两个客户安全版本：

1. Travel Plan Webpage：需求与方案确认；
2. Final Itinerary Webpage：双方价格确认后的唯一正式报价与行程。

网页中永远不得包含：

- 供应商底价；
- Klook 佣金率；
- 供应商比较结果；
- 内部消息和内部附件；
- 其他供应商信息。

所有可进入 PDF 的附件必须先进入 Customer-safe attachments 区域并经过 Klook 批准。

## 9. Assign 与三方监控

Final Itinerary 发给游客且满足双向价格确认后，才允许 Assign 目标供应商。Assign 后：

- 唯一的正式 Itinerary 继续显示在页面上；
- 游客与供应商讨论服务细节；
- Klook 默认只监控；
- Klook 可选择 Back to customer、Back to supplier 或 Join talk；
- Join talk 必须在消息中明确标记 Klook 已加入；
- 历史内部 RFQ 文档不得成为可发送给游客的附件。

## 10. 权限与数据投影

建议后端不要向前端返回“全量对象后靠前端隐藏”，而应按受众生成数据投影：

### Customer projection

可见：最终 Travel Plan / Itinerary、Klook 游客价、客户安全附件、游客会话。

不可见：供应商底价、佣金、供应商私聊、内部记录、其他供应商。

### Supplier projection

可见：当前供应商自己的 RFQ、自己的底价、自己的确认、被批准开放的游客预算、分配后的最终 Itinerary。

不可见：其他供应商身份和底价、Klook 内部比较、Klook 内部消息。

### Klook projection

可见：完整业务视图，但不同对话频道必须明确分离，且危险数据不能被附加到游客消息。

## 11. 推荐后端实体

- `TourCase`
- `CaseClaim`
- `CustomerConversation`
- `SupplierConversation`
- `TravelPlanVersion`
- `SupplierRfq`
- `SupplierQuoteVersion`
- `CommercialConfirmation`
- `ItineraryVersion`
- `CustomerSafeAttachment`
- `Assignment`
- `MonitoringSession`
- `AuditEvent`

供应商报价的最小隔离键应为：

```text
tenantId + caseId + supplierId + rfqId + quoteVersion
```

所有查询必须包含当前授权主体，不得只用 `caseId` 查询供应商报价。

## 12. API 必须实现的服务端校验

### Claim

- `POST /cases/:caseId/claim`
- `POST /cases/:caseId/release`
- 已被他人 Claim 时返回 `409 CASE_LOCKED`。
- 所有写接口验证当前用户是否持有 Claim 或具有明确的 supervisor override。

### Supplier RFQ

- 创建 RFQ 时生成供应商专属记录。
- 查询 RFQ 时按当前 supplier identity 过滤。
- 开放预算需要显式字段和审计事件。

### Price confirmation

- Supplier 只能确认自己的底价版本。
- Klook 只能确认由该底价和佣金规则计算出的游客价版本。
- 任一价格字段变动时撤销双方确认或创建新版本。

### Assignment

服务端事务内验证：

- Claim owner；
- 目标供应商双方确认；
- Final Itinerary 已发送；
- 没有其他 active assignment；
- 确认版本与最终行程网页的价格版本一致。

## 13. 供应商 WeChat 对接改造规范

### 13.1 对接目标

供应商不应被要求进入 Klook 员工后台。供应商可以从 WeChat 收到询价提醒，进入自己的 Supplier Workspace，查看并共同编辑与自己有关的 RFQ、填写底价、确认价格并与 Klook 私聊。

WeChat 是供应商消息入口和身份唤醒渠道；结构化 RFQ、报价和确认必须保存在 Klook 后端，不应只存在 WeChat 消息历史中。

### 13.2 接入前必须确认的渠道类型

工程实施前必须由业务与中国区技术负责人确认使用哪一种渠道：

- **WeChat Official Account（微信公众号）**：适合供应商关注账号后接收服务通知、菜单入口和 H5 Workspace 链接。
- **WeCom（企业微信）**：适合供应商联系人管理、企业身份、客户联系和更强的组织协作。
- **普通个人微信号**：不得作为正式自动化集成方案，禁止通过非官方机器人、模拟登录或个人号抓取消息。

两种官方渠道的凭证、回调签名和消息能力不同。后端应实现统一 `SupplierChannelAdapter`，业务层不得直接依赖某一个微信 SDK：

```ts
interface SupplierChannelAdapter {
  verifyWebhook(request: RawWebhookRequest): Promise<VerifiedWebhook>;
  parseInboundMessage(payload: VerifiedWebhook): Promise<InboundSupplierMessage[]>;
  sendText(target: SupplierChannelTarget, text: string): Promise<DeliveryReceipt>;
  sendWorkspaceLink(target: SupplierChannelTarget, link: SignedWorkspaceLink): Promise<DeliveryReceipt>;
  sendDocumentNotice(target: SupplierChannelTarget, document: SafeDocumentNotice): Promise<DeliveryReceipt>;
}
```

具体接口路径、token 获取方式和消息窗口限制必须以接入时微信官方文档及已获批账号能力为准，不能把原型假设写死在业务代码中。

### 13.3 供应商身份绑定

每个 WeChat / WeCom 外部身份只能绑定到明确的供应商和联系人：

```text
tenantId
  + supplierId
  + supplierContactId
  + channelType
  + channelExternalUserId/openId
```

推荐实体：

```json
{
  "id": "sch_123",
  "tenantId": "klook",
  "supplierId": "supplier_s2",
  "supplierContactId": "contact_88",
  "channel": "WECHAT_OA",
  "externalUserId": "openid_or_external_userid",
  "status": "VERIFIED",
  "verifiedAt": "2026-08-16T08:00:00Z",
  "lastInboundAt": null,
  "createdAt": "2026-08-16T08:00:00Z"
}
```

绑定流程：

1. Klook 员工在 Supplier Details 创建联系人并选择 WeChat / WeCom。
2. 系统生成一次性绑定二维码或链接，包含短期有效、一次性使用的 signed token。
3. 供应商联系人通过微信完成授权或关注后，回调到 Klook Channel Gateway。
4. 后端校验签名、token、tenant 和 supplier，再写入绑定关系。
5. Klook Supplier Details 显示 `Verified`、联系人姓名、渠道和最后活跃时间。
6. 解绑、换人或供应商停用后，旧身份立即失去 Workspace 访问权限。

禁止仅凭手机号、昵称或微信展示名自动绑定供应商。

### 13.4 供应商 Workspace 登录链接

WeChat 消息中的按钮或 H5 链接不得直接携带永久登录凭证。推荐流程：

1. 通知消息只携带 `workspaceLaunchId` 或短期 signed token；
2. 打开链接后，后端根据微信 OAuth / WeCom 身份确认当前外部用户；
3. 交换为短时 Supplier Workspace session；
4. session 的授权范围必须限制为 `supplierId + rfqId + caseId`；
5. URL 中不得包含游客预算、底价或其他敏感业务字段；
6. 链接过期、撤销、转发给其他微信用户时必须拒绝访问；
7. 高风险操作（提交底价、价格确认）应要求重新验证当前 supplier contact identity。

建议 token claims：

```json
{
  "aud": "supplier-workspace",
  "tenantId": "klook",
  "supplierId": "supplier_s2",
  "supplierContactId": "contact_88",
  "rfqId": "rfq_168",
  "scope": ["rfq:read", "rfq:edit", "quote:submit", "chat:send"],
  "jti": "one_time_nonce",
  "exp": 1786869000
}
```

### 13.5 发出询价的完整链路

Klook 点击 `Request quote` 后，后端应在同一个事务或可靠 Outbox 流程中：

1. 创建供应商专属 `SupplierRfq`；
2. 生成 supplier-safe RFQ snapshot；
3. 写入 Klook ↔ 该供应商的独立会话；
4. 创建 `supplier.rfq.requested` Outbox event；
5. Channel Worker 发送 WeChat / WeCom 通知；
6. 保存微信平台返回的 message id、发送时间和状态；
7. 前端 Supplier Hub 显示 `Inquiry sent`；
8. 供应商打开链接后，该 RFQ 出现在自己的客户/询价列表中。

推荐通知内容：

```text
Klook 新询价
目的地：Tokyo
出行日期：2026-08-18
人数：4
服务：Private vehicle + guide

请打开 Supplier Workspace 查看完整需求并报价。
```

通知中默认不得包含游客姓名、电话、WhatsApp、总预算、Klook 佣金或任何其他供应商信息。预算只有在该 RFQ 的 `budgetVisibility = SHOWN_TO_SUPPLIER` 时才能进入 supplier-safe snapshot。

### 13.6 WeChat 入站消息

推荐网关：

```text
WeChat / WeCom
  → POST /webhooks/supplier-channel/:channel
  → signature verification
  → decrypt if required
  → normalize
  → deduplicate
  → authorize supplier identity
  → write SupplierConversationMessage
  → emit supplier.message.created
  → return platform acknowledgement
```

入站规范：

- 必须使用原始 request body 完成平台签名校验；
- 必须按官方要求解密加密消息；
- 外部 message id 建唯一索引，防止回调重试生成重复消息；
- 没有关联 `rfqId` 时，不得猜测当前游客；应回复选择询价或提供安全入口；
- 文本消息进入对应供应商的私有 conversation；
- 图片和文件先进入隔离存储，完成病毒扫描和类型校验后才能展示；
- 语音先转文字并标记 `transcriptionStatus`，不能直接写入 RFQ 结构化字段；
- 未知或已解绑用户只能收到通用错误，不得返回任何游客或询价信息；
- Webhook 必须快速返回，AI 提取、文件处理和通知通过异步队列完成。

标准化消息示例：

```json
{
  "id": "scm_901",
  "tenantId": "klook",
  "caseId": "case_123",
  "rfqId": "rfq_168",
  "supplierId": "supplier_s2",
  "supplierContactId": "contact_88",
  "direction": "SUPPLIER_TO_KLOOK",
  "channel": "WECHAT_OA",
  "channelMessageId": "external_message_id",
  "type": "TEXT",
  "text": "Alphard available, base price JPY 120,000.",
  "visibility": "KLOOK_AND_CURRENT_SUPPLIER",
  "createdAt": "2026-08-16T08:10:00Z"
}
```

### 13.7 Workspace 表格更新与聊天的关系

WeChat 文本可以作为候选信息，但不得未经确认直接成为最终底价：

1. 消息进入供应商私聊；
2. AI 可提取候选车型、可用性、底价和条款；
3. Supplier Workspace 在对应字段显示 `Suggested from WeChat`；
4. 供应商联系人或授权 Klook 员工确认后才写入结构化报价；
5. 每次写入记录 actor、来源消息 id、旧值、新值和版本；
6. 修改底价后，Supplier confirm 与 Klook confirm 均按版本规则失效。

前端不能把聊天字符串本身当作可信的报价数据库。

### 13.8 供应商底价和确认

- 供应商可在自己的 Workspace 填写底价并点击 `Supplier confirm`。
- WeChat 中可以发送“请打开工作台确认”的提醒，但不建议仅用自由文本“确认”完成高风险确认。
- 如果业务必须支持微信内确认，必须使用带 `quoteVersion` 的交互式按钮/页面，并再次验证身份。
- 后端确认接口必须验证当前 channel identity 属于该 `supplierId`。
- 返回给供应商的数据只包含自己的底价、自己的确认和 Klook 最终游客价；不得返回佣金计算细节或其他供应商价格。

### 13.9 出站消息、消息窗口和失败处理

Channel Worker 必须支持：

- Access token 缓存与安全刷新；
- 平台限流；
- 指数退避重试；
- 不可重试错误进入 dead-letter queue；
- delivery status：`QUEUED / SENT / DELIVERED / FAILED / EXPIRED`；
- 相同业务 event id 的幂等发送；
- 超出平台主动消息窗口时，改用已获批的模板/服务通知能力，或在 Klook Workspace 标记需要人工联系；
- 发送失败不得回滚已经创建的 RFQ，但必须在 Supplier Hub 明确显示 `Delivery failed` 并允许重试。

禁止在日志中打印 access token、解密密钥、完整 webhook payload、游客联系方式或底价。

### 13.10 文件与行程网页

- Supplier RFQ 文件属于 `KLOOK_AND_CURRENT_SUPPLIER`，不能进入游客会话附件列表。
- 供应商通过微信上传的文件默认是内部供应商附件。
- 文件需要独立 object key，不能使用可猜测的公开 URL。
- 下载使用短期 signed URL，并校验当前 user、supplierId、rfqId 和 document audience。
- Final Itinerary Webpage 发布后，供应商只能看到与游客相同的最终客户安全版本。
- 内部 RFQ、供应商报价 PDF 和旧版本不得被转发到游客聊天。

### 13.11 会话路由与隔离

每条供应商消息必须具备完整路由键：

```text
tenantId + caseId + rfqId + supplierId + conversationId
```

服务端发布实时事件时，使用供应商专属 room，例如：

```text
supplier:{tenantId}:{supplierId}:rfq:{rfqId}
```

绝不能使用只有 `caseId` 的公共 room 广播多个供应商报价。Klook 员工可以订阅多个专属 room 做比价，但供应商 token 只能加入自己的 room。

### 13.12 推荐接口

```text
POST   /api/supplier-channel/bindings
DELETE /api/supplier-channel/bindings/:bindingId
POST   /webhooks/supplier-channel/wechat
POST   /webhooks/supplier-channel/wecom
POST   /api/cases/:caseId/rfqs/:rfqId/suppliers/:supplierId/notify
POST   /api/supplier-workspace/session/exchange
GET    /api/supplier-workspace/rfqs
GET    /api/supplier-workspace/rfqs/:rfqId
POST   /api/supplier-workspace/rfqs/:rfqId/messages
PATCH  /api/supplier-workspace/rfqs/:rfqId/quote
POST   /api/supplier-workspace/rfqs/:rfqId/quote/confirm
GET    /api/supplier-channel/deliveries/:deliveryId
POST   /api/supplier-channel/deliveries/:deliveryId/retry
```

所有 `supplier-workspace` 接口从 session 解析 supplier identity，禁止信任客户端提交的 `supplierId` 来决定授权范围。

### 13.13 WeChat 对接验收

- [ ] 未绑定或已解绑微信用户无法打开任何 RFQ。
- [ ] 转发 Workspace 链接给另一个微信用户后无法访问。
- [ ] 同一 webhook 重试不会生成重复消息。
- [ ] 同一游客发送给两个供应商后，两边底价完全隔离。
- [ ] 未开放预算时，通知、Workspace API 和文件中都没有预算。
- [ ] 微信消息没有 RFQ 上下文时不会错误写入当前打开的游客。
- [ ] 修改报价后旧双向确认立即失效。
- [ ] 文件未扫描完成前不可下载。
- [ ] 发送失败可见、可重试、有审计记录。
- [ ] 所有供应商操作可追溯到 supplier contact 和 channel identity。
- [ ] Assign API 仍在服务端验证双向确认与最终行程网页已发布并发送，不因微信侧按钮而绕过。

## 14. 实时事件建议

- `case.claimed`
- `case.released`
- `travel_plan.updated`
- `rfq.sent`
- `supplier_quote.updated`
- `supplier_price.confirmed`
- `klook_price.confirmed`
- `commercial_price.settled`
- `itinerary.generated`
- `itinerary.sent`
- `case.assigned`
- `monitoring.joined`

每个事件都应包含 `tenantId`、`caseId`、`actorId`、`actorRole`、`version`、`createdAt`，并由服务端控制广播房间。

## 15. 当前原型实现范围

当前 React/TypeScript 原型已经实现：

- 三栏 Workspace 与窄侧卡片；
- 永久 Worksheet + 可拖动分隔线 + 深太平洋灰聊天区；
- 三步横向进度；
- AI Intake 十问与表格联动；
- 游客 PDF 预览和发送原型；
- 多供应商询价与供应商专属聊天；
- 供应商独立底价与价格翻牌比较；
- 默认 20% 佣金和游客价自动计算；
- 双向确认；
- 双向确认与 PDF 的 Assign 门槛；
- Claim / Release 卡片权限入口；
- 返回游客 / 返回供应商上下文；
- 自动滚动到最新聊天；
- Assign 后三方监控交互。

当前部分状态仍是前端内存原型，不能作为生产安全边界。后端工程师必须按照本文第 10–14 节实现数据隔离、权限、版本、渠道适配和审计。

## 16. 验收清单

### 信息隔离

- [ ] 游客永远看不到供应商底价和供应商聊天。
- [ ] A 供应商永远看不到 B 供应商底价。
- [ ] 未明确开放时，供应商看不到游客预算。
- [ ] 内部附件不能进入游客附件选择器。

### 权限

- [ ] 未 Claim 只能监控，所有写 API 均被拒绝。
- [ ] Claim 冲突返回明确错误。
- [ ] Release 后原员工立即失去写权限。

### 定价

- [ ] 每个供应商拥有独立底价和确认状态。
- [ ] 修改底价或佣金后旧确认失效。
- [ ] 双方确认前无法生成 Final Itinerary。
- [ ] 双方确认后工作面只显示游客最终价。

### 分配

- [ ] 非目标供应商无法因为另一供应商确认而解锁 Assign。
- [ ] Final Itinerary 未发送时无法 Assign。
- [ ] 后端绕过前端直接调用 Assign 仍会被拒绝。

### 交互

- [ ] 当前聊天对象始终明确。
- [ ] 切换比价供应商不改变聊天对象。
- [ ] Back to customer 不泄漏供应商消息。
- [ ] 新消息出现时自动贴底。
- [ ] 已分配后 Worksheet 仍然存在。

## 17. 本地运行与验证

```bash
npm install
npm run dev
```

默认地址：

- Web：`http://localhost:5173`（本地端口被占用时 Vite 会选择其他端口）
- API：`http://localhost:4000`

验证：

```bash
npm run typecheck -w @klook/web
npm run build -w @klook/web
```

相关工程文档：

- [`../BACKEND_HANDOFF.md`](../BACKEND_HANDOFF.md)
- [`API_CONTRACT.md`](API_CONTRACT.md)
- [`BACKEND_INTEGRATION_GUIDE.md`](BACKEND_INTEGRATION_GUIDE.md)
- [`NEXT_ENGINEERING_TASKS.md`](NEXT_ENGINEERING_TASKS.md)
- [`openapi.yaml`](openapi.yaml)
