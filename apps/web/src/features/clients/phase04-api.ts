import { supabaseClient } from "../../security/auth";

export type CaseStage = { id: string; workflow_key: string; stage_key: string; label: string; sort_order: number; status: "pending" | "in_progress" | "completed" | "skipped" | "not_applicable"; entered_at: string | null; completed_at: string | null };
export type ServiceItem = { id: string; client_id: string; item_reference: string; parent_service_item_id: string | null; service_catalog_id: string | null; institution_id: string | null; title: string; category: string; description: string | null; person_to_whom: string | null; application_number: string | null; date_ordered: string | null; date_submitted: string | null; expected_completion_date: string | null; actual_receipt_date: string | null; delivery_date: string | null; status: string; internal_comments: string | null; follow_up_at: string | null; priority: string; archived_at: string | null; created_at: string; updated_at: string; agreed_fee_amount?: string | null; fee_currency?: string | null; payment_condition?: string | null; planned_government_fee?: string | null; planned_government_fee_currency?: string | null; institutions?: { name: string } | null; service_catalog?: { name: string } | null };
export type TimelineEvent = { id: string; event_type: string; metadata: Record<string, string | null>; created_at: string };
export type DirectoryRow = { id: string; name: string; category?: string | null; description?: string | null; institution_type?: string | null; country?: string | null; city?: string | null; address?: string | null; website?: string | null; email?: string | null; phone?: string | null; department?: string | null; is_active: boolean };
export type WorkflowDefinition = { id: string; workflow_key: "citizenship" | "archival_research" | "document_request"; stage_key: string; label: string; sort_order: number; is_active: boolean };

function db() { if (!supabaseClient) throw new Error("Аутентификация недоступна. Обновите страницу и войдите снова."); return supabaseClient; }
function check(error: { message: string } | null, message: string) { if (error) { console.error(message, "database request failed"); throw new Error(message); } }

export function calculateCaseProgress(stages: Pick<CaseStage, "status">[]) {
  const applicable = stages.filter((stage) => stage.status !== "skipped" && stage.status !== "not_applicable");
  const completed = applicable.filter((stage) => stage.status === "completed").length;
  return { completed, total: applicable.length, percent: applicable.length ? Math.round((completed / applicable.length) * 100) : 0 };
}

