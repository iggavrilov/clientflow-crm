import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { addClientContact, archiveClient, createClient, findPotentialDuplicates, getClient, getClientContacts, getClientLeads, listClients, updateClient, updateClientContact, type ClientContact, type ClientDraft, type ClientListItem, type ClientRecord, type ClientSort, type ClientStatus, type DuplicateCandidate } from "./clients-api";
import { CONTACT_KINDS, contactHref, dateOnlyToIso, isoToDateOnly, normalizeContactValue, validateContactDrafts, type ContactDraft, type ContactKind } from "./contact-normalization";

const STATUS_LABELS: Record<ClientStatus, string> = { prospect: "Новый", active: "В работе", archived: "В архиве" };
const KIND_LABELS: Record<ContactKind, string> = { phone: "Телефон", email: "Эл. почта", whatsapp: "WhatsApp", telegram: "Telegram", viber: "Viber", facebook: "Facebook Messenger", other: "Другое" };
const emptyDraft: ClientDraft = {
  first_name: "", last_name: "", patronymic: "", latin_name: "", country: "", city: "",
  preferred_language: "ru", preferred_channel: null, source: "", referral: "",
  inquiry_description: "", internal_notes: "", first_contact_at: null, last_contact_at: null, next_follow_up_at: null,
  first_name_latin: "", last_name_latin: "", date_of_birth: null, date_of_birth_precision: "exact", place_of_birth: "", residential_address: "", nationality: "", alternative_names: [], historical_information_status: "unconfirmed", case_workflow_key: "document_request",
};
const dateValue = (value: string) => dateOnlyToIso(value);
const displayDate = (value: string | null | undefined) => value ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "Europe/Chisinau" }).format(new Date(value)) : "—";
const fullName = (client: Pick<ClientRecord, "first_name" | "last_name"> & Partial<Pick<ClientRecord, "patronymic">>) => [client.last_name, client.first_name, client.patronymic].filter(Boolean).join(" ") || "Без имени";

function Message({ children, kind = "status" }: { children: ReactNode; kind?: "status" | "error" }) {
  return <p className={`notice ${kind === "error" ? "notice-error" : ""}`} role={kind === "error" ? "alert" : "status"}>{children}</p>;
}

