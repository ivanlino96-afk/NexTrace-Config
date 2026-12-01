import pptxgen from 'pptxgenjs';

// ── Design tokens — mirrors the on-screen Report (TraceInputAnalizer) palette and the
// Nexteer "Weekly Project Status" one-pager template: light-gray header band + thin red
// rule beneath it, white cards with a left red accent bar (no full-width stripes beyond
// the template's own rule). The footer reuses the template's own standard brand mark —
// cropped straight from its slide master (the circuit-trace line + logo + tagline strip,
// bottom-right on every Nexteer deck) — instead of a plain NexTrace logo in the header. ──
const RED = 'DC0202';
const NAVY = '0B192C';
const TEXT_DARK = '0F172A';
const TEXT_BODY = '475569';
const TEXT_MUTED = '94A3B8';
const BORDER = 'E2E8F0';
const HEADER_BG = 'F6F7F9';
const TRACK_BG = 'E2E8F0';
// Full-width circuit-line + logo band, cropped straight from the template's own slide
// master background (ppt/media/image12.jpeg) — the master draws it edge-to-edge, not just
// as a right-aligned strip, so the generated deck reuses that same full-width crop.
const FOOTER_BAND_PATH = '/nexteer-footer-band.png';
const FOOTER_BAND_RATIO = 4000 / 240;
const SLIDE_W = 13.33;
const FOOTER_BAND_H = SLIDE_W / FOOTER_BAND_RATIO;
const FOOTER_BAND_Y = 7.5 - FOOTER_BAND_H;
// Content must stay clear of this line; the footer band and page number live below it.
const SAFE_CONTENT_BOTTOM = FOOTER_BAND_Y - 0.1;

// The deck's one status vocabulary — the user's own glossy reference icons (On Track /
// Delayed / Stop), used everywhere a status appears (Timeline card, per-line Project
// Status card, the comparison table's STATUS column) instead of the on-screen app's own
// 4-state OK/Contained/Warning/Risk text. Generated to match the reference image's look
// (glossy sphere, white ring, pastel inner fill, white glyph) — see scripts/ in this repo's
// history for the generator; the PNGs themselves live in frontend/public.
export type PptxStatusKey = 'on-track' | 'delayed' | 'stop';
export const STATUS_ICON_META: Record<PptxStatusKey, { label: string; color: string; icon: string }> = {
  'on-track': { label: 'On Track', color: '22A34A', icon: '/status-on-track.png' },
  delayed: { label: 'Delayed', color: 'F5B20A', icon: '/status-delayed.png' },
  stop: { label: 'Stop', color: 'D31E1E', icon: '/status-stop.png' },
};

export interface PptxPhaseBreakdown {
  shortName: string;
  pct: number;
  color: string;
}

export interface PptxLineSummary {
  label: string;
  implPercent: number;
  donePhasesCount: number;
  phases: PptxPhaseBreakdown[];
  machinesMapped: number;
  machinesTotal: number;
  statusKey: PptxStatusKey;
  sourceDb: string;
  startDateLabel: string;
  endDateLabel: string;
  durationLabel: string;
}

// Mirrors the on-screen Time Plan Gantt's own computed shape (ganttData) — day offsets are
// absolute across the whole program (0-based), not relative to each line's own start.
export interface PptxTimelineActivity {
  name: string;
  startDay: number;
  span: number;
  isErrorFree: boolean;
  amberFraction: number;
  isContinuous: boolean;
  continuousSpan: number;
  showInfinity: boolean;
}

export interface PptxTimelineLine {
  label: string;
  weekLabel: string;
  activities: PptxTimelineActivity[];
}

export interface PptxTimelineData {
  totalDays: number;
  weekGroups: { label: string; span: number }[];
  lines: PptxTimelineLine[];
  // Business-day index of "today" on this same axis — null when today falls outside the
  // program's own date range (nothing to mark).
  todayDayIndex: number | null;
}

export interface PptxGlobalSummary {
  implPercent: number;
  machinesMapped: number;
  machinesTotal: number;
  activeLines: number;
  totalLines: number;
  timelineStatusKey: PptxStatusKey;
}

// A plain string (Decisions/Risks — no owner) or an activity with its owner (Working
// Today/Completed) — rendered as one bullet line with the owner name in bold, same idea
// as the template's one-pager goals list ("Due: ... Owner: ...").
export type PptxBulletItem = string | { text: string; owner?: string };

export interface ReportPptxExportInput {
  plantName: string;
  generatedAtLabel: string;
  champion: string;
  global: PptxGlobalSummary;
  timeline: PptxTimelineData;
  lines: PptxLineSummary[];
  todayItems: PptxBulletItem[];
  completedItems: PptxBulletItem[];
  decisions: PptxBulletItem[];
  risks: PptxBulletItem[];
}

