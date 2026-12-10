import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const GITHUB_GRAPHQL_URL = "https://api.github.com/graphql";
const WAKATIME_PUBLIC_STATS_BASE = "https://wakatime.com/api/v1/users";

const THEMES = {
  dark: {
    bg: "#0d1117",
    surface: "#12171f",
    cardBg: "#161b22",
    border: "#30363d",
    gridLine: "#21262d",
    text: "#f0f6fc",
    textSecondary: "#c9d1d9",
    muted: "#8b949e",
    accent: "#58a6ff",
    accentSoft: "#58a6ff",
    fallbackLang: "#8b949e",
  },
  light: {
    bg: "#ffffff",
    surface: "#f6f8fa",
    cardBg: "#ffffff",
    border: "#d0d7de",
    gridLine: "#eaeef2",
    text: "#1f2328",
    textSecondary: "#24292f",
    muted: "#59636e",
    accent: "#0969da",
    accentSoft: "#0969da",
    fallbackLang: "#6e7781",
  },
};

const LANG_COLORS = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  PHP: "#4f5d95",
  Blade: "#f7523f",
  HTML: "#e34c26",
  CSS: "#563d7c",
  SCSS: "#c6538c",
  Python: "#3572a5",
  Go: "#00add8",
  Rust: "#dea584",
  Java: "#b07219",
  Kotlin: "#a97bff",
  "C#": "#178600",
  "C++": "#f34b7d",
  C: "#555555",
  Shell: "#89e051",
  Vue: "#41b883",
  Svelte: "#ff3e00",
  Astro: "#ff5a03",
  Dart: "#00b4ab",
  SQL: "#e38c00",
  Dockerfile: "#384d54",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatNumber(num) {
  return new Intl.NumberFormat("en-US").format(Math.max(0, Number(num) || 0));
}

function formatShortDate(isoDate) {
  if (!isoDate) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!y || !m || !d) return escapeXml(isoDate);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

function formatRange(start, end) {
  if (!start || !end) return "No streak recorded";
  if (start === end) return formatShortDate(start);
  return `${formatShortDate(start)} - ${formatShortDate(end)}`;
}

async function graphqlRequest(token, query, variables) {
  const response = await fetch(GITHUB_GRAPHQL_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "kobayashikaitoo-profile-stats-generator",
    },
    body: JSON.stringify({ query, variables }),
  });

  const remaining = response.headers.get("x-ratelimit-remaining");
  const reset = response.headers.get("x-ratelimit-reset");

  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body?.message ? ` (${body.message})` : "";
    } catch {
      // Ignore non-JSON error body
    }
    if (response.status === 403 && remaining === "0") {
      const resetTime = reset ? new Date(Number(reset) * 1000).toISOString() : "unknown";
      throw new Error(`GitHub API rate limit exceeded. Resets at ${resetTime}.${detail}`);
    }
    throw new Error(`GitHub GraphQL request failed with HTTP ${response.status}${detail}`);
  }

  const payload = await response.json();
  if (Array.isArray(payload.errors) && payload.errors.length > 0) {
    const messages = payload.errors.map((e) => e.message).join("; ");
    throw new Error(`GitHub GraphQL returned errors: ${messages}`);
  }
  if (!payload.data) {
    throw new Error("GitHub GraphQL response missing data field.");
  }
  return payload.data;
}