export function ClientsPage() {
  const [query, setQuery] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [status, setStatus] = useState<ClientStatus | "all">("all");
  const [sort, setSort] = useState<ClientSort>("created");
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<ClientListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    void listClients({ query: activeQuery, status, sort, page, pageSize: 20 })
      .then((result) => { if (current) { setItems(result.items); setTotal(result.total); } })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : "Не удалось загрузить клиентов."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [activeQuery, status, sort, page]);

  return <section className="feature-page" aria-labelledby="clients-title">
    <div className="page-head feature-head">
      <div><p className="eyebrow">КЛИЕНТСКАЯ БАЗА</p><h1 id="clients-title">Клиенты</h1><p className="muted">Контактные данные, обращения и дальнейшие шаги.</p></div>
      <Link className="primary button-link" to="/clients/new">＋ Новый клиент</Link>
    </div>
    <form className="filter-bar" onSubmit={(event) => { event.preventDefault(); setPage(0); setActiveQuery(query); }}>
      <label className="search-field"><span>Поиск</span><input type="search" value={query} maxLength={100} placeholder="Имя, номер, город, контакт…" onChange={(event) => setQuery(event.target.value)} /></label>
      <label><span>Статус</span><select value={status} onChange={(event) => { setPage(0); setStatus(event.target.value as ClientStatus | "all"); }}><option value="all">Активные и новые</option><option value="prospect">Новый</option><option value="active">В работе</option><option value="archived">Архив</option></select></label>
      <label><span>Сортировка</span><select value={sort} onChange={(event) => setSort(event.target.value as ClientSort)}><option value="created">Сначала новые</option><option value="name">По имени</option><option value="reference">По номеру</option><option value="follow_up">По дате связи</option><option value="last_contact">По последнему контакту</option></select></label>
      <button className="secondary" type="submit">Найти</button>
    </form>
    {error && <Message kind="error">{error}</Message>}
    {loading ? <div className="loading-panel" role="status">Загрузка клиентов…</div> : items.length === 0 ? <div className="empty-state"><h2>{activeQuery ? "Совпадений не найдено" : "Пока нет клиентов"}</h2><p>{activeQuery ? "Измените запрос или очистите фильтры." : "Создайте карточку клиента или зарегистрируйте новый запрос."}</p><Link to={activeQuery ? "/clients" : "/clients/new"} className="text-link">{activeQuery ? "Сбросить поиск" : "Добавить клиента"}</Link></div> : <>
      <div className="table-wrap"><table className="data-table"><thead><tr><th scope="col">Клиент</th><th scope="col">Контакт</th><th scope="col">Город</th><th scope="col">Статус</th><th scope="col">Следующий контакт</th></tr></thead>
        <tbody>{items.map((item) => <tr key={item.id}><td><Link className="client-name-link" to={`/clients/${item.id}`}><span className="reference">{item.client_reference}</span><strong>{fullName(item)}</strong></Link></td><td>{item.client_contacts?.length ? <div className="contact-summary">{item.client_contacts.slice(0, 2).map((contact) => <span key={contact.id}>{KIND_LABELS[contact.kind]}: {contact.value}</span>)}</div> : <span className="muted">Контакты не указаны</span>}</td><td>{[item.city, item.country].filter(Boolean).join(", ") || "—"}</td><td><span className={`status-pill status-${item.status}`}>{STATUS_LABELS[item.status]}</span></td><td>{displayDate(item.next_follow_up_at)}</td></tr>)}</tbody>
      </table></div>
      <div className="pagination"><span>Найдено: {total}</span><div><button className="secondary" disabled={page === 0} onClick={() => setPage((value) => Math.max(value - 1, 0))}>Назад</button><span>Страница {page + 1}</span><button className="secondary" disabled={(page + 1) * 20 >= total} onClick={() => setPage((value) => value + 1)}>Далее</button></div></div>
    </>}
  </section>;
}

function ContactRows({ contacts, onChange }: { contacts: ContactDraft[]; onChange: (next: ContactDraft[]) => void }) {
  return <fieldset className="form-section"><legend>Контакты</legend><p className="muted">Добавьте один или несколько способов связи. Основной контакт можно изменить позже.</p>
    {contacts.map((contact, index) => <div className="contact-draft-row" key={index}>
      <label><span>Канал</span><select value={contact.kind} onChange={(event) => onChange(contacts.map((item, i) => i === index ? { ...item, kind: event.target.value as ContactKind } : item))}>{CONTACT_KINDS.map((kind) => <option key={kind} value={kind}>{KIND_LABELS[kind]}</option>)}</select></label>
      <label><span>Контакт</span><input value={contact.value} maxLength={500} onChange={(event) => onChange(contacts.map((item, i) => i === index ? { ...item, value: event.target.value } : item))} /></label>
      <label><span>Подпись</span><input value={contact.label ?? ""} maxLength={100} placeholder="Например, личный" onChange={(event) => onChange(contacts.map((item, i) => i === index ? { ...item, label: event.target.value } : item))} /></label>
      <label className="checkbox-label"><input type="checkbox" checked={Boolean(contact.is_primary)} onChange={(event) => onChange(contacts.map((item, i) => ({ ...item, is_primary: i === index && event.target.checked })))} /><span>Основной</span></label>
      {contacts.length > 1 && <button className="icon-button" type="button" aria-label={`Удалить пустой контакт ${index + 1}`} onClick={() => onChange(contacts.filter((_, i) => i !== index))}>×</button>}
    </div>)}
    <button className="text-link" type="button" onClick={() => onChange([...contacts, { kind: "phone", value: "", label: "", is_primary: contacts.length === 0 }])}>＋ Добавить способ связи</button>
  </fieldset>;
}

