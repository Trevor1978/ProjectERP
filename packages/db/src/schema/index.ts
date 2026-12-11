import { randomUUID } from "node:crypto";
import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  doublePrecision,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* --- Auth / org --- */

export const organization = pgTable("organization", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const organizationProfile = pgTable("organization_profile", {
  organizationId: text("organization_id")
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  displayName: text("display_name"),
  shippingAddress: text("shipping_address").notNull().default(""),
  billingAddress: text("billing_address").notNull().default(""),
  correspondenceAddress: text("correspondence_address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  email: text("email").notNull().default(""),
  website: text("website").notNull().default(""),
  taxId: text("tax_id").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const organizationReportImage = pgTable(
  "organization_report_image",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    storageName: text("storage_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    includeOnReports: boolean("include_on_reports").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("organization_report_image_org_idx").on(t.organizationId)],
);

export const user = pgTable(
  "user",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    name: text("name").notNull(),
    globalRole: text("global_role", {
      enum: ["member", "org_admin"],
    })
      .notNull()
      .default("member"),
    dailyDigestEmailEnabled: boolean("daily_digest_email_enabled")
      .notNull()
      .default(true),
    accountKind: text("account_kind", {
      enum: ["human", "service"],
    })
      .notNull()
      .default("human"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("user_org_email").on(t.organizationId, t.email),
  ],
);

export const session = pgTable("session", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/* --- CRM / work --- */

export const client = pgTable("client", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const supplier = pgTable("supplier", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code"),
  notes: text("notes"),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const project = pgTable("project", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  clientId: text("client_id")
    .notNull()
    .references(() => client.id, { onDelete: "restrict" }),
  name: text("name").notNull(),
  code: text("code"),
  status: text("status", {
    enum: ["draft", "active", "on_hold", "closed"],
  })
    .notNull()
    .default("active"),
  kind: text("kind", {
    enum: ["project", "proposal"],
  })
    .notNull()
    .default("project"),
  ownerBot: text("owner_bot"),
  supportBots: text("support_bots"),
  startAt: timestamp("start_at", { withTimezone: true }),
  endAt: timestamp("end_at", { withTimezone: true }),
  version: integer("version").notNull().default(0),
  createdById: text("created_by_id").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const projectMember = pgTable(
  "project_member",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", {
      enum: ["viewer", "member", "pm", "admin"],
    })
      .notNull()
      .default("member"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("pm_project_user").on(t.projectId, t.userId)],
);

export const milestone = pgTable("milestone", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  projectId: text("project_id")
    .notNull()
    .references(() => project.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  startAt: timestamp("start_at", { withTimezone: true }),
  endAt: timestamp("end_at", { withTimezone: true }),
  orderIndex: integer("order_index").notNull().default(0),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const task = pgTable(
  "task",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    milestoneId: text("milestone_id")
      .notNull()
      .references(() => milestone.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    estDays: doublePrecision("est_days"),
    actualHours: doublePrecision("actual_hours").default(0),
    percentComplete: doublePrecision("percent_complete")
      .notNull()
      .default(0),
    useDerivedPercent: boolean("use_derived_percent")
      .notNull()
      .default(true),
    status: text("status", {
      enum: ["backlog", "in_progress", "blocked", "testing", "done", "cancelled"],
    })
      .notNull()
      .default("backlog"),
    orderIndex: integer("order_index").notNull().default(0),
    assigneeId: text("assignee_id").references(() => user.id, {
      onDelete: "set null",
    }),
    assetId: text("asset_id").references(() => asset.id, {
      onDelete: "set null",
    }),
    version: integer("version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("task_project").on(t.projectId),
    index("task_asset").on(t.assetId),
  ],
);

export const taskDependency = pgTable(
  "task_dependency",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    taskId: text("task_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
    predecessorTaskId: text("predecessor_task_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: ["FS", "SS", "FF", "SF"],
    })
      .notNull()
      .default("FS"),
  },
  (t) => [
    uniqueIndex("dep_task_pred").on(t.taskId, t.predecessorTaskId),
  ],
);

export const todo = pgTable(
  "todo",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    taskId: text("task_id")
      .notNull()
      .references(() => task.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    status: text("status", {
      enum: ["backlog", "in_progress", "blocked", "testing", "done", "cancelled"],
    })
      .notNull()
      .default("backlog"),
    dueAt: timestamp("due_at", { withTimezone: true }),
    priority: text("priority", {
      enum: ["low", "normal", "high", "urgent"],
    })
      .notNull()
      .default("normal"),
    waitingOn: text("waiting_on"),
    orderIndex: integer("order_index").notNull().default(0),
    assigneeId: text("assignee_id").references(() => user.id, {
      onDelete: "set null",
    }),
    assetId: text("asset_id").references(() => asset.id, {
      onDelete: "set null",
    }),
    version: integer("version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("todo_task").on(t.taskId),
    index("todo_asset").on(t.assetId),
  ],
);

export const timeEntry = pgTable("time_entry", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  taskId: text("task_id")
    .notNull()
    .references(() => task.id, { onDelete: "cascade" }),
  todoId: text("todo_id").references(() => todo.id, { onDelete: "set null" }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  durationMinutes: integer("duration_minutes"),
  note: text("note"),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const userRate = pgTable(
  "user_rate",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    hourlyRate: doublePrecision("hourly_rate").notNull(),
    effectiveFrom: timestamp("effective_from", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("user_rate_user").on(t.userId)],
);

export const projectBudget = pgTable(
  "project_budget",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    labour: doublePrecision("labour").notNull().default(0),
    material: doublePrecision("material").notNull().default(0),
    other: doublePrecision("other").notNull().default(0),
    currency: text("currency").notNull().default("USD"),
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("project_budget_one").on(t.projectId)],
);

/* --- Procurement + SAP cache --- */

export const procurementRequest = pgTable("procurement_request", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  supplierId: text("supplier_id").references(() => supplier.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  status: text("status", {
    enum: [
      "draft",
      "rfq_sent",
      "quoted",
      "ordered",
      "partially_received",
      "closed",
      "cancelled",
    ],
  })
    .notNull()
    .default("draft"),
  /** When true, procurement is treated as fully received (closed) regardless of line quantities. */
  fullyReceivedOverride: boolean("fully_received_override")
    .notNull()
    .default(false),
  needBy: timestamp("need_by", { withTimezone: true }),
  sapPoNumber: text("sap_po_number"),
  quoteNumber: text("quote_number"),
  invoiceNumber: text("invoice_number"),
  /** Comma-separated delivery docket / packing slip numbers recorded against this order. */
  deliveryDocketNumbers: text("delivery_docket_numbers"),
  sapLineCache: text("sap_line_cache"), // JSON
  lastSapSyncAt: timestamp("last_sap_sync_at", { withTimezone: true }),
  version: integer("version").notNull().default(0),
  createdById: text("created_by_id").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const projectItem = pgTable(
  "project_item",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["hardware", "software"] })
      .notNull()
      .default("hardware"),
    partNumber: text("part_number"),
    description: text("description").notNull(),
    quantity: text("quantity").notNull().default("1"),
    unit: text("unit"),
    status: text("status", {
      enum: ["specified", "on_order", "partial", "received", "cancelled"],
    })
      .notNull()
      .default("specified"),
    notes: text("notes").notNull().default(""),
    orderIndex: integer("order_index").notNull().default(0),
    version: integer("version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("project_item_project_idx").on(t.projectId)],
);

export const procurementRequestLine = pgTable(
  "procurement_request_line",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    procurementId: text("procurement_id")
      .notNull()
      .references(() => procurementRequest.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    projectItemId: text("project_item_id").references(() => projectItem.id, {
      onDelete: "set null",
    }),
    partNumber: text("part_number"),
    description: text("description").notNull(),
    quantity: text("quantity").notNull().default("1"), // string for large decimals
    /** Supplier-confirmed order qty; receipt matching uses this when set, else quantity. */
    orderedQty: text("ordered_qty"),
    unit: text("unit"),
    estUnitPrice: doublePrecision("est_unit_price"),
    orderIndex: integer("order_index").notNull().default(0),
    /** Integer units received; line is fully received when this equals ordered quantity (numeric). */
    receivedQty: integer("received_qty").notNull().default(0),
    version: integer("version").notNull().default(0),
  },
  (t) => [index("prline_proc").on(t.procurementId)],
);

/** One row per purchasing document imported onto an order (PO, PI, delivery docket, …). */
export const procurementSourceDocument = pgTable(
  "procurement_source_document",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    procurementId: text("procurement_id")
      .notNull()
      .references(() => procurementRequest.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    documentType: text("document_type").notNull(),
    referenceNumber: text("reference_number"),
    poNumber: text("po_number"),
    notes: text("notes"),
    /** JSON map of line id → units this delivery docket contributed to received qty. */
    receiptJson: text("receipt_json"),
    createdById: text("created_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("proc_source_doc_proc").on(t.procurementId),
    index("proc_source_doc_org_ref").on(t.organizationId, t.referenceNumber),
  ],
);

/* --- filters, docs, handover, comments, assets --- */

export const savedFilter = pgTable("saved_filter", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  projectId: text("project_id").references(() => project.id, {
    onDelete: "cascade",
  }),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["tasks", "todos", "time", "rfq", "projects"],
  })
    .notNull()
    .default("todos"),
  filterJson: text("filter_json").notNull().default("{}"),
  isDefault: boolean("is_default").notNull().default(false),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const notification = pgTable(
  "notification",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: ["task_assigned", "todo_assigned", "due_soon", "comment", "rfq"],
    }).notNull(),
    title: text("title").notNull(),
    body: text("body"),
    readAt: timestamp("read_at", { withTimezone: true }),
    dataJson: text("data_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("notif_user_unread").on(t.userId)],
);

export const documentLink = pgTable("document_link", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  projectId: text("project_id")
    .notNull()
    .references(() => project.id, { onDelete: "cascade" }),
  kind: text("kind", {
    enum: ["drawing", "program", "photo", "other"],
  })
    .notNull()
    .default("other"),
  label: text("label").notNull(),
  url: text("url").notNull(),
  version: integer("version").notNull().default(0),
  createdById: text("created_by_id").references(() => user.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** A4 multi-page scratchpad notes attached to a project. */
export const projectNote = pgTable(
  "project_note",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("Untitled note"),
    /** Page paper: none | ruled (writing lines) | grid (10mm). */
    background: text("background", {
      enum: ["none", "ruled", "grid"],
    })
      .notNull()
      .default("none"),
    version: integer("version").notNull().default(0),
    createdById: text("created_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("project_note_project_idx").on(t.projectId)],
);

export const projectNotePage = pgTable(
  "project_note_page",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    noteId: text("note_id")
      .notNull()
      .references(() => projectNote.id, { onDelete: "cascade" }),
    pageIndex: integer("page_index").notNull().default(0),
    /** A4 portrait (210×297mm) or landscape (297×210mm). */
    orientation: text("orientation", {
      enum: ["portrait", "landscape"],
    })
      .notNull()
      .default("portrait"),
    /** JSON: { objects: [...], strokes: [...] } in page pixel coords. */
    contentJson: text("content_json").notNull().default('{"objects":[],"strokes":[]}'),
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("project_note_page_note_idx").on(t.noteId),
    uniqueIndex("project_note_page_note_index").on(t.noteId, t.pageIndex),
  ],
);

export const projectNoteAsset = pgTable(
  "project_note_asset",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    noteId: text("note_id")
      .notNull()
      .references(() => projectNote.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull(),
    storageName: text("storage_name").notNull(),
    mimeType: text("mime_type").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("project_note_asset_note_idx").on(t.noteId)],
);

export const handover = pgTable(
  "handover",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    asBuilt: text("as_built"),
    spares: text("spares"),
    supportNotes: text("support_notes"),
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("handover_project").on(t.projectId)],
);

export const comment = pgTable("comment", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  authorId: text("author_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  parentType: text("parent_type", {
    enum: ["project", "task", "todo", "procurement"],
  }).notNull(),
  parentId: text("parent_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const asset = pgTable("asset", {
  id: text("id")
    .primaryKey()
    .$defaultFn(() => randomUUID()),
  organizationId: text("organization_id")
    .notNull()
    .references(() => organization.id, { onDelete: "cascade" }),
  /** Optional customer that owns / hosts this machine (service-call targeting). */
  clientId: text("client_id").references(() => client.id, {
    onDelete: "set null",
  }),
  site: text("site").notNull(),
  line: text("line").notNull(),
  serial: text("serial"),
  name: text("name").notNull(),
  version: integer("version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const projectAsset = pgTable(
  "project_asset",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    assetId: text("asset_id")
      .notNull()
      .references(() => asset.id, { onDelete: "cascade" }),
  },
  (t) => [uniqueIndex("pa_proj_asset").on(t.projectId, t.assetId)],
);

export const assetServiceLog = pgTable(
  "asset_service_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    assetId: text("asset_id")
      .notNull()
      .references(() => asset.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description"),
    performedAt: timestamp("performed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    technicianName: text("technician_name"),
    workType: text("work_type", {
      enum: ["machine", "customer_service"],
    }),
    rawNotes: text("raw_notes"),
    timeEntryId: text("time_entry_id").references(() => timeEntry.id, {
      onDelete: "set null",
    }),
    reportMarkdownStorage: text("report_markdown_storage"),
    reportPdfStorage: text("report_pdf_storage"),
    version: integer("version").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("asl_asset").on(t.assetId)],
);

export const apiAccessToken = pgTable(
  "api_access_token",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    serviceUserId: text("service_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    /** JSON array of scope strings, e.g. ["work:read","work:write"] */
    scopes: text("scopes").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdById: text("created_by_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("api_access_token_hash_idx").on(t.tokenHash),
    index("api_access_token_org_idx").on(t.organizationId),
    index("api_access_token_service_user_idx").on(t.serviceUserId),
  ],
);

export const apiAccessLog = pgTable(
  "api_access_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    tokenId: text("token_id")
      .notNull()
      .references(() => apiAccessToken.id, { onDelete: "cascade" }),
    serviceUserId: text("service_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    method: text("method").notNull(),
    path: text("path").notNull(),
    statusCode: integer("status_code").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    sourceIp: text("source_ip"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("api_access_log_org_created_idx").on(t.organizationId, t.createdAt),
    index("api_access_log_token_idx").on(t.tokenId),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, {
        onDelete: "cascade",
      }),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    entityLabel: text("entity_label"),
    diffJson: text("diff_json"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("audit_log_org_idx").on(t.organizationId),
    index("audit_log_actor_idx").on(t.actorId),
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
    index("audit_log_created_idx").on(t.createdAt),
  ],
);

/** Web Push subscription for PWA notifications (one row per browser/device). */
export const pushSubscription = pgTable(
  "push_subscription",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("push_subscription_endpoint").on(t.endpoint),
    index("push_subscription_user_idx").on(t.userId),
  ],
);

/** Idempotency log for 07:00 digest jobs (date is calendar day in DIGEST_TZ). */
export const digestRun = pgTable(
  "digest_run",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    runDate: text("run_date").notNull(),
    kind: text("kind", {
      enum: ["daily", "weekly"],
    }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("digest_run_date_kind").on(t.runDate, t.kind)],
);
