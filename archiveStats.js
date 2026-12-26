/**
 * 年度天气元数据归档
 *
 * 扫描 daily/weather-YYYYMMDD.json，把每天 431 城的「当日实况」累积成
 * meta/annual-YYYY.json，供年底出全国天气报告（晴天最多 / 雨天最多 / 空气最好等）。
 *
 * 口径：每份快照只取 weather[].date === 快照 date 的当天记录，
 * 未来 15 天预报不重复计入；同一日期只统计一次，保证可重复运行、幂等。
 */
const fs = require('fs');
const path = require('path');

const DAILY_DIR = path.join(__dirname, 'daily');
const META_DIR = path.join(__dirname, 'meta');

function classify(text) {
  if (!text) return 'other';
  if (text === '晴' || text === '少云') return 'sunny';
  if (text.indexOf('雨') >= 0) return 'rain';
  if (text.indexOf('雪') >= 0) return 'snow';
  if (text.indexOf('雾') >= 0) return 'fog';
  if (text === '阴') return 'overcast';
  return 'other';
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

function newCityStat(entry) {
  return {
    name: entry.name || '',
    province: entry.province || '',
    lat: entry.lat,
    lng: entry.lng,
    days: 0,
    weatherCounts: {},
    sunnyDays: 0,       // 晴 + 少云（晴好天气）
    sunnyStrictDays: 0, // 仅「晴」
    rainDays: 0,
    snowDays: 0,
    fogDays: 0,
    overcastDays: 0,
    otherDays: 0,
    aqiSum: 0,
    aqiDays: 0,
    tempMaxSum: 0,
    tempMinSum: 0
  };
}

function buildLeaders(cities, field, limit, ascending) {
  return Object.keys(cities)
    .map(function (key) { return cities[key]; })
    .filter(function (c) { return c.days > 0 && c[field] != null; })
    .sort(function (a, b) {
      var d = ascending ? a[field] - b[field] : b[field] - a[field];
      return d || a.name.localeCompare(b.name, 'zh');
    })
    .slice(0, limit || 10)
    .map(function (c) {
      return {
        name: c.name,
        province: c.province,
        days: c.days,
        count: c[field],
        aqiAvg: c.aqiDays ? round1(c.aqiSum / c.aqiDays) : null
      };
    });
}

function main() {
  fs.mkdirSync(META_DIR, { recursive: true });

  // 1) 载入已有年度元数据作为累加基线（增量更新，不重扫历史）
  const byYear = {};
  const seenDates = {};
  if (fs.existsSync(META_DIR)) {
    fs.readdirSync(META_DIR)
      .filter(function (f) { return /^annual-\d{4}\.json$/.test(f); })
      .forEach(function (f) {
        const old = JSON.parse(fs.readFileSync(path.join(META_DIR, f), 'utf8'));
        const year = String(old.year);
        byYear[year] = {
          dates: (old.recordedDates || []).slice(),
          files: (old.snapshots || []).slice(),
          cities: JSON.parse(JSON.stringify(old.cities || {}))
        };
        (old.recordedDates || []).forEach(function (d) { seenDates[d] = true; });
      });
  }

  // 2) 数据来源：优先用当天 weather.json（不再生成按日全量快照）；
  //    若存在历史 daily/ 分片，自动补录未记录的日期
  const sources = [];
  if (fs.existsSync(DAILY_DIR)) {
    fs.readdirSync(DAILY_DIR)
      .filter(function (f) { return /^weather-\d{8}\.json$/.test(f); })
      .sort()
      .forEach(function (f) { sources.push({ name: f, file: path.join(DAILY_DIR, f) }); });
  }
  const latest = path.join(__dirname, 'weather.json');
  if (fs.existsSync(latest)) sources.push({ name: 'weather.json', file: latest });

  let skipped = 0;

  sources.forEach(function (src) {
    const file = src.name;
    let payload;
    try {
      payload = JSON.parse(fs.readFileSync(src.file, 'utf8'));
    } catch (e) {
      console.warn('跳过损坏数据:', file, e.message);
      return;
    }
    const compact = payload.date || file.slice(8, 16);
    const snapDate = payload.firstDate ||
      compact.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const year = snapDate.slice(0, 4);
    if (seenDates[snapDate]) { skipped++; return; }
    if (!payload.cities) return;
    seenDates[snapDate] = true;

    if (!byYear[year]) byYear[year] = { dates: [], files: [], cities: {} };
    const bucket = byYear[year];
    bucket.dates.push(snapDate);
    bucket.files.push(file);

    Object.keys(payload.cities).forEach(function (key) {
      const entry = payload.cities[key];
      if (!entry) return;
      const days = entry.weather || [];
      // 只取当天实况，不把未来预报算进历史
      let day = null;
      for (let i = 0; i < days.length; i++) {
        const d = days[i];
        if (d && d.date === snapDate) { day = d; break; }
      }
      if (!day || day.valid === false || !day.text) return;

      if (!bucket.cities[key]) bucket.cities[key] = newCityStat(entry);
      const stat = bucket.cities[key];
      stat.days++;
      const text = day.text;
      stat.weatherCounts[text] = (stat.weatherCounts[text] || 0) + 1;
      const cls = classify(text);
      if (cls === 'sunny') {
        stat.sunnyDays++;
        if (text === '晴') stat.sunnyStrictDays++;
      } else if (cls === 'rain') stat.rainDays++;
      else if (cls === 'snow') stat.snowDays++;
      else if (cls === 'fog') stat.fogDays++;
      else if (cls === 'overcast') stat.overcastDays++;
      else stat.otherDays++;

      if (typeof day.tempMax === 'number') stat.tempMaxSum += day.tempMax;
      if (typeof day.tempMin === 'number') stat.tempMinSum += day.tempMin;
      if (entry.air && typeof entry.air.aqi === 'number') {
        stat.aqiSum += entry.air.aqi;
        stat.aqiDays++;
      }
    });
  });

  fs.mkdirSync(META_DIR, { recursive: true });
  Object.keys(byYear).sort().forEach(function (year) {
    const bucket = byYear[year];
    const cities = {};
    Object.keys(bucket.cities).forEach(function (key) {
      const c = bucket.cities[key];
      c.aqiAvg = c.aqiDays ? round1(c.aqiSum / c.aqiDays) : null;
      c.tempMaxAvg = c.days ? round1(c.tempMaxSum / c.days) : null;
      c.tempMinAvg = c.days ? round1(c.tempMinSum / c.days) : null;
      cities[key] = c;
    });
    const summary = {
      year: year,
      updatedAt: new Date().toISOString(),
      source: 'weather.json（每日增量）+ 历史 daily/ 补录',
      methodology: '仅统计 date === 数据日期 的当日实况，未来预报不重复计入；按日期去重增量累积，可重复运行',
      recordedCount: bucket.dates.length,
      snapshotCount: bucket.dates.length, // 兼容旧字段名
      firstDate: bucket.dates.slice().sort()[0],
      lastDate: bucket.dates.slice().sort()[bucket.dates.length - 1],
      recordedDates: bucket.dates.slice().sort(),
      snapshots: bucket.files,
      cityCount: Object.keys(cities).length,
      leaders: {
        mostSunny: buildLeaders(cities, 'sunnyDays'),
        mostSunnyStrict: buildLeaders(cities, 'sunnyStrictDays'),
        mostRain: buildLeaders(cities, 'rainDays'),
        mostSnow: buildLeaders(cities, 'snowDays'),
        bestAqi: buildLeaders(cities, 'aqiAvg', 10, true)
      },
      cities: cities
    };
    const out = path.join(META_DIR, 'annual-' + year + '.json');
    fs.writeFileSync(out, JSON.stringify(summary));
    console.log('已写出 ' + out + '：累计 ' + bucket.dates.length + ' 天 / ' + summary.cityCount + ' 城');
  });
  if (skipped) console.log('去重跳过重复日期快照 ' + skipped + ' 份');
}

main();