function ClientFields({ value, onChange, allowWorkflowChange = true }: { value: ClientDraft; onChange: (value: ClientDraft) => void; allowWorkflowChange?: boolean }) {
  const text = (key: keyof ClientDraft, label: string, options: { required?: boolean; maxLength?: number; placeholder?: string } = {}) => <label key={key}><span>{label}{options.required ? " *" : ""}</span><input value={String(value[key] ?? "")} required={options.required} maxLength={options.maxLength ?? 160} placeholder={options.placeholder} onChange={(event) => onChange({ ...value, [key]: event.target.value })} /></label>;
  const date = (key: "first_contact_at" | "next_follow_up_at" | "date_of_birth", label: string) => <label key={key}><span>{label}</span><input type="date" value={isoToDateOnly(value[key])} onChange={(event) => onChange({ ...value, [key]: dateValue(event.target.value) })} /></label>;
  return <>
    <div className="form-grid">
      {text("first_name", "Имя на родном языке", { maxLength: 120 })}{text("last_name", "Фамилия на родном языке", { maxLength: 120 })}{text("patronymic", "Отчество", { maxLength: 120 })}{text("first_name_latin", "Имя латиницей", { maxLength: 120 })}{text("last_name_latin", "Фамилия латиницей", { maxLength: 120 })}
      {date("date_of_birth", "Дата рождения")}{text("place_of_birth", "Место рождения", { maxLength: 240 })}{text("nationality", "Гражданство", { maxLength: 120 })}
      {text("country", "Страна проживания", { maxLength: 120 })}{text("city", "Город проживания", { maxLength: 120 })}{text("residential_address", "Адрес проживания", { maxLength: 500 })}
      <label><span>Сценарий дела</span><select disabled={!allowWorkflowChange} title={!allowWorkflowChange ? "Сценарий фиксируется при создании дела." : undefined} value={value.case_workflow_key ?? "document_request"} onChange={(event) => onChange({ ...value, case_workflow_key: event.target.value as "citizenship" | "archival_research" | "document_request" })}><option value="citizenship">Гражданство</option><option value="archival_research">Архивное исследование</option><option value="document_request">Получение документов</option></select></label>
      <label><span>Точность даты рождения</span><select value={value.date_of_birth_precision ?? "exact"} onChange={(event) => onChange({ ...value, date_of_birth_precision: event.target.value as "exact" | "month" | "year" | "approximate" })}><option value="exact">Точная</option><option value="month">Известны месяц и год</option><option value="year">Известен год</option><option value="approximate">Примерная</option></select></label>
      <label><span>Подтверждённость исторических сведений</span><select value={value.historical_information_status ?? "unconfirmed"} onChange={(event) => onChange({ ...value, historical_information_status: event.target.value as "unconfirmed" | "partially_confirmed" | "conflicting" | "confirmed" })}><option value="unconfirmed">Не подтверждены</option><option value="partially_confirmed">Частично подтверждены</option><option value="conflicting">Есть противоречия</option><option value="confirmed">Подтверждены</option></select></label>
      {date("first_contact_at", "Дата первого контакта")}{date("next_follow_up_at", "Следующий контакт")}
    </div>
    <label className="block-label"><span>Другие варианты имени и исторические написания</span><textarea rows={2} maxLength={2000} value={(value.alternative_names ?? []).join(", ")} onChange={(event) => onChange({ ...value, alternative_names: event.target.value.split(",").map(name => name.trim()).filter(Boolean) })} /></label>
    <label className="block-label"><span>Цель обращения</span><textarea rows={3} maxLength={4000} value={value.inquiry_description ?? ""} onChange={(event) => onChange({ ...value, inquiry_description: event.target.value })} /></label>
    <label className="block-label"><span>Внутренние заметки</span><textarea rows={4} maxLength={8000} value={value.internal_notes ?? ""} onChange={(event) => onChange({ ...value, internal_notes: event.target.value })} /></label>
  </>;
}