export async function getCaseStages(clientId: string) {
  const { data, error } = await db().from("client_case_stages").select("id,workflow_key,stage_key,label,sort_order,status,entered_at,completed_at").eq("client_id", clientId).order("sort_order");
  check(error, "Не удалось загрузить этапы дела."); return (data ?? []) as CaseStage[];
}
export async function updateCaseStage(stageId: string, status: CaseStage["status"]) {
  const { error } = await db().from("client_case_stages").update({ status }).eq("id", stageId);
  check(error, "Не удалось изменить этап дела.");
}
export async function updateCaseState(clientId: string, state: "active" | "on_hold" | "cancelled" | "completed") {
  const { error } = await db().from("clients").update({ case_state: state }).eq("id", clientId);
  check(error, "Не удалось изменить состояние дела.");
}
export async function getServiceItems(clientId: string, includeArchived = false) {
  let request = db().from("client_service_items").select("*,institutions(name),service_catalog(name)").eq("client_id", clientId).order("item_reference");
  if (!includeArchived) request = request.is("archived_at", null);
  const { data, error } = await request; check(error, "Не удалось загрузить услуги клиента."); return (data ?? []) as ServiceItem[];
}
export async function createServiceItem(clientId: string, draft: Pick<ServiceItem, "title" | "category" | "description" | "person_to_whom" | "application_number" | "institution_id" | "service_catalog_id" | "parent_service_item_id" | "date_ordered" | "date_submitted" | "expected_completion_date" | "actual_receipt_date" | "delivery_date" | "internal_comments" | "follow_up_at" | "priority">) {
  const { data, error } = await db().rpc("create_client_service_item", { p_client_id: clientId, p_title: draft.title, p_category: draft.category, p_service_catalog_id: draft.service_catalog_id, p_institution_id: draft.institution_id, p_parent_service_item_id: draft.parent_service_item_id, p_description: draft.description, p_person_to_whom: draft.person_to_whom, p_application_number: draft.application_number, p_date_ordered: draft.date_ordered, p_date_submitted: draft.date_submitted, p_expected_completion_date: draft.expected_completion_date, p_actual_receipt_date: draft.actual_receipt_date, p_delivery_date: draft.delivery_date, p_status: "planned", p_internal_comments: draft.internal_comments, p_follow_up_at: draft.follow_up_at, p_priority: draft.priority });
  check(error, "Не удалось создать услугу клиента."); return data as string;
}
export async function updateServiceItem(itemId: string, patch: Partial<Pick<ServiceItem, "item_reference" | "title" | "category" | "description" | "person_to_whom" | "application_number" | "institution_id" | "service_catalog_id" | "parent_service_item_id" | "date_ordered" | "date_submitted" | "expected_completion_date" | "actual_receipt_date" | "delivery_date" | "status" | "internal_comments" | "follow_up_at" | "priority" | "archived_at">>) {
  const { error } = await db().from("client_service_items").update(patch).eq("id", itemId); check(error, "Не удалось сохранить услугу клиента.");
}
export async function getClientTimeline(clientId: string) {
  const { data, error } = await db().from("client_timeline_events").select("id,event_type,metadata,created_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(100);
  check(error, "Не удалось загрузить историю клиента."); return (data ?? []) as TimelineEvent[];
}
export async function getDirectory(table: "institutions" | "service_catalog") {
  const { data, error } = await db().from(table).select("*").order("name");
  check(error, "Не удалось загрузить справочник."); return (data ?? []) as DirectoryRow[];
}
export async function saveDirectory(table: "institutions" | "service_catalog", row: Partial<DirectoryRow> & { name: string }) {
  const values = table === "institutions" ? { name: row.name, institution_type: row.institution_type ?? "other", country: row.country ?? null, city: row.city ?? null, address: row.address ?? null, website: row.website ?? null, email: row.email ?? null, phone: row.phone ?? null, department: row.department ?? null, is_active: row.is_active ?? true } : { name: row.name, category: row.category ?? "other", description: row.description ?? null, is_active: row.is_active ?? true };
  const { data: user } = await db().auth.getUser();
  if (!row.id && !user.user) throw new Error("Не удалось подтвердить текущего пользователя.");
  const { error } = row.id ? await db().from(table).update(values).eq("id", row.id) : await db().from(table).insert({ ...values, owner_id: user.user!.id });
  check(error, "Не удалось сохранить запись справочника.");
}
export async function getWorkflowDefinitions() {
  const { data, error } = await db().from("case_stage_definitions").select("id,workflow_key,stage_key,label,sort_order,is_active").order("workflow_key").order("sort_order");
  check(error, "Не удалось загрузить этапы процессов."); return (data ?? []) as WorkflowDefinition[];
}
export async function saveWorkflowDefinition(row: { id?: string; workflow_key: WorkflowDefinition["workflow_key"]; stage_key: string; label: string; sort_order?: number; is_active?: boolean }) {
  const { data: user } = await db().auth.getUser();
  if (!row.id && !user.user) throw new Error("Не удалось подтвердить текущего пользователя.");
  let order = row.sort_order;
  if (!row.id && order === undefined) {
    const { data } = await db().from("case_stage_definitions").select("sort_order").eq("workflow_key", row.workflow_key).order("sort_order", { ascending: false }).limit(1).maybeSingle();
    order = (data?.sort_order ?? 0) + 10;
  }
  const payload = { workflow_key: row.workflow_key, stage_key: row.stage_key, label: row.label, sort_order: order ?? 10, is_active: row.is_active ?? true, ...(!row.id ? { owner_id: user.user!.id } : {}) };
  const { error } = row.id ? await db().from("case_stage_definitions").update(payload).eq("id", row.id) : await db().from("case_stage_definitions").insert(payload);
  check(error, "Не удалось сохранить этап процесса.");
}
