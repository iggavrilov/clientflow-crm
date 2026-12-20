import { useEffect, useState, type ChangeEvent } from "react";
import { createClientDocumentSignedUrl, getClientDocuments, getDocumentsForAssociationTarget, setClientDocumentAssociation, uploadClientDocument, type ClientDocument } from "./documents-api";
import { validateDocumentFile } from "./document-validation";
import { DocumentViewer } from "./DocumentViewer";

type TargetType = "service" | "expense" | "payment";

export function AssociatedDocuments({ clientId, targetType, targetId, disabled = false }: { clientId: string; targetType: TargetType; targetId: string; disabled?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [available, setAvailable] = useState<ClientDocument[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [preview, setPreview] = useState<ClientDocument | null>(null);
  const [progress, setProgress] = useState<{ name: string; percent: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function refresh() {
    const [linked, clientDocuments] = await Promise.all([getDocumentsForAssociationTarget(clientId, targetType, targetId), getClientDocuments(clientId)]);
    setDocuments(linked);
    setAvailable(clientDocuments.filter(document => document.status === "available" && !linked.some(item => item.id === document.id)));
  }

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    void Promise.all([getDocumentsForAssociationTarget(clientId, targetType, targetId), getClientDocuments(clientId)])
      .then(([linked, all]) => { if (active) { setDocuments(linked); setAvailable(all.filter(document => document.status === "available" && !linked.some(item => item.id === document.id))); } })
      .catch(() => { if (active) setError("Не удалось загрузить вложения."); });
    return () => { active = false; };
  }, [clientId, targetId, targetType, expanded]);

  async function attach(documentId: string) {
    setBusy(true); setError("");
    try { await setClientDocumentAssociation(documentId, targetType, targetId, true); await refresh(); setSelectedId(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось прикрепить документ."); }
    finally { setBusy(false); }
  }

  async function remove(documentId: string) {
    setBusy(true); setError("");
    try { await setClientDocumentAssociation(documentId, targetType, targetId, false); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось убрать связь."); }
    finally { setBusy(false); }
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    setBusy(true); setError(""); setProgress({ name: file.name, percent: 0 });
    try {
      const contentType = await validateDocumentFile(file);
      const documentId = await uploadClientDocument(clientId, "other", file, contentType, crypto.randomUUID(), (loaded: number, total: number) => setProgress({ name: file.name, percent: total ? Math.round(loaded * 100 / total) : 0 }));
      await setClientDocumentAssociation(documentId, targetType, targetId, true);
      await refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось проверить и прикрепить файл."); }
    finally { setBusy(false); setProgress(null); }
  }

  async function download(document: ClientDocument) {
    try { const url = await createClientDocumentSignedUrl(document.id); const anchor = window.document.createElement("a"); anchor.href = url; anchor.download = document.original_filename; anchor.rel = "noopener noreferrer"; window.document.body.append(anchor); anchor.click(); anchor.remove(); }
    catch { setError("Документ недоступен для скачивания."); }
  }

  return <details className="associated-documents" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary>Документы ({documents.length})</summary>
    {expanded && <div className="associated-documents-content">
      {documents.length ? <ul className="associated-document-list">{documents.map(document => <li key={document.id}><span><strong>{document.title}</strong><small>{document.original_filename} · {document.status === "archived" ? "В архиве" : `${Math.ceil(document.byte_size / 1024)} КБ`}</small></span><div className="inline-actions">{document.status === "available" && <><button type="button" className="text-link" onClick={() => setPreview(document)}>Просмотр / печать</button><button type="button" className="text-link" onClick={() => void download(document)}>Скачать</button></>}<button type="button" className="text-link" disabled={busy || disabled} onClick={() => void remove(document.id)}>Убрать связь</button></div></li>)}</ul> : <p className="muted">Прикреплённых документов нет.</p>}
      <label><span>Прикрепить существующий файл</span><select value={selectedId} disabled={busy || disabled} onChange={event => setSelectedId(event.target.value)}><option value="">Выберите документ</option>{available.map(document => <option key={document.id} value={document.id}>{document.title} · {document.original_filename}</option>)}</select></label>
      <button type="button" className="secondary" disabled={busy || disabled || !selectedId} onClick={() => void attach(selectedId)}>Прикрепить выбранный</button>
      <label className="secondary button-link"><span>{busy ? "Проверка и загрузка…" : "Загрузить новый файл и прикрепить"}<small>PDF, JPEG или PNG, до 25 МиБ</small></span><input type="file" accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png" disabled={busy || disabled} onChange={event => void upload(event)}/></label>
      {progress && <p role="status">Загружаем {progress.name}: {progress.percent}%</p>}{error && <p className="notice notice-error" role="alert">{error}</p>}
    </div>}
    {preview && <DocumentViewer document={preview} onClose={() => setPreview(null)}/>}
  </details>;
}