export function ClientFormPage() {
  const { clientId } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(clientId);
  const [draft, setDraft] = useState<ClientDraft>(emptyDraft);
  const [contacts, setContacts] = useState<ContactDraft[]>([{ kind: "phone", value: "", label: "", is_primary: true }]);
  const [possibleDuplicates, setPossibleDuplicates] = useState<DuplicateCandidate[]>([]);
  const [confirmDuplicates, setConfirmDuplicates] = useState(false);
  const [loading, setLoading] = useState(editing);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!clientId) return;
    let current = true;
    void getClient(clientId).then((client) => { if (current) setDraft({
      first_name: client.first_name, last_name: client.last_name, patronymic: client.patronymic ?? "", latin_name: client.latin_name ?? "",
      country: client.country ?? "", city: client.city ?? "", preferred_language: client.preferred_language,
      preferred_channel: client.preferred_channel, source: client.source ?? "", referral: client.referral ?? "",
      inquiry_description: client.inquiry_description ?? "", internal_notes: client.internal_notes ?? "",
      first_contact_at: client.first_contact_at, last_contact_at: client.last_contact_at, next_follow_up_at: client.next_follow_up_at,
      first_name_latin: client.first_name_latin ?? "", last_name_latin: client.last_name_latin ?? "", date_of_birth: client.date_of_birth ?? null, date_of_birth_precision: client.date_of_birth_precision ?? "exact", place_of_birth: client.place_of_birth ?? "", residential_address: client.residential_address ?? "", nationality: client.nationality ?? "", alternative_names: client.alternative_names ?? [], historical_information_status: client.historical_information_status ?? "unconfirmed", case_workflow_key: client.case_workflow_key ?? "document_request",
    }); }).catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : "Не удалось загрузить клиента."); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [clientId]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const namesProvided = Boolean(draft.first_name.trim() || draft.last_name.trim());
    const usableContacts = editing ? [] : contacts.filter((contact) => contact.value.trim());
    if (!namesProvided && usableContacts.length === 0) { setError("Укажите имя или добавьте способ связи."); return; }
    const duplicateError = validateContactDrafts(usableContacts);
    if (duplicateError) { setError(duplicateError); return; }
    if (!editing && !confirmDuplicates) {
      try {
        const candidates = (await Promise.all(usableContacts.map((contact) => findPotentialDuplicates(contact)))).flat();
        const unique = [...new Map(candidates.map((candidate) => [candidate.id, candidate])).values()];
        if (unique.length) { setPossibleDuplicates(unique); return; }
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось проверить совпадения."); return; }
    }
    setSaving(true);
    try {
      if (editing && clientId) {
        await updateClient(clientId, draft);
        navigate(`/clients/${clientId}`);
      } else {
        const id = await createClient(draft, contacts);
        navigate(`/clients/${id}`);
      }
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось сохранить клиента."); }
    finally { setSaving(false); }
  }

  if (loading) return <div className="loading-panel" role="status">Загрузка карточки…</div>;
  return <section className="feature-page narrow-page" aria-labelledby="client-form-title">
    <div className="page-head feature-head"><div><p className="eyebrow">КЛИЕНТЫ</p><h1 id="client-form-title">{editing ? "Изменить карточку" : "Новый клиент"}</h1></div><Link className="text-link" to={clientId ? `/clients/${clientId}` : "/clients"}>← Назад</Link></div>
    {error && <Message kind="error">{error}</Message>}
    {possibleDuplicates.length > 0 && <div className="duplicate-warning" role="alert"><strong>Найдены похожие клиенты</strong><p>Сравните карточки. Автоматического объединения не будет.</p><ul>{possibleDuplicates.map((client) => <li key={client.id}><Link to={`/clients/${client.id}`}>{client.client_reference} · {fullName(client)}{client.city ? ` · ${client.city}` : ""}</Link></li>)}</ul><div className="inline-actions"><button className="secondary" type="button" onClick={() => { setPossibleDuplicates([]); setConfirmDuplicates(false); }}>Проверить совпадения</button><button className="primary" type="button" onClick={() => { setConfirmDuplicates(true); setPossibleDuplicates([]); }}>Создать отдельно, без объединения</button></div></div>}
    <form className="panel feature-form" onSubmit={onSubmit}>
      <div className="form-section"><h2>Данные клиента</h2><p className="muted">Имя или контакт обязателен. Остальные данные можно добавить позже.</p><ClientFields value={draft} onChange={setDraft} allowWorkflowChange={!editing} /></div>
      {!editing && <ContactRows contacts={contacts} onChange={setContacts} />}
      <div className="form-actions"><Link className="secondary button-link" to={clientId ? `/clients/${clientId}` : "/clients"}>Отмена</Link><button className="primary" disabled={saving}>{saving ? "Сохранение…" : editing ? "Сохранить изменения" : "Создать клиента"}</button></div>
    </form>
  </section>;
}

