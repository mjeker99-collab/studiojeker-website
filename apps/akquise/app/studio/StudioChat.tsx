"use client";
/* eslint-disable @next/next/no-img-element -- Private authenticated image routes. */
import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";
import Icon from "../Icon";
import { StudioImage } from "./StudioResult";
import {
  readableReply,
  studioError,
  textRecipient,
} from "@/lib/studio/presentation";
import ProjectSave from "../projects/ProjectSave";
import DriveImagePicker, {
  Preview as DrivePreview, type SelectedDriveImage } from "./DriveImagePicker";
import StudioKnowledge from "./StudioKnowledge";
import StudioProjects from "./StudioProjects";
import DialogManager, {
  type DialogManagerItem,
} from "../dialogs/DialogManager";
import type { studioState } from "@/lib/studio/service";
type State = Awaited<ReturnType<typeof studioState>>;
export type StudioChatRequest = {
  seriesId?: string;
  message: string;
  intent?: "TEXT" | "IMAGE" | "VIDEO" | "EDIT";
  sourceAssetId?: string;
  contentId?: string;
  campaignId?: string;
  customerId?: string;
};
export type StudioChatHandle = {
  prepare: (request: StudioChatRequest, replace?: boolean) => boolean;
};
async function post(path: string, body: unknown) {
  const r = await fetch(`/api/studio/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(115000),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || "Anfrage fehlgeschlagen.");
  return data;
}
export default function StudioChat({
  state,
  refresh,
  initialRequest,
  hasUnsavedContent = false,
  projectArea = "Content-Studio",
  onProjectAssigned,
  taskRef,
  hideStartOptions = false,
}: {
  state: State;
  refresh: () => Promise<void>;
  initialRequest?: {
    seriesId: string;
    message: string;
    intent?: "EDIT";
    sourceAssetId?: string;
    contentId?: string;
    campaignId?: string;
    customerId?: string;
  };
  hasUnsavedContent?: boolean;
  projectArea?: string;
  onProjectAssigned?: () => void;
  taskRef?: Ref<StudioChatHandle>;
  hideStartOptions?: boolean;
}) {
  const [view, setView] = useState<"order" | "result">("order");
  // Earlier image shown large instead of the newest result.
  const [focusId, setFocusId] = useState("");
  const [seriesId, setSeriesId] = useState(initialRequest?.seriesId || "");
  const [campaignId, setCampaignId] = useState(
    initialRequest?.campaignId || "",
  );
  const [customerId, setCustomerId] = useState(
    initialRequest?.customerId || "",
  );
  const [useProjectMemory, setUseProjectMemory] = useState(true);
  const [error, setError] = useState("");
  const [selectedState, setSelectedState] = useState<State | null>(null);
  useEffect(() => {
    if (!seriesId) return;
    const controller = new AbortController();
    fetch(`/api/studio/state?seriesId=${encodeURIComponent(seriesId)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Projekt konnte nicht geladen werden.");
        if (!controller.signal.aborted) setSelectedState(data);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [seriesId, state]);
  const scopedState = selectedState?.series.some((s) => s.id === seriesId)
    ? selectedState
    : null;
  const projectState = scopedState
    ? {
        ...state,
        jobs: scopedState.jobs,
        series: [
          ...scopedState.series,
          ...state.series.filter((s) => s.id !== seriesId),
        ],
      }
    : state;
  const activeSeries = projectState.series.find((s) => s.id === seriesId);
  const activeCustomerId = activeSeries
    ? activeSeries.customerId
    : customerId || null;
  const dialogContents =
    activeSeries?.contents.filter(
      (c) =>
        c.kind === "SOCIAL" &&
        (c.workspace === "GPT_DIALOG" || c.workspace === "CONTENT_DRAFT"),
    ) || [];
  async function promoteSocial(
    contentId: string,
    version: number,
    nextCampaignId?: string | null,
  ) {
    setBusy(true);
    setError("");
    setProjectNotice("");
    try {
      const r = await fetch(`/api/hub/promote-social/${contentId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          version,
          ...(nextCampaignId !== undefined
            ? { campaignId: nextCampaignId }
            : campaignId
              ? { campaignId }
              : {}),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await r.json();
      if (!r.ok)
        throw new Error(
          data.error || "Übernahme in Social Media fehlgeschlagen.",
        );
      await refresh();
      setProjectNotice("Beitrag in Social Media übernommen.");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Übernahme in Social Media fehlgeschlagen.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function manageSeriesDialogs(
    action: "archive" | "restore" | "delete",
    items: DialogManagerItem[],
  ) {
    setBusy(true);
    setError("");
    setProjectNotice("");
    try {
      const r = await fetch("/api/hub/dialogs/manage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          items: items.map((item) => ({
            id: item.id,
            version: item.version,
          })),
        }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await r.json();
      if (!r.ok)
        throw new Error(
          data.error ||
            (action === "delete"
              ? "Löschen fehlgeschlagen."
              : "Dialogaktion fehlgeschlagen."),
        );
      await refresh();
      setProjectNotice(
        action === "delete"
          ? items.length === 1
            ? `Dialog «${items[0].title}» gelöscht.`
            : `${items.length} Dialoge gelöscht.`
          : action === "archive"
            ? "Dialog archiviert."
            : "Dialog wiederhergestellt.",
      );
    } catch (e) {
      const text =
        e instanceof Error ? e.message : "Dialogaktion fehlgeschlagen.";
      setError(text);
      throw new Error(text);
    } finally {
      setBusy(false);
    }
  }
  const [message, setMessage] = useState(initialRequest?.message || "");
  const [mediaIntent, setMediaIntent] = useState<
    "TEXT" | "IMAGE" | "VIDEO" | "EDIT"
  >(initialRequest?.intent || "TEXT");
  const [contentId, setContentId] = useState(initialRequest?.contentId || "");
  const [busy, setBusy] = useState(false);

  const [projectNotice, setProjectNotice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [referenceIds, setReferenceIds] = useState<string[]>(
    initialRequest?.sourceAssetId ? [initialRequest.sourceAssetId] : [],
  );
  const [driveImages, setDriveImages] = useState<SelectedDriveImage[]>([]);
  const referenceCount = referenceIds.length + driveImages.length;
  const editingImage = mediaIntent === "EDIT";
  const referenceLimit = editingImage ? 1 : 4;
  const [uploadRights, setUploadRights] = useState(false);
  const [copiedJob, setCopiedJob] = useState("");
  const [replyToJobId, setReplyToJobId] = useState("");
  const replyToJob = projectState.jobs.find((job) => job.id === replyToJobId);
  const replyToText = (replyToJob?.result as { reply?: string } | undefined)
    ?.reply;
  const [imageQuery, setImageQuery] = useState("");
  const images = state.assets.filter(
    (a) =>
      ["image/jpeg", "image/png", "image/webp"].includes(a.mime) &&
      (referenceIds.includes(a.id) ||
        a.name.toLocaleLowerCase().includes(imageQuery.toLocaleLowerCase())),
  );
  const suggestedMessage = useRef(initialRequest?.message || "");
  const storageReady = state.config.storage !== "DISCONNECTED";
  useImperativeHandle(taskRef, () => ({
    prepare(request, replace = false) {
      if (busy) return false;
      const switchingProject =
        request.seriesId !== undefined &&
        (request.seriesId !== seriesId ||
          (!request.seriesId &&
            ((request.customerId !== undefined &&
              request.customerId !== customerId) ||
              (request.campaignId !== undefined &&
                request.campaignId !== campaignId))));
      if (
        (replace || switchingProject) &&
        (message.trim() || referenceCount > 0) &&
        !window.confirm(
          "Neue Claude-Aufgabe öffnen? Die noch nicht gesendete Nachricht und Bildauswahl werden ersetzt. Gespeicherte Gespräche bleiben erhalten.",
        )
      )
        return false;
      if (switchingProject) {
        setSeriesId(request.seriesId!);
        setSelectedState(null);
        const selected = state.series.find((s) => s.id === request.seriesId);
        setCustomerId(selected?.customerId || request.customerId || "");
        setCampaignId(
          (selected?.briefing as { campaignId?: string | null } | undefined)
            ?.campaignId ||
            request.campaignId ||
            "",
        );
      }
      if (
        replace ||
        switchingProject ||
        !message.trim() ||
        message === suggestedMessage.current
      ) {
        const nextMessage = request.message.slice(0, 4000);
        setMessage(nextMessage);
        suggestedMessage.current = nextMessage;
      }
      if (replace || switchingProject) {
        setReferenceIds(request.sourceAssetId ? [request.sourceAssetId] : []);
        setDriveImages([]);
        setContentId(request.contentId || "");
      } else {
        if (request.sourceAssetId && referenceCount === 0)
          setReferenceIds([request.sourceAssetId]);
        if (request.contentId) setContentId(request.contentId);
      }
      setMediaIntent(request.intent || "TEXT");
      setReplyToJobId("");
      setConfirmed(false);
      setError("");
      return true;
    },
  }));
  async function uploadImage(file: File) {
    if (
      busy ||
      !uploadRights ||
      !storageReady ||
      referenceCount >= referenceLimit
    )
      return;
    setBusy(true);
    setError("");
    try {
      if (file.size > 8 * 1024 * 1024)
        throw new Error("Maximale Dateigrösse: 8 MB.");
      const r = await fetch("/api/studio/upload", {
        method: "POST",
        headers: {
          "x-file-name": encodeURIComponent(file.name),
          "x-studio-kind": "ORIGINAL",
          "x-rights-confirmed": "true",
        },
        body: file,
        signal: AbortSignal.timeout(30000),
      });
      const a = await r.json();
      if (!r.ok) throw new Error(a.error || "Upload fehlgeschlagen.");
      await refresh();
      setReferenceIds((ids) =>
        Array.from(new Set([...ids, a.id])).slice(0, referenceLimit),
      );
      setConfirmed(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }
  const jobs = projectState.jobs
    .filter(
      (j) =>
        (j.kind === "CHAT" ||
          (j.input as { request?: { photoEdit?: boolean } }).request
            ?.photoEdit) &&
        j.seriesId === seriesId,
    )
    .slice()
    .reverse();
  function continueFrom(job: (typeof jobs)[number], execute: boolean) {
    const input = job.input as {
      request?: { referenceIds?: string[]; contentId?: string | null };
      driveSelection?: { files: SelectedDriveImage[] };
    };
    setReplyToJobId(job.id);
    setMediaIntent(execute ? "EDIT" : "TEXT");
    setReferenceIds(input.request?.referenceIds || []);
    setDriveImages(input.driveSelection?.files || []);
    setContentId(input.request?.contentId || "");
    setMessage(execute ? "Bitte so ausführen." : "");
    setConfirmed(false);
    setError("");
    setView("order");
    requestAnimationFrame(() =>
      document.getElementById("studio-chat-message")?.focus(),
    );
  }
  async function send() {
    if (busy || !message.trim() || !confirmed || !state.config.connected)
      return;
    if (editingImage && (!storageReady || referenceCount !== 1)) {
      setError(
        "Bitte genau ein Bild auswählen. Der private Speicher muss verbunden sein.",
      );
      return;
    }
    setBusy(true);
    setError("");
    let queued = false;
    try {
      let id = seriesId;
      if (!id) {
        const series = await post("series", {
          title:
            state.campaigns.find((c) => c.id === campaignId)?.title ||
            message.trim().slice(0, 80),
          topic: message.trim().slice(0, 2000),
          offer: "",
          goal: "Im Gespräch klären",
          audience: "Im Gespräch klären",
          tone: "Persönlich, professionell, Schweizer Hochdeutsch",
          channels: ["INSTAGRAM"],
          count: 1,
          formats: ["4:5"],
          campaignId: campaignId || null,
          customerId: customerId || null,
          referenceAssetIds: [],
          brandRules: ["tone", "services", "audiences"],
          workspace: "GPT_DIALOG",
        });
        id = series.id;
        setSeriesId(id);
      }
      const job = await post("jobs", {
        seriesId: id,
        kind: editingImage ? "IMAGE" : "CHAT",
        message: message.trim(),
        ...(replyToJobId ? { replyToJobId } : {}),
        ...(!editingImage ? { useProjectMemory } : {}),
        ...(editingImage
          ? { photoEdit: true }
          : mediaIntent !== "TEXT"
            ? { mediaIntent }
            : {}),
        contentId: editingImage
          ? contentId ||
            projectState.series.find((s) => s.id === id)?.contents[0]?.id ||
            null
          : null,
        requestKey: crypto.randomUUID(),
        referenceIds,
        driveReferenceIds: driveImages.map((file) => file.id),
        referenceRights: confirmed,
        referenceTransfer: confirmed,
        confirmedCosts: true,
      });
      queued = true;
      setMessage("");
      setReplyToJobId("");
      setConfirmed(false);
      setView("result");
      await post(`run/${job.id}`, { confirmedCosts: true });
    } catch (e) {
      setError(
        (e instanceof Error ? e.message : "Chat-Anfrage fehlgeschlagen.") +
          (queued
            ? " Auftrag gespeichert. Status vor einem neuen Versuch aktualisieren."
            : ""),
      );
    } finally {
      try {
        await refresh();
      } catch {
        setError(
          "Status konnte nicht geladen werden. Bitte aktualisieren, bevor du erneut sendest.",
        );
      }
      setBusy(false);
    }
  }
  async function applyImage(id: string) {
    setBusy(true);
    setError("");
    try {
      await post(`apply/${id}`, {});
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Übernahme fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }
  async function copyForChatGPT(job: (typeof jobs)[number]) {
    const input = job.input as {
      request?: {
        message?: string;
        mediaIntent?: "IMAGE" | "VIDEO";
        referenceIds?: string[];
      };
      driveSelection?: { files: SelectedDriveImage[] };
    };
    const result = job.result as { reply?: string } | null;
    if (!input.request?.mediaIntent || !result?.reply) return;
    const type = input.request.mediaIntent === "IMAGE" ? "Bild" : "Video";
    const referenceNames = [
      ...(input.request.referenceIds || []).map(
        (id) =>
          state.assets.find((asset) => asset.id === id)?.name || "Bildreferenz",
      ),
      ...(input.driveSelection?.files || []).map((file) => file.name),
    ];
    const handoff = [
      `Bitte erstelle ein ${type} für Studiojeker. Entscheide selbst, welches deiner verfügbaren Werkzeuge und Modelle (gegebenenfalls Higgsfield) dafür geeignet ist. Prüfe vor einer kostenpflichtigen Generierung die Credits und frage mich nach der Freigabe. Behaupte keine Ausführung, bevor ein Ergebnis vorliegt.`,
      `Mein ursprünglicher Auftrag: ${input.request.message}`,
      `Ausgearbeitetes Briefing aus StudioONE:\n${result.reply}`,
      ...(referenceNames.length
        ? [
            `Die Bildreferenzen (${referenceNames.join(", ")}) füge ich in ChatGPT erneut als Dateien hinzu; sie wurden nicht mit diesem Text übertragen.`,
          ]
        : []),
    ].join("\n\n");
    try {
      await navigator.clipboard.writeText(handoff);
      setCopiedJob(job.id);
      setError("");
    } catch {
      setError(
        "Kopieren fehlgeschlagen. Bitte den Auftrag und die Claude-Antwort manuell übernehmen.",
      );
    }
  }
  // Content studio: order on one side, large result on the other.
  const split = projectArea === "Content-Studio";
  const newest = jobs.at(-1);
  const focused = jobs.find((job) => job.id === focusId) || newest;
  const imageResults = jobs.filter(
    (job) => (job.result as { assetId?: string } | null)?.assetId,
  );
  const earlier = jobs.filter((job) => job !== focused).reverse();
  const SaveContainer = projectArea === "Content-Studio" ? "details" : "div";
  const submission = (
    <>
      <div hidden={!message.trim()}>
        <label className="check">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy}
            onChange={(e) => setConfirmed(e.target.checked)}
          />
          {editingImage ? (
            <>
              Ich bestätige die Nutzungsrechte, die Übermittlung des
              ausgewählten Bildes, meiner Anweisung
              {replyToJobId ? " und des ausgewählten Claude-Vorschlags" : ""} an
              OpenAI sowie die kostenpflichtige Bearbeitung. Budgetreservierung:
              USD {state.config.imageReserve.toFixed(2)}, kein garantierter
              Preis.
            </>
          ) : (
            <>
              Ich bestätige die Nutzungsrechte und die Übermittlung von
              Gespräch, Firmenprofil, meinen Arbeitsvorgaben
              {useProjectMemory ? ", passenden früheren Projekten" : ""},
              Serienbriefing, Referenztexten und {referenceCount} ausgewählten
              Bildern an {textRecipient(state.config)}. Bildanalyse verursacht
              zusätzliche Eingabetokens. Budgetreservierung: USD{" "}
              {state.config.textReserve.toFixed(2)} pro Nachricht, kein
              garantierter Preis.
            </>
          )}
        </label>
      </div>
      <button
        disabled={
          busy ||
          !confirmed ||
          !message.trim() ||
          !state.config.connected ||
          (editingImage && (!storageReady || referenceCount !== 1))
        }
      >
        {busy
          ? editingImage
            ? "Bild wird bearbeitet …"
            : "Claude antwortet …"
          : editingImage
            ? replyToJobId
              ? "Vorschlag jetzt am Bild ausführen"
              : "Bild jetzt bearbeiten"
            : mediaIntent === "TEXT"
              ? "An Claude senden"
              : "Auftrag mit Claude vorbereiten"}
      </button>
    </>
  );
  const projectOptions = (
    <>
        <SaveContainer className="studio-project-options">
          {projectArea === "Content-Studio" && (
            <summary>
              Gesicherte Projekte öffnen oder Arbeitsstand sichern
            </summary>
          )}
          <ProjectSave
            area={projectArea}
            identity={seriesId}
            suggestedTitle={
              activeSeries?.title ||
              message.trim().slice(0, 80) ||
              `${projectArea} Projekt`
            }
            busy={busy}
            value={{
              nativeId: seriesId,
              campaignId,
              customerId,
              message,
              mediaIntent,
              contentId,
              referenceIds,
              driveImages,
              replyToJobId,
              useProjectMemory,
            }}
            restore={async (draft) => {
              await refresh();
              setSeriesId(draft.nativeId);
              setCampaignId(draft.campaignId);
              setCustomerId(draft.customerId);
              setMessage(draft.message);
              setMediaIntent(draft.mediaIntent);
              setContentId(draft.contentId);
              setReferenceIds(draft.referenceIds);
              setDriveImages(draft.driveImages);
              setReplyToJobId(draft.replyToJobId);
              setUseProjectMemory(draft.useProjectMemory);
              setConfirmed(false);
              setUploadRights(false);
              setError("");
            }}
          />
        </SaveContainer>

        {!!dialogContents.length && (
          <DialogManager
            compact
            items={dialogContents}
            busy={busy}
            canManage
            heading="Dialoge dieses Projekts"
            regionLabel="Dialogverwaltung im Claude-Projekt"
            description="Claude-Dialoge und Content-Entwürfe erscheinen nicht automatisch unter Social Media. Explizit übernehmen, archivieren oder löschen."
            emptyLabel="Keine aktiven Dialoge in diesem Projekt."
            campaignName={(id) =>
              state.campaigns.find((c) => c.id === id)?.title || "Ohne Kampagne"
            }
            campaigns={state.campaigns.map((c) => ({
              id: c.id,
              title: c.title,
            }))}
            onPromote={(c, nextCampaignId) =>
              void promoteSocial(c.id, c.version, nextCampaignId)
            }
            onManage={manageSeriesDialogs}
          />
        )}
        <p className="muted">
          Für{" "}
          {state.customers.find((c) => c.id === activeCustomerId)?.name ||
            state.organization?.name ||
            "Studiojeker"}
          {state.assistantUser?.name ? ` · ${state.assistantUser.name}` : ""}
        </p>
        <StudioProjects
          key={seriesId}
          state={projectState}
          seriesId={seriesId}
          customerId={customerId}
          campaignId={campaignId}
          busy={busy}
          onAssign={async (data) => {
            if (!activeSeries) return;
            setBusy(true);
            setError("");
            setProjectNotice("");
            try {
              await post(`series/${seriesId}/assignment`, {
                ...data,
                expectedTitle: activeSeries.title,
                expectedCustomerId: activeSeries.customerId,
                expectedCampaignId:
                  (activeSeries.briefing as { campaignId?: string | null })
                    .campaignId || null,
              });
              await refresh();
              onProjectAssigned?.();
              setProjectNotice("Projektname und Zuordnung gespeichert.");
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Zuordnung fehlgeschlagen.",
              );
              throw e;
            } finally {
              setBusy(false);
            }
          }}
          onSeries={(id) => {
            if (id === seriesId) return;
            if (
              (message.trim() || hasUnsavedContent) &&
              !window.confirm(
                "Projekt wechseln? Ungesendete Eingaben werden verworfen. Gespeicherte Gespräche bleiben erhalten.",
              )
            )
              return;
            setSeriesId(id);
            setMessage("");
            setProjectNotice("");
            setMediaIntent("TEXT");
            setConfirmed(false);
            setReferenceIds([]);
            setDriveImages([]);
            setError("");
            setContentId("");
            setReplyToJobId("");
            const selected = projectState.series.find(
              (series) => series.id === id,
            );
            setCustomerId(selected?.customerId || "");
            setCampaignId(
              (selected?.briefing as { campaignId?: string | null } | undefined)
                ?.campaignId || "",
            );
          }}
          onCustomer={(id) => {
            setCustomerId(id);
            setCampaignId("");
            setConfirmed(false);
          }}
          onCampaign={(id) => {
            setCampaignId(id);
            const selectedCampaign = state.campaigns.find(
              (campaign) => campaign.id === id,
            );
            if (selectedCampaign)
              setCustomerId(selectedCampaign.customerId || "");
            setConfirmed(false);
          }}
          refresh={() => {
            setError("");
            void refresh().catch(() =>
              setError("Status konnte nicht geladen werden."),
            );
          }}
        />
    </>
  );
  const background = (
    <>
        <StudioKnowledge
          state={state}
          customerId={activeCustomerId}
          seriesId={seriesId}
          useMemory={useProjectMemory}
          busy={busy}
          onMemoryChange={(value) => {
            setUseProjectMemory(value);
            setConfirmed(false);
          }}
        />
        <details className="muted">
          <summary>So arbeitet Claude mit Bildern und Gesprächsverlauf</summary>
          <p>
            «Bild bearbeiten» führt deine Anweisung direkt am ausgewählten Bild
            aus. Das Ergebnis bleibt als separate Datei erhalten. Bildideen und
            Videoaufträge lassen sich als Text vorbereiten. Die letzten zwölf
            Gesprächsrunden und bis zu fünf passende frühere Projekte werden als
            Textkontext verwendet. Nur aktuell ausgewählte Bilder werden visuell
            übermittelt. Die Bildauswahl bleibt bestehen, bis du sie entfernst.
          </p>
        </details>
    </>
  );
  const orderOptions = (
          <details open={split ? undefined : editingImage}>
            <summary>Weitere Auftragsoptionen</summary>
            <label htmlFor="studio-chat-intent">Auftrag</label>
            <select
              id="studio-chat-intent"
              value={mediaIntent}
              disabled={busy}
              onChange={(e) => {
                setMediaIntent(
                  e.target.value as "TEXT" | "IMAGE" | "VIDEO" | "EDIT",
                );
                setConfirmed(false);
                setReplyToJobId("");
              }}
            >
              <option value="TEXT">Gespräch / Text</option>
              <option value="EDIT">Bild bearbeiten · direkt ausführen</option>
              <option value="IMAGE">Bildidee vorbereiten</option>
              <option value="VIDEO">Videoauftrag vorbereiten</option>
            </select>
            {editingImage && (
              <p>
                Wähle genau ein Ausgangsbild und beschreibe die gewünschte
                Änderung. Zum Beispiel: «Schatten aufhellen und den Hund
                hervorheben». Nur Bild, Anweisung und gegebenenfalls der oben
                ausgewählte Vorschlag werden für diese Bearbeitung übermittelt.
              </p>
            )}
            {editingImage && !!seriesId && (
              <label>
                Zielbeitrag
                <select
                  value={
                    contentId ||
                    state.series.find((s) => s.id === seriesId)?.contents[0]
                      ?.id ||
                    ""
                  }
                  disabled={busy}
                  onChange={(e) => {
                    setContentId(e.target.value);
                    setConfirmed(false);
                  }}
                >
                  {state.series
                    .find((s) => s.id === seriesId)
                    ?.contents.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title}
                      </option>
                    ))}
                </select>
              </label>
            )}
          </details>
  );
  const renderJob = (j: (typeof jobs)[number]) => {
        const input = j.input as {
          editTargetId?: string;
          replyTo?: { reply: string };
          assistant?: {
            organization: { name: string; revision: number };
            user: { name: string };
            customer?: { name: string } | null;
            projectMemory: { id: string; title: string }[];
          };
          request?: {
            message?: string;
            mediaIntent?: "IMAGE" | "VIDEO";
            referenceIds?: string[];
            photoEdit?: boolean;
          };
          driveSelection?: { files: SelectedDriveImage[] };
        };
        const result = j.result as {
          reply?: string;
          assetId?: string;
          sourceAssetIds?: string[];
        } | null;
        const canExecuteImage =
          input.request?.mediaIntent !== "VIDEO" &&
          (input.request?.referenceIds?.length || 0) +
            (input.driveSelection?.files.length || 0) ===
            1;
        const context = (
          <>
            {input.assistant && (
              <details>
                <summary>Verwendetes Firmen- & Projektwissen</summary>
                <p>
                  {input.assistant.customer?.name ||
                    input.assistant.organization.name}{" "}
                  · {input.assistant.user.name} · Markenprofil V
                  {input.assistant.organization.revision}
                </p>
                {input.assistant.projectMemory.length ? (
                  <ul>
                    {input.assistant.projectMemory.map((project) => (
                      <li key={project.id}>{project.title}</li>
                    ))}
                  </ul>
                ) : (
                  <p>Keine anderen Projekte verwendet.</p>
                )}
              </details>
            )}
            {input.replyTo && (
              <details>
                <summary>Bezug: ausgewählter Claude-Vorschlag</summary>
                <p className="studio-chat-message">
                  {readableReply(input.replyTo.reply)}
                </p>
              </details>
            )}
            {!!input.request?.referenceIds?.length && (
              <div className="studio-image-grid" aria-label="Verwendete Bilder">
                {input.request.referenceIds.map((id) => (
                  <StudioImage
                    key={id}
                    id={id}
                    name={
                      state.assets.find((a) => a.id === id)?.name ||
                      "Bildreferenz"
                    }
                    thumbnail
                  />
                ))}
              </div>
            )}
            {!!input.driveSelection?.files.length && (
              <div
                className="studio-image-grid"
                role="group"
                aria-label="Verwendete Drive-Bilder"
              >
                {input.driveSelection.files.map((file) => (
                  <figure key={file.id}>
                    <DrivePreview file={file} />
                    <figcaption>{file.name}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </>
        );
        return (
          <article key={j.id}>
            <p>
              <strong>
                Du
                {input.request?.photoEdit
                  ? " · Bildbearbeitung"
                  : input.request?.mediaIntent
                    ? ` · ${input.request.mediaIntent === "IMAGE" ? "Bildauftrag" : "Videoauftrag"}`
                    : ""}
              </strong>
            </p>
            <p className="studio-chat-message">{input.request?.message}</p>
            {!split && context}
            <p>
              <strong>Claude</strong>
            </p>
            <p className="studio-chat-message">
              {result?.assetId
                ? "Bearbeitetes Bild bereit. Vergleiche es mit dem Ausgangsbild."
                : (result?.reply ? readableReply(result.reply) : "") ||
                  (j.error ? studioError(j.error) : "") ||
                  (j.status === "QUEUED"
                    ? "Auftrag wartet auf Start. Siehe KI-Aufträge unten."
                    : j.status === "RUNNING"
                      ? "Antwort wird erstellt …"
                      : "Keine Antwort verfügbar.")}
            </p>
            {j.status === "SUCCEEDED" && j.kind === "CHAT" && result?.reply && (
              <div className="actions">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => continueFrom(j, false)}
                >
                  Darauf antworten
                </button>
                {canExecuteImage && (
                  <button
                    type="button"
                    disabled={busy || !storageReady || !state.config.connected}
                    onClick={() => continueFrom(j, true)}
                  >
                    Vorschlag am Bild ausführen
                  </button>
                )}
              </div>
            )}
            {result?.assetId && input.request?.photoEdit && (
              <div className="studio-photo-result">
                <div className="studio-fields">
                  <figure>
                    <figcaption>Vorher · Ausgangsbild</figcaption>
                    {result.sourceAssetIds?.[0] && (
                      <img
                        alt="Ausgangsbild vor der Bearbeitung"
                        src={`/api/studio/assets/${result.sourceAssetIds[0]}`}
                      />
                    )}
                  </figure>
                  <figure>
                    <figcaption>Nachher · KI-Bearbeitung</figcaption>
                    <img
                      alt="Ergebnis der Bildbearbeitung"
                      src={`/api/studio/assets/${result.assetId}`}
                    />
                  </figure>
                </div>
                <p>
                  Original und Ergebnis sind separat in der Bibliothek
                  gespeichert. Prüfe auch Details und Personen; generative
                  Bearbeitung kann sie verändern.
                </p>
                <div className="actions">
                  <a href={`/api/studio/assets/${result.assetId}?download`}>
                    Herunterladen
                  </a>
                  {j.status === "SUCCEEDED" && (
                    <button
                      type="button"
                      className="studio-adopt"
                      disabled={busy || hasUnsavedContent}
                      onClick={() => void applyImage(j.id)}
                    >
                      Übernehmen
                    </button>
                  )}
                  {j.status === "APPLIED" && (
                    <span>Als neue Entwurfsversion übernommen.</span>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => {
                      setReferenceIds([result.assetId!]);
                      setContentId(input.editTargetId || "");
                      setDriveImages([]);
                      setMediaIntent("EDIT");
                      setReplyToJobId("");
                      setMessage("");
                      setConfirmed(false);
                      setView("order");
                        requestAnimationFrame(() =>
                          document.getElementById("studio-chat-message")?.focus(),
                        );
                    }}
                  >
                    Weiter bearbeiten
                  </button>
                </div>
                {hasUnsavedContent && (
                  <p>
                    Speichere zuerst deine offenen Änderungen im Beitragseditor.
                  </p>
                )}
              </div>
            )}
            {j.status === "SUCCEEDED" &&
              input.request?.mediaIntent &&
              !canExecuteImage &&
              result?.reply && (
                <div className="studio-chat-handoff">
                  <button type="button" onClick={() => void copyForChatGPT(j)}>
                    Auftrag für ChatGPT kopieren
                  </button>
                  <a
                    href="https://chatgpt.com/"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    ChatGPT öffnen ↗
                  </a>
                  {copiedJob === j.id && (
                    <span role="status">Kopiert. In ChatGPT einfügen.</span>
                  )}
                </div>
              )}
            {split && <div className="studio-chat-context">{context}</div>}
          </article>
        );
  };
  const transcript = (
    <div
      className="studio-chat-transcript"
      hidden={!split && !jobs.length}
      role="log"
      aria-label="Gespräch mit Claude"
      aria-live="polite"
    >
      {!split && jobs.map(renderJob)}
      {split && !focused && (
        <div className="studio-empty-preview">
          <Icon name="picture" size={48} />
          <p>Hier erscheint dein Ergebnis.</p>
        </div>
      )}
      {split && focused && renderJob(focused)}
      {split && imageResults.length > 1 && (
        <div className="studio-variants" role="group" aria-label="Bildergebnisse">
          {imageResults
            .slice()
            .reverse()
            .map((job, index) => (
              <button
                key={job.id}
                type="button"
                className="secondary"
                aria-pressed={job === focused}
                aria-label={`Bildergebnis ${imageResults.length - index} anzeigen`}
                onClick={() => setFocusId(job.id)}
              >
                <StudioImage
                  id={(job.result as { assetId: string }).assetId}
                  name={`Bildergebnis ${imageResults.length - index}`}
                  thumbnail
                />
              </button>
            ))}
        </div>
      )}
      {split && earlier.length > 0 && (
        <details className="studio-earlier">
          <summary>Bisheriges Gespräch ({earlier.length})</summary>
          {earlier.map(renderJob)}
        </details>
      )}
    </div>
  );
  return (
    <section
      className={split ? "studio-chat studio-chat-split" : "studio-chat"}
      data-view={split ? view : undefined}
      aria-labelledby="studio-chat-heading"
    >
      {split && (
        <div className="view-switch" role="group" aria-label="Ansicht wählen">
          <button
            type="button"
            className="secondary"
            aria-pressed={view === "order"}
            onClick={() => setView("order")}
          >
            Auftrag
          </button>
          <button
            type="button"
            className="secondary"
            aria-pressed={view === "result"}
            onClick={() => setView("result")}
          >
            Vorschau{jobs.length ? ` (${jobs.length})` : ""}
          </button>
        </div>
      )}
      <div className="studio-chat-order">
        <h2 id="studio-chat-heading">
          {split ? "Dein Auftrag" : "Was möchtest du machen?"}
        </h2>
        {!split && (
          <p>Beschreibe dein Vorhaben. Claude hilft dir Schritt für Schritt.</p>
        )}
        {!split && projectOptions}
        {projectNotice && (
          <p className="notice" role="status">
            {projectNotice}
          </p>
        )}
        {!split && transcript}
        {!state.config.connected && (
          <p>
            Claude ist noch nicht verbunden. API-Schlüssel und KI-Aktivierung
            müssen in der Serverkonfiguration eingerichtet werden.
          </p>
        )}
        {error && <p role="alert">{studioError(error)}</p>}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {replyToText && (
            <div
              role="group"
              className="studio-chat-reply"
              aria-label="Ausgewählter Claude-Vorschlag"
            >
              <p>
                <strong>
                  {editingImage
                    ? "Diesen Vorschlag am ausgewählten Bild ausführen"
                    : "Deine Antwort bezieht sich auf diesen Vorschlag"}
                </strong>
              </p>
              <p className="studio-chat-message">
                {readableReply(replyToText)}
              </p>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setReplyToJobId("");
                  setConfirmed(false);
                }}
              >
                Bezug entfernen
              </button>
            </div>
          )}
          <label
            htmlFor="studio-chat-message"
            className={split ? "sr-only" : undefined}
          >
            Deine Nachricht
          </label>
          <textarea
            id="studio-chat-message"
            value={message}
            maxLength={4000}
            rows={4}
            placeholder={
              replyToJobId
                ? "Zum Beispiel: Bitte etwas heller und mit weniger Vignette."
                : split && editingImage
                  ? "Was soll am Bild anders werden?"
                : "Zum Beispiel: Ich brauche einen LinkedIn-Beitrag zu unserem neuen Angebot."
            }
            disabled={busy}
            onChange={(e) => {
              setMessage(e.target.value);
              setConfirmed(false);
            }}
          />
          {split && referenceCount > 0 && (
            <div className="studio-references" role="group" aria-label="Referenz">
              <h3>Referenz</h3>
              <div>
                {referenceIds.map((id) => {
                  const name =
                    state.assets.find((a) => a.id === id)?.name || "Bildreferenz";
                  return (
                    <figure key={id}>
                      <StudioImage id={id} name={name} thumbnail />
                      <button
                        type="button"
                        className="quiet"
                        disabled={busy}
                        aria-label={`${name} entfernen`}
                        onClick={() => {
                          setReferenceIds(referenceIds.filter((x) => x !== id));
                          setConfirmed(false);
                        }}
                      >
                        Entfernen
                      </button>
                    </figure>
                  );
                })}
                {driveImages.map((file) => (
                  <figure key={file.id}>
                    <DrivePreview file={file} />
                    <figcaption>{file.name}</figcaption>
                    <button
                      type="button"
                      className="quiet"
                      disabled={busy}
                      aria-label={`${file.name} entfernen`}
                      onClick={() => {
                        setDriveImages(
                          driveImages.filter((x) => x.id !== file.id),
                        );
                        setConfirmed(false);
                      }}
                    >
                      Entfernen
                    </button>
                  </figure>
                ))}
              </div>
            </div>
          )}
          {split && (editingImage || mediaIntent === "TEXT") && (
            <div className="suggestion-chips" role="group" aria-label="Vorschläge">
              <h3>Vorschläge</h3>
              {(editingImage
                ? ["Heller", "Anderer Ausschnitt"]
                : ["Kürzer", "Persönlicher"]
              ).map((text) => (
                <button
                  key={text}
                  type="button"
                  className="chip"
                  disabled={busy}
                  onClick={() => {
                    setMessage(
                      (message.trim() ? `${message.trim()}\n${text}` : text) + ".",
                    );
                    setConfirmed(false);
                  }}
                >
                  {text}
                </button>
              ))}
            </div>
          )}
          {!hideStartOptions && !jobs.length && !message && (
            <div className="actions studio-start-options">
              {[
                ["TEXT", "Text erstellen", "Ich möchte einen Text erstellen."],
                ["EDIT", "Bild bearbeiten", ""],
                ["VIDEO", "Video planen", "Ich möchte ein Video planen."],
              ].map(([intent, label, prompt]) => (
                <button
                  type="button"
                  className="secondary"
                  key={intent}
                  disabled={busy}
                  onClick={() => {
                    setMediaIntent(intent as "TEXT" | "EDIT" | "VIDEO");
                    setMessage(prompt);
                    setConfirmed(false);
                    document.getElementById("studio-chat-message")?.focus();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {!editingImage && submission}
          {!split && orderOptions}
          {(referenceCount > 0 || (editingImage && !split)) && (
            <p className={split ? "muted studio-reference-count" : undefined}>
              Bildreferenzen: {referenceCount}/{referenceLimit}
            </p>
          )}
          {editingImage && referenceCount !== 1 && (
            <p role="status">
              {split && referenceCount === 0
                ? "Wähle ein Bild, das du ändern möchtest."
                : "Für die Bearbeitung genau ein Bild auswählen. Entferne gegebenenfalls zusätzliche Referenzen."}
            </p>
          )}
          <details
            open={
              split
                ? editingImage && referenceCount === 0
                : editingImage || referenceCount > 0
            }
            className="studio-image-sources"
          >
            <summary>Bild hinzufügen oder auswählen</summary>
            <fieldset disabled={busy || !storageReady}>
              <legend>Bild vom Gerät · Computer, iPad oder Smartphone</legend>
              <p>
                Direkt aus Fotos oder Dateien wählen. JPEG, PNG und WebP bis 8
                MB / 20 Megapixel. HEIC bitte zuvor als JPEG exportieren.
              </p>
              <label className="check">
                <input
                  type="checkbox"
                  checked={uploadRights}
                  onChange={(e) => setUploadRights(e.target.checked)}
                />
                Ich darf das hochgeladene Bild verwenden und in der Bibliothek
                speichern.
              </label>
              <label>
                Bild hochladen (JPEG, PNG oder WebP, maximal 8 MB)
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={!uploadRights || referenceCount >= referenceLimit}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void uploadImage(file);
                  }}
                />
              </label>
            </fieldset>
            <fieldset disabled={busy || !storageReady}>
              <legend>Bilder aus der Bibliothek</legend>
              {!storageReady && (
                <p>
                  Der Speicher für Uploads ist noch nicht eingerichtet. Bilder
                  aus Google Drive kannst du oben auswählen.
                </p>
              )}
              {images.length === 0 && (
                <p>Noch keine Bilder in der Bibliothek.</p>
              )}
              <label>
                Bilder suchen
                <input
                  type="search"
                  value={imageQuery}
                  onChange={(e) => setImageQuery(e.target.value)}
                  placeholder="Name eingeben …"
                />
              </label>
              <div className="studio-image-grid">
                {images.map((a) => (
                  <label
                    className="studio-image-choice"
                    key={a.id}
                    data-selected={referenceIds.includes(a.id)}
                  >
                    <input
                      type="checkbox"
                      checked={referenceIds.includes(a.id)}
                      aria-label={a.name}
                      disabled={
                        !referenceIds.includes(a.id) &&
                        referenceCount >= referenceLimit
                      }
                      onChange={(e) => {
                        setReferenceIds(
                          e.target.checked
                            ? [...referenceIds, a.id]
                            : referenceIds.filter((id) => id !== a.id),
                        );
                        setConfirmed(false);
                      }}
                    />
                    <StudioImage id={a.id} name={a.name} thumbnail />
                    <span>{a.name}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <DriveImagePicker
              selected={driveImages}
              remaining={Math.max(0, referenceLimit - referenceCount)}
              disabled={busy}
              recipient={editingImage ? "OpenAI" : textRecipient(state.config)}
              onChange={(files) => {
                setDriveImages(files);
                setConfirmed(false);
              }}
            />
            {editingImage && driveImages.length > 0 && (
              <p>
                Das ausgewählte Drive-Bild wird für den Vorher/Nachher-Vergleich
                zusätzlich privat in der Bibliothek gespeichert.
              </p>
            )}
          </details>
          {editingImage && submission}
          {split && orderOptions}
        </form>
        {!split && background}
        {split && (
          <details className="studio-more">
            <summary>
              {activeSeries
                ? `Projekt: ${activeSeries.title}`
                : "Projekt, Kampagne und Gespräch"}
            </summary>
            {projectOptions}
            {background}
          </details>
        )}
      </div>
      {split && (
        <div className="studio-chat-result">
          <div className="studio-result-head">
            <h2>Deine Vorschau</h2>
            {focused && ["SUCCEEDED", "APPLIED"].includes(focused.status) && (
              <p>
                <Icon name="check" size={18} /> Gespeichert
              </p>
            )}
          </div>
          {transcript}
        </div>
      )}
    </section>
  );
}
