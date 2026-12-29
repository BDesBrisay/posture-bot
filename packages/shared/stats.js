import { BUCKET, duration, hourLabel, MINUTE, percent } from './history.js';

const STEPS = [[90, 4], [80, 3], [70, 2], [60, 1]];
const step = score => score === null ? 'none' : (STEPS.find(([floor]) => score >= floor)?.[1] ?? 0);
const pct = score => score === null ? '—' : score + '%';
const timeOf = time => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function dayName(time, now) {
  const date = new Date(time);
  const today = new Date(now);
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

/** A strip across one session: colored where tracked, hollow during breaks inside it. */
export function timeline(session, end = session.end) {
  const span = Math.max(end - session.start, MINUTE);
  const at = time => ((time - session.start) / span * 100).toFixed(2) + '%';
  const parts = session.parts.map(([from, to]) =>
    `<i class="tl-part" style="left:${at(from)};width:calc(${at(to)} - ${at(from)})"></i>`).join('');
  const buckets = new Map();
  for (const [index, tracked, upright] of session.buckets) {
    const bucket = buckets.get(index) ?? [0, 0];
    bucket[0] += tracked; bucket[1] += upright;
    buckets.set(index, bucket);
  }
  const cells = [...buckets].map(([index, [tracked, upright]]) => {
    const from = Math.max(index * BUCKET, session.start);
    const to = Math.min((index + 1) * BUCKET, end);
    if (to <= from) return '';
    const score = percent(tracked, upright);
    return `<i class="tl-cell" data-step="${step(score)}" style="left:${at(from)};width:calc(${at(to)} - ${at(from)})" title="${timeOf(from)} · ${pct(score)} upright"></i>`;
  }).join('');
  return parts + cells;
}

export function createStats(byId) {
  const set = (id, text) => { const el = byId(id); if (el && el.textContent !== text) el.textContent = text; };
  const html = (id, markup) => { const el = byId(id); if (el && el.innerHTML !== markup) el.innerHTML = markup; };

  function session(summary, { live, label, sittingMs = 0 }) {
    const shown = summary.current ?? summary.last;
    const active = Boolean(summary.current);
    set('session-heading', active || live || !shown ? 'This session' : 'Last session');
    set('session-mode', label);
    const card = byId('session-card');
    card.dataset.empty = String(!shown);
    if (!shown) {
      set('percent', '—'); set('nudges', '0'); set('duration', '—'); set('restarts', '0');
      html('session-timeline', '');
      set('session-caption', 'Sessions within ' + summary.breakMinutes + ' minutes of each other count as one.');
      return;
    }
    set('percent', pct(shown.score));
    set('nudges', String(shown.nudges));
    set('duration', duration(shown.end - shown.start));
    set('restarts', String(shown.restarts));
    html('session-timeline', timeline(shown));
    set('session-caption', active && sittingMs >= MINUTE
      ? 'Started ' + timeOf(shown.start) + '. Sitting for ' + duration(sittingMs) + ' since your last break.'
      : active || live
      ? 'Started ' + timeOf(shown.start) + '. Breaks under ' + summary.breakMinutes + ' min stay in this session.'
      : dayName(shown.start, summary.now) + ', ' + timeOf(shown.start) + '–' + timeOf(shown.end) + '.');
  }

  function history(summary, { sample }) {
    const { today, week, thisWeek, hours, streak, insights, recent, cues, now } = summary;
    byId('stats').dataset.empty = String(!summary.sessionCount);
    set('stats-tag', sample ? 'Sample data' : 'Last 7 days');
    // Lead with today once there is something to show. Until then, the week speaks.
    const useToday = today.trackedMs >= MINUTE;
    const headline = useToday ? today.score : thisWeek.score;
    set('today-score', pct(headline));
    set('hero-label', useToday ? 'upright today' : thisWeek.trackedMs ? 'upright this week' : 'upright');
    const delta = useToday && thisWeek.score !== null && today.trackedMs < thisWeek.trackedMs ? today.score - thisWeek.score : null;
    const chip = byId('today-delta');
    chip.hidden = !delta;
    chip.dataset.tone = delta > 0 ? 'up' : 'down';
    set('today-delta', delta ? (delta > 0 ? '+' : '−') + Math.abs(delta) + ' vs 7-day avg' : '');
    set('week-total', thisWeek.trackedMs ? duration(thisWeek.trackedMs) + ' this week' : '');
    set('today-time', today.trackedMs ? duration(today.trackedMs) : '0m');
    set('today-sessions', String(today.sessions));
    set('today-nudges', String(today.nudges));
    set('streak', streak === 1 ? '1 day' : streak + ' days');

    const most = Math.max(...week.map(day => day.trackedMs), 30 * MINUTE);
    html('week-chart', week.map((day, i) => {
      const total = day.trackedMs / most * 100;
      const upright = day.trackedMs ? total * day.goodMs / day.trackedMs : 0;
      const isToday = i === week.length - 1;
      const tip = (isToday ? 'Today' : day.label) + ': ' + (day.trackedMs ? pct(day.score) + ' upright over ' + duration(day.trackedMs) +
        ', ' + day.nudges + (day.nudges === 1 ? ' nudge' : ' nudges') : 'no tracking');
      return `<div class="day${isToday ? ' today' : ''}" title="${tip}">` +
        `<div class="bar" style="--total:${total.toFixed(1)}%;--upright:${upright.toFixed(1)}%">` +
        `<i class="rest"></i><i class="upright"></i></div>` +
        `<span class="day-score">${day.trackedMs ? pct(day.score) : ''}</span>` +
        `<span class="day-name">${isToday ? 'Today' : day.label}</span></div>`;
    }).join(''));

    const used = hours.map((hour, i) => hour.trackedMs > 0 ? i : null).filter(i => i !== null);
    const from = Math.min(7, ...used);
    const to = Math.max(19, ...used);
    html('hour-strip', hours.slice(from, to + 1).map((hour, i) => {
      const h = from + i;
      const tip = hourLabel(h) + (hour.score === null ? (hour.trackedMs ? ': not enough data yet' : ': no tracking') : ': ' + hour.score + '% upright');
      const tick = h % 3 === 0 ? `<b>${hourLabel(h).replace(' ', '').toLowerCase().replace('m', '')}</b>` : '';
      return `<i data-step="${step(hour.score)}" title="${tip}">${tick}</i>`;
    }).join(''));

    byId('cue-figure').hidden = !cues.length;
    const top = cues[0]?.count ?? 1;
    const total = cues.reduce((sum, cue) => sum + cue.count, 0);
    set('cue-total', total ? total + (total === 1 ? ' nudge' : ' nudges') + ' this week' : '');
    html('cue-chart', cues.map(cue => `<li title="${cue.label}: ${cue.count} of ${total} nudges"><span class="cue-label">${cue.label}</span>` +
      `<span class="cue-track"><i style="width:${(cue.count / top * 100).toFixed(1)}%"></i></span><span class="cue-count">${cue.count}</span></li>`).join(''));

    html('insights', insights.length ? insights.map(item => `<li data-tone="${item.tone}">${escape(item.text)}</li>`).join('')
      : '<li data-tone="neutral">Insights appear after about half an hour of tracking.</li>');

    html('recent', recent.map(item => `<li>
      <div class="recent-head"><strong>${dayName(item.start, now)} · ${timeOf(item.start)}</strong><span>${pct(item.score)}</span></div>
      <div class="timeline" aria-hidden="true">${timeline(item)}</div>
      <p>${duration(item.end - item.start)} · ${item.nudges} ${item.nudges === 1 ? 'nudge' : 'nudges'}${item.restarts ? ' · ' + item.restarts + (item.restarts === 1 ? ' restart' : ' restarts') : ''}${item.longestMs >= MINUTE ? ' · best stretch ' + duration(item.longestMs) : ''}</p>
    </li>`).join(''));
  }

  return { session, history };
}
