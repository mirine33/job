"use client";

import {
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ClipboardEvent,
  type Dispatch,
  type SetStateAction,
} from "react";
import Fuse from "fuse.js";
import {
  BookText,
  Clock3,
  DatabaseBackup,
  Download,
  ExternalLink,
  FileArchive,
  FolderOpenDot,
  Keyboard,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  UploadCloud,
} from "lucide-react";

import { parseImportPayload, parseImportRecords } from "@/lib/daruri-import";
import {
  CATEGORY_COPY,
  IMPORT_EXAMPLE,
  STORAGE_KEYS,
  buildSearchIndex,
  compareResources,
  createResourceId,
  formatDateLabel,
  inferFormat,
  mergeResources,
  seedResources,
  splitTags,
  type DaruriResource,
  type ResourceCategory,
} from "@/lib/daruri-data";

type CategoryFilter = "all" | ResourceCategory;

type IndexedResource = DaruriResource & {
  searchIndex: string;
};

type RankedResource = {
  item: IndexedResource;
  score: number;
};

type DraftForm = {
  title: string;
  url: string;
  category: ResourceCategory;
  department: string;
  source: string;
  tags: string;
  description: string;
};

type FeedbackState = {
  tone: "idle" | "success" | "error";
  message: string;
};

const EMPTY_DRAFT: DraftForm = {
  title: "",
  url: "",
  category: "knowhow",
  department: "",
  source: "다우리",
  tags: "",
  description: "",
};

function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

function readStoredValue<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveStoredValue<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors and keep the app responsive.
  }
}

function subscribeToStoredValues(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  const handler = () => onStoreChange();

  window.addEventListener("storage", handler);
  window.addEventListener("daruri-storage", handler);

  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener("daruri-storage", handler);
  };
}

function useStoredState<T>(key: string, fallback: T): [T, Dispatch<SetStateAction<T>>] {
  const value = useSyncExternalStore(
    subscribeToStoredValues,
    () => readStoredValue(key, fallback),
    () => fallback,
  );

  function setValue(nextValue: SetStateAction<T>) {
    const previous = readStoredValue(key, fallback);
    const resolved =
      typeof nextValue === "function"
        ? (nextValue as (current: T) => T)(previous)
        : nextValue;

    saveStoredValue(key, resolved);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("daruri-storage"));
    }
  }

  return [value, setValue];
}

function isTypingElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  const tagName = target.tagName.toLowerCase();
  return (
    tagName === "input" ||
    tagName === "textarea" ||
    tagName === "select" ||
    target.isContentEditable
  );
}

function downloadBlob(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");

  anchor.href = url;
  anchor.download = filename;
  anchor.click();

  URL.revokeObjectURL(url);
}

function highlightSegments(text: string, query: string): string[] {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [text];
  }

  const tokens = normalizedQuery
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2);

  if (tokens.length === 0) {
    return [text];
  }

  const escapedTokens = tokens.map((token) =>
    token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );

  const pattern = new RegExp(`(${escapedTokens.join("|")})`, "gi");
  return text.split(pattern).filter(Boolean);
}

function isHighlighted(segment: string, query: string): boolean {
  if (!query.trim()) {
    return false;
  }

  return query
    .toLowerCase()
    .split(/\s+/)
    .some((token) => token.length >= 2 && token === segment.toLowerCase());
}

function MetricCard({
  title,
  value,
  caption,
  icon,
}: {
  title: string;
  value: string;
  caption: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="rounded-[28px] border border-white/80 bg-white/78 p-5 shadow-[0_20px_70px_-45px_rgba(11,35,64,0.45)] backdrop-blur">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500">{title}</p>
          <p className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
          <p className="mt-2 text-sm text-slate-500">{caption}</p>
        </div>
        <div className="rounded-2xl bg-[color:var(--accent-soft)] p-3 text-[color:var(--accent-strong)]">
          {icon}
        </div>
      </div>
    </div>
  );
}