const capItems = (items: PptxBulletItem[], max: number): PptxBulletItem[] => {
  if (items.length === 0) return ['None reported'];
  if (items.length <= max) return items;
  return [...items.slice(0, max), `+${items.length - max} more…`];
};

function addHeader(slide: pptxgen.Slide, pres: pptxgen, eyebrow: string, title: string, subtitle: string, champion: string) {
  slide.addShape(pres.ShapeType.rect, { x: 0, y: 0, w: '100%', h: 1.15, fill: { color: HEADER_BG }, line: { type: 'none' } });
  slide.addShape(pres.ShapeType.rect, { x: 0, y: 1.15, w: '100%', h: 0.03, fill: { color: RED }, line: { type: 'none' } });
  slide.addText(eyebrow.toUpperCase(), { x: 0.5, y: 0.16, w: 8, h: 0.26, fontFace: 'Calibri', fontSize: 10.5, bold: true, color: RED, charSpacing: 1.5, isTextBox: true, margin: 0 });
  slide.addText(title, { x: 0.5, y: 0.4, w: 8.6, h: 0.46, fontFace: 'Calibri', fontSize: 22, bold: true, color: TEXT_DARK, isTextBox: true, margin: 0 });
  slide.addText(subtitle, { x: 0.5, y: 0.84, w: 8.6, h: 0.26, fontFace: 'Calibri', fontSize: 11, color: TEXT_MUTED, isTextBox: true, margin: 0 });
  slide.addText('CHAMPION', { x: 9.33, y: 0.32, w: 3.5, h: 0.2, fontFace: 'Calibri', fontSize: 9, bold: true, color: TEXT_MUTED, charSpacing: 1, align: 'right', isTextBox: true, margin: 0 });
  slide.addText(champion, { x: 9.33, y: 0.52, w: 3.5, h: 0.3, fontFace: 'Calibri', fontSize: 15, bold: true, color: TEXT_DARK, align: 'right', isTextBox: true, margin: 0 });
}

function addFooter(slide: pptxgen.Slide, pres: pptxgen, pageNumber: number) {
  // Standard Nexteer footer mark, full slide width — same crop and placement as the
  // corporate template's own slide master (circuit-trace line + logo + tagline).
  slide.addImage({ path: FOOTER_BAND_PATH, x: 0, y: FOOTER_BAND_Y, w: SLIDE_W, h: FOOTER_BAND_H });
  slide.addText(String(pageNumber), { x: 0.3, y: FOOTER_BAND_Y + FOOTER_BAND_H * 0.42, w: 0.5, h: 0.3, fontFace: 'Calibri', fontSize: 12, bold: true, color: TEXT_DARK, isTextBox: true, margin: 0 });
}

function addCard(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; accent: string; label: string; big: string; bigColor?: string; sub?: string },
) {
  const { x, y, w, h, accent, label, big, bigColor, sub } = opts;
  slide.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: BORDER, width: 1 } });
  slide.addShape(pres.ShapeType.rect, { x, y: y + 0.1, w: 0.05, h: h - 0.2, fill: { color: accent }, line: { type: 'none' } });
  slide.addText(label.toUpperCase(), { x: x + 0.22, y: y + 0.14, w: w - 0.4, h: 0.24, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
  slide.addText(big, { x: x + 0.22, y: y + 0.4, w: w - 0.4, h: h - 0.7, fontFace: 'Calibri', fontSize: 30, bold: true, color: bigColor ?? TEXT_DARK, isTextBox: true, margin: 0, valign: 'top' });
  if (sub) slide.addText(sub, { x: x + 0.22, y: y + h - 0.32, w: w - 0.4, h: 0.24, fontFace: 'Calibri', fontSize: 9.5, color: TEXT_BODY, isTextBox: true, margin: 0 });
}

// Project Status KPI slot — icon + label instead of plain colored text, same 3-state
// glossy indicator as the Timeline card and the comparison table's STATUS column.
function addStatusCard(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; statusKey: PptxStatusKey; sub: string },
) {
  const { x, y, w, h, statusKey, sub } = opts;
  const meta = STATUS_ICON_META[statusKey];
  slide.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: BORDER, width: 1 } });
  slide.addShape(pres.ShapeType.rect, { x, y: y + 0.1, w: 0.05, h: h - 0.2, fill: { color: meta.color }, line: { type: 'none' } });
  slide.addText('PROJECT STATUS', { x: x + 0.22, y: y + 0.14, w: w - 0.4, h: 0.22, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
  const iconSize = Math.min(0.5, h - 0.72);
  const iconY = y + 0.4;
  slide.addImage({ path: meta.icon, x: x + 0.22, y: iconY, w: iconSize, h: iconSize });
  slide.addText(meta.label, { x: x + 0.22 + iconSize + 0.14, y: iconY, w: w - 0.4 - iconSize - 0.14, h: iconSize, valign: 'middle', fontFace: 'Calibri', fontSize: 16, bold: true, color: meta.color, isTextBox: true, margin: 0 });
  slide.addText(sub, { x: x + 0.22, y: y + h - 0.3, w: w - 0.4, h: 0.22, fontFace: 'Calibri', fontSize: 9.5, color: TEXT_BODY, isTextBox: true, margin: 0 });
}

function addProgressBar(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; label: string; pct: number; color: string },
) {
  const { x, y, w, label, pct, color } = opts;
  slide.addText(label, { x, y, w: w - 0.5, h: 0.2, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: TEXT_BODY, isTextBox: true, margin: 0 });
  slide.addText(`${pct}%`, { x: x + w - 0.5, y, w: 0.5, h: 0.2, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: TEXT_DARK, align: 'right', isTextBox: true, margin: 0 });
  const barY = y + 0.22, barH = 0.1;
  slide.addShape(pres.ShapeType.roundRect, { x, y: barY, w, h: barH, rectRadius: 0.05, fill: { color: TRACK_BG }, line: { type: 'none' } });
  const fillW = Math.max(0.05, (Math.min(100, Math.max(0, pct)) / 100) * w);
  slide.addShape(pres.ShapeType.roundRect, { x, y: barY, w: fillW, h: barH, rectRadius: 0.05, fill: { color }, line: { type: 'none' } });
}

