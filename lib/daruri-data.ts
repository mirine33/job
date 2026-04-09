export type ResourceCategory = "knowhow" | "installer";

export type DaruriResource = {
  id: string;
  title: string;
  description: string;
  url: string;
  category: ResourceCategory;
  department: string;
  source: string;
  tags: string[];
  keywords: string[];
  format: string;
  updatedAt: string;
};

export const STORAGE_KEYS = {
  resources: "daruri-finder:resources",
  favorites: "daruri-finder:favorites",
  recentOpens: "daruri-finder:recent-opens",
  recentSearches: "daruri-finder:recent-searches",
} as const;

export const CATEGORY_COPY: Record<
  ResourceCategory | "all",
  {
    label: string;
    hint: string;
  }
> = {
  all: {
    label: "전체",
    hint: "업무노하우와 설치파일을 함께 검색",
  },
  knowhow: {
    label: "업무노하우",
    hint: "절차, 팁, 체크리스트, 매뉴얼",
  },
  installer: {
    label: "설치파일",
    hint: "프로그램, 드라이버, 패치, 클라이언트",
  },
};

export const IMPORT_EXAMPLE = `제목,url,구분,부서,출처,태그,설명,수정일
원격지원 클라이언트 3.2,https://daruri.example/files/remote-support-client-3.2.zip,설치파일,정보지원팀,다우리 > 설치자료,"원격지원,클라이언트,압축파일",민원 PC 원격점검용 설치 패키지,2026-04-01
신규 담당자 온보딩 체크리스트,https://daruri.example/knowhow/new-joiner-checklist.pdf,업무노하우,운영지원과,다우리 > 업무노하우,"온보딩,권한,체크리스트",초기 계정 발급과 권한 요청 흐름 정리,2026-03-18`;

const collator = new Intl.Collator("ko-KR", {
  numeric: true,
  sensitivity: "base",
});

export const seedResources: DaruriResource[] = [
  {
    id: "seed-onboarding-checklist",
    title: "신규 담당자 온보딩 체크리스트",
    description:
      "초기 계정 발급, 권한 요청, 자주 쓰는 게시판 즐겨찾기까지 한 번에 정리한 스타터 가이드",
    url: "https://example.com/daruri/onboarding-checklist.pdf",
    category: "knowhow",
    department: "운영지원과",
    source: "다우리 > 업무노하우",
    tags: ["온보딩", "체크리스트", "권한"],
    keywords: ["신규", "계정", "초기세팅", "업무시작"],
    format: "PDF",
    updatedAt: "2026-03-18",
  },
  {
    id: "seed-civil-complaint-response",
    title: "민원 시스템 장애 대응 순서",
    description:
      "전화 응대 문구부터 재현 확인, 담당자 호출, 보고 순서까지 단계별로 정리한 장애 대응 노하우",
    url: "https://example.com/daruri/incident-response-playbook",
    category: "knowhow",
    department: "민원지원팀",
    source: "다우리 > 업무노하우",
    tags: ["장애대응", "민원", "보고"],
    keywords: ["트러블슈팅", "긴급", "플레이북"],
    format: "WEB",
    updatedAt: "2026-04-03",
  },
  {
    id: "seed-report-template-tips",
    title: "주간보고서 15분 완성 템플릿 활용법",
    description:
      "반복 보고 항목을 템플릿으로 묶어 시간을 줄이는 방식과 작성 예시를 함께 담은 문서",
    url: "https://example.com/daruri/weekly-report-template.hwp",
    category: "knowhow",
    department: "기획조정팀",
    source: "다우리 > 업무노하우",
    tags: ["보고서", "템플릿", "문서작성"],
    keywords: ["주간보고", "서식", "예시"],
    format: "HWP",
    updatedAt: "2026-02-27",
  },
  {
    id: "seed-remote-support-client",
    title: "원격지원 클라이언트 3.2 설치팩",
    description:
      "민원 PC 원격점검용 설치파일과 설치 전 확인사항을 함께 묶은 배포 패키지",
    url: "https://example.com/daruri/remote-support-client-3.2.zip",
    category: "installer",
    department: "정보지원팀",
    source: "다우리 > 설치자료",
    tags: ["원격지원", "클라이언트", "압축파일"],
    keywords: ["설치", "zip", "배포"],
    format: "ZIP",
    updatedAt: "2026-04-01",
  },
  {
    id: "seed-printer-driver-bundle",
    title: "전자결재 프린터 드라이버 묶음",
    description:
      "전자결재 출력 오류가 잦은 PC에 바로 적용할 수 있는 통합 드라이버 모음",
    url: "https://example.com/daruri/e-approval-printer-driver.exe",
    category: "installer",
    department: "정보지원팀",
    source: "다우리 > 설치자료",
    tags: ["프린터", "전자결재", "드라이버"],
    keywords: ["출력오류", "exe", "설치"],
    format: "EXE",
    updatedAt: "2026-03-26",
  },
  {
    id: "seed-security-agent-reinstall",
    title: "보안 업데이트 에이전트 재설치 파일",
    description:
      "에이전트 손상 시 재설치할 수 있도록 패치 파일과 확인 절차를 함께 제공하는 패키지",
    url: "https://example.com/daruri/security-agent-reinstall.msi",
    category: "installer",
    department: "정보보안팀",
    source: "다우리 > 설치자료",
    tags: ["보안", "에이전트", "재설치"],
    keywords: ["msi", "패치", "복구"],
    format: "MSI",
    updatedAt: "2026-03-11",
  },
];