function Panel({
  title,
  subtitle,
  children,
  action,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <section className="rounded-[30px] border border-white/75 bg-white/82 p-5 shadow-[0_20px_70px_-45px_rgba(11,35,64,0.45)] backdrop-blur sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-950">{title}</h2>
          {subtitle ? <p className="mt-1 text-sm text-slate-500">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function ResourceCard({
  item,
  query,
  isFavorite,
  onToggleFavorite,
  onOpen,
}: {
  item: DaruriResource;
  query: string;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onOpen: (resource: DaruriResource) => void;
}) {
  const titleSegments = highlightSegments(item.title, query);
  const descriptionSegments = highlightSegments(item.description, query);
  const isInstaller = item.category === "installer";

  return (
    <article className="group rounded-[28px] border border-slate-200/80 bg-[color:var(--panel-solid)] p-5 shadow-[0_12px_45px_-40px_rgba(11,35,64,0.8)] transition duration-200 hover:-translate-y-0.5 hover:border-[color:var(--accent-soft)] hover:shadow-[0_24px_60px_-38px_rgba(11,35,64,0.5)]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 gap-3">
          <div
            className={cn(
              "mt-0.5 rounded-2xl p-3",
              isInstaller ? "bg-sky-100 text-sky-700" : "bg-amber-100 text-amber-700",
            )}
          >
            {isInstaller ? <FileArchive size={20} /> : <BookText size={20} />}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "rounded-full px-3 py-1 text-xs font-semibold tracking-[0.08em]",
                  isInstaller ? "bg-sky-100 text-sky-700" : "bg-amber-100 text-amber-700",
                )}
              >
                {CATEGORY_COPY[item.category].label}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500">
                {item.department}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500">
                {item.format}
              </span>
            </div>

            <h3 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">
              {titleSegments.map((segment, index) => (
                <span
                  key={`${item.id}-title-${index}`}
                  className={cn(
                    isHighlighted(segment, query) &&
                      "rounded-md bg-[color:var(--accent-soft)] px-0.5 text-[color:var(--accent-strong)]",
                  )}
                >
                  {segment}
                </span>
              ))}
            </h3>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onToggleFavorite(item.id)}
          className={cn(
            "rounded-2xl border px-3 py-2 text-sm font-medium transition",
            isFavorite
              ? "border-amber-200 bg-amber-50 text-amber-700"
              : "border-slate-200 bg-white text-slate-500 hover:border-amber-200 hover:text-amber-700",
          )}
          aria-label={isFavorite ? "즐겨찾기 해제" : "즐겨찾기 추가"}
        >
          <Star size={16} className={cn(isFavorite && "fill-current")} />
        </button>
      </div>

      <p className="mt-4 line-clamp-2 text-sm leading-6 text-slate-600">
        {descriptionSegments.map((segment, index) => (
          <span
            key={`${item.id}-description-${index}`}
            className={cn(
              isHighlighted(segment, query) &&
                "rounded-md bg-[color:var(--accent-soft)] px-0.5 text-[color:var(--accent-strong)]",
            )}
          >
            {segment}
          </span>
        ))}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {item.tags.length > 0 ? (
          item.tags.map((tag) => (
            <span
              key={`${item.id}-${tag}`}
              className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-500"
            >
              #{tag}
            </span>
          ))
        ) : (
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-400">
            태그 없음
          </span>
        )}
      </div>

      <div className="mt-5 flex flex-col gap-3 border-t border-slate-200/80 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm text-slate-500">
          <p className="font-medium text-slate-600">{item.source}</p>
          <p className="mt-1">최근 업데이트 {formatDateLabel(item.updatedAt)}</p>
        </div>

        <button
          type="button"
          onClick={() => onOpen(item)}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)]"
        >
          바로 열기
          <ExternalLink size={16} />
        </button>
      </div>
    </article>
  );
}

function CompactList({
  items,
  emptyMessage,
  onOpen,
}: {
  items: DaruriResource[];
  emptyMessage: string;
  onOpen: (resource: DaruriResource) => void;
}) {
  if (items.length === 0) {
    return (
      <div className="rounded-[24px] border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => (
        <button
          type="button"
          key={item.id}
          onClick={() => onOpen(item)}
          className="flex w-full items-start justify-between gap-4 rounded-[24px] border border-slate-200/80 bg-[color:var(--panel-solid)] px-4 py-4 text-left transition hover:border-[color:var(--accent-soft)] hover:bg-white"
        >
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-slate-900">{item.title}</p>
            <p className="mt-1 truncate text-xs text-slate-500">
              {CATEGORY_COPY[item.category].label} · {item.department}
            </p>
          </div>
          <ExternalLink size={16} className="mt-0.5 shrink-0 text-slate-400" />
        </button>
      ))}
    </div>
  );
}