// Draws one line's activities as day-proportional segments on an existing track — amber
// (error-free, in progress) / navy (execution) / grey (continuous loading after go-live),
// same palette as the on-screen Time Plan Gantt. Shared by the condensed Timeline KPI card
// and each line slide's own full-width Time Plan panel so the two never drift apart.
function addGanttSegments(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; totalDays: number; activities: PptxTimelineActivity[] },
) {
  const { x, y, w, h, totalDays, activities } = opts;
  activities.forEach(act => {
    const segs: { startDay: number; span: number; color: string }[] = [];
    if (act.isErrorFree) {
      const amberSpan = act.span * act.amberFraction;
      if (amberSpan > 0) segs.push({ startDay: act.startDay, span: amberSpan, color: 'F59E0B' });
      if (act.span - amberSpan > 0) segs.push({ startDay: act.startDay + amberSpan, span: act.span - amberSpan, color: NAVY });
    } else {
      segs.push({ startDay: act.startDay, span: act.span, color: NAVY });
    }
    if (act.isContinuous && act.continuousSpan > 0) segs.push({ startDay: act.startDay + act.span, span: act.continuousSpan, color: 'CBD5E1' });
    segs.forEach(seg => {
      const segX = x + (seg.startDay / totalDays) * w;
      const segW = Math.max(0.025, (seg.span / totalDays) * w);
      slide.addShape(pres.ShapeType.roundRect, { x: segX, y, w: segW, h, rectRadius: 0.02, fill: { color: seg.color }, line: { type: 'none' } });
    });
    if (act.showInfinity) {
      slide.addText('∞', { x: x + w - 0.16, y: y - 0.04, w: 0.16, h: h + 0.08, align: 'center', valign: 'middle', fontFace: 'Calibri', fontSize: 9, bold: true, color: TEXT_MUTED, isTextBox: true, margin: 0 });
    }
  });
}

// Navy WEEK-band header, proportioned by each week's share of the whole program (there's
// no per-day resolution to spare in these condensed widths) — same header the on-screen
// Gantt shows above its day columns.
function addWeekHeaderBand(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; timeline: PptxTimelineData; fontSize: number; minLabelW: number; compact?: boolean },
) {
  const { x, y, w, h, timeline, fontSize, minLabelW, compact } = opts;
  slide.addShape(pres.ShapeType.rect, { x, y, w, h, fill: { color: NAVY }, line: { type: 'none' } });
  let acc = 0;
  timeline.weekGroups.forEach((wg, i) => {
    const segW = (wg.span / timeline.totalDays) * w;
    if (segW > minLabelW) {
      slide.addText(compact ? `W${i + 1}` : `WEEK ${i + 1}`, { x: x + acc, y, w: segW, h, align: 'center', valign: 'middle', fontFace: 'Calibri', fontSize, bold: true, color: 'FFFFFF', isTextBox: true, margin: 0 });
    }
    acc += segW;
  });
}