const OVERVIEW_QUERY = `
  query ProfileOverview($login: String!) {
    user(login: $login) {
      login
      createdAt
      pullRequests(first: 1) {
        totalCount
      }
      issues(first: 1) {
        totalCount
      }
      repositories(
        ownerAffiliations: OWNER
        isFork: false
        first: 100
        orderBy: { field: STARGAZERS, direction: DESC }
      ) {
        totalCount
        nodes {
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
              }
            }
          }
        }
      }
      contributionsCollection {
        contributionYears
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

function buildYearlyQuery(years) {
  const aliases = years
    .map((year) => {
      const from = `${year}-01-01T00:00:00Z`;
      const to = `${year}-12-31T23:59:59Z`;
      return `
        y${year}: contributionsCollection(from: "${from}", to: "${to}") {
          totalCommitContributions
          restrictedContributionsCount
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      `;
    })
    .join("\n");

  return `
    query YearlyContributions($login: String!) {
      user(login: $login) {
        ${aliases}
      }
    }
  `;
}

export function computeStreaks(allDays, todayIso) {
  const byDate = new Map();
  for (const day of allDays) {
    if (!day?.date) continue;
    if (todayIso && day.date > todayIso) continue;
    const prev = byDate.get(day.date) || 0;
    byDate.set(day.date, Math.max(prev, Number(day.contributionCount) || 0));
  }

  const sortedDates = [...byDate.keys()].sort();
  if (sortedDates.length === 0) {
    return {
      totalContributions: 0,
      firstContributionDate: null,
      currentStreak: { count: 0, start: null, end: null },
      longestStreak: { count: 0, start: null, end: null },
    };
  }

  let totalContributions = 0;
  let firstContributionDate = null;

  let longest = { count: 0, start: null, end: null };
  let running = { count: 0, start: null, end: null };

  for (const date of sortedDates) {
    const count = byDate.get(date) || 0;
    totalContributions += count;
    if (count > 0) {
      if (!firstContributionDate) firstContributionDate = date;
      if (running.count === 0) {
        running = { count: 1, start: date, end: date };
      } else {
        running = { count: running.count + 1, start: running.start, end: date };
      }
      if (running.count >= longest.count) {
        longest = { ...running };
      }
    } else {
      running = { count: 0, start: null, end: null };
    }
  }

  // Current streak: allow today to be 0 if yesterday had contributions
  let current = { count: 0, start: null, end: null };
  let idx = sortedDates.length - 1;
  if (idx >= 0 && (byDate.get(sortedDates[idx]) || 0) === 0) {
    idx -= 1;
  }
  while (idx >= 0 && (byDate.get(sortedDates[idx]) || 0) > 0) {
    const date = sortedDates[idx];
    if (current.count === 0) {
      current = { count: 1, start: date, end: date };
    } else {
      current = { count: current.count + 1, start: date, end: current.end };
    }
    idx -= 1;
  }

  return {
    totalContributions,
    firstContributionDate,
    currentStreak: current,
    longestStreak: longest,
  };
}

export function aggregateLanguages(repos, fallbackColor) {
  const totals = new Map();
  for (const repo of repos || []) {
    const edges = repo?.languages?.edges || [];
    for (const edge of edges) {
      const name = edge?.node?.name;
      const size = Number(edge?.size) || 0;
      if (!name || size <= 0) continue;
      totals.set(name, (totals.get(name) || 0) + size);
    }
  }

  const grandTotal = [...totals.values()].reduce((a, b) => a + b, 0);
  if (grandTotal === 0) return [];

  const sorted = [...totals.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  return sorted.map(([name, size]) => ({
    name,
    percent: (size / grandTotal) * 100,
    color: LANG_COLORS[name] || fallbackColor,
  }));
}

export function renderStatsSvg(data, mode) {
  const t = THEMES[mode];
  const langs = aggregateLanguages(data.repos, t.fallbackLang);

  const metrics = [
    { label: "Total Commits", value: formatNumber(data.totalCommits) },
    { label: "Pull Requests", value: formatNumber(data.totalPRs) },
    { label: "Issues", value: formatNumber(data.totalIssues) },
    { label: "Stars Earned", value: formatNumber(data.totalStars) },
    { label: "Repositories", value: formatNumber(data.totalRepos) },
  ];

  const metricCells = metrics
    .map((m, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const x = 32 + col * 142;
      const y = 84 + row * 68;
      return `
        <text x="${x}" y="${y}" class="sans" font-size="22" font-weight="700" fill="${t.text}">${escapeXml(m.value)}</text>
        <text x="${x}" y="${y + 18}" class="sans" font-size="11.5" font-weight="500" fill="${t.muted}">${escapeXml(m.label)}</text>
      `;
    })
    .join("");

  const barX = 492;
  const barY = 66;
  const barW = 356;
  const barH = 10;

  let barSegments = "";
  let legendItems = "";

  if (langs.length === 0) {
    barSegments = `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5" fill="${t.gridLine}" />`;
    legendItems = `<text x="${barX}" y="114" class="sans" font-size="12.5" fill="${t.muted}">No language data available</text>`;
  } else {
    const shownPercentSum = langs.reduce((sum, l) => sum + l.percent, 0) || 100;
    let cursorX = barX;
    barSegments = langs
      .map((lang, idx) => {
        const w =
          idx === langs.length - 1
            ? Math.max(0, barX + barW - cursorX)
            : (lang.percent / shownPercentSum) * barW;
        const rect = `<rect x="${cursorX.toFixed(2)}" y="${barY}" width="${w.toFixed(2)}" height="${barH}" fill="${lang.color}" />`;
        cursorX += w;
        return rect;
      })
      .join("");

    legendItems = langs
      .map((lang, i) => {
        const col = i % 2;
        const row = Math.floor(i / 2);
        const x = barX + col * 182;
        const y = 108 + row * 30;
        const pct = `${lang.percent.toFixed(1)}%`;
        return `
          <circle cx="${x + 5}" cy="${y - 4}" r="4.5" fill="${lang.color}" />
          <text x="${x + 16}" y="${y}" class="sans" font-size="12.5" font-weight="500" fill="${t.textSecondary}">${escapeXml(lang.name)}</text>
          <text x="${x + 166}" y="${y}" text-anchor="end" class="mono" font-size="11.5" fill="${t.muted}">${escapeXml(pct)}</text>
        `;
      })
      .join("");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 210" width="880" height="210" role="img" aria-labelledby="stats-${mode}-title">
  <title id="stats-${mode}-title">GitHub Statistics for ${escapeXml(data.username)}</title>
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
  </style>
  <defs>
    <clipPath id="lang-bar-clip-${mode}">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5" />
    </clipPath>
  </defs>

  <rect x="0.5" y="0.5" width="879" height="209" rx="12" fill="${t.bg}" stroke="${t.border}" stroke-width="1" />
  <path d="M 464 1 L 867.5 1 A 11.5 11.5 0 0 1 879 12.5 L 879 197.5 A 11.5 11.5 0 0 1 867.5 209 L 464 209 Z" fill="${t.surface}" />
  <line x1="464" y1="1" x2="464" y2="209" stroke="${t.border}" stroke-width="1" />

  <text x="32" y="38" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">GITHUB STATS</text>
  <text x="436" y="38" text-anchor="end" class="mono" font-size="11" fill="${t.accent}">@${escapeXml(data.username)}</text>
  <line x1="32" y1="50" x2="436" y2="50" stroke="${t.gridLine}" stroke-width="1" />
  ${metricCells}

  <text x="${barX}" y="38" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">TOP LANGUAGES</text>
  <line x1="${barX}" y1="50" x2="848" y2="50" stroke="${t.gridLine}" stroke-width="1" />
  <g clip-path="url(#lang-bar-clip-${mode})">
    ${barSegments}
  </g>
  ${legendItems}
</svg>
`;
}

export function renderStreakSvg(streakData, username, mode) {
  const t = THEMES[mode];
  const totalRange = streakData.firstContributionDate
    ? `${formatShortDate(streakData.firstContributionDate)} - Present`
    : "No contributions yet";
  const currentRange =
    streakData.currentStreak.count > 0
      ? formatRange(streakData.currentStreak.start, streakData.currentStreak.end)
      : "No active streak";
  const longestRange =
    streakData.longestStreak.count > 0
      ? formatRange(streakData.longestStreak.start, streakData.longestStreak.end)
      : "No streak recorded";

  const currentUnit = streakData.currentStreak.count === 1 ? "day" : "days";
  const longestUnit = streakData.longestStreak.count === 1 ? "day" : "days";

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 164" width="880" height="164" role="img" aria-labelledby="streak-${mode}-title">
  <title id="streak-${mode}-title">GitHub Contribution Streak for ${escapeXml(username)}</title>
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
  </style>

  <rect x="0.5" y="0.5" width="879" height="163" rx="12" fill="${t.bg}" stroke="${t.border}" stroke-width="1" />
  <rect x="293" y="1" width="294" height="162" fill="${t.surface}" />
  <line x1="293" y1="1" x2="293" y2="163" stroke="${t.border}" stroke-width="1" />
  <line x1="587" y1="1" x2="587" y2="163" stroke="${t.border}" stroke-width="1" />

  <!-- Column 1: Total Contributions -->
  <text x="146.5" y="42" text-anchor="middle" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">TOTAL CONTRIBUTIONS</text>
  <text x="146.5" y="96" text-anchor="middle" class="sans" font-size="34" font-weight="700" fill="${t.text}">${escapeXml(formatNumber(streakData.totalContributions))}</text>
  <text x="146.5" y="128" text-anchor="middle" class="sans" font-size="12" fill="${t.muted}">${escapeXml(totalRange)}</text>

  <!-- Column 2: Current Streak (single accent focal point) -->
  <text x="440" y="42" text-anchor="middle" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.accent}">CURRENT STREAK</text>
  <text x="440" y="96" text-anchor="middle" class="sans" font-size="38" font-weight="700" fill="${t.accent}">${escapeXml(formatNumber(streakData.currentStreak.count))}</text>
  <text x="440" y="116" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${t.textSecondary}">${currentUnit}</text>
  <text x="440" y="138" text-anchor="middle" class="sans" font-size="11.5" fill="${t.muted}">${escapeXml(currentRange)}</text>

  <!-- Column 3: Longest Streak -->
  <text x="733.5" y="42" text-anchor="middle" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">LONGEST STREAK</text>
  <text x="733.5" y="96" text-anchor="middle" class="sans" font-size="34" font-weight="700" fill="${t.text}">${escapeXml(formatNumber(streakData.longestStreak.count))}</text>
  <text x="733.5" y="116" text-anchor="middle" class="sans" font-size="12" font-weight="600" fill="${t.textSecondary}">${longestUnit}</text>
  <text x="733.5" y="138" text-anchor="middle" class="sans" font-size="11.5" fill="${t.muted}">${escapeXml(longestRange)}</text>
</svg>
`;
}

