import Papa from "papaparse";

import {
  createResourceId,
  inferFormat,
  mergeResources,
  normalizeCategory,
  splitTags,
  type DaruriResource,
} from "@/lib/daruri-data";

type RawRecord = Record<string, unknown>;

const TITLE_KEYS = [
  "title",
  "name",
  "subject",
  "document",
  "filename",
  "제목",
  "문서명",
  "파일명",
  "자료명",
  "게시물명",
];

const URL_KEYS = [
  "url",
  "href",
  "link",
  "download",
  "path",
  "file",
  "주소",
  "링크",
  "바로가기",
  "경로",
  "다운로드",
  "첨부",
  "첨부파일",
  "파일경로",
];

const CATEGORY_KEYS = [
  "category",
  "type",
  "kind",
  "group",
  "구분",
  "분류",
  "카테고리",
  "자료구분",
];

const DEPARTMENT_KEYS = [
  "department",
  "team",
  "owner",
  "organization",
  "부서",
  "담당부서",
  "담당팀",
  "작성부서",
  "소관부서",
  "등록부서",
];

const SOURCE_KEYS = [
  "source",
  "board",
  "folder",
  "menu",
  "출처",
  "게시판",
  "폴더",
  "메뉴",
  "위치",
];

const TAG_KEYS = [
  "tags",
  "keywords",
  "tag",
  "태그",
  "키워드",
  "검색어",
];

const DESCRIPTION_KEYS = [
  "description",
  "summary",
  "desc",
  "memo",
  "설명",
  "요약",
  "비고",
  "메모",
  "내용",
];

const FORMAT_KEYS = ["format", "ext", "extension", "확장자", "형식", "포맷"];

const DATE_KEYS = [
  "updatedAt",
  "date",
  "updated",
  "createdAt",
  "등록일",
  "수정일",
  "업데이트일",
  "작성일",
];

const FALLBACK_SOURCE_HINTS = {
  json: "JSON 가져오기",
  html: "HTML 붙여넣기",
  delimited: "표 형식 가져오기",
  line: "문장 붙여넣기",
  spreadsheet: "엑셀 가져오기",
} as const;

