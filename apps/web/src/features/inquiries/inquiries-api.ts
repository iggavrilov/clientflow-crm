import { supabaseClient } from "../../security/auth";
import type { ClientDraft } from "../clients/clients-api";
import type { ContactDraft } from "../clients/contact-normalization";

export const INQUIRY_STATUSES = [
  "new_inquiry", "contacted", "consultation", "preliminary_research", "waiting_customer_info",
  "waiting_poa", "quotation_preparation", "quotation_sent", "waiting_confirmation",
  "converted", "on_hold", "rejected", "closed",
] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
  new_inquiry: "Новый запрос",
  contacted: "Связались",
  consultation: "Консультация",
  preliminary_research: "Предварительный поиск",
  waiting_customer_info: "Ожидаем информацию",
  waiting_poa: "Ожидаем доверенность",
  quotation_preparation: "Готовим оценку",
  quotation_sent: "Оценка отправлена",
  waiting_confirmation: "Ожидаем подтверждение",
  converted: "Работа начата",
  on_hold: "Приостановлен",
  rejected: "Отказ",
  closed: "Закрыт",
};

export type InquiryRecord = {
  id: string;
  owner_id: string;
  client_id: string | null;
  source: string | null;
  inquiry: string;
  initial_assessment: string | null;
  internal_notes: string | null;
  status: InquiryStatus;
  next_follow_up_at: string | null;
  created_at: string;
  updated_at: string;
  converted_at: string | null;
  clients: { client_reference: string; first_name: string; last_name: string } | null;
};

export type InquiryHistoryRecord = {
  id: string;
  old_status: InquiryStatus | null;
  new_status: InquiryStatus;
  changed_at: string;
};

export type InquiryDraft = {
  clientId: string | null;
  newClient: ClientDraft | null;
  contacts: ContactDraft[];
  source: string;
  inquiry: string;
  initialAssessment: string;
  internalNotes: string;
  nextFollowUpAt: string | null;
};

function api() {
  if (!supabaseClient) throw new Error("Аутентификация недоступна. Обновите страницу и войдите снова.");
  return supabaseClient;
}

function fail(message: string, error: unknown): never {
  console.error(message, error instanceof Error ? error.name : "data request failed");
  throw new Error(message);
}

export async function listInquiries(options: { query?: string; status?: InquiryStatus | "all"; page?: number; pageSize?: number } = {}) {
  const { query = "", status = "all", page = 0, pageSize = 20 } = options;
  const limit = Math.min(Math.max(pageSize, 1), 100);
  let request = api().from("leads").select("id,owner_id,client_id,source,inquiry,initial_assessment,internal_notes,status,next_follow_up_at,created_at,updated_at,converted_at,clients(client_reference,first_name,last_name)", { count: "exact" });
  if (status !== "all") request = request.eq("status", status);
  const search = query.trim().slice(0, 100);
  if (search) request = request.ilike("inquiry", `%${search.replace(/[%_\\]/g, "\\$&")}%`);
  const start = Math.max(page, 0) * limit;
  const { data, error, count } = await request.order("created_at", { ascending: false }).range(start, start + limit - 1);
  if (error) fail("Не удалось загрузить входящие запросы.", error);
  return { items: (data ?? []) as unknown as InquiryRecord[], total: count ?? 0 };
}

export async function getInquiry(inquiryId: string): Promise<InquiryRecord> {
  const { data, error } = await api().from("leads").select("id,owner_id,client_id,source,inquiry,initial_assessment,internal_notes,status,next_follow_up_at,created_at,updated_at,converted_at,clients(client_reference,first_name,last_name)").eq("id", inquiryId).maybeSingle();
  if (error) fail("Не удалось загрузить запрос.", error);
  if (!data) throw new Error("Запрос не найден или недоступен.");
  return data as unknown as InquiryRecord;
}

export async function getInquiryHistory(inquiryId: string): Promise<InquiryHistoryRecord[]> {
  const { data, error } = await api().from("lead_status_history").select("id,old_status,new_status,changed_at").eq("lead_id", inquiryId).order("changed_at");
  if (error) fail("Не удалось загрузить историю статусов.", error);
  return (data ?? []) as unknown as InquiryHistoryRecord[];
}

export async function createInquiry(draft: InquiryDraft): Promise<{ clientId: string; inquiryId: string }> {
  const { data, error } = await api().rpc("create_incoming_request", {
    p_client_id: draft.clientId,
    p_new_client: draft.newClient,
    p_contacts: draft.contacts.filter((contact) => contact.value.trim()),
    p_source: draft.source || null,
    p_inquiry: draft.inquiry,
    p_initial_assessment: draft.initialAssessment || null,
    p_internal_notes: draft.internalNotes || null,
    p_next_follow_up_at: draft.nextFollowUpAt,
  });
  if (error) fail("Не удалось зарегистрировать входящий запрос.", error);
  const result = (data as unknown as { client_id: string; lead_id: string }[] | null)?.[0];
  if (!result?.client_id || !result.lead_id) throw new Error("Запрос создан, но сервер не вернул идентификаторы.");
  return { clientId: result.client_id, inquiryId: result.lead_id };
}

export async function updateInquiry(inquiryId: string, patch: Partial<Pick<InquiryRecord, "source" | "inquiry" | "initial_assessment" | "internal_notes" | "next_follow_up_at" | "status">>): Promise<void> {
  if (patch.status === "converted") throw new Error("Используйте действие начала работы для конвертации запроса.");
  const { error } = await api().from("leads").update(patch).eq("id", inquiryId);
  if (error) fail("Не удалось сохранить запрос.", error);
}

export async function convertInquiry(inquiryId: string): Promise<{ clientId: string; inquiryId: string }> {
  const { data, error } = await api().rpc("convert_incoming_request", { p_lead_id: inquiryId });
  if (error) fail("Не удалось начать работу по запросу.", error);
  const result = (data as unknown as { client_id: string; lead_id: string }[] | null)?.[0];
  if (!result?.client_id || !result.lead_id) throw new Error("Работа начата, но сервер не вернул идентификаторы.");
  return { clientId: result.client_id, inquiryId: result.lead_id };
}