// Dashed red "today" marker — same as the on-screen Gantt's — spanning a track's full
// height at its day-proportional x position. No-op when today is outside the program.
function addTodayMarker(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; totalDays: number; todayDayIndex: number | null },
) {
  const { x, y, w, h, totalDays, todayDayIndex } = opts;
  if (todayDayIndex === null || totalDays === 0) return;
  const lineX = x + (todayDayIndex / totalDays) * w;
  slide.addShape(pres.ShapeType.line, { x: lineX, y, w: 0, h, line: { color: RED, width: 1.25, dashType: 'dash' } });
}

// Third global-summary KPI slot — a condensed read of the on-screen Time Plan Gantt: same
// navy WEEK header, same red-tagged line labels, same amber (error-free, in progress) / navy
// (execution) / grey (continuous loading after go-live) pill-bar colors as the real chart,
// just collapsed to one row per line instead of one row per activity so it fits the slot.
function addTimelineCard(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; statusKey: PptxStatusKey; timeline: PptxTimelineData },
) {
  const { x, y, w, h, statusKey, timeline } = opts;
  const meta = STATUS_ICON_META[statusKey];
  slide.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.08, fill: { color: 'FFFFFF' }, line: { color: BORDER, width: 1 } });
  slide.addShape(pres.ShapeType.rect, { x, y: y + 0.1, w: 0.05, h: h - 0.2, fill: { color: meta.color }, line: { type: 'none' } });

  const leftW = 1.3;
  slide.addText('TIMELINE', { x: x + 0.2, y: y + 0.14, w: leftW - 0.3, h: 0.2, fontFace: 'Calibri', fontSize: 9, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });

  const iconSize = 0.46;
  const iconX = x + 0.2 + (leftW - 0.3 - iconSize) / 2;
  const iconY = y + 0.38;
  slide.addImage({ path: meta.icon, x: iconX, y: iconY, w: iconSize, h: iconSize });
  slide.addText(meta.label, { x: x + 0.2, y: iconY + iconSize + 0.06, w: leftW - 0.3, h: 0.3, align: 'center', fontFace: 'Calibri', fontSize: 8.5, bold: true, color: meta.color, isTextBox: true, margin: 0 });

  const rightX = x + leftW + 0.08;
  const rightW = w - leftW - 0.26;
  if (timeline.totalDays === 0 || timeline.lines.length === 0) {
    slide.addText('Set a plan start date for each line to see its Time Plan here.', { x: rightX, y: y + 0.4, w: rightW, h: 0.4, fontFace: 'Calibri', fontSize: 8.5, italic: true, color: TEXT_MUTED, isTextBox: true, margin: 0, valign: 'middle' });
    return;
  }

  // Mini navy header — same WEEK bands as the real chart, proportioned to each week's
  // share of the whole program instead of a fixed day width (there's no room for days here).
  // Aligned to the day TRACK below (trackX/trackW), not the row's full width, or the week
  // boundaries would drift from the bars they're meant to label.
  const tagW = 0.5;
  const trackX = rightX + tagW + 0.06;
  const trackW = rightW - tagW - 0.06;
  const headerY = y + 0.12, headerH = 0.15;
  addWeekHeaderBand(slide, pres, { x: trackX, y: headerY, w: trackW, h: headerH, timeline, fontSize: 6.5, minLabelW: 0.38, compact: true });

  const rows = timeline.lines.slice(0, 4);
  const rowsTop = headerY + headerH + 0.05;
  const rowH = (y + h - 0.12 - rowsTop) / Math.max(1, rows.length);
  rows.forEach((l, i) => {
    const rowY = rowsTop + i * rowH;
    slide.addText(l.label.toUpperCase().slice(0, 4), { x: rightX, y: rowY, w: tagW, h: rowH, valign: 'middle', fontFace: 'Calibri', fontSize: 6.5, bold: true, color: RED, isTextBox: true, margin: 0 });
    const barY = rowY + rowH / 2 - 0.05, barH = 0.1;
    slide.addShape(pres.ShapeType.roundRect, { x: trackX, y: barY, w: trackW, h: barH, rectRadius: 0.02, fill: { color: TRACK_BG }, line: { type: 'none' } });
    addGanttSegments(slide, pres, { x: trackX, y: barY, w: trackW, h: barH, totalDays: timeline.totalDays, activities: l.activities });
  });

  addTodayMarker(slide, pres, { x: trackX, y: headerY, w: trackW, h: rowsTop - headerY + rows.length * rowH, totalDays: timeline.totalDays, todayDayIndex: timeline.todayDayIndex });
}

