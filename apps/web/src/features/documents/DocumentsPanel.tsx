import { useEffect, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { archiveClientDocument, cleanupStaleClientDocumentUpload, createCustomDocumentCategory, createClientDocumentSignedUrl, getClientDocumentAssociationOptions, getDocumentAssociations, getClientDocuments, getCustomDocumentCategories, getOwnerDocumentStorageSummary, setClientDocumentAssociation, updateClientDocumentMetadata, uploadClientDocument, CLIENT_DOCUMENTS_CHANGED_EVENT, type ClientDocument, type CustomDocumentCategory, type OwnerDocumentStorageSummary } from "./documents-api";
import { validateDocumentFile, type DocumentCategory } from "./document-validation";
import { DocumentViewer } from "./DocumentViewer";
import { formatCleanupPendingNotice } from "./cleanup-cooldown";

const categoryLabels: Record<DocumentCategory, string> = {
  personal_documents: "Личные документы",
  birth_certificates: "Свидетельства о рождении",
  marriage_certificates: "Свидетельства о браке",
  death_certificates: "Свидетельства о смерти",
  archival_certificates: "Архивные сертификаты",
  archival_extracts: "Архивные выписки",
  apostilles: "Апостили",
  translations: "Переводы",
  powers_of_attorney: "Доверенности",
  applications_requests: "Заявления и запросы",
  receipts: "Квитанции",
  official_responses: "Официальные ответы",
  genealogy: "Генеалогические документы",
  client_photo: "Фотография клиента",
  custom: "Пользовательская категория",
  other: "Другое",
};
const categoryNames = Object.keys(categoryLabels) as DocumentCategory[];
const STORAGE_BUDGET_BYTES = 1024 * 1024 * 1024;
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} КБ` : `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
const formatDate = (value: string | null) => value ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "Europe/Chisinau" }).format(new Date(value)) : "—";

