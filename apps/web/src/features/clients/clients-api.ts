import { supabaseClient } from "../../security/auth";
import { normalizeContactValue, type ContactDraft, type ContactKind } from "./contact-normalization";

export type ClientStatus = "prospect" | "active" | "archived";
export type ClientSort = "name" | "reference" | "created" | "follow_up" | "last_contact";

export type ClientRecord = {
  id: string;
  owner_id: string;
  client_number: number;
  client_reference: string;
  first_name: string;
  last_name: string;
  patronymic: string | null;
  latin_name: string | null;
  first_name_latin?: string | null;
  last_name_latin?: string | null;
  date_of_birth?: string | null;
  date_of_birth_precision?: "exact" | "month" | "year" | "approximate";
  place_of_birth?: string | null;
  residential_address?: string | null;
  nationality?: string | null;
  alternative_names?: string[];
  historical_information_status?: "unconfirmed" | "partially_confirmed" | "conflicting" | "confirmed";
  case_workflow_key?: "citizenship" | "archival_research" | "document_request";
  case_state?: "active" | "on_hold" | "cancelled" | "completed";
  country: string | null;
  city: string | null;
  preferred_language: "ru" | "en" | "ro";
  preferred_channel: ContactKind | null;
  source: string | null;
  referral: string | null;
  status: ClientStatus;
  inquiry_description: string | null;
  internal_notes: string | null;
  first_contact_at: string | null;
  last_contact_at: string | null;
  next_follow_up_at: string | null;
  created_at: string;
  updated_at: string;
  archived_at: string | null;
};

export type ClientContact = {
  id: string;
  owner_id: string;
  client_id: string;
  kind: ContactKind;
  value: string;
  normalized_value: string;
  label: string | null;
  is_primary: boolean;
  created_at: string;
  updated_at: string;
};

export type ClientDraft = Pick<ClientRecord,
  | "first_name" | "last_name" | "patronymic" | "latin_name" | "country" | "city"
  | "preferred_language" | "preferred_channel" | "source" | "referral"
  | "inquiry_description" | "internal_notes" | "first_contact_at" | "last_contact_at" | "next_follow_up_at"
> & Partial<Pick<ClientRecord, "first_name_latin" | "last_name_latin" | "date_of_birth" | "date_of_birth_precision" | "place_of_birth" | "residential_address" | "nationality" | "alternative_names" | "historical_information_status" | "case_workflow_key">>;

export type ClientListItem = ClientRecord & { client_contacts: Pick<ClientContact, "id" | "kind" | "value" | "label" | "is_primary">[] };
export type DuplicateCandidate = Pick<ClientRecord, "id" | "client_reference" | "first_name" | "last_name" | "city" | "status">;

function api() {
  if (!supabaseClient) throw new Error("Аутентификация недоступна. Обновите страницу и войдите снова.");
  return supabaseClient;
}

function fail(message: string, error: unknown): never {
  console.error(message, error instanceof Error ? error.name : "data request failed");
  throw new Error(message);
}

const CLIENT_COLUMNS = "id,owner_id,client_number,client_reference,first_name,last_name,patronymic,latin_name,first_name_latin,last_name_latin,date_of_birth,date_of_birth_precision,place_of_birth,residential_address,nationality,alternative_names,historical_information_status,case_workflow_key,case_state,country,city,preferred_language,preferred_channel,source,referral,status,inquiry_description,internal_notes,first_contact_at,last_contact_at,next_follow_up_at,created_at,updated_at,archived_at";