function addBulletCard(
  slide: pptxgen.Slide, pres: pptxgen,
  opts: { x: number; y: number; w: number; h: number; accent: string; title: string; items: PptxBulletItem[] },
) {
  const { x, y, w, h, accent, title, items } = opts;
  slide.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: 0.06, fill: { color: 'FFFFFF' }, line: { color: BORDER, width: 1 } });
  slide.addShape(pres.ShapeType.rect, { x, y: y + 0.08, w: 0.04, h: h - 0.16, fill: { color: accent }, line: { type: 'none' } });
  slide.addText(title.toUpperCase(), { x: x + 0.18, y: y + 0.1, w: w - 0.36, h: 0.22, fontFace: 'Calibri', fontSize: 9, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
  // Each item is one bullet "paragraph" — a plain string is a single run; an activity with
  // an owner is two runs on the same line (text, then " — Owner" in bold), breakLine only
  // on the run that ends the paragraph so the owner never starts its own bullet.
  const runs: pptxgen.TextProps[] = [];
  items.forEach((it, i) => {
    const isLast = i === items.length - 1;
    if (typeof it === 'string') {
      runs.push({ text: it, options: { bullet: { code: '25CF' }, color: TEXT_BODY, breakLine: !isLast } });
    } else {
      runs.push({ text: it.text, options: { bullet: { code: '25CF' }, color: TEXT_BODY, breakLine: !it.owner && !isLast } });
      if (it.owner) runs.push({ text: ` — ${it.owner}`, options: { bold: true, color: TEXT_DARK, breakLine: !isLast } });
    }
  });
  slide.addText(runs, { x: x + 0.18, y: y + 0.36, w: w - 0.36, h: h - 0.46, fontFace: 'Calibri', fontSize: 10, isTextBox: true, margin: 0, valign: 'top', paraSpaceAfter: 4 });
}

function buildGlobalSlide(pres: pptxgen, input: ReportPptxExportInput, pageNumber: number) {
  const slide = pres.addSlide();
  addHeader(slide, pres, 'NexTrace Hierarchy Rollout', `${input.plantName} — Global Summary`, `Weekly Executive Status Report · Generated ${input.generatedAtLabel}`, input.champion);

  // Same row the on-screen Time Plan uses for proportions: Overall Progress/Machines Mapped
  // stay compact, Timeline gets the rest — its mini Gantt needs the extra width to read.
  const cardY = 1.42, cardH = 1.3, gap = 0.22, kpiCardW = 2.95, timelineCardW = 13.33 - 1 - kpiCardW * 2 - gap * 2;
  addCard(slide, pres, { x: 0.5, y: cardY, w: kpiCardW, h: cardH, accent: RED, label: 'Overall Progress (avg)', big: `${input.global.implPercent}%`, sub: `${input.global.activeLines} / ${input.global.totalLines} lines reporting` });
  addCard(slide, pres, { x: 0.5 + kpiCardW + gap, y: cardY, w: kpiCardW, h: cardH, accent: '0284C7', label: 'Machines Mapped', big: `${input.global.machinesMapped} / ${input.global.machinesTotal}`, bigColor: '0284C7', sub: `${input.global.machinesTotal > 0 ? Math.round((input.global.machinesMapped / input.global.machinesTotal) * 100) : 0}% complete` });
  addTimelineCard(slide, pres, { x: 0.5 + (kpiCardW + gap) * 2, y: cardY, w: timelineCardW, h: cardH, statusKey: input.global.timelineStatusKey, timeline: input.timeline });

  // Per-line comparison table
  const tableY = cardY + cardH + 0.3;
  const rows: pptxgen.TableRow[] = [
    [
      { text: 'LINE', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, fontSize: 10 } },
      { text: 'PROGRESS', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, fontSize: 10, align: 'center' } },
      { text: 'MACHINES', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, fontSize: 10, align: 'center' } },
      { text: 'STATUS', options: { bold: true, color: 'FFFFFF', fill: { color: NAVY }, fontSize: 10, align: 'center' } },
    ],
    ...input.lines.map((l, i): pptxgen.TableRow => {
      const bg = i % 2 === 0 ? 'FFFFFF' : 'F8FAFC';
      return [
        { text: l.label, options: { fontSize: 10.5, bold: true, color: TEXT_DARK, fill: { color: bg } } },
        { text: `${l.implPercent}%`, options: { fontSize: 10.5, color: TEXT_BODY, align: 'center', fill: { color: bg } } },
        { text: `${l.machinesMapped} / ${l.machinesTotal}`, options: { fontSize: 10.5, color: TEXT_BODY, align: 'center', fill: { color: bg } } },
        { text: STATUS_ICON_META[l.statusKey].label, options: { fontSize: 10.5, bold: true, color: STATUS_ICON_META[l.statusKey].color, align: 'center', fill: { color: bg } } },
      ];
    }),
  ];
  // rowH is set explicitly (not left to pptxgenjs's natural sizing) so the table's real
  // height is known up front — the 2x2 grid below needs that to size itself without risking
  // running past the footer when there are more than the usual 4 lines.
  const tableRowH = 0.3;
  slide.addTable(rows, { x: 0.5, y: tableY, w: 12.33, colW: [4.33, 2.67, 2.67, 2.67], rowH: tableRowH, border: { type: 'solid', color: BORDER, pt: 0.75 }, autoPage: false });

  // Working Today / Completed / Decisions / Risks — 2x2 grid, sized to whatever vertical
  // space is left above the footer (clamped to a safe range) instead of a fixed height, so
  // an unusually long line list never pushes it off the bottom of the slide.
  const tableBottom = tableY + tableRowH * (input.lines.length + 1);
  const gridY = tableBottom + 0.22;
  const gridGap = 0.22, gridW = (13.33 - 1 - gridGap) / 2;
  // Floor is low (not ~0.85) on purpose: with the usual 4-6 lines this clamps to the 1.6
  // ceiling anyway, but it must never force the grid past the footer when there are more.
  const gridH = Math.min(1.6, Math.max(0.45, (SAFE_CONTENT_BOTTOM - gridY - gridGap) / 2));
  addBulletCard(slide, pres, { x: 0.5, y: gridY, w: gridW, h: gridH, accent: '0284C7', title: 'Working Today', items: capItems(input.todayItems, 4) });
  addBulletCard(slide, pres, { x: 0.5 + gridW + gridGap, y: gridY, w: gridW, h: gridH, accent: '10B981', title: 'Completed', items: capItems(input.completedItems, 4) });
  addBulletCard(slide, pres, { x: 0.5, y: gridY + gridH + 0.18, w: gridW, h: gridH, accent: RED, title: 'Decisions Needed & Next Steps', items: capItems(input.decisions, 4) });
  addBulletCard(slide, pres, { x: 0.5 + gridW + gridGap, y: gridY + gridH + 0.18, w: gridW, h: gridH, accent: 'F59E0B', title: 'Risks & Blockers', items: capItems(input.risks, 4) });

  addFooter(slide, pres, pageNumber);
}

