import { useEffect, useRef, useState } from "react";
import type { ClientDocument } from "./documents-api";
import { createClientDocumentSignedUrl } from "./documents-api";
import { documentImageDimensions, documentImageDimensionsAreSafe } from "./document-validation";

export function DocumentViewer({ document, onClose }: { document: ClientDocument; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const ignoredCloseEvents = useRef(0);
  const [objectUrl, setObjectUrl] = useState("");
  const [error, setError] = useState("");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => {
      if (node.open) {
        ignoredCloseEvents.current += 1;
        node.close();
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    let currentUrl = "";
    const controller = new AbortController();
    void (async () => {
      try {
        const signedUrl = await createClientDocumentSignedUrl(document.id);
        const response = await fetch(signedUrl, { signal: controller.signal, cache: "no-store", credentials: "omit" });
        if (!response.ok) throw new Error("Временная ссылка истекла или документ недоступен.");
        const blob = await response.blob();
        if (document.content_type !== "application/pdf") {
          const header = new Uint8Array(await blob.slice(0, Math.min(blob.size, 256 * 1024)).arrayBuffer());
          if (!documentImageDimensionsAreSafe(documentImageDimensions(header))) throw new Error("Предпросмотр изображения ограничен: заголовок повреждён или размеры слишком велики.");
        }
        if (!active) return;
        currentUrl = URL.createObjectURL(blob);
        setObjectUrl(currentUrl);
      } catch (cause) {
        if (active && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "Не удалось открыть документ.");
      }
    })();
    return () => { active = false; controller.abort(); if (currentUrl) URL.revokeObjectURL(currentUrl); };
  }, [document.content_type, document.id]);

  function close() {
    if (ignoredCloseEvents.current > 0) { ignoredCloseEvents.current -= 1; return; }
    onClose();
  }
  function download() {
    if (!objectUrl) return;
    const anchor = window.document.createElement("a");
    anchor.href = objectUrl; anchor.download = document.original_filename; anchor.rel = "noopener";
    window.document.body.append(anchor); anchor.click(); anchor.remove();
  }
  function print() {
    if (!objectUrl) return;
    if (document.content_type === "application/pdf") {
      window.open(objectUrl, "_blank", "noopener,noreferrer");
      return;
    }
    const printWindow = window.open("", "_blank");
    if (!printWindow) { setError("Разрешите временное всплывающее окно для печати документа."); return; }
    printWindow.opener = null;
    printWindow.document.title = document.original_filename;
    const image = printWindow.document.createElement("img");
    image.src = objectUrl; image.alt = document.original_filename; image.style.maxWidth = "100%";
    image.onload = () => printWindow.print();
    printWindow.document.body.append(image);
  }

  return <dialog ref={dialog} className={`document-viewer ${fullscreen ? "document-viewer-fullscreen" : ""}`} aria-labelledby="document-viewer-title" onClose={close}>
    <header className="document-viewer-header"><div><h2 id="document-viewer-title">{document.original_filename}</h2><p>{document.content_type} · {document.byte_size.toLocaleString("ru-RU")} Б</p></div><div className="inline-actions"><button type="button" className="secondary" disabled={!objectUrl} onClick={download}>Скачать</button><button type="button" className="secondary" disabled={!objectUrl} onClick={print}>{document.content_type === "application/pdf" ? "Открыть для печати" : "Печать"}</button><button type="button" className="text-link" onClick={close}>Закрыть</button></div></header>
    <div className="document-viewer-toolbar" aria-label="Управление просмотром">
      {document.content_type !== "application/pdf" && <><button type="button" className="secondary" onClick={() => setZoom(value => Math.max(.25, value - .25))}>−</button><span aria-live="polite">{Math.round(zoom * 100)}%</span><button type="button" className="secondary" onClick={() => setZoom(value => Math.min(3, value + .25))}>+</button><button type="button" className="secondary" onClick={() => setRotation(value => (value + 90) % 360)}>Повернуть</button></>}
      <button type="button" className="secondary" onClick={() => setFullscreen(value => !value)}>{fullscreen ? "Обычный размер" : "На весь экран"}</button>
    </div>
    {error ? <p className="notice notice-error" role="alert">{error}</p> : !objectUrl ? <p className="loading-panel" role="status">Открываем защищённый документ…</p> : document.content_type === "application/pdf" ? <iframe className="document-viewer-content" title={`Просмотр ${document.original_filename}`} src={objectUrl} /> : <div className="document-image-stage"><img src={objectUrl} alt={document.original_filename} style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}/></div>}
    <p className="fine">Файл обрабатывается встроенным просмотрщиком браузера. Сценарии из документа CRM не запускает. Временная локальная ссылка отзывается при закрытии окна.</p>
  </dialog>;
}