export function DocumentsPanel({ clientId, archivedClient }: { clientId: string; archivedClient: boolean }) {
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [category, setCategory] = useState<DocumentCategory>("personal_documents");
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [customCategories, setCustomCategories] = useState<CustomDocumentCategory[]>([]);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryTarget, setRetryTarget] = useState<ClientDocument | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ index: number; total: number; name: string; percent: number } | null>(null);
  const [preview, setPreview] = useState<ClientDocument | null>(null);
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("newest");
  const [ownerStorage, setOwnerStorage] = useState<OwnerDocumentStorageSummary | null>(null);
  const [ownerStorageError, setOwnerStorageError] = useState("");
  const [budgetGiB, setBudgetGiB] = useState(() => {
    const stored = Number(localStorage.getItem("archiveflow-document-budget-gib"));
    return Number.isFinite(stored) && stored >= 0.1 && stored <= 1000 ? stored : 1;
  });

  async function refresh() {
    setDocuments(await getClientDocuments(clientId));
  }
  useEffect(() => {
    let active = true;
    void getClientDocuments(clientId).then(value => { if (active) setDocuments(value); })
      .catch(() => { if (active) setError("Не удалось загрузить документы. Проверьте подключение и уровень MFA."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [clientId]);
  useEffect(() => {
    function handleDocumentChange(event: Event) {
      const changedClientId = (event as CustomEvent<{ clientId?: string }>).detail?.clientId;
      if (changedClientId !== clientId) return;
      void getClientDocuments(clientId).then(setDocuments).catch(() => setError("Не удалось обновить список документов клиента."));
      void getOwnerDocumentStorageSummary().then(setOwnerStorage).catch(() => setOwnerStorageError("Не удалось обновить расчёт использования места."));
    }
    window.addEventListener(CLIENT_DOCUMENTS_CHANGED_EVENT, handleDocumentChange);
    return () => window.removeEventListener(CLIENT_DOCUMENTS_CHANGED_EVENT, handleDocumentChange);
  }, [clientId]);
  useEffect(() => { void getCustomDocumentCategories().then(setCustomCategories).catch(() => setError("Не удалось загрузить пользовательские категории.")); }, []);
  useEffect(() => { localStorage.setItem("archiveflow-document-budget-gib", String(budgetGiB)); }, [budgetGiB]);
  useEffect(() => { let active = true; void getOwnerDocumentStorageSummary().then(value => { if (active) setOwnerStorage(value); }).catch(() => { if (active) setOwnerStorageError("Не удалось загрузить расчёт по клиентам с доступом."); }); return () => { active = false; }; }, [clientId]);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!files.length) return;
    if (retryTarget && files.length !== 1) { setError("Для повтора выберите один исходный файл."); return; }
    await uploadFiles(files, retryTarget);
  }

  async function uploadFiles(files: File[], retry: ClientDocument | null = null) {
    setBusy(true); setError(""); setNotice("");
    let completed = 0;
    const failures: string[] = [];
    if (!retry && category === "custom" && !categoryId) { setBusy(false); setError("Выберите пользовательскую категорию."); return; }
    try {
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index]!;
        try {
          const contentType = await validateDocumentFile(file);
          if (retry && (retry.original_filename !== file.name || retry.content_type !== contentType || retry.byte_size !== file.size)) {
            throw new Error("Для безопасного повтора выберите тот же файл, тип и размер.");
          }
          setUploadProgress({ index: index + 1, total: files.length, name: file.name, percent: 0 });
          await uploadClientDocument(clientId, retry?.category ?? category, file, contentType, retry?.request_id, (loaded, total) => {
            setUploadProgress({ index: index + 1, total: files.length, name: file.name, percent: Math.round((loaded / Math.max(total, 1)) * 100) });
          }, retry?.custom_category_id ?? categoryId);
          completed += 1;
          if (retry) setRetryTarget(null);
        } catch (reason) {
          failures.push(`${file.name}: ${reason instanceof Error ? reason.message : "Не удалось загрузить файл."}`);
        }
      }
      await refresh();
      if (failures.length) setError(failures.join("\n"));
      if (completed) setNotice(`Проверено и принято файлов: ${completed}.`);
    } catch { setError("Не удалось обновить список файлов."); }
    finally { setUploadProgress(null); setBusy(false); }
  }

  function dropFiles(event: DragEvent<HTMLDivElement>) {
    event.preventDefault(); setDragging(false);
    const files = Array.from(event.dataTransfer.files);
    if (files.length) void uploadFiles(files);
  }

  const visibleDocuments = documents.filter(document => (filter === "all" || document.status === filter)
    && `${document.original_filename} ${categoryLabels[document.category]}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()))
    .sort((left, right) => sort === "name" ? left.original_filename.localeCompare(right.original_filename, "ru") : sort === "size" ? right.byte_size - left.byte_size : new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
  const acceptedBytes = documents.filter(document => document.status === "available").reduce((sum, document) => sum + document.byte_size, 0);
  const archivedBytes = documents.filter(document => document.status === "archived").reduce((sum, document) => sum + document.byte_size, 0);
  const pendingBytes = documents.filter(document => document.status === "uploading" || document.status === "failed").reduce((sum, document) => sum + document.byte_size, 0);
  const estimatedBytes = acceptedBytes + archivedBytes + pendingBytes;
  const storageBudgetBytes = budgetGiB * STORAGE_BUDGET_BYTES;
  const budgetPercent = Math.min(100, estimatedBytes / storageBudgetBytes * 100);
  const ownerEstimatedBytes = ownerStorage ? ownerStorage.activeBytes + ownerStorage.archivedBytes + ownerStorage.incompleteBytes : 0;
  const ownerBudgetPercent = Math.min(100, ownerEstimatedBytes / storageBudgetBytes * 100);
  const budgetWarning = budgetPercent >= 95 ? "Почти исчерпан заданный бюджет (95%)." : budgetPercent >= 85 ? "Высокое использование заданного бюджета (85%)." : budgetPercent >= 70 ? "Использовано 70% заданного бюджета." : "";
  const ownerBudgetWarning = ownerBudgetPercent >= 95 ? "Почти исчерпан заданный бюджет (95%)." : ownerBudgetPercent >= 85 ? "Высокое использование заданного бюджета (85%)." : ownerBudgetPercent >= 70 ? "Использовано 70% заданного бюджета." : "";

  async function download(document: ClientDocument) {
    setBusy(true); setError(""); setNotice("");
    try {
      const signedUrl = await createClientDocumentSignedUrl(document.id);
      const link = window.document.createElement("a");
      link.href = signedUrl; link.download = document.original_filename; link.rel = "noopener noreferrer"; link.target = "_blank";
      window.document.body.append(link); link.click(); link.remove();
      setNotice("Подготовлена временная ссылка, действующая одну минуту.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось подготовить скачивание.");
    } finally { setBusy(false); }
  }

  async function archive(document: ClientDocument, archived = true) {
    if (!window.confirm(archived ? "Скрыть документ из активного списка? Исходный файл останется в закрытом хранилище." : "Восстановить документ в активный список?")) return;
    setBusy(true); setError(""); setNotice("");
    try { await archiveClientDocument(document.id, archived); await refresh(); setNotice(archived ? "Документ перемещён в архив без удаления файла." : "Документ восстановлен."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось изменить состояние документа."); }
    finally { setBusy(false); }
  }

  async function cleanup(document: ClientDocument) {
    if (!window.confirm("Очистить только незавершённую загрузку старше 24 часов? Принятые и архивные документы не затрагиваются.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await cleanupStaleClientDocumentUpload(document);
      await refresh();
      setNotice(result.cleaned ? "Очистка незавершённой загрузки выполнена." : formatCleanupPendingNotice(result.eligibleAt));
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось очистить незавершённую загрузку."); }
    finally { setBusy(false); }
  }

  async function addCategory() {
    try {
      await createCustomDocumentCategory(newCategoryName);
      const updated = await getCustomDocumentCategories(); setCustomCategories(updated); setNewCategoryName(""); setCategory("custom");
      const created = updated.find(item => item.name.toLocaleLowerCase() === newCategoryName.trim().toLocaleLowerCase());
      setCategoryId(created?.id ?? null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось создать категорию."); }
  }

  const categoryName = (value: DocumentCategory, customId: string | null) => value === "custom" ? customCategories.find(item => item.id === customId)?.name ?? "Пользовательская категория" : categoryLabels[value];

  return <section className="panel document-panel" aria-labelledby="documents-heading">
    <div className="section-heading"><div><h2 id="documents-heading">Документы клиента</h2><p className="muted">Закрытое хранилище · PDF, JPEG, PNG · до 25 МБ</p></div></div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <form className="document-upload" onSubmit={event => event.preventDefault()}>
      <label><span>Категория</span><select value={category} disabled={Boolean(retryTarget)} onChange={event => { const next = event.target.value as DocumentCategory; setCategory(next); if (next !== "custom") setCategoryId(null); }}>{categoryNames.map(value => <option key={value} value={value}>{categoryLabels[value]}</option>)}<option value="custom">Пользовательская категория</option></select></label>
      <div className={`document-dropzone ${dragging ? "document-dropzone-active" : ""}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={dropFiles}>
        <label className="document-file-label"><span>{retryTarget ? "Выберите исходный файл для повтора" : "Добавить файлы или перетащить сюда"}</span><input type="file" multiple={!retryTarget} accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" disabled={busy || archivedClient} onChange={event => void upload(event)}/></label>
        <small>Каждый файл загружается и проверяется отдельно. До завершения проверки он недоступен для просмотра.</small>
      </div>
    </form>
    {category === "custom" && !retryTarget && <div className="document-custom-category"><label><span>Ваша категория</span><select value={categoryId ?? ""} onChange={event => setCategoryId(event.target.value || null)}><option value="">Выберите категорию</option>{customCategories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><span>Добавить категорию</span><input maxLength={80} value={newCategoryName} onChange={event => setNewCategoryName(event.target.value)}/></label><button type="button" className="secondary" disabled={!newCategoryName.trim()} onClick={() => void addCategory()}>Сохранить категорию</button></div>}
    {uploadProgress && <div className="document-progress" role="status"><span>Файл {uploadProgress.index} из {uploadProgress.total}: {uploadProgress.name} · {uploadProgress.percent}%</span><progress max={100} value={uploadProgress.percent}/></div>}
    <section className="document-capacity" aria-label="Расчёт использования места CRM"><div><strong>Расчёт CRM по этому клиенту</strong><span>{documents.filter(document => document.status === "available" || document.status === "archived").length} принятых файлов · активные {formatSize(acceptedBytes)} · архив {formatSize(archivedBytes)}</span><span>Ожидают или не завершены: {formatSize(pendingBytes)}</span></div><div><label><span>Бюджет для предупреждений (ГиБ)</span><input type="number" min="0.1" max="1000" step="0.1" value={budgetGiB} onChange={event => setBudgetGiB(Math.min(1000, Math.max(0.1, Number(event.target.value) || 0.1)))}/></label><span>Остаток расчёта клиента: {formatSize(Math.max(0, storageBudgetBytes - estimatedBytes))}</span><progress max={100} value={budgetPercent}/>{budgetWarning && <span className="notice notice-warning" role="status">{budgetWarning}</span>}</div><small>Это метаданные файлов данного клиента. Это не измерение общего использования проекта Supabase.</small></section>
    <section className="document-capacity owner-document-capacity" aria-label="Расчёт использования места по всем доступным клиентам"><div><strong>CRM по клиентам с доступом</strong>{ownerStorage ? <><span>{ownerStorage.acceptedCount} принятых файлов · активные: {formatSize(ownerStorage.activeBytes)} ({ownerStorage.acceptedCount - ownerStorage.archivedCount})</span><span>Архив: {formatSize(ownerStorage.archivedBytes)} ({ownerStorage.archivedCount}) · ожидают/не завершены: {formatSize(ownerStorage.incompleteBytes)} ({ownerStorage.incompleteCount})</span></> : ownerStorageError ? <span role="alert" className="notice notice-error">{ownerStorageError}</span> : <span role="status">Расчёт списка документов…</span>}</div>{ownerStorage && <div><span>Остаток CRM-оценки: {formatSize(Math.max(0, storageBudgetBytes - ownerEstimatedBytes))} из {budgetGiB} ГиБ</span><progress max={100} value={ownerBudgetPercent}/>{ownerBudgetWarning && <span className="notice notice-warning" role="status">{ownerBudgetWarning}</span>}</div>}<small>Оценка учитывает только строки документов, видимые текущему владельцу CRM; она может не включать другие buckets и сиротские объекты Supabase Storage. Это не проектный счётчик провайдера. Порог предупреждения: 70%, 85%, 95%.</small></section>
    {archivedClient && <p className="muted">Для архивного клиента загрузка отключена.</p>}
    {documents.length > 0 && <div className="document-filters"><label><span>Поиск</span><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Название или имя файла"/></label><label><span>Состояние</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Все</option><option value="available">Доступные</option><option value="uploading">Загружаются</option><option value="failed">Не завершены</option><option value="archived">Архив</option></select></label><label><span>Сортировка</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="newest">Сначала новые</option><option value="name">По имени</option><option value="size">По размеру</option></select></label></div>}
    {loading ? <p className="loading-panel" role="status">Загрузка документов…</p> : visibleDocuments.length === 0 ? <div className="empty-state compact-empty"><strong>{documents.length ? "Документы не найдены" : "Документов пока нет"}</strong><span>Добавленные файлы будут доступны только администраторам с подтверждённой MFA.</span></div> : <ul className="document-list">{visibleDocuments.map(document => <li key={document.id} className={document.status === "archived" ? "document-archived" : undefined}>
      <div className="document-description"><strong>{document.title}</strong><span>{categoryName(document.category, document.custom_category_id)} · {document.original_filename} · {formatSize(document.byte_size)} · {formatDate(document.uploaded_at)}</span>{document.person_to_whom && <span>Лицо: {document.person_to_whom}</span>}{document.sha256 && <small>SHA-256: {document.sha256}</small>}</div>
      <div className="inline-actions">{document.status === "available" ? <><button className="secondary" type="button" disabled={busy} onClick={() => setPreview(document)}>Просмотр</button><button className="secondary" type="button" disabled={busy} onClick={() => void download(document)}>Скачать</button><button className="text-link" type="button" disabled={busy} onClick={() => void archive(document)}>В архив</button></> : document.status === "archived" ? <><span className="status-pill status-archived">В архиве</span><button className="text-link" type="button" disabled={busy || archivedClient} onClick={() => void archive(document, false)}>Восстановить</button></> : <><span className="status-pill status-pending">{document.status === "failed" ? "Загрузка не завершена · ожидает безопасной очистки" : "Загрузка выполняется"}</span><button className="secondary" type="button" disabled={busy || archivedClient} onClick={() => setRetryTarget(document)}>Повторить</button><button className="text-link" type="button" disabled={busy} onClick={() => void cleanup(document)}>{document.status === "failed" ? "Проверить очистку" : "Завершить или проверить очистку"}</button></>}</div>
      {document.status === "available" && <><details className="document-metadata"><summary>Изменить сведения</summary><DocumentMetadataEditor document={document} categories={customCategories} onSave={async value => { await updateClientDocumentMetadata(document, value); await refresh(); }}/></details><DocumentAssociations document={document} clientId={clientId}/></>}
    </li>)}</ul>}
    <p className="fine">Файлы не доступны по публичной ссылке. Постоянное удаление из CRM недоступно.</p>
    {preview && <DocumentViewer document={preview} onClose={() => setPreview(null)}/>}
  </section>;
}

function DocumentMetadataEditor({ document, categories, onSave }: { document: ClientDocument; categories: CustomDocumentCategory[]; onSave: (value: Pick<ClientDocument, "title" | "category" | "custom_category_id" | "description" | "person_to_whom" | "issuing_institution" | "document_number" | "issue_date" | "received_date" | "expiration_date" | "internal_comments">) => Promise<void> }) {
  const [title, setTitle] = useState(document.title); const [category, setCategory] = useState(document.category); const [categoryId, setCategoryId] = useState(document.custom_category_id);
  const [description, setDescription] = useState(document.description ?? ""); const [person, setPerson] = useState(document.person_to_whom ?? "");
  const [institution, setInstitution] = useState(document.issuing_institution ?? ""); const [number, setNumber] = useState(document.document_number ?? "");
  const [issue, setIssue] = useState(document.issue_date ?? ""); const [received, setReceived] = useState(document.received_date ?? ""); const [expiration, setExpiration] = useState(document.expiration_date ?? "");
  const [comments, setComments] = useState(document.internal_comments ?? ""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (category === "custom" && !categoryId) { setError("Выберите пользовательскую категорию."); return; } setBusy(true); setError(""); try { await onSave({ title, category, custom_category_id: categoryId, description: description || null, person_to_whom: person || null, issuing_institution: institution || null, document_number: number || null, issue_date: issue || null, received_date: received || null, expiration_date: expiration || null, internal_comments: comments || null }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось сохранить сведения."); } finally { setBusy(false); } }
  return <form className="document-metadata-form" onSubmit={event => void submit(event)}><label><span>Название</span><input required maxLength={160} value={title} onChange={event => setTitle(event.target.value)}/></label><label><span>Категория</span><select value={category} onChange={event => setCategory(event.target.value as DocumentCategory)}>{categoryNames.map(value => <option key={value} value={value}>{categoryLabels[value]}</option>)}<option value="custom">Пользовательская</option></select></label>{category === "custom" && <label><span>Пользовательская категория</span><select value={categoryId ?? ""} onChange={event => setCategoryId(event.target.value || null)}><option value="">Выберите</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}<label><span>Описание</span><textarea maxLength={2000} value={description} onChange={event => setDescription(event.target.value)}/></label><label><span>Относится к лицу</span><input maxLength={200} value={person} onChange={event => setPerson(event.target.value)}/></label><label><span>Выдавшее учреждение</span><input maxLength={200} value={institution} onChange={event => setInstitution(event.target.value)}/></label><label><span>Номер документа</span><input maxLength={120} value={number} onChange={event => setNumber(event.target.value)}/></label><label><span>Дата выдачи</span><input type="date" value={issue} onChange={event => setIssue(event.target.value)}/></label><label><span>Дата получения</span><input type="date" value={received} onChange={event => setReceived(event.target.value)}/></label><label><span>Срок действия</span><input type="date" value={expiration} onChange={event => setExpiration(event.target.value)}/></label><label><span>Внутренний комментарий</span><textarea maxLength={2000} value={comments} onChange={event => setComments(event.target.value)}/></label>{error && <p className="notice notice-error" role="alert">{error}</p>}<button className="secondary" disabled={busy}>{busy ? "Сохранение…" : "Сохранить сведения"}</button></form>;
}

function DocumentAssociations({ document, clientId }: { document: ClientDocument; clientId: string }) {
  const [options, setOptions] = useState<Awaited<ReturnType<typeof getClientDocumentAssociationOptions>> | null>(null);
  const [associations, setAssociations] = useState<Awaited<ReturnType<typeof getDocumentAssociations>>>([]);
  const [targetType, setTargetType] = useState<"service" | "expense" | "payment">("service");
  const [targetId, setTargetId] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false);
  async function refresh() { const [nextOptions, nextAssociations] = await Promise.all([getClientDocumentAssociationOptions(clientId), getDocumentAssociations(document.id)]); setOptions(nextOptions); setAssociations(nextAssociations); }
  useEffect(() => {
    let active = true;
    void Promise.all([getClientDocumentAssociationOptions(clientId), getDocumentAssociations(document.id)])
      .then(([nextOptions, nextAssociations]) => { if (active) { setOptions(nextOptions); setAssociations(nextAssociations); } })
      .catch(() => { if (active) setError("Не удалось загрузить связи документа."); });
    return () => { active = false; };
  }, [clientId, document.id]);
  const available = targetType === "service" ? options?.services.map(item => ({ id: item.id, label: `${item.item_reference} · ${item.title}` })) : targetType === "expense" ? options?.expenses.map(item => ({ id: item.id, label: `${item.expense_date} · ${item.description}` })) : options?.payments.map(item => ({ id: item.id, label: `${item.payment_date} · ${item.amount} ${item.currency}` }));
  async function change(type: "service" | "expense" | "payment", id: string, attached: boolean) { setBusy(true); setError(""); try { await setClientDocumentAssociation(document.id, type, id, attached); await refresh(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось изменить связь."); } finally { setBusy(false); } }
  return <details className="document-associations"><summary>Связанные услуги и финансы ({associations.length})</summary><div className="association-list">{associations.map(row => { const type = row.service_item_id ? "service" : row.expense_id ? "expense" : "payment"; const id = row.service_item_id ?? row.expense_id ?? row.payment_id!; const item = options?.[type === "service" ? "services" : type === "expense" ? "expenses" : "payments"].find(option => option.id === id); const label = type === "service" && item && "item_reference" in item ? `${item.item_reference} · ${item.title}` : type === "expense" && item && "description" in item ? item.description : type === "payment" && item && "amount" in item ? `${item.amount} ${item.currency} · ${item.payment_date}` : type; return <span key={row.id}>{label}<button type="button" className="text-link" disabled={busy} onClick={() => void change(type, id, false)}>Убрать связь</button></span>; })}</div><label><span>Добавить связь</span><select value={targetType} onChange={event => { setTargetType(event.target.value as typeof targetType); setTargetId(""); }}><option value="service">Услуга</option><option value="expense">Расход</option><option value="payment">Платёж</option></select></label><label><span>Запись</span><select value={targetId} onChange={event => setTargetId(event.target.value)}><option value="">Выберите</option>{available?.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label><button type="button" className="secondary" disabled={busy || !targetId} onClick={() => void change(targetType, targetId, true)}>Связать</button>{error && <p className="notice notice-error" role="alert">{error}</p>}</details>;
}