function buildLineSlide(pres: pptxgen, input: ReportPptxExportInput, line: PptxLineSummary, pageNumber: number) {
  const slide = pres.addSlide();
  addHeader(slide, pres, 'NexTrace Hierarchy Rollout', `${input.plantName} — ${line.label}`, `Weekly Executive Status Report · Generated ${input.generatedAtLabel}`, input.champion);

  const cardY = 1.3, cardH = 1.0, gap = 0.26, cardW = (13.33 - 1 - gap * 2) / 3;
  addCard(slide, pres, { x: 0.5, y: cardY, w: cardW, h: cardH, accent: RED, label: 'Overall Progress', big: `${line.implPercent}%`, sub: `${line.donePhasesCount} / 6 phases at 100%` });
  addCard(slide, pres, { x: 0.5 + cardW + gap, y: cardY, w: cardW, h: cardH, accent: '0284C7', label: 'Machines Mapped', big: `${line.machinesMapped} / ${line.machinesTotal}`, bigColor: '0284C7', sub: `${line.machinesTotal > 0 ? Math.round((line.machinesMapped / line.machinesTotal) * 100) : 0}% complete` });
  addStatusCard(slide, pres, { x: 0.5 + (cardW + gap) * 2, y: cardY, w: cardW, h: cardH, statusKey: line.statusKey, sub: `Source: ${line.sourceDb}` });

  // Phase breakdown — 2 columns x 3 rows of progress bars
  const phaseY = cardY + cardH + 0.2;
  slide.addText('PHASE BREAKDOWN', { x: 0.5, y: phaseY, w: 6, h: 0.18, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
  const rowH = 0.34, colGap = 0.4, colW = (12.33 - colGap) / 2;
  line.phases.forEach((p, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    addProgressBar(slide, pres, { x: 0.5 + col * (colW + colGap), y: phaseY + 0.22 + row * rowH, w: colW, label: p.shortName, pct: p.pct, color: p.color });
  });

  // This line's own real Time Plan — same week header + amber/navy/grey segments, on the
  // same whole-program day axis, as the on-screen Gantt and the Timeline KPI card, so the
  // slide never shows a date/duration that disagrees with what the chart actually draws.
  const panelY = phaseY + 0.22 + 3 * rowH + 0.14;
  const timelineLine = input.timeline.lines.find(l => l.label === line.label);
  let dateY = panelY;
  if (timelineLine && input.timeline.totalDays > 0) {
    slide.addText('TIME PLAN', { x: 0.5, y: panelY, w: 4, h: 0.16, fontFace: 'Calibri', fontSize: 9.5, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
    const whY = panelY + 0.18, whH = 0.14;
    addWeekHeaderBand(slide, pres, { x: 0.5, y: whY, w: 12.33, h: whH, timeline: input.timeline, fontSize: 7.5, minLabelW: 0.55 });
    const barY = whY + whH + 0.04, barH = 0.14;
    slide.addShape(pres.ShapeType.roundRect, { x: 0.5, y: barY, w: 12.33, h: barH, rectRadius: 0.03, fill: { color: TRACK_BG }, line: { type: 'none' } });
    addGanttSegments(slide, pres, { x: 0.5, y: barY, w: 12.33, h: barH, totalDays: input.timeline.totalDays, activities: timelineLine.activities });
    addTodayMarker(slide, pres, { x: 0.5, y: whY, w: 12.33, h: barY + barH - whY, totalDays: input.timeline.totalDays, todayDayIndex: input.timeline.todayDayIndex });
    dateY = barY + barH + 0.12;
  }
  // Start / Duration / End
  const dateH = 0.56;
  const dateW = (12.33 - 0.4) / 3;
  const dateBox = (x: number, label: string, value: string, color = TEXT_DARK) => {
    slide.addShape(pres.ShapeType.roundRect, { x, y: dateY, w: dateW, h: dateH, rectRadius: 0.06, fill: { color: 'FFFFFF' }, line: { color: BORDER, width: 1 } });
    slide.addText(label.toUpperCase(), { x: x + 0.18, y: dateY + 0.08, w: dateW - 0.36, h: 0.18, fontFace: 'Calibri', fontSize: 8, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
    slide.addText(value, { x: x + 0.18, y: dateY + 0.28, w: dateW - 0.36, h: 0.28, fontFace: 'Calibri', fontSize: 12, bold: true, color, isTextBox: true, margin: 0 });
  };
  dateBox(0.5, 'Start Date', line.startDateLabel);
  dateBox(0.5 + dateW + 0.2, 'Duration', line.durationLabel);
  dateBox(0.5 + (dateW + 0.2) * 2, 'End Date', line.endDateLabel, RED);

  // Working Today / Completed / Decisions / Risks — same shared plant-wide items shown
  // on screen regardless of which line is selected, so every line slide carries them too.
  const gridY = dateY + dateH + 0.16;
  const gridGap = 0.14, gridW = (13.33 - 1 - gridGap) / 2;
  const gridH = Math.min(0.95, Math.max(0.45, (SAFE_CONTENT_BOTTOM - gridY - gridGap) / 2));
  addBulletCard(slide, pres, { x: 0.5, y: gridY, w: gridW, h: gridH, accent: '0284C7', title: 'Working Today', items: capItems(input.todayItems, 3) });
  addBulletCard(slide, pres, { x: 0.5 + gridW + gridGap, y: gridY, w: gridW, h: gridH, accent: '10B981', title: 'Completed', items: capItems(input.completedItems, 3) });
  addBulletCard(slide, pres, { x: 0.5, y: gridY + gridH + gridGap, w: gridW, h: gridH, accent: RED, title: 'Decisions Needed & Next Steps', items: capItems(input.decisions, 3) });
  addBulletCard(slide, pres, { x: 0.5 + gridW + gridGap, y: gridY + gridH + gridGap, w: gridW, h: gridH, accent: 'F59E0B', title: 'Risks & Blockers', items: capItems(input.risks, 3) });

  addFooter(slide, pres, pageNumber);
}

// Dedicated full Gantt slide — the condensed Timeline KPI card on the global slide is a
// glance only; this is the real, full-fidelity reproduction of the on-screen Time Plan:
// navy WEEK header, one pink line-header row per line, then one pill-bar row per activity
// (not merged into a single row), same amber/navy/grey palette and dashed "today" marker.
function buildTimePlanSlide(pres: pptxgen, input: ReportPptxExportInput, pageNumber: number) {
  const slide = pres.addSlide();
  addHeader(slide, pres, 'NexTrace Hierarchy Rollout', `${input.plantName} — Time Plan`, `Weekly Executive Status Report · Generated ${input.generatedAtLabel}`, input.champion);

  const timeline = input.timeline;
  const contentX = 0.5, contentW = 12.33, contentTop = 1.32;

  if (timeline.totalDays === 0 || timeline.lines.length === 0) {
    slide.addText('Set a plan start date and duration for each line to see its real Time Plan here.', { x: contentX, y: contentTop, w: contentW, h: 1, align: 'center', valign: 'middle', fontFace: 'Calibri', fontSize: 12, italic: true, color: TEXT_MUTED, isTextBox: true, margin: 0 });
    addFooter(slide, pres, pageNumber);
    return;
  }

  const labelW = 2.1;
  const chartX = contentX + labelW;
  const chartW = contentW - labelW;

  const navyHeaderH = 0.3;
  slide.addShape(pres.ShapeType.rect, { x: contentX, y: contentTop, w: contentW, h: navyHeaderH, fill: { color: NAVY }, line: { type: 'none' } });
  slide.addText('ACTIVITY', { x: contentX + 0.15, y: contentTop, w: labelW - 0.3, h: navyHeaderH, valign: 'middle', fontFace: 'Calibri', fontSize: 8, bold: true, color: TEXT_MUTED, charSpacing: 1, isTextBox: true, margin: 0 });
  addWeekHeaderBand(slide, pres, { x: chartX, y: contentTop, w: chartW, h: navyHeaderH, timeline, fontSize: 9.5, minLabelW: 0.5 });

  // Row height is whatever fits every line-header + activity row above the footer, between
  // a legible ceiling and a safety floor — never computed so large it would overflow.
  let rowY = contentTop + navyHeaderH;
  const legendH = 0.22;
  const bottomLimit = SAFE_CONTENT_BOTTOM - legendH - 0.08;
  const totalRows = timeline.lines.reduce((n, l) => n + 1 + l.activities.length, 0);
  const rowH = Math.min(0.34, Math.max(0.14, (bottomLimit - rowY) / Math.max(1, totalRows)));
  const labelFontSize = rowH >= 0.22 ? 8 : 7;

  timeline.lines.forEach(l => {
    slide.addShape(pres.ShapeType.rect, { x: contentX, y: rowY, w: contentW, h: rowH, fill: { color: 'FEF2F2' }, line: { type: 'none' } });
    slide.addShape(pres.ShapeType.rect, { x: contentX, y: rowY, w: 0.04, h: rowH, fill: { color: RED }, line: { type: 'none' } });
    slide.addText(
      [{ text: l.label.toUpperCase(), options: { bold: true, color: TEXT_DARK } }, { text: `  ${l.weekLabel}`, options: { bold: true, color: RED } }],
      { x: contentX + 0.15, y: rowY, w: contentW - 0.3, h: rowH, valign: 'middle', fontFace: 'Calibri', fontSize: Math.min(9.5, labelFontSize + 1.5), isTextBox: true, margin: 0 },
    );
    rowY += rowH;

    l.activities.forEach(act => {
      slide.addText(act.name, { x: contentX + 0.15, y: rowY, w: labelW - 0.3, h: rowH, valign: 'middle', fontFace: 'Calibri', fontSize: labelFontSize, color: TEXT_BODY, isTextBox: true, margin: 0 });
      const barH = Math.min(0.2, rowH - 0.08);
      const barY = rowY + (rowH - barH) / 2;
      slide.addShape(pres.ShapeType.roundRect, { x: chartX, y: barY, w: chartW, h: barH, rectRadius: 0.03, fill: { color: TRACK_BG }, line: { type: 'none' } });
      addGanttSegments(slide, pres, { x: chartX, y: barY, w: chartW, h: barH, totalDays: timeline.totalDays, activities: [act] });
      rowY += rowH;
    });
  });

  addTodayMarker(slide, pres, { x: chartX, y: contentTop + navyHeaderH, w: chartW, h: rowY - (contentTop + navyHeaderH), totalDays: timeline.totalDays, todayDayIndex: timeline.todayDayIndex });

  slide.addText('Bars: navy = execution · amber = in progress · grey = continuous loading stays active after go-live. Dashed red line = today.', { x: contentX, y: rowY + 0.06, w: contentW, h: legendH, fontFace: 'Calibri', fontSize: 8, color: TEXT_MUTED, isTextBox: true, margin: 0 });

  addFooter(slide, pres, pageNumber);
}

export async function exportReportToPptx(input: ReportPptxExportInput): Promise<void> {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE';
  pres.author = 'NexTrace Hierarchy Configurator';
  pres.company = 'Nexteer Automotive';
  pres.title = `${input.plantName} — Weekly Executive Status Report`;

  buildGlobalSlide(pres, input, 1);
  buildTimePlanSlide(pres, input, 2);
  input.lines.forEach((line, i) => buildLineSlide(pres, input, line, i + 3));

  const safePlant = input.plantName.replace(/[^A-Za-z0-9_-]/g, '_');
  await pres.writeFile({ fileName: `NHC_Report_${safePlant}_${new Date().toISOString().slice(0, 10)}.pptx` });
}
