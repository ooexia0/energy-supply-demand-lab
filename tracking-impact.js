/* 单个用电项目的时序对照。电量单位为万千瓦时，指定日同时网供负荷为兆瓦。 */
(function () {
  'use strict';
  const dayMs = 86400000;
  const missing = v => v == null || (typeof v === 'string' && v.trim() === '');

  function number(value, label, max = Infinity) {
    if (missing(value)) throw new Error('请填写' + label);
    const n = typeof value === 'string' && /^(?:\d+\.?\d*|\.\d+)$/.test(value.trim())
      ? Number(value) : value;
    if (!Number.isFinite(n) || n < 0 || n > max) {
      throw new Error(label + (max === 100 ? '应在0%至100%之间' : '应为非负数'));
    }
    return n;
  }

  // 按自然日核算，统一使用 UTC 日界，避免本机时区和夏令时影响天数。
  function parseDay(value, label) {
    if (missing(value)) throw new Error('请填写' + label);
    if (typeof value === 'string' && /^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) {
      const stamp = Date.parse(value + 'T00:00:00Z');
      if (Number.isFinite(stamp) && new Date(stamp).toISOString().slice(0, 10) === value) {
        return stamp;
      }
    }
    throw new Error(label + '应为有效日期，格式为 YYYY-MM-DD');
  }

  function monthIndex(stamp) {
    const d = new Date(stamp);
    return d.getUTCFullYear() * 12 + d.getUTCMonth();
  }

  function compare(oldValue, newValue) {
    if (!Number.isFinite(oldValue) || !Number.isFinite(newValue)) {
      throw new Error('试算结果超出数值范围，请检查输入量级');
    }
    return {old: oldValue, new: newValue, delta: newValue - oldValue};
  }

  function calculate(params) {
    if (!params || !['launch', 'outage', 'exit'].includes(params.mode)) {
      throw new Error('请选择投产、检修或退出情景');
    }
    const p = params;
    const year = number(p.year, '试算年份', 9999);
    if (!Number.isInteger(year) || year < 1000) throw new Error('试算年份应为四位整数');
    const launch = p.mode === 'launch';
    const unit = launch ? '投产日' : p.mode === 'outage' ? '检修开始日' : '退出日';

    function period(start, end, label) {
      const from = parseDay(start, label + unit);
      // 复产日当天已恢复正常生产。退出后仍可保留辅助负荷。
      const until = p.mode === 'outage' ? parseDay(end, label + '恢复日') : Infinity;
      if (until <= from) throw new Error(label + '恢复日须晚于检修开始日');
      return {from, until};
    }

    // 仅显式传空字符串表示上版没有计入事件，不将遗漏字段解释成零。
    const previous = p.oldStart === '' ? null : period(p.oldStart, p.oldEnd, '上版');
    const current = period(p.newStart, p.newEnd, '本版');
    let ramp, daily;
    if (launch) {
      // 按试算年份的自然日分配稳定年用电量，投产月只计实际运行天数。
      const days = (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1)) / dayMs;
      daily = number(p.annual, '稳定年用电量') * (number(p.utilization, '利用比例', 100) / 100) / days;
      if (!Array.isArray(p.ramp) || !p.ramp.length) throw new Error('请填写投产后各月爬坡比例');
      ramp = Array.from(p.ramp, (v, i) => number(v, '第' + (i + 1) + '月爬坡比例', 100) / 100);
      if (ramp.some((v, i) => i > 0 && v < ramp[i - 1])) throw new Error('爬坡比例应逐月持平或增加');
    } else {
      const running = number(p.runningMW, '正常运行平均负荷');
      const residual = number(p.residualMW, '停产期间平均负荷');
      if (residual > running) throw new Error('停产期间平均负荷不能超过正常运行平均负荷');
      // 1 兆瓦连续运行 24 小时对应 2.4 万千瓦时。以负数记录当期少用的电量。
      daily = (residual - running) * 24 / 10;
    }

    function factor(event, stamp) {
      return ramp[Math.min(ramp.length - 1, monthIndex(stamp) - monthIndex(event.from))];
    }

    function energy(event, begin, end) {
      if (!event) return 0;
      const span = Math.min(event.until, end) - Math.max(event.from, begin);
      if (span <= 0) return 0;
      return daily * (span / dayMs) * (launch ? factor(event, begin) : 1);
    }

    const months = Array.from({length: 12}, (_, m) => {
      const begin = Date.UTC(year, m, 1), end = Date.UTC(year, m + 1, 1);
      return {month: new Date(begin).toISOString().slice(0, 7),
              ...compare(energy(previous, begin, end), energy(current, begin, end))};
    });
    const totals = compare(months.reduce((s, m) => s + m.old, 0),
                           months.reduce((s, m) => s + m.new, 0));
    const summer = months.slice(5, 8).reduce((s, m) => s + m.delta, 0);

    // 稳定工况峰时负荷由用户单独提供，不用年电量推算，不再乘年利用比例。
    let peak = null;
    if (launch && ![p.peakDate, p.peakMW, p.gridPct, p.simultaneousPct].some(missing)) {
      const at = parseDay(p.peakDate, '指定峰日');
      if (new Date(at).getUTCFullYear() !== year) throw new Error('指定峰日须在试算年份内');
      const mw = number(p.peakMW, '稳定工况峰时负荷') * (number(p.gridPct, '网供比例', 100) / 100)
               * (number(p.simultaneousPct, '同时率', 100) / 100);
      const load = event => !event || at < event.from ? 0 : mw * factor(event, at);
      peak = compare(load(previous), load(current));
    }
    return {months, ...totals, summer, peak};
  }

  const api = Object.freeze({calculate});
  if (typeof window !== 'undefined') window.LabTrackingImpact = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
