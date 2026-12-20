import { useEffect, useState, type ChangeEvent } from "react";
import { archiveClientDocument, cleanupStaleClientDocumentUpload, createClientDocumentSignedUrl, getClientDocuments, uploadClientDocument, type ClientDocument } from "./documents-api";
import { validateDocumentFile, type DocumentCategory } from "./document-validation";

const categoryLabels: Record<DocumentCategory, string> = {
  identity: "Удостоверение личности",
  civil_record: "Актовая запись",
  correspondence: "Переписка",
  payment_evidence: "Подтверждение оплаты",
  other: "Другое",
};
const categoryNames = Object.keys(categoryLabels) as DocumentCategory[];
const formatSize = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} КБ` : `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
const formatDate = (value: string | null) => value ? new Intl.DateTimeFormat("ru-RU", { dateStyle: "medium", timeZone: "Europe/Chisinau" }).format(new Date(value)) : "—";

export function DocumentsPanel({ clientId, archivedClient }: { clientId: string; archivedClient: boolean }) {
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [category, setCategory] = useState<DocumentCategory>("civil_record");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryTarget, setRetryTarget] = useState<ClientDocument | null>(null);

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

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const contentType = await validateDocumentFile(file);
      if (retryTarget && (retryTarget.original_filename !== file.name || retryTarget.content_type !== contentType || retryTarget.byte_size !== file.size)) {
        throw new Error("Для безопасного повтора выберите тот же файл, тип и размер.");
      }
      await uploadClientDocument(clientId, retryTarget?.category ?? category, file, contentType, retryTarget?.request_id);
      setRetryTarget(null);
      await refresh(); setNotice("Документ загружен в закрытое хранилище.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось загрузить документ.");
      void refresh().catch(() => undefined);
    } finally { setBusy(false); }
  }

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

  async function archive(document: ClientDocument) {
    if (!window.confirm("Скрыть документ из активного списка? Исходный файл останется в закрытом хранилище.")) return;
    setBusy(true); setError(""); setNotice("");
    try { await archiveClientDocument(document.id); await refresh(); setNotice("Документ перемещён в архив без удаления файла."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось архивировать документ."); }
    finally { setBusy(false); }
  }

  async function cleanup(document: ClientDocument) {
    if (!window.confirm("Очистить только незавершённую загрузку старше 24 часов? Принятые и архивные документы не затрагиваются.")) return;
    setBusy(true); setError(""); setNotice("");
    try { await cleanupStaleClientDocumentUpload(document); await refresh(); setNotice("Очистка незавершённой загрузки выполнена."); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось очистить незавершённую загрузку."); }
    finally { setBusy(false); }
  }

  return <section className="panel document-panel" aria-labelledby="documents-heading">
    <div className="section-heading"><div><h2 id="documents-heading">Документы клиента</h2><p className="muted">Закрытое хранилище · PDF, JPEG, PNG · до 25 МБ</p></div></div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
    {notice && <p className="notice" role="status">{notice}</p>}
    <form className="document-upload" onSubmit={event => event.preventDefault()}>
      <label><span>Категория</span><select value={category} onChange={event => setCategory(event.target.value as DocumentCategory)}>{categoryNames.map(value => <option key={value} value={value}>{categoryLabels[value]}</option>)}</select></label>
      <label className="document-file-label"><span>{retryTarget ? "Выберите исходный файл для повтора" : "Добавить файл"}</span><input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" disabled={busy || archivedClient} onChange={event => void upload(event)}/></label>
    </form>
    {archivedClient && <p className="muted">Для архивного клиента загрузка отключена.</p>}
    {loading ? <p className="loading-panel" role="status">Загрузка документов…</p> : documents.length === 0 ? <div className="empty-state compact-empty"><strong>Документов пока нет</strong><span>Добавленные файлы будут доступны только администраторам с подтверждённой MFA.</span></div> : <ul className="document-list">{documents.map(document => <li key={document.id} className={document.status === "archived" ? "document-archived" : undefined}>
      <div className="document-description"><strong>{document.original_filename}</strong><span>{categoryLabels[document.category]} · {formatSize(document.byte_size)} · {formatDate(document.uploaded_at)}</span>{document.sha256 && <small>SHA-256: {document.sha256}</small>}</div>
      <div className="inline-actions">{document.status === "available" ? <><button className="secondary" type="button" disabled={busy} onClick={() => void download(document)}>Скачать</button><button className="text-link" type="button" disabled={busy} onClick={() => void archive(document)}>В архив</button></> : document.status === "archived" ? <span className="status-pill status-archived">В архиве</span> : <><span className="status-pill status-pending">{document.status === "failed" ? "Загрузка не завершена" : "Загрузка выполняется"}</span><button className="secondary" type="button" disabled={busy || archivedClient} onClick={() => setRetryTarget(document)}>Повторить</button><button className="text-link" type="button" disabled={busy} onClick={() => void cleanup(document)}>Очистить после 24 ч.</button></>}</div>
    </li>)}</ul>}
    <p className="fine">Файлы не доступны по публичной ссылке. Постоянное удаление из CRM недоступно.</p>
  </section>;
}
