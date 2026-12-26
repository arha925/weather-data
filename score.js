// 与小程序 utils/util.js 保持一致的评分函数（纯计算，供后台脚本使用）
function getWeatherScore(text) {
  if (!text) return 0;
  if (text.indexOf('晴') !== -1 || text.indexOf('少云') !== -1) return 100;
  if (text.indexOf('多云') !== -1) return 60;
  if (text.indexOf('阴') !== -1) return 30;
  if (text.indexOf('小雨') !== -1 || text.indexOf('阵雨') !== -1 || text.indexOf('冻雨') !== -1) return 15;
  if (text.indexOf('雪') !== -1) return 15;
  return 0;
}
function isSunny(text) {
  return !!(text && (text.indexOf('晴') !== -1 || text.indexOf('少云') !== -1));
}
function getAQIScore(aqi) {
  if (aqi <= 50) return 98;
  if (aqi <= 100) return 80;
  if (aqi <= 150) return 55;
  if (aqi <= 200) return 30;
  if (aqi <= 300) return 15;
  return 5;
}
function getTempScore(temp) {
  if (temp >= 18 && temp <= 28) return 95;
  if (temp >= 15 && temp <= 32) return 80;
  if (temp >= 10 && temp <= 35) return 60;
  if (temp >= 5 && temp <= 38) return 40;
  return 15;
}
function getWindScore(windScale) {
  const s = parseInt(windScale) || 0;
  if (s <= 2) return 95;
  if (s <= 3) return 80;
  if (s <= 4) return 60;
  if (s <= 5) return 40;
  if (s <= 6) return 20;
  return 5;
}
function getPrecipScore(precipProb) {
  if (typeof precipProb !== 'number' || isNaN(precipProb)) return null;
  if (precipProb <= 10) return 100;
  if (precipProb <= 20) return 92;
  if (precipProb <= 30) return 80;
  if (precipProb <= 50) return 62;
  if (precipProb <= 70) return 40;
  if (precipProb <= 85) return 22;
  return 8;
}
function isValidWeatherDay(day) {
  return !!(day && day.text && day.text !== '未知');
}
function calculateScore(weatherText, aqi, temp, windScale, precipProb) {
  const weatherScore = getWeatherScore(weatherText);
  const aqiScore = getAQIScore(aqi);
  const tempScore = getTempScore(temp);
  const windScore = getWindScore(windScale);
  const precipScore = getPrecipScore(precipProb);
  let wWeather = 0.50, wAqi = 0.18, wTemp = 0.12, wWind = 0.08, wPrecip = 0.12;
  if (precipScore === null) {
    const rest = wWeather + wAqi + wTemp + wWind;
    wWeather = wWeather / rest;
    wAqi = wAqi / rest;
    wTemp = wTemp / rest;
    wWind = wWind / rest;
    wPrecip = 0;
  }
  return Math.round(weatherScore * wWeather + aqiScore * wAqi + tempScore * wTemp
    + windScore * wWind + (precipScore || 0) * wPrecip);
}

// 未来 15 天综合评分（与小程序排行榜「未来15天综合」完全一致）
function rankFuture15Days(payload, limit) {
  const list = [];
  Object.keys((payload && payload.cities) || {}).forEach(function (key) {
    const e = payload.cities[key];
    if (!e || !e.weather || !e.weather.length) return;
    const aqi = e.air && e.air.aqi != null ? Math.round(e.air.aqi) : 100;
    const days = e.weather.filter(function (d) { return d && d.valid !== false && isValidWeatherDay(d); }).slice(0, 15);
    if (!days.length) return;
    let sum = 0, sunny = 0, tmax = 0, tmin = 0, tmaxN = 0, tminN = 0;
    days.forEach(function (d) {
      sum += calculateScore(d.text, aqi, d.temp, d.windScale, d.precipProb);
      if (isSunny(d.text)) sunny++;
      if (typeof d.tempMax === 'number') { tmax += d.tempMax; tmaxN++; }
      if (typeof d.tempMin === 'number') { tmin += d.tempMin; tminN++; }
    });
    list.push({
      name: e.name,
      province: e.province,
      score: Math.round(sum / days.length * 10) / 10,
      scoredDays: days.length,
      sunnyDays: sunny,
      aqi: aqi,
      avgMax: tmaxN ? Math.round(tmax / tmaxN) : null,
      avgMin: tminN ? Math.round(tmin / tminN) : null,
      firstText: days[0].text
    });
  });
  list.sort(function (a, b) { return b.score - a.score || a.name.localeCompare(b.name, 'zh'); });
  return list.slice(0, limit || 5);
}

module.exports = { calculateScore: calculateScore, isSunny: isSunny, isValidWeatherDay: isValidWeatherDay, rankFuture15Days: rankFuture15Days };