function chisinauDate(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Chisinau", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export async function listClients(options: {
  query?: string;
  status?: ClientStatus | "all";
  sort?: ClientSort;
  ascending?: boolean;
  page?: number;
  pageSize?: number;
} = {}): Promise<{ items: ClientListItem[]; total: number }> {
  const { query = "", status = "all", sort = "created", ascending = false, page = 0, pageSize = 20 } = options;
  const safePageSize = Math.min(Math.max(pageSize, 1), 100);
  const safePage = Math.max(page, 0);
  let request = api().from("clients").select(`${CLIENT_COLUMNS},client_contacts(id,kind,value,label,is_primary)`, { count: "exact" });
  if (status === "all") request = request.neq("status", "archived");
  else request = request.eq("status", status);
  const search = query.trim().slice(0, 100);
  if (search) request = request.textSearch("search_document", search, { config: "simple", type: "websearch" });

  if (sort === "name") request = request.order("last_name", { ascending: true }).order("first_name", { ascending: true });
  else {
    const column: Record<Exclude<ClientSort, "name">, string> = {
      reference: "client_number", created: "created_at", follow_up: "next_follow_up_at", last_contact: "last_contact_at",
    };
    request = request.order(column[sort], { ascending, nullsFirst: false });
  }
  const from = safePage * safePageSize;
  const { data, error, count } = await request.range(from, from + safePageSize - 1);
  if (error) fail("Не удалось загрузить список клиентов.", error);
  return { items: (data ?? []) as unknown as ClientListItem[], total: count ?? 0 };
}

export async function getClient(clientId: string): Promise<ClientRecord> {
  const { data, error } = await api().from("clients").select(CLIENT_COLUMNS).eq("id", clientId).maybeSingle();
  if (error) fail("Не удалось загрузить карточку клиента.", error);
  if (!data) throw new Error("Клиент не найден или недоступен.");
  return data as unknown as ClientRecord;
}

export async function getClientContacts(clientId: string): Promise<ClientContact[]> {
  const { data, error } = await api().from("client_contacts").select("id,owner_id,client_id,kind,value,normalized_value,label,is_primary,created_at,updated_at").eq("client_id", clientId).order("is_primary", { ascending: false }).order("created_at");
  if (error) fail("Не удалось загрузить контакты клиента.", error);
  return (data ?? []) as unknown as ClientContact[];
}

export async function getClientLeads(clientId: string) {
  const { data, error } = await api().from("leads").select("id,source,inquiry,status,next_follow_up_at,created_at,converted_at").eq("client_id", clientId).order("created_at", { ascending: false }).limit(20);
  if (error) fail("Не удалось загрузить историю запросов клиента.", error);
  return data ?? [];
}

export async function createClient(draft: ClientDraft, contacts: ContactDraft[]): Promise<string> {
  const payloadContacts = contacts.filter((contact) => contact.value.trim()).map((contact) => ({
    ...contact,
    normalized_value: normalizeContactValue(contact.kind, contact.value),
  }));
  const { data, error } = await api().rpc("create_client_with_contacts", { p_client: draft, p_contacts: payloadContacts });
  if (error || typeof data !== "string") fail("Не удалось создать карточку клиента.", error);
  return data;
}

export async function updateClient(clientId: string, draft: ClientDraft): Promise<void> {
  const { error } = await api().from("clients").update(draft).eq("id", clientId);
  if (error) fail("Не удалось сохранить изменения клиента.", error);
}

export async function archiveClient(clientId: string, restore = false): Promise<void> {
  const { error } = await api().from("clients").update(restore
    ? { status: "prospect", archived_at: null }
    : { status: "archived", archived_at: new Date().toISOString() },
  ).eq("id", clientId);
  if (error) fail(restore ? "Не удалось восстановить клиента." : "Не удалось архивировать клиента.", error);
}

export async function addClientContact(clientId: string, contact: ContactDraft): Promise<void> {
  const { data: client, error: clientError } = await api().from("clients").select("owner_id").eq("id", clientId).single();
  if (clientError || !client) fail("Не удалось проверить клиента для добавления контакта.", clientError);
  const { error } = await api().from("client_contacts").insert({
    owner_id: client.owner_id,
    client_id: clientId,
    ...contact,
    normalized_value: normalizeContactValue(contact.kind, contact.value),
  });
  if (error) fail("Не удалось добавить контакт. Проверьте, нет ли такого контакта у этого клиента.", error);
}

export async function updateClientContact(contactId: string, patch: Partial<Pick<ClientContact, "kind" | "value" | "label" | "is_primary">>): Promise<void> {
  const update: Record<string, unknown> = { ...patch };
  if (patch.kind && patch.value) update.normalized_value = normalizeContactValue(patch.kind, patch.value);
  const { error } = await api().from("client_contacts").update(update).eq("id", contactId);
  if (error) fail("Не удалось обновить контакт.", error);
}