function sheetRowsToRecords(rows: unknown[][]): Record<string, unknown>[] {
  const normalizedRows = rows
    .map((row) => row.map((cell) => (cell == null ? "" : cell)))
    .filter((row) => row.some((cell) => String(cell).trim() !== ""));

  if (normalizedRows.length < 2) {
    return [];
  }

  const [headerRow, ...dataRows] = normalizedRows;
  const headers = headerRow.map((cell, index) => String(cell).trim() || `column_${index + 1}`);

  return dataRows.map((row) =>
    headers.reduce<Record<string, unknown>>((record, header, index) => {
      record[header] = row[index] ?? "";
      return record;
    }, {}),
  );
}

export function DaruriFinderApp() {
  const searchInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [customResources, setCustomResources] = useStoredState<DaruriResource[]>(
    STORAGE_KEYS.resources,
    [],
  );
  const [favorites, setFavorites] = useStoredState<string[]>(STORAGE_KEYS.favorites, []);
  const [recentOpens, setRecentOpens] = useStoredState<string[]>(STORAGE_KEYS.recentOpens, []);
  const [recentSearches, setRecentSearches] = useStoredState<string[]>(
    STORAGE_KEYS.recentSearches,
    [],
  );
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [importText, setImportText] = useState("");
  const [draft, setDraft] = useState<DraftForm>(EMPTY_DRAFT);
  const [feedback, setFeedback] = useState<FeedbackState>({ tone: "idle", message: "" });
  const [isImportPending, startImportTransition] = useTransition();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "/" && !isTypingElement(event.target)) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const usingSampleData = customResources.length === 0;
  const libraryResources = usingSampleData ? seedResources : customResources;
  const favoriteSet = useMemo(() => new Set(favorites), [favorites]);
  const deferredQuery = useDeferredValue(query.trim());

  const indexedResources = useMemo<IndexedResource[]>(
    () => libraryResources.map((item) => ({ ...item, searchIndex: buildSearchIndex(item) })),
    [libraryResources],
  );

  const fuse = useMemo(
    () =>
      new Fuse(indexedResources, {
        includeScore: true,
        ignoreLocation: true,
        threshold: 0.36,
        minMatchCharLength: 1,
        keys: [
          { name: "title", weight: 0.38 },
          { name: "description", weight: 0.2 },
          { name: "tags", weight: 0.16 },
          { name: "keywords", weight: 0.1 },
          { name: "department", weight: 0.08 },
          { name: "source", weight: 0.08 },
          { name: "searchIndex", weight: 0.12 },
        ],
      }),
    [indexedResources],
  );

  const rankedResources = useMemo<RankedResource[]>(() => {
    if (!deferredQuery) {
      return indexedResources.map((item) => ({ item, score: 0.5 }));
    }

    return fuse.search(deferredQuery, { limit: 300 }).map((result) => ({
      item: result.item,
      score: result.score ?? 1,
    }));
  }, [deferredQuery, fuse, indexedResources]);

  const departments = useMemo(
    () =>
      Array.from(new Set(libraryResources.map((item) => item.department)))
        .filter(Boolean)
        .sort((a, b) => a.localeCompare(b, "ko-KR")),
    [libraryResources],
  );

  const recentRank = useMemo(
    () => new Map(recentOpens.map((id, index) => [id, index])),
    [recentOpens],
  );

  const visibleResults = useMemo(() => {
    return rankedResources
      .filter(({ item }) => categoryFilter === "all" || item.category === categoryFilter)
      .filter(({ item }) => departmentFilter === "all" || item.department === departmentFilter)
      .filter(({ item }) => !favoritesOnly || favoriteSet.has(item.id))
      .sort((left, right) => {
        const leftFavorite = favoriteSet.has(left.item.id) ? 1 : 0;
        const rightFavorite = favoriteSet.has(right.item.id) ? 1 : 0;

        if (leftFavorite !== rightFavorite) {
          return rightFavorite - leftFavorite;
        }

        if (left.score !== right.score) {
          return left.score - right.score;
        }

        const leftRecent = recentRank.get(left.item.id) ?? Number.MAX_SAFE_INTEGER;
        const rightRecent = recentRank.get(right.item.id) ?? Number.MAX_SAFE_INTEGER;

        if (leftRecent !== rightRecent) {
          return leftRecent - rightRecent;
        }

        return compareResources(left.item, right.item);
      })
      .map(({ item }) => item);
  }, [categoryFilter, departmentFilter, favoriteSet, favoritesOnly, rankedResources, recentRank]);

  const favoriteResources = useMemo(
    () => libraryResources.filter((item) => favoriteSet.has(item.id)).sort(compareResources),
    [favoriteSet, libraryResources],
  );

  const recentResources = useMemo(
    () =>
      recentOpens
        .map((id) => libraryResources.find((item) => item.id === id))
        .filter((item): item is DaruriResource => Boolean(item)),
    [libraryResources, recentOpens],
  );

  const totalKnowhow = libraryResources.filter((item) => item.category === "knowhow").length;
  const totalInstallers = libraryResources.filter((item) => item.category === "installer").length;

  function rememberSearch(searchTerm: string) {
    const trimmed = searchTerm.trim();

    if (!trimmed) {
      return;
    }

    setRecentSearches((current) => [trimmed, ...current.filter((item) => item !== trimmed)].slice(0, 8));
  }

  function openResource(resource: DaruriResource) {
    window.open(resource.url, "_blank", "noopener,noreferrer");

    setRecentOpens((current) => [resource.id, ...current.filter((id) => id !== resource.id)].slice(0, 10));
    rememberSearch(query);
  }

  function toggleFavorite(id: string) {
    setFavorites((current) =>
      current.includes(id)
        ? current.filter((entry) => entry !== id)
        : [id, ...current].slice(0, 40),
    );
  }

  function resetFilters() {
    setQuery("");
    setCategoryFilter("all");
    setDepartmentFilter("all");
    setFavoritesOnly(false);
  }

  function commitImportedResources(resources: DaruriResource[], successMessage: string) {
    if (resources.length === 0) {
      setFeedback({
        tone: "error",
        message:
          "가져올 수 있는 자료를 찾지 못했어요. JSON, CSV/TSV, HTML 표, 또는 `제목 | 주소 | 구분` 형식을 확인해 주세요.",
      });
      return;
    }

    startImportTransition(() => {
      setCustomResources((current) => mergeResources(current, resources));
      setImportText("");
      setFeedback({
        tone: "success",
        message: successMessage,
      });
    });
  }

  function handleImport(rawText: string) {
    const trimmed = rawText.trim();

    if (!trimmed) {
      setFeedback({
        tone: "error",
        message: "가져올 내용을 먼저 붙여 넣어 주세요.",
      });
      return;
    }

    const resources = parseImportPayload(trimmed);
    commitImportedResources(
      resources,
      `${resources.length}건을 가져왔어요. 이제 검색창에서 바로 찾을 수 있습니다.`,
    );
  }

  async function readSpreadsheetResources(file: File): Promise<DaruriResource[]> {
    const { default: readExcelFile } = await import("read-excel-file/browser");
    const sheets = await readExcelFile(file);
    const resources = sheets.flatMap(({ sheet, data }) =>
      parseImportRecords(sheetRowsToRecords(data), `엑셀 가져오기 > ${sheet}`),
    );

    return mergeResources([], resources);
  }

  async function handleFileImport(file: File | undefined) {
    if (!file) {
      return;
    }

    const extension = file.name.split(".").pop()?.toLowerCase();

    if (extension === "xlsx") {
      const resources = await readSpreadsheetResources(file);
      commitImportedResources(resources, `${resources.length}건을 엑셀 파일에서 가져왔어요.`);
      return;
    }

    const text = await file.text();
    setImportText(text);
    handleImport(text);
  }

  function handleImportTextareaPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const html = event.clipboardData.getData("text/html").trim();

    if (!html || !/<(table|a|tr|td|th)\b/i.test(html)) {
      return;
    }

    const resources = parseImportPayload(html);

    if (resources.length === 0) {
      return;
    }

    event.preventDefault();
    commitImportedResources(resources, `${resources.length}건을 클립보드 HTML에서 바로 가져왔어요.`);
  }

  function handleAddDraft() {
    const title = draft.title.trim();
    const url = draft.url.trim();

    if (!title || !url) {
      setFeedback({
        tone: "error",
        message: "직접 추가하려면 제목과 주소를 모두 입력해 주세요.",
      });
      return;
    }

    const resource: DaruriResource = {
      id: createResourceId(`${title}-${url}`),
      title,
      description: draft.description.trim(),
      url,
      category: draft.category,
      department: draft.department.trim() || "미분류",
      source: draft.source.trim() || "다우리",
      tags: splitTags(draft.tags),
      keywords: splitTags(draft.tags),
      format: inferFormat(url, title),
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    setCustomResources((current) => mergeResources(current, [resource]));
    setDraft(EMPTY_DRAFT);
    setFeedback({
      tone: "success",
      message: `자료 "${title}"를 목록에 추가했어요.`,
    });
  }

  function exportLibrary() {
    if (customResources.length === 0) {
      setFeedback({
        tone: "error",
        message: "내보낼 사용자 자료가 아직 없어요. 먼저 자료를 가져오거나 직접 추가해 주세요.",
      });
      return;
    }

    const payload = JSON.stringify(customResources, null, 2);
    const filename = `daruri-library-${new Date().toISOString().slice(0, 10)}.json`;
    downloadBlob(filename, payload, "application/json");
  }

  function clearCustomLibrary() {
    if (!window.confirm("직접 저장한 자료를 모두 지울까요? 샘플 목록으로 돌아갑니다.")) {
      return;
    }

    setCustomResources([]);
    setFavorites([]);
    setRecentOpens([]);
    setRecentSearches([]);
    setFeedback({
      tone: "success",
      message: "사용자 자료를 모두 비웠어요. 현재는 샘플 목록을 보여주고 있습니다.",
    });
  }

  return (
    <div className="relative isolate min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(239,131,84,0.18),transparent_34%),radial-gradient(circle_at_top_right,rgba(44,125,160,0.18),transparent_26%),linear-gradient(180deg,rgba(255,255,255,0.74),rgba(255,255,255,0))]" />

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <section className="overflow-hidden rounded-[36px] border border-white/80 bg-[linear-gradient(140deg,rgba(255,255,255,0.88),rgba(255,244,235,0.92))] p-6 shadow-[0_25px_90px_-55px_rgba(11,35,64,0.55)] backdrop-blur sm:p-8">
          <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] lg:items-end">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/85 px-4 py-2 text-sm font-medium text-slate-600">
                <Sparkles size={16} className="text-[color:var(--accent-strong)]" />
                다우리 자료를 내 전용 검색 포털처럼
              </div>
              <h1 className="mt-5 max-w-3xl text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
                업무노하우와 설치파일을
                <br />
                더 빠르게 찾는 다우리 파인더
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">
                다우리에서 자주 참고하는 링크를 모아 두고, 검색어 한 번으로 바로 여는 화면입니다.
                내부망 직접 크롤링 대신, 복사한 목록이나 파일을 붙여 넣어 개인용 검색 라이브러리로
                쓰는 방식이라 Vercel 배포에도 잘 맞습니다.
              </p>
            </div>

            <div className="grid gap-3 rounded-[30px] border border-white/70 bg-white/78 p-5">
              <div className="flex items-start gap-3">
                <div className="rounded-2xl bg-slate-950 p-3 text-white">
                  <FolderOpenDot size={18} />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {usingSampleData ? "현재는 샘플 목록을 보고 있어요." : "현재는 내 저장 자료를 보고 있어요."}
                  </p>
                  <p className="mt-1 text-sm leading-6 text-slate-500">
                    실제 다우리 주소를 넣으면 브라우저 저장소에만 저장됩니다. 민감한 자료를 외부 DB에
                    올리지 않아도 되는 구성이에요.
                  </p>
                </div>
              </div>

              <div className="grid gap-3 text-sm text-slate-600 sm:grid-cols-2">
                <div className="rounded-2xl bg-slate-50 px-4 py-3">
                  ` / ` 키로 언제든 검색창 포커스
                </div>
                <div className="rounded-2xl bg-slate-50 px-4 py-3">
                  웹 표 붙여넣기, CSV/TSV, JSON, HTML, XLSX 가져오기
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="전체 자료"
            value={`${libraryResources.length}`}
            caption={usingSampleData ? "샘플 목록 포함" : "직접 저장한 자료 기준"}
            icon={<FolderOpenDot size={20} />}
          />
          <MetricCard
            title="업무노하우"
            value={`${totalKnowhow}`}
            caption="매뉴얼, 팁, 체크리스트"
            icon={<BookText size={20} />}
          />
          <MetricCard
            title="설치파일"
            value={`${totalInstallers}`}
            caption="설치팩, 드라이버, 패치"
            icon={<FileArchive size={20} />}
          />
          <MetricCard
            title="즐겨찾기"
            value={`${favoriteResources.length}`}
            caption={`${departments.length}개 부서 자료 탐색 가능`}
            icon={<Star size={20} />}
          />
        </section>

        <div className="grid gap-6 lg:grid-cols-[1.45fr_0.9fr]">
          <div className="space-y-6">
            <Panel
              title="빠른 검색"
              subtitle="검색어, 카테고리, 부서, 즐겨찾기 조건으로 결과를 좁힐 수 있습니다."
              action={
                <div className="hidden items-center gap-2 rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500 sm:flex">
                  <Keyboard size={14} />
                  `/` 검색 포커스
                </div>
              }
            >
              <div className="rounded-[28px] border border-slate-200 bg-[color:var(--panel-solid)] p-4 sm:p-5">
                <label htmlFor="daruri-search" className="sr-only">
                  자료 검색
                </label>

                <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                  <div className="relative flex-1">
                    <Search
                      size={18}
                      className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      id="daruri-search"
                      ref={searchInputRef}
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          rememberSearch(query);
                        }
                      }}
                      placeholder="예: 온보딩, 민원 장애, 드라이버, 원격지원"
                      className="h-14 w-full rounded-2xl border border-slate-200 bg-white pl-12 pr-4 text-base text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={resetFilters}
                    className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-500 transition hover:border-slate-300 hover:text-slate-900"
                  >
                    필터 초기화
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2">
                  {(["all", "knowhow", "installer"] as CategoryFilter[]).map((entry) => (
                    <button
                      type="button"
                      key={entry}
                      onClick={() => setCategoryFilter(entry)}
                      className={cn(
                        "rounded-full px-4 py-2 text-sm font-medium transition",
                        categoryFilter === entry
                          ? "bg-slate-950 text-white"
                          : "bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900",
                      )}
                    >
                      {CATEGORY_COPY[entry].label}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setFavoritesOnly((current) => !current)}
                    className={cn(
                      "rounded-full px-4 py-2 text-sm font-medium transition",
                      favoritesOnly
                        ? "bg-amber-100 text-amber-700"
                        : "bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-900",
                    )}
                  >
                    즐겨찾기만
                  </button>

                  <select
                    value={departmentFilter}
                    onChange={(event) => setDepartmentFilter(event.target.value)}
                    className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-600 outline-none transition focus:border-[color:var(--accent-strong)]"
                  >
                    <option value="all">전체 부서</option>
                    {departments.map((department) => (
                      <option key={department} value={department}>
                        {department}
                      </option>
                    ))}
                  </select>
                </div>

                {recentSearches.length > 0 ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-slate-500">최근 검색</span>
                    {recentSearches.map((term) => (
                      <button
                        type="button"
                        key={term}
                        onClick={() => setQuery(term)}
                        className="rounded-full bg-[color:var(--accent-soft)] px-3 py-1.5 text-sm font-medium text-[color:var(--accent-strong)] transition hover:opacity-85"
                      >
                        {term}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <div className="mt-5">
                <p className="text-sm font-medium text-slate-500">{visibleResults.length}건 표시 중</p>
                <p className="mt-1 text-sm text-slate-400">
                  {usingSampleData
                    ? "샘플 자료입니다. 자료를 가져오면 내 목록으로 자동 전환됩니다."
                    : "검색 결과는 즐겨찾기와 최근 열람 순서도 함께 반영합니다."}
                </p>
              </div>

              {visibleResults.length === 0 ? (
                <div className="mt-5 rounded-[28px] border border-dashed border-slate-300 bg-slate-50 px-5 py-10 text-center">
                  <p className="text-lg font-semibold text-slate-900">검색 결과가 없습니다.</p>
                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    다른 검색어를 시도하거나 오른쪽 패널에서 자료를 추가해 보세요.
                  </p>
                </div>
              ) : (
                <div className="mt-5 grid gap-4 xl:grid-cols-2">
                  {visibleResults.map((item) => (
                    <ResourceCard
                      key={item.id}
                      item={item}
                      query={deferredQuery}
                      isFavorite={favoriteSet.has(item.id)}
                      onToggleFavorite={toggleFavorite}
                      onOpen={openResource}
                    />
                  ))}
                </div>
              )}
            </Panel>
          </div>

          <div className="space-y-6 lg:sticky lg:top-6 lg:self-start">
            <Panel
              title="자료 가져오기"
              subtitle="다우리 표를 그대로 복사해 붙여 넣거나, CSV/JSON/HTML/XLSX 파일을 올리면 됩니다."
              action={
                <button
                  type="button"
                  onClick={() => {
                    setImportText(IMPORT_EXAMPLE);
                    setFeedback({
                      tone: "success",
                      message: "예시 형식을 입력창에 채웠어요. 실제 데이터로 바꿔서 가져오면 됩니다.",
                    });
                  }}
                  className="rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500 transition hover:bg-slate-200 hover:text-slate-900"
                >
                  예시 채우기
                </button>
              }
            >
              <div className="space-y-4">
                <textarea
                  value={importText}
                  onChange={(event) => setImportText(event.target.value)}
                  onPaste={handleImportTextareaPaste}
                  rows={8}
                  placeholder="제목,url,구분,부서,출처,태그,설명,수정일 또는 다우리 웹 표를 그대로 붙여 넣기"
                  className="w-full rounded-[24px] border border-slate-200 bg-[color:var(--panel-solid)] px-4 py-4 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => handleImport(importText)}
                    disabled={isImportPending}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl bg-slate-950 px-4 py-3 text-sm font-semibold text-white transition hover:bg-[color:var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <UploadCloud size={16} />
                    {isImportPending ? "가져오는 중..." : "붙여넣기 가져오기"}
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-950"
                  >
                    <FolderOpenDot size={16} />
                    파일 선택
                  </button>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.csv,.tsv,.txt,.html,.htm,.xlsx"
                  className="hidden"
                  onChange={(event) => {
                    void handleFileImport(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />

                <div
                  className={cn(
                    "rounded-[24px] px-4 py-3 text-sm leading-6",
                    feedback.tone === "success" && "bg-emerald-50 text-emerald-700",
                    feedback.tone === "error" && "bg-rose-50 text-rose-700",
                    feedback.tone === "idle" && "bg-slate-50 text-slate-500",
                  )}
                >
                  {feedback.message ||
                    "웹 표를 복사해 붙여 넣으면 HTML 구조를 읽어 가져옵니다. 데이터는 현재 브라우저에만 저장됩니다."}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={exportLibrary}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-950"
                  >
                    <Download size={16} />
                    내 자료 JSON 내보내기
                  </button>

                  <button
                    type="button"
                    onClick={clearCustomLibrary}
                    className="inline-flex items-center justify-center gap-2 rounded-2xl border border-rose-100 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 transition hover:border-rose-200 hover:bg-rose-100"
                  >
                    <Trash2 size={16} />
                    사용자 자료 비우기
                  </button>
                </div>
              </div>
            </Panel>

            <Panel title="직접 추가" subtitle="자주 여는 링크 몇 개만 먼저 넣고 바로 써도 됩니다.">
              <div className="grid gap-3">
                <input
                  value={draft.title}
                  onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
                  placeholder="제목"
                  className="h-12 rounded-2xl border border-slate-200 bg-[color:var(--panel-solid)] px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                />
                <input
                  value={draft.url}
                  onChange={(event) => setDraft((current) => ({ ...current, url: event.target.value }))}
                  placeholder="주소"
                  className="h-12 rounded-2xl border border-slate-200 bg-[color:var(--panel-solid)] px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <select
                    value={draft.category}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        category: event.target.value as ResourceCategory,
                      }))
                    }
                    className="h-12 rounded-2xl border border-slate-200 bg-[color:var(--panel-solid)] px-4 text-sm text-slate-900 outline-none transition focus:border-[color:var(--accent-strong)]"
                  >
                    <option value="knowhow">업무노하우</option>
                    <option value="installer">설치파일</option>
                  </select>

                  <input
                    value={draft.department}
                    onChange={(event) =>
                      setDraft((current) => ({ ...current, department: event.target.value }))
                    }
                    placeholder="부서"
                    className="h-12 rounded-2xl border border-slate-200 bg-[color:var(--panel-solid)] px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                  />
                </div>

                <input
                  value={draft.source}
                  onChange={(event) => setDraft((current) => ({ ...current, source: event.target.value }))}
                  placeholder="출처"
                  className="h-12 rounded-2xl border border-slate-200 bg-[color:var(--panel-solid)] px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                />

                <input
                  value={draft.tags}
                  onChange={(event) => setDraft((current) => ({ ...current, tags: event.target.value }))}
                  placeholder="태그 (쉼표로 구분)"
                  className="h-12 rounded-2xl border border-slate-200 bg-[color:var(--panel-solid)] px-4 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                />

                <textarea
                  value={draft.description}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, description: event.target.value }))
                  }
                  rows={3}
                  placeholder="설명"
                  className="rounded-[24px] border border-slate-200 bg-[color:var(--panel-solid)] px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-[color:var(--accent-strong)]"
                />

                <button
                  type="button"
                  onClick={handleAddDraft}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[color:var(--accent-strong)] px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  <Plus size={16} />
                  자료 추가
                </button>
              </div>
            </Panel>

            <Panel
              title="즐겨찾기"
              subtitle="가장 자주 여는 자료를 위로 올려 둡니다."
              action={
                <div className="rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
                  {favoriteResources.length}건
                </div>
              }
            >
              <CompactList
                items={favoriteResources.slice(0, 5)}
                emptyMessage="자료 카드의 별 아이콘을 누르면 여기에 모입니다."
                onOpen={openResource}
              />
            </Panel>

            <Panel
              title="최근 연 자료"
              subtitle="바로 다시 열 수 있도록 최근 기록을 남겨 둡니다."
              action={
                <div className="rounded-full bg-slate-100 px-3 py-2 text-xs font-medium text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock3 size={12} />
                    {recentResources.length}건
                  </span>
                </div>
              }
            >
              <CompactList
                items={recentResources.slice(0, 5)}
                emptyMessage="자료를 열면 최근 목록이 채워집니다."
                onOpen={openResource}
              />
            </Panel>

            <Panel title="운영 팁" subtitle="다우리 실사용에 맞춰 가져오기 범위를 넓혀 두었습니다.">
              <div className="space-y-3 text-sm leading-6 text-slate-600">
                <div className="rounded-[22px] bg-slate-50 px-4 py-3">
                  웹 화면에서 표를 그대로 복사해 붙여 넣으면 HTML 구조를 읽어 제목과 링크를 같이 가져옵니다.
                </div>
                <div className="rounded-[22px] bg-slate-50 px-4 py-3">
                  엑셀 파일은 시트별로 읽어서 한 번에 병합합니다. 시트명이 출처 힌트로 함께 저장됩니다.
                </div>
                <div className="rounded-[22px] bg-slate-50 px-4 py-3">
                  설치파일은 UNC 경로나 사내 파일 경로도 저장할 수 있어 검색용 라이브러리로 쓰기 좋습니다.
                </div>
                <div className="rounded-[22px] bg-slate-50 px-4 py-3">
                  <span className="inline-flex items-center gap-2 font-medium text-slate-700">
                    <DatabaseBackup size={15} />
                    데이터 저장 방식
                  </span>
                  <p className="mt-1 text-slate-500">
                    Vercel 서버가 아니라 현재 브라우저에 저장하므로 내부 링크를 외부에 보관하지 않아도
                    됩니다.
                  </p>
                </div>
              </div>
            </Panel>
          </div>
        </div>
      </main>
    </div>
  );
}