export function renderActivitySvg(weeks, username, mode) {
  const t = THEMES[mode];
  const recentWeeks = (weeks || []).slice(-52);

  const weeklyPoints = recentWeeks.map((week) => {
    const days = week?.contributionDays || [];
    const total = days.reduce((sum, d) => sum + (Number(d.contributionCount) || 0), 0);
    const firstDate = days[0]?.date || "";
    return { total, date: firstDate };
  });

  const total52Weeks = weeklyPoints.reduce((s, p) => s + p.total, 0);
  const peak = weeklyPoints.reduce((max, p) => (p.total > max ? p.total : max), 0);
  const yMax = Math.max(4, Math.ceil(peak / 4) * 4);

  const chartLeft = 56;
  const chartRight = 844;
  const chartTop = 66;
  const chartBottom = 188;
  const chartW = chartRight - chartLeft;
  const chartH = chartBottom - chartTop;

  const yTicks = [0, Math.round(yMax / 2), yMax];
  const gridLines = yTicks
    .map((val) => {
      const y = chartBottom - (val / yMax) * chartH;
      return `
        <line x1="${chartLeft}" y1="${y.toFixed(1)}" x2="${chartRight}" y2="${y.toFixed(1)}" stroke="${t.gridLine}" stroke-width="1" />
        <text x="${chartLeft - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="mono" font-size="10.5" fill="${t.muted}">${val}</text>
      `;
    })
    .join("");

  let lineMarkup = "";
  let monthLabels = "";

  if (weeklyPoints.length === 0) {
    lineMarkup = `<text x="440" y="132" text-anchor="middle" class="sans" font-size="13" fill="${t.muted}">No contribution activity recorded</text>`;
  } else {
    const stepX = weeklyPoints.length > 1 ? chartW / (weeklyPoints.length - 1) : 0;
    const coords = weeklyPoints.map((pt, i) => {
      const x = chartLeft + i * stepX;
      const y = chartBottom - (pt.total / yMax) * chartH;
      return { x, y, total: pt.total, date: pt.date };
    });

    const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
    const areaPath =
      `M ${coords[0].x.toFixed(1)} ${chartBottom} ` +
      coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ") +
      ` L ${coords[coords.length - 1].x.toFixed(1)} ${chartBottom} Z`;

    const peakCoord = coords.reduce((best, c) => (c.total > best.total ? c : best), coords[0]);
    const peakMarker =
      peakCoord.total > 0
        ? `<circle cx="${peakCoord.x.toFixed(1)}" cy="${peakCoord.y.toFixed(1)}" r="4" fill="${t.accent}" stroke="${t.bg}" stroke-width="2" />`
        : "";

    lineMarkup = `
      <path d="${areaPath}" fill="${t.accentSoft}" fill-opacity="0.14" />
      <polyline points="${polylinePoints}" fill="none" stroke="${t.accent}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
      ${peakMarker}
    `;

    let lastMonth = -1;
    let lastLabelX = -100;
    monthLabels = coords
      .map((c) => {
        if (!c.date) return "";
        const m = Number(c.date.split("-")[1]) - 1;
        if (m < 0 || m > 11 || m === lastMonth) return "";
        lastMonth = m;
        if (c.x - lastLabelX < 42) return "";
        lastLabelX = c.x;
        return `<text x="${c.x.toFixed(1)}" y="210" class="mono" font-size="10.5" fill="${t.muted}">${MONTHS[m]}</text>`;
      })
      .join("");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 232" width="880" height="232" role="img" aria-labelledby="activity-${mode}-title">
  <title id="activity-${mode}-title">52-Week Contribution Activity for ${escapeXml(username)}</title>
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
  </style>

  <rect x="0.5" y="0.5" width="879" height="231" rx="12" fill="${t.bg}" stroke="${t.border}" stroke-width="1" />

  <text x="32" y="38" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">CONTRIBUTION ACTIVITY (LAST 52 WEEKS)</text>
  <text x="844" y="38" text-anchor="end" class="mono" font-size="11" fill="${t.muted}">${escapeXml(formatNumber(total52Weeks))} contributions · Peak ${escapeXml(formatNumber(peak))}/wk</text>

  ${gridLines}
  ${lineMarkup}
  ${monthLabels}
</svg>
`;
}

export async function fetchWakaTimeStats(wakatimeUsername) {
  const url = `${WAKATIME_PUBLIC_STATS_BASE}/${encodeURIComponent(wakatimeUsername)}/stats`;
  const response = await fetch(url, {
    method: "GET",
    headers: {
      "User-Agent": "kobayashikaitoo-profile-stats-generator",
    },
  });

  if (!response.ok) {
    let detail = "";
    try {
      const body = await response.json();
      detail = body?.error ? ` (${body.error})` : "";
    } catch {
      // Ignore non-JSON error body
    }
    throw new Error(`WakaTime API request failed with HTTP ${response.status}${detail}`);
  }

  const payload = await response.json();
  if (!payload?.data) {
    throw new Error("WakaTime API response missing data field.");
  }
  return payload.data;
}

export function renderWakaTimeSvg(wakaData, mode) {
  const t = THEMES[mode];
  const totalText = wakaData.human_readable_total || "0 mins";
  const dailyAvgText = wakaData.human_readable_daily_average || "0 mins";
  const username = wakaData.username || "KobayashiKaito";
  const rangeLabel = (wakaData.human_readable_range || "all time").toUpperCase();
  const topEditor = wakaData.editors?.[0]?.name || null;
  const topOs = wakaData.operating_systems?.[0]?.name || null;
  const envParts = [topEditor, topOs].filter(Boolean);
  const envSummary = envParts.length > 0 ? envParts.join(" · ") : (wakaData.human_readable_range || "Public profile");

  const languages = (wakaData.languages || [])
    .filter((l) => l?.name && Number(l.percent) > 0)
    .slice(0, 5);

  const barLeft = 468;
  const barWidth = 228;

  let langRows = "";
  if (languages.length === 0) {
    langRows = `<text x="352" y="114" class="sans" font-size="12.5" fill="${t.muted}">No coding activity recorded</text>`;
  } else {
    langRows = languages
      .map((lang, idx) => {
        const y = 76 + idx * 27;
        const pct = Math.min(100, Math.max(0, Number(lang.percent) || 0));
        const fillW = Math.max(4, (pct / 100) * barWidth);
        const color = LANG_COLORS[lang.name] || t.fallbackLang;
        const timeText = lang.text || `${pct.toFixed(1)}%`;
        const pctLabel = `${pct.toFixed(1)}%`;
        const nameLabel = lang.name.length > 14 ? `${lang.name.slice(0, 13)}…` : lang.name;

        return `
          <circle cx="357" cy="${y - 4}" r="4" fill="${color}" />
          <text x="368" y="${y}" class="sans" font-size="12" font-weight="500" fill="${t.textSecondary}">${escapeXml(nameLabel)}</text>
          <rect x="${barLeft}" y="${y - 10}" width="${barWidth}" height="8" rx="4" fill="${t.gridLine}" />
          <rect x="${barLeft}" y="${y - 10}" width="${fillW.toFixed(1)}" height="8" rx="4" fill="${color}" />
          <text x="774" y="${y}" text-anchor="end" class="mono" font-size="11" fill="${t.muted}">${escapeXml(timeText)}</text>
          <text x="848" y="${y}" text-anchor="end" class="mono" font-size="11" font-weight="600" fill="${t.textSecondary}">${escapeXml(pctLabel)}</text>
        `;
      })
      .join("");
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 880 210" width="880" height="210" role="img" aria-labelledby="waka-${mode}-title">
  <title id="waka-${mode}-title">WakaTime Coding Stats for ${escapeXml(username)}</title>
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace; }
  </style>

  <rect x="0.5" y="0.5" width="879" height="209" rx="12" fill="${t.bg}" stroke="${t.border}" stroke-width="1" />
  <path d="M 324 1 L 867.5 1 A 11.5 11.5 0 0 1 879 12.5 L 879 197.5 A 11.5 11.5 0 0 1 867.5 209 L 324 209 Z" fill="${t.surface}" />
  <line x1="324" y1="1" x2="324" y2="209" stroke="${t.border}" stroke-width="1" />

  <!-- Left summary column -->
  <text x="32" y="38" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">WAKATIME · ${escapeXml(rangeLabel)}</text>
  <line x1="32" y1="50" x2="296" y2="50" stroke="${t.gridLine}" stroke-width="1" />

  <text x="32" y="88" class="sans" font-size="24" font-weight="700" fill="${t.accent}">${escapeXml(totalText)}</text>
  <text x="32" y="106" class="sans" font-size="11.5" font-weight="500" fill="${t.muted}">Total Coding Time</text>

  <text x="32" y="148" class="sans" font-size="18" font-weight="700" fill="${t.text}">${escapeXml(dailyAvgText)}</text>
  <text x="32" y="166" class="sans" font-size="11.5" font-weight="500" fill="${t.muted}">Daily Average</text>

  <text x="32" y="192" class="mono" font-size="11" fill="${t.muted}">${escapeXml(envSummary)}</text>

  <!-- Right language breakdown column -->
  <text x="352" y="38" class="mono" font-size="11" font-weight="600" letter-spacing="0.8" fill="${t.muted}">TIME BY LANGUAGE</text>
  <text x="848" y="38" text-anchor="end" class="mono" font-size="11" fill="${t.accent}">@${escapeXml(username)}</text>
  <line x1="352" y1="50" x2="848" y2="50" stroke="${t.gridLine}" stroke-width="1" />
  ${langRows}
</svg>
`;
}

export async function generateAllSvgs({ username, token, wakatimeUsername, outDir }) {
  if (!username || !username.trim()) {
    throw new Error("Missing required environment variable: GITHUB_USERNAME");
  }
  if (!token || !token.trim()) {
    throw new Error("Missing required environment variable: GITHUB_TOKEN");
  }

  const overviewData = await graphqlRequest(token, OVERVIEW_QUERY, { login: username });
  const user = overviewData.user;
  if (!user) {
    throw new Error(`GitHub user "${username}" not found.`);
  }

  const years = [...(user.contributionsCollection?.contributionYears || [])].sort((a, b) => a - b);
  let totalCommits = 0;
  const allDays = [];

  if (years.length > 0) {
    const yearlyQuery = buildYearlyQuery(years);
    const yearlyData = await graphqlRequest(token, yearlyQuery, { login: username });
    const yearlyUser = yearlyData.user || {};

    for (const year of years) {
      const col = yearlyUser[`y${year}`];
      if (!col) continue;
      totalCommits +=
        (Number(col.totalCommitContributions) || 0) +
        (Number(col.restrictedContributionsCount) || 0);
      for (const week of col.contributionCalendar?.weeks || []) {
        for (const day of week.contributionDays || []) {
          allDays.push(day);
        }
      }
    }
  }

  const repos = user.repositories?.nodes || [];
  const totalStars = repos.reduce((sum, r) => sum + (Number(r?.stargazerCount) || 0), 0);

  const statsPayload = {
    username: user.login,
    totalCommits,
    totalPRs: Number(user.pullRequests?.totalCount) || 0,
    totalIssues: Number(user.issues?.totalCount) || 0,
    totalStars,
    totalRepos: Number(user.repositories?.totalCount) || repos.length,
    repos,
  };

  const todayIso = new Date().toISOString().slice(0, 10);
  const streakPayload = computeStreaks(allDays, todayIso);
  const recentWeeks = user.contributionsCollection?.contributionCalendar?.weeks || [];

  // Render all SVGs in memory before touching disk so partial/corrupt files are never written
  const outputs = [
    ["stats-dark.svg", renderStatsSvg(statsPayload, "dark")],
    ["stats-light.svg", renderStatsSvg(statsPayload, "light")],
    ["streak-dark.svg", renderStreakSvg(streakPayload, user.login, "dark")],
    ["streak-light.svg", renderStreakSvg(streakPayload, user.login, "light")],
    ["activity-dark.svg", renderActivitySvg(recentWeeks, user.login, "dark")],
    ["activity-light.svg", renderActivitySvg(recentWeeks, user.login, "light")],
  ];

  if (wakatimeUsername && wakatimeUsername.trim()) {
    const wakaData = await fetchWakaTimeStats(wakatimeUsername.trim());
    outputs.push(
      ["wakatime-dark.svg", renderWakaTimeSvg(wakaData, "dark")],
      ["wakatime-light.svg", renderWakaTimeSvg(wakaData, "light")]
    );
  } else {
    console.log("[generate-stats] WAKATIME_USERNAME not set; skipping wakatime SVGs.");
  }

  await mkdir(outDir, { recursive: true });
  for (const [filename, content] of outputs) {
    await writeFile(path.join(outDir, filename), content, "utf8");
  }

  return outputs.map(([filename]) => path.join(outDir, filename));
}

async function main() {
  const username = process.env.GITHUB_USERNAME || "kobayashikaitoo";
  const token = process.env.GITHUB_TOKEN;
  const wakatimeUsername = process.env.WAKATIME_USERNAME || "KobayashiKaito";
  const outDir = process.env.OUT_DIR || "dist";

  try {
    const written = await generateAllSvgs({ username, token, wakatimeUsername, outDir });
    console.log(`Generated ${written.length} SVG files in ${outDir}:`);
    for (const file of written) {
      console.log(` - ${file}`);
    }
  } catch (error) {
    console.error(`[generate-stats] Error: ${error.message}`);
    process.exit(1);
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main();
}