const LOCATION_PATTERN =
  /((https?:\/\/|file:\/\/)[^\s<>"')]+|[a-z]:\\[^\r\n\t]+|\\\\[^\r\n\t]+(?:\\[^\r\n\t]+)*)/i;

const URL_KEY_SET = new Set(URL_KEYS.map(normalizeKey));

function normalizeKey(value: string): string {
  return value.normalize("NFKC").trim().replace(/\s+/g, "").toLowerCase();
}

function normalizeCellText(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function toText(value: unknown): string {
  if (Array.isArray(value)) {
    return value.map((entry) => toText(entry)).filter(Boolean).join(", ");
  }

  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }

  return "";
}

function sanitizeLocation(value: string): string {
  return value
    .trim()
    .replace(/^['"`(<\[]+/, "")
    .replace(/[>'"`)\],;]+$/, "");
}

function looksLikeLocation(value: string): boolean {
  return LOCATION_PATTERN.test(value.trim());
}

function extractLocation(text: string): string {
  const matched = text.match(LOCATION_PATTERN)?.[1];
  return matched ? sanitizeLocation(matched) : "";
}

function pickValue(record: RawRecord, keys: string[]): string {
  const keySet = new Set(keys.map(normalizeKey));

  for (const [key, value] of Object.entries(record)) {
    if (keySet.has(normalizeKey(key))) {
      return toText(value);
    }
  }

  return "";
}

function pickRawValue(record: RawRecord, keys: string[]): unknown {
  const keySet = new Set(keys.map(normalizeKey));

  for (const [key, value] of Object.entries(record)) {
    if (keySet.has(normalizeKey(key))) {
      return value;
    }
  }

  return "";
}

function findLikelyLocation(record: RawRecord): string {
  for (const value of Object.values(record)) {
    const text = toText(value);

    if (!text) {
      continue;
    }

    if (looksLikeLocation(text)) {
      return extractLocation(text) || sanitizeLocation(text);
    }
  }

  return "";
}

function toIsoDate(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }

  return date.toISOString().slice(0, 10);
}

function excelSerialToDate(serial: number): Date {
  const utcDays = Math.floor(serial - 25569);
  const utcValue = utcDays * 86400;
  return new Date(utcValue * 1000);
}

function normalizeDateValue(value: unknown): string {
  if (value instanceof Date) {
    return toIsoDate(value);
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    if (value > 20000 && value < 80000) {
      return toIsoDate(excelSerialToDate(value));
    }

    return new Date().toISOString().slice(0, 10);
  }

  const trimmed = toText(value).trim();

  if (!trimmed) {
    return new Date().toISOString().slice(0, 10);
  }

  const digits = trimmed.replace(/[^\d]/g, "");

  if (/^\d{8}$/.test(digits)) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }

  const parsed = new Date(trimmed);

  if (!Number.isNaN(parsed.getTime())) {
    return toIsoDate(parsed);
  }

  return new Date().toISOString().slice(0, 10);
}

function extractTitleFromLocation(location: string): string {
  const cleaned = sanitizeLocation(location);

  if (!cleaned) {
    return "제목 없는 자료";
  }

  if (/^[a-z]:\\/i.test(cleaned) || cleaned.startsWith("\\\\")) {
    const windowsPath = cleaned.split("\\").filter(Boolean).pop();
    return windowsPath ? decodeURIComponent(windowsPath) : cleaned;
  }

  if (cleaned.startsWith("file://")) {
    const filePath = cleaned.replace(/^file:\/\/\/?/i, "");
    const lastSegment = filePath.split(/[\\/]/).filter(Boolean).pop();
    return lastSegment ? decodeURIComponent(lastSegment) : cleaned;
  }

  try {
    const parsed = new URL(cleaned);
    const lastSegment = parsed.pathname.split("/").filter(Boolean).pop();
    return lastSegment ? decodeURIComponent(lastSegment) : cleaned;
  } catch {
    return cleaned;
  }
}

function normalizeResource(record: RawRecord, sourceHint: string): DaruriResource | null {
  const location =
    pickValue(record, URL_KEYS) ||
    pickValue(record, ["attachmenturl", "fileurl", "downloadurl"]) ||
    findLikelyLocation(record);

  if (!location) {
    return null;
  }

  const url = sanitizeLocation(location);
  const title = pickValue(record, TITLE_KEYS) || extractTitleFromLocation(url);
  const description = pickValue(record, DESCRIPTION_KEYS);
  const category = normalizeCategory(
    pickValue(record, CATEGORY_KEYS) || `${title} ${description} ${url}`,
  );
  const tags = splitTags(pickValue(record, TAG_KEYS));
  const department = pickValue(record, DEPARTMENT_KEYS) || "미분류";
  const source = pickValue(record, SOURCE_KEYS) || sourceHint;
  const format = pickValue(record, FORMAT_KEYS) || inferFormat(url, title);
  const updatedAt = normalizeDateValue(pickRawValue(record, DATE_KEYS));

  return {
    id: createResourceId(`${title}-${url}`),
    title,
    description,
    url,
    category,
    department,
    source,
    tags,
    keywords: Array.from(new Set([format, department, source, ...tags])),
    format,
    updatedAt,
  };
}

function normalizeRecords(records: RawRecord[], sourceHint: string): DaruriResource[] {
  return records
    .map((record) => normalizeResource(record, sourceHint))
    .filter((resource): resource is DaruriResource => Boolean(resource));
}

function findFirstRecordArray(value: unknown): RawRecord[] {
  if (Array.isArray(value)) {
    const records = value.filter(
      (entry): entry is RawRecord =>
        Boolean(entry) && typeof entry === "object" && !Array.isArray(entry),
    );

    if (records.length > 0) {
      return records;
    }
  }

  if (value && typeof value === "object") {
    for (const candidate of Object.values(value as Record<string, unknown>)) {
      const found = findFirstRecordArray(candidate);

      if (found.length > 0) {
        return found;
      }
    }
  }

  return [];
}

function parseJsonPayload(input: string): DaruriResource[] {
  if (!input.startsWith("{") && !input.startsWith("[")) {
    return [];
  }

  try {
    const parsed = JSON.parse(input) as unknown;

    if (Array.isArray(parsed)) {
      return normalizeRecords(parsed as RawRecord[], FALLBACK_SOURCE_HINTS.json);
    }

    if (parsed && typeof parsed === "object") {
      const recordArray = findFirstRecordArray(parsed);

      if (recordArray.length > 0) {
        return normalizeRecords(recordArray, FALLBACK_SOURCE_HINTS.json);
      }

      const single = normalizeResource(parsed as RawRecord, FALLBACK_SOURCE_HINTS.json);
      return single ? [single] : [];
    }
  } catch {
    return [];
  }

  return [];
}

function buildTableRecords(table: HTMLTableElement): RawRecord[] {
  const rows = Array.from(table.querySelectorAll("tr"));

  if (rows.length < 2) {
    return [];
  }

  const headerCells = Array.from(rows[0].querySelectorAll("th, td"));
  const headers = headerCells.map(
    (cell, index) => normalizeCellText(cell.textContent || "") || `column_${index + 1}`,
  );

  return rows.slice(1).map((row) => {
    const cells = Array.from(row.querySelectorAll("th, td"));
    const record: RawRecord = {};
    let firstAnchorHref = "";
    let firstAnchorText = "";

    headers.forEach((header, index) => {
      const cell = cells[index];

      if (!cell) {
        return;
      }

      const text = normalizeCellText(cell.textContent || "");
      const anchor = cell.querySelector("a[href]");
      const href = anchor?.getAttribute("href")?.trim() || "";

      if (href && !href.toLowerCase().startsWith("javascript:")) {
        firstAnchorHref ||= sanitizeLocation(href);
        firstAnchorText ||= normalizeCellText(anchor?.textContent || text);
      }

      record[header] = text;

      if (href && URL_KEY_SET.has(normalizeKey(header))) {
        record[header] = sanitizeLocation(href);
      }
    });

    if (firstAnchorHref) {
      record.url ??= firstAnchorHref;
    }

    if (firstAnchorText) {
      record.title ??= firstAnchorText;
    }

    return record;
  });
}

function parseHtmlPayload(input: string): DaruriResource[] {
  if (!/<[a-z][\s\S]*>/i.test(input)) {
    return [];
  }

  try {
    const parser = new DOMParser();
    const document = parser.parseFromString(input, "text/html");
    const tableRecords = Array.from(document.querySelectorAll("table")).flatMap((table) =>
      buildTableRecords(table),
    );

    if (tableRecords.length > 0) {
      return normalizeRecords(tableRecords, FALLBACK_SOURCE_HINTS.html);
    }

    const anchors = Array.from(document.querySelectorAll("a[href]"));

    return anchors
      .map((anchor) =>
        normalizeResource(
          {
            title: normalizeCellText(anchor.textContent || ""),
            url: anchor.getAttribute("href")?.trim(),
            description: normalizeCellText(anchor.closest("li, p, div, td")?.textContent || ""),
          },
          FALLBACK_SOURCE_HINTS.html,
        ),
      )
      .filter((resource): resource is DaruriResource => Boolean(resource));
  } catch {
    return [];
  }
}

function hasTabularHeader(firstLine: string): boolean {
  return /(title|name|subject|document|url|href|link|download|제목|문서명|파일명|링크|주소|구분|분류|카테고리|부서|태그|설명|수정일|등록일)/i.test(
    firstLine,
  );
}

function parseDelimitedPayload(input: string): DaruriResource[] {
  const firstLine = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);

  if (!firstLine || !hasTabularHeader(firstLine)) {
    return [];
  }

  const parsed = Papa.parse<Record<string, string>>(input, {
    header: true,
    skipEmptyLines: "greedy",
  });

  return normalizeRecords(parsed.data as RawRecord[], FALLBACK_SOURCE_HINTS.delimited);
}

function parseLinePayload(input: string): DaruriResource[] {
  const lines = input
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const resources = lines
    .map((line) => {
      const markdownMatch = line.match(/\[([^\]]+)\]\(([^)]+)\)/);

      if (markdownMatch) {
        return normalizeResource(
          {
            title: markdownMatch[1],
            url: markdownMatch[2],
          },
          FALLBACK_SOURCE_HINTS.line,
        );
      }

      const pipeParts = line
        .split(/\s*\|\s*/)
        .map((part) => part.trim())
        .filter(Boolean);

      if (pipeParts.length >= 2) {
        return normalizeResource(
          {
            title: pipeParts[0],
            url: pipeParts[1],
            category: pipeParts[2],
            department: pipeParts[3],
            tags: pipeParts[4],
            description: pipeParts.slice(5).join(" | "),
          },
          FALLBACK_SOURCE_HINTS.line,
        );
      }

      const tabParts = line
        .split(/\t+/)
        .map((part) => part.trim())
        .filter(Boolean);

      if (tabParts.length >= 2) {
        return normalizeResource(
          {
            title: tabParts[0],
            url: tabParts[1],
            category: tabParts[2],
            department: tabParts[3],
            tags: tabParts[4],
            description: tabParts.slice(5).join(" "),
          },
          FALLBACK_SOURCE_HINTS.line,
        );
      }

      const location = extractLocation(line);

      if (!location) {
        return null;
      }

      const title = normalizeCellText(
        line
          .replace(location, "")
          .replace(/^[-*•\d.\s)]+/, "")
          .replace(/[-:]+$/, ""),
      );

      return normalizeResource(
        {
          title,
          url: location,
        },
        FALLBACK_SOURCE_HINTS.line,
      );
    })
    .filter((resource): resource is DaruriResource => Boolean(resource));

  return resources;
}

export function parseImportRecords(
  records: RawRecord[],
  sourceHint: string = FALLBACK_SOURCE_HINTS.spreadsheet,
): DaruriResource[] {
  return mergeResources([], normalizeRecords(records, sourceHint));
}

export function parseImportPayload(input: string): DaruriResource[] {
  const trimmed = input.trim();

  if (!trimmed) {
    return [];
  }

  const strategies = [
    parseJsonPayload(trimmed),
    parseHtmlPayload(trimmed),
    parseDelimitedPayload(trimmed),
    parseLinePayload(trimmed),
  ];

  const parsed = strategies.find((items) => items.length > 0) ?? [];

  return mergeResources([], parsed);
}