export function splitTags(value: string | string[] | undefined | null): string[] {
  if (!value) {
    return [];
  }

  const values = Array.isArray(value)
    ? value
    : value
        .split(/[,\n/#|]/)
        .map((entry) => entry.trim())
        .filter(Boolean);

  return Array.from(new Set(values.map((entry) => entry.trim()).filter(Boolean)));
}

export function normalizeCategory(value?: string): ResourceCategory {
  const text = value?.trim().toLowerCase() ?? "";

  if (
    /(install|setup|driver|patch|agent|client|msi|exe|zip|pkg|설치|드라이버|패치|클라이언트|배포|에이전트)/i.test(
      text,
    )
  ) {
    return "installer";
  }

  return "knowhow";
}

export function inferFormat(url: string, title?: string): string {
  const fromUrl = url.match(/\.([a-z0-9]{2,5})(?:$|[?#])/i)?.[1];
  const fromTitle = title?.match(/\b(pdf|zip|exe|msi|hwp|xlsx|pptx|docx)\b/i)?.[1];
  const detected = fromUrl ?? fromTitle;

  if (detected) {
    return detected.toUpperCase();
  }

  return /^https?:\/\//i.test(url) ? "WEB" : "LINK";
}

export function createResourceId(seed: string): string {
  const safeSeed = seed
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 18);

  const randomPart =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);

  return `${safeSeed || "resource"}-${randomPart}`;
}

export function normalizeUrlKey(url: string): string {
  return url.trim().replace(/\/+$/, "").toLowerCase();
}

export function formatDateLabel(value: string): string {
  const parsed = new Date(value);

  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(parsed);
}

export function compareResources(a: DaruriResource, b: DaruriResource): number {
  const timeA = new Date(a.updatedAt).getTime();
  const timeB = new Date(b.updatedAt).getTime();

  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeB - timeA;
  }

  return collator.compare(a.title, b.title);
}

export function mergeResources(
  current: DaruriResource[],
  incoming: DaruriResource[],
): DaruriResource[] {
  const merged = new Map<string, DaruriResource>();

  for (const resource of current) {
    merged.set(normalizeUrlKey(resource.url), resource);
  }

  for (const resource of incoming) {
    const key = normalizeUrlKey(resource.url);
    const existing = merged.get(key);

    if (!existing) {
      merged.set(key, resource);
      continue;
    }

    merged.set(key, {
      ...existing,
      ...resource,
      tags: Array.from(new Set([...existing.tags, ...resource.tags])),
      keywords: Array.from(new Set([...existing.keywords, ...resource.keywords])),
      updatedAt:
        new Date(resource.updatedAt).getTime() >= new Date(existing.updatedAt).getTime()
          ? resource.updatedAt
          : existing.updatedAt,
    });
  }

  return Array.from(merged.values()).sort(compareResources);
}

export function buildSearchIndex(resource: DaruriResource): string {
  return [
    resource.title,
    resource.description,
    resource.department,
    resource.source,
    resource.format,
    ...resource.tags,
    ...resource.keywords,
  ]
    .join(" ")
    .toLowerCase();
}