export function ClientDetailPage() {
  const { clientId = "" } = useParams();
  const [client, setClient] = useState<ClientRecord | null>(null);
  const [contacts, setContacts] = useState<ClientContact[]>([]);
  const [leads, setLeads] = useState<{ id: string; source: string | null; inquiry: string; status: string; created_at: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [contactOpen, setContactOpen] = useState(false);
  const [newContact, setNewContact] = useState<ContactDraft>({ kind: "phone", value: "", label: "", is_primary: false });
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [savingContact, setSavingContact] = useState(false);
  const [editingContactId, setEditingContactId] = useState<string | null>(null);
  const [editingContact, setEditingContact] = useState<ContactDraft>({ kind: "phone", value: "", label: "", is_primary: false });

  async function refresh() {
    const [record, methods, requests] = await Promise.all([getClient(clientId), getClientContacts(clientId), getClientLeads(clientId)]);
    setClient(record); setContacts(methods); setLeads(requests as typeof leads);
  }
  useEffect(() => {
    let current = true;
    void Promise.all([getClient(clientId), getClientContacts(clientId), getClientLeads(clientId)])
      .then(([record, methods, requests]) => { if (current) { setClient(record); setContacts(methods); setLeads(requests as typeof leads); } })
      .catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : "Не удалось открыть карточку клиента."); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [clientId]);

  async function handleArchive() {
    if (!client) return;
    const action = client.status === "archived";
    if (!window.confirm(action ? "Вернуть клиента из архива?" : "Переместить клиента в архив? Карточка и история сохранятся.")) return;
    try { await archiveClient(client.id, action); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось изменить статус клиента."); }
  }

  async function handleAddContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!allowDuplicate) {
      try {
        const candidates = await findPotentialDuplicates(newContact, clientId);
        if (candidates.length) { setDuplicates(candidates); return; }
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось проверить совпадения."); return; }
    }
    setSavingContact(true);
    try { await addClientContact(clientId, newContact); setNewContact({ kind: "phone", value: "", label: "", is_primary: false }); setDuplicates([]); setAllowDuplicate(false); setContactOpen(false); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось добавить контакт."); }
    finally { setSavingContact(false); }
  }

  async function handlePrimary(contact: ClientContact) {
    try { await updateClientContact(contact.id, { is_primary: true }); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось изменить основной контакт."); }
  }

  async function handleUpdateContact(contactId: string, event?: FormEvent<HTMLFormElement>, keepSeparate = false) {
    event?.preventDefault();
    if (!contactId) return;
    setError("");
    const normalized = normalizeContactValue(editingContact.kind, editingContact.value);
    if (contacts.some((method) => method.id !== contactId && method.kind === editingContact.kind && method.normalized_value === normalized)) {
      setError("У этого клиента уже есть такой нормализованный контакт этого типа.");
      return;
    }
    if (!keepSeparate) {
      try {
        const candidates = await findPotentialDuplicates(editingContact, clientId);
        if (candidates.length) { setDuplicates(candidates); return; }
      } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось проверить совпадения."); return; }
    }
    setSavingContact(true);
    try { await updateClientContact(contactId, editingContact); setEditingContactId(null); setDuplicates([]); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось обновить контакт."); }
    finally { setSavingContact(false); }
  }

  if (loading) return <div className="loading-panel" role="status">Загрузка карточки клиента…</div>;
  if (!client) return <section className="feature-page"><Message kind="error">{error || "Клиент не найден."}</Message><Link to="/clients" className="text-link">← К списку клиентов</Link></section>;
  return <section className="feature-page" aria-labelledby="client-detail-title">
    <div className="page-head feature-head"><div><p className="eyebrow">{client.client_reference} · КАРТОЧКА КЛИЕНТА</p><h1 id="client-detail-title">{fullName(client)}</h1><p className="muted">{[client.city, client.country].filter(Boolean).join(", ") || "Место проживания не указано"}</p></div><div className="inline-actions"><Link className="secondary button-link" to="/clients">К списку</Link><Link className="primary button-link" to={`/clients/${client.id}/edit`}>Изменить</Link><button className="secondary" onClick={() => void handleArchive()}>{client.status === "archived" ? "Вернуть из архива" : "Архивировать"}</button></div></div>
    {error && <Message kind="error">{error}</Message>}
    <div className="detail-grid">
      <section className="panel detail-panel"><div className="section-heading"><h2>Сведения</h2><span className={`status-pill status-${client.status}`}>{STATUS_LABELS[client.status]}</span></div><dl className="detail-list">
        <div><dt>Имя латиницей</dt><dd>{client.latin_name || "—"}</dd></div><div><dt>Основной канал</dt><dd>{client.preferred_channel ? KIND_LABELS[client.preferred_channel] : "Не выбран"}</dd></div>
        <div><dt>Источник</dt><dd>{client.source || "—"}</dd></div><div><dt>Рекомендация</dt><dd>{client.referral || "—"}</dd></div>
        <div><dt>Первое обращение</dt><dd>{displayDate(client.first_contact_at)}</dd></div><div><dt>Последний контакт</dt><dd>{displayDate(client.last_contact_at)}</dd></div><div><dt>Следующее напоминание</dt><dd>{displayDate(client.next_follow_up_at)}</dd></div>
      </dl>{client.inquiry_description && <div className="text-block"><h3>Цель обращения</h3><p>{client.inquiry_description}</p></div>}{client.internal_notes && <div className="text-block"><h3>Внутренние заметки</h3><p>{client.internal_notes}</p></div>}</section>
      <section className="panel detail-panel"><div className="section-heading"><h2>Контакты</h2><button className="secondary" onClick={() => setContactOpen((open) => !open)}>{contactOpen ? "Закрыть" : "＋ Добавить"}</button></div>
        {contacts.length === 0 ? <div className="empty-state compact-empty"><p>Контакты пока не добавлены.</p></div> : <ul className="contact-list">{contacts.map((contact) => { const href = contactHref(contact.kind, contact.value); return <li key={contact.id}>
          {editingContactId === contact.id ? <form className="inline-form" onSubmit={(event) => void handleUpdateContact(contact.id, event)}><label><span>Канал</span><select value={editingContact.kind} onChange={(event) => setEditingContact({ ...editingContact, kind: event.target.value as ContactKind })}>{CONTACT_KINDS.map((kind) => <option value={kind} key={kind}>{KIND_LABELS[kind]}</option>)}</select></label><label><span>Контакт</span><input required maxLength={500} value={editingContact.value} onChange={(event) => setEditingContact({ ...editingContact, value: event.target.value })}/></label><label><span>Подпись</span><input maxLength={100} value={editingContact.label ?? ""} onChange={(event) => setEditingContact({ ...editingContact, label: event.target.value })}/></label><label className="checkbox-label"><input type="checkbox" checked={Boolean(editingContact.is_primary)} onChange={(event) => setEditingContact({ ...editingContact, is_primary: event.target.checked })}/><span>Основной контакт</span></label>{duplicates.length > 0 && <div className="duplicate-warning" role="alert"><p>Этот контакт встречается у других клиентов.</p>{duplicates.map(candidate => <p key={candidate.id}><Link to={`/clients/${candidate.id}`}>{candidate.client_reference} · {fullName(candidate)}</Link></p>)}<button className="secondary" type="button" onClick={() => void handleUpdateContact(contact.id, undefined, true)}>Сохранить отдельно</button></div>}<div className="inline-actions"><button className="primary" disabled={savingContact}>Сохранить</button><button className="secondary" type="button" onClick={() => { setEditingContactId(null); setDuplicates([]); }}>Отмена</button></div></form> : <><div><span className="reference">{KIND_LABELS[contact.kind]}{contact.label ? ` · ${contact.label}` : ""}</span><strong>{href ? <a href={href} target={href.startsWith("http") ? "_blank" : undefined} rel={href.startsWith("http") ? "noreferrer noopener" : undefined}>{contact.value}</a> : contact.value}</strong></div>
          <div className="contact-actions">{contact.is_primary ? <span className="status-pill status-active">Основной</span> : <button className="text-link" onClick={() => void handlePrimary(contact)}>Сделать основным</button>}<button className="text-link" type="button" onClick={() => { setEditingContactId(contact.id); setEditingContact({ kind: contact.kind, value: contact.value, label: contact.label ?? "", is_primary: contact.is_primary }); setDuplicates([]); }}>Изменить</button></div></>}
        </li>; })}</ul>}
        {contactOpen && <form className="inline-form" onSubmit={handleAddContact}><label><span>Канал</span><select value={newContact.kind} onChange={(event) => setNewContact({ ...newContact, kind: event.target.value as ContactKind })}>{CONTACT_KINDS.map((kind) => <option value={kind} key={kind}>{KIND_LABELS[kind]}</option>)}</select></label><label><span>Контакт</span><input required maxLength={500} value={newContact.value} onChange={(event) => setNewContact({ ...newContact, value: event.target.value })} /></label><label><span>Подпись</span><input maxLength={100} value={newContact.label ?? ""} onChange={(event) => setNewContact({ ...newContact, label: event.target.value })} /></label><label className="checkbox-label"><input type="checkbox" checked={Boolean(newContact.is_primary)} onChange={(event) => setNewContact({ ...newContact, is_primary: event.target.checked })} /><span>Основной контакт</span></label>
          {duplicates.length > 0 && <div className="duplicate-warning" role="alert"><p>Контакт найден у других клиентов. Это может быть общий номер. Объединения не произойдёт.</p><ul>{duplicates.map((candidate) => <li key={candidate.id}><Link to={`/clients/${candidate.id}`}>{candidate.client_reference} · {fullName(candidate)}</Link></li>)}</ul><button className="primary" type="button" onClick={() => { setAllowDuplicate(true); setDuplicates([]); }}>Добавить отдельно</button></div>}
          <button className="primary" disabled={savingContact}>{savingContact ? "Добавление…" : "Сохранить контакт"}</button>
        </form>}
      </section>
    </div>
    <section className="panel detail-panel"><div className="section-heading"><h2>Входящие запросы</h2><Link className="text-link" to={`/inquiries/new?client=${client.id}`}>＋ Новый запрос</Link></div>{leads.length ? <ul className="simple-list">{leads.map((lead) => <li key={lead.id}><Link to={`/inquiries/${lead.id}`}><strong>{lead.inquiry || "Запрос без описания"}</strong><span>{lead.source || "Источник не указан"} · {displayDate(lead.created_at)}</span></Link><span className="status-pill">{lead.status}</span></li>)}</ul> : <p className="muted">Обращений пока нет.</p>}</section>
    <div className="future-sections" aria-label="Будущие разделы карточки"><section className="panel"><h2>Заказы и услуги</h2><p className="muted">Заказы будут связаны с этой карточкой отдельным модулем.</p></section><section className="panel"><h2>Документы и финансы</h2><p className="muted">Документы, платежи и расходы появятся в связанных разделах.</p></section><section className="panel"><h2>Активность</h2><p className="muted">История контактов и действий будет объединена в ленту активности.</p></section></div>
  </section>;
}