export async function findPotentialDuplicates(contact: ContactDraft, excludeClientId?: string): Promise<DuplicateCandidate[]> {
  const normalized = normalizeContactValue(contact.kind, contact.value);
  if (!normalized) return [];
  let request = api().from("client_contacts")
    .select("client_id,clients!inner(id,client_reference,first_name,last_name,city,status)")
    .eq("kind", contact.kind)
    .eq("normalized_value", normalized)
    .limit(20);
  if (excludeClientId) request = request.neq("client_id", excludeClientId);
  const { data, error } = await request;
  if (error) fail("Не удалось проверить возможные совпадения.", error);
  const candidates = (data ?? []).flatMap((row) => {
    const client = (row as unknown as { clients?: DuplicateCandidate | DuplicateCandidate[] | null }).clients;
    return client ? (Array.isArray(client) ? client : [client]) : [];
  });
  return [...new Map(candidates.map((candidate) => [candidate.id, candidate])).values()];
}

export async function searchClientsForSelect(query: string): Promise<Pick<ClientRecord, "id" | "client_reference" | "first_name" | "last_name">[]> {
  const trimmed = query.trim().slice(0, 100);
  let request = api().from("clients").select("id,client_reference,first_name,last_name").neq("status", "archived").order("client_number").limit(30);
  if (trimmed) request = request.textSearch("search_document", trimmed, { config: "simple", type: "websearch" });
  const { data, error } = await request;
  if (error) fail("Не удалось найти клиента для запроса.", error);
  return (data ?? []) as unknown as Pick<ClientRecord, "id" | "client_reference" | "first_name" | "last_name">[];
}

export type DashboardSummary = {
  clientCount: number;
  activeCaseCount: number;
  pendingServiceCount: number;
  overdueServiceCount: number;
  awaitingResponseCount: number;
  upcomingDeadlineCount: number;
  recentClients: { id: string; client_reference: string; first_name: string; last_name: string; updated_at: string }[];
};

export async function getDashboardSummary(): Promise<DashboardSummary> {
  const db = api();
  const today = chisinauDate(new Date());
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 7);
  const endDate = end.toISOString().slice(0, 10);
  const [clients, cases, pending, overdue, awaiting, upcoming, recent] = await Promise.all([
    db.from("clients").select("id", { count: "exact", head: true }).neq("status", "archived"),
    db.from("clients").select("id", { count: "exact", head: true }).neq("status", "archived").eq("case_state", "active"),
    db.from("client_service_items").select("id", { count: "exact", head: true }).is("archived_at", null).not("status", "in", "(completed,cancelled)"),
    db.from("client_service_items").select("id", { count: "exact", head: true }).is("archived_at", null).lt("expected_completion_date", today).not("status", "in", "(completed,cancelled)"),
    db.from("client_service_items").select("id", { count: "exact", head: true }).is("archived_at", null).eq("status", "waiting_institution"),
    db.from("client_service_items").select("id", { count: "exact", head: true }).is("archived_at", null).gte("expected_completion_date", today).lt("expected_completion_date", endDate).not("status", "in", "(completed,cancelled)"),
    db.from("clients").select("id,client_reference,first_name,last_name,updated_at").neq("status", "archived").order("updated_at", { ascending: false }).limit(6),
  ]);
  if (clients.error) fail("Не удалось обновить количество клиентов.", clients.error);
  if (cases.error) fail("Не удалось обновить количество дел.", cases.error);
  if (pending.error) fail("Не удалось обновить незавершённые услуги.", pending.error);
  if (overdue.error) fail("Не удалось обновить просроченные услуги.", overdue.error);
  if (awaiting.error) fail("Не удалось обновить ожидающие ответа документы.", awaiting.error);
  if (upcoming.error) fail("Не удалось обновить ближайшие сроки.", upcoming.error);
  if (recent.error) fail("Не удалось загрузить клиентов.", recent.error);
  return {
    clientCount: clients.count ?? 0,
    activeCaseCount: cases.count ?? 0,
    pendingServiceCount: pending.count ?? 0,
    overdueServiceCount: overdue.count ?? 0,
    awaitingResponseCount: awaiting.count ?? 0,
    upcomingDeadlineCount: upcoming.count ?? 0,
    recentClients: (recent.data ?? []) as DashboardSummary["recentClients"],
  };
}
