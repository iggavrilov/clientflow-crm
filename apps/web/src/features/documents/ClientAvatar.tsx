import { useEffect, useState, type ChangeEvent } from "react";
import { createClientDocumentSignedUrl, getClientAvatar, notifyClientDocumentsChanged, setClientAvatar, uploadClientDocument } from "./documents-api";
import { validateDocumentFile } from "./document-validation";

export function ClientAvatar({ clientId, clientName, disabled }: { clientId: string; clientName: string; disabled: boolean }) {
  const [url, setUrl] = useState("");
  const [candidate, setCandidate] = useState<File | null>(null);
  const [candidateUrl, setCandidateUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true; let temporaryUrl = "";
    void getClientAvatar(clientId).then(async document => {
      if (!document || document.status !== "available") return;
      const signed = await createClientDocumentSignedUrl(document.id);
      const result = await fetch(signed, { cache: "no-store", credentials: "omit" });
      if (!result.ok) throw new Error("Фото недоступно.");
      const blob = await result.blob();
      if (active) { temporaryUrl = URL.createObjectURL(blob); setUrl(temporaryUrl); }
    }).catch(() => { if (active) setError("Не удалось загрузить фотографию клиента."); });
    return () => { active = false; if (temporaryUrl) URL.revokeObjectURL(temporaryUrl); };
  }, [clientId]);

  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => { if (candidateUrl) URL.revokeObjectURL(candidateUrl); }, [candidateUrl]);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null; event.target.value = "";
    if (!file) return;
    try {
      const type = await validateDocumentFile(file);
      if (type === "application/pdf") throw new Error("Для фотографии выберите JPEG или PNG.");
      setError("");
      if (candidateUrl) URL.revokeObjectURL(candidateUrl);
      setCandidate(file); setCandidateUrl(URL.createObjectURL(file));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Файл фотографии недопустим."); }
  }

  async function confirm() {
    if (!candidate) return;
    setBusy(true); setError("");
    try {
      const type = await validateDocumentFile(candidate);
      const documentId = await uploadClientDocument(clientId, "client_photo", candidate, type);
      await setClientAvatar(clientId, documentId);
      notifyClientDocumentsChanged(clientId);
      const urlResult = await createClientDocumentSignedUrl(documentId);
      const imageResponse = await fetch(urlResult, { cache: "no-store", credentials: "omit" });
      if (!imageResponse.ok) throw new Error("Фото загружено, но просмотр временно недоступен.");
      const newUrl = URL.createObjectURL(await imageResponse.blob());
      setUrl(newUrl);
      if (candidateUrl) URL.revokeObjectURL(candidateUrl);
      setCandidateUrl(""); setCandidate(null);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось сохранить фотографию."); }
    finally { setBusy(false); }
  }

  async function remove() {
    if (!window.confirm("Убрать фотографию из заголовка клиента? Принятый файл останется в закрытом хранилище.")) return;
    setBusy(true); setError("");
    try { await setClientAvatar(clientId, null); notifyClientDocumentsChanged(clientId); setUrl(""); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось убрать фотографию."); }
    finally { setBusy(false); }
  }

  const initials = clientName.trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toLocaleUpperCase("ru-RU") ?? "").join("");
  return <div className="client-avatar-control">
    {candidateUrl ? <img className="client-avatar" src={candidateUrl} alt="Предпросмотр фотографии клиента"/> : url ? <img className="client-avatar" src={url} alt={`Фотография клиента ${clientName}`}/> : <div className="client-avatar client-avatar-empty" aria-label="Фотография клиента не добавлена">{initials}</div>}
    <div className="client-avatar-actions"><label className="secondary button-link"><span>{candidate ? "Выбрать другое фото" : url ? "Заменить фото" : "Добавить фото"}</span><input type="file" accept="image/jpeg,image/png,.jpg,.jpeg,.png" disabled={busy || disabled} onChange={event => void choose(event)}/></label>{candidate && <button type="button" className="primary" disabled={busy} onClick={() => void confirm()}>{busy ? "Загрузка и проверка…" : "Подтвердить фото"}</button>}{url && !candidate && <button type="button" className="text-link" disabled={busy || disabled} onClick={() => void remove()}>Убрать фото</button>}</div>
    {error && <p className="notice notice-error" role="alert">{error}</p>}
  </div>;
}
