/**
 * 生成每日「未来15天天气最好的城市推荐」快照（B · 晴空明信片版）
 *
 * 输入 weather.json，输出 snapshots/YYYY-MM-DD.html（供 Chrome 渲染为 PNG）。
 * 榜单口径见 score.js，与小程序排行榜「未来15天综合」完全一致。
 * 小程序码占位：images/minicode.png，拿到真实小程序码后直接替换该图即可。
 */
const fs = require('fs');
const path = require('path');
const score = require('./score.js');

const ROOT = __dirname;
const OUT_DIR = path.join(ROOT, 'snapshots');

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function tempRange(c) {
  if (c.avgMax == null || c.avgMin == null) return '--';
  return c.avgMax + '° / ' + c.avgMin + '°';
}

function buildHtml(payload, top, dateStr) {
  const md = dateStr.slice(5).replace('-', '月') + '日';
  const champ = top[0];
  const rest = top.slice(1).map(function (c, i) {
    return '<div class="row"><span class="rk">' + (i + 2) + '</span><b>' + esc(c.name) + '</b>'
      + '<em>' + esc(c.province) + '</em><span class="rm">' + c.sunnyDays + '天晴好</span>'
      + '<span class="rs">' + Math.round(c.score) + '</span></div>';
  }).join('');

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><style>
*{box-sizing:border-box;margin:0;padding:0}
body{width:690px;height:1220px;overflow:hidden;font-family:-apple-system,"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif;color:#1F2937;background:#FFFDF8}
.hero{background:linear-gradient(160deg,#FFF0CC 0%,#FBD58A 60%,#F5A524 100%);padding:48px 42px 42px;position:relative;height:540px;overflow:hidden}
.hero:after{content:'';position:absolute;width:340px;height:340px;border-radius:50%;background:rgba(255,255,255,.32);right:-90px;top:-120px}
.brand{display:flex;align-items:center;gap:12px;position:relative;z-index:1}
.brand img{width:50px;height:50px}
.brand b{font-size:20px;color:#7C2D12;display:block}
.brand span{font-size:12px;color:#B45309}
.date{margin-left:auto;font-size:13px;color:#7C2D12;font-weight:600}
.kicker{font-size:15px;color:#7C2D12;font-weight:600;letter-spacing:2px;margin-top:56px;position:relative;z-index:1}
h1{font-size:46px;font-weight:800;color:#7C2D12;line-height:1.25;margin-top:10px;position:relative;z-index:1}
.win{margin-top:34px;background:rgba(255,255,255,.82);border-radius:20px;padding:24px 26px;position:relative;z-index:1;display:flex;justify-content:space-between;align-items:flex-end}
.win .wn{font-size:56px;font-weight:800;color:#7C2D12;line-height:1}
.win .wp{font-size:15px;color:#B45309;margin-top:8px}
.win .ws{text-align:right}
.win .ws b{font-size:44px;color:#F5A524;font-weight:800}
.win .ws span{font-size:12px;color:#B45309;display:block}
.body{padding:32px 42px 0}
.tt{font-size:15px;font-weight:700;color:#9CA3AF;letter-spacing:1px;margin-bottom:14px}
.row{display:flex;align-items:center;padding:16px 0;border-bottom:1px solid #F4EFE6;font-size:16px}
.rk{width:26px;height:26px;line-height:26px;text-align:center;border-radius:8px;background:#FFF4E5;color:#B45309;font-weight:700;font-size:13px;margin-right:14px}
.row b{font-size:20px;color:#1F2937}
.row em{font-style:normal;font-size:12px;color:#9CA3AF;margin-left:8px}
.rm{flex:1;text-align:right;font-size:13px;color:#6B7280;margin-right:18px}
.rs{font-size:21px;font-weight:800;color:#B45309;width:56px;text-align:right}
.foot{margin:26px 42px 0;background:#FFF4E5;border:1px solid #F5D99F;border-radius:18px;padding:18px 22px;display:flex;align-items:center;gap:18px}
.code{width:96px;height:96px;border-radius:10px;display:block;border:1px solid #F3EDE2;background:#fff}
.ft{flex:1}
.ft b{display:block;font-size:19px;color:#7C2D12;margin-bottom:6px}
.ft span{display:block;font-size:13px;color:#9CA3AF;line-height:1.6}
</style></head><body>
<div class="hero"><div class="brand"><img src="../images/logo.png"><div><b>晴天才旅行</b><span>找到最适合出游的城市</span></div><div class="date">${esc(md)} · 每日更新</div></div>
<div class="kicker">FUTURE 15 DAYS · ${payload.total || 431} CITIES</div>
<h1>未来15天<br>去哪儿天气最好？</h1>
<div class="win"><div><div class="wn">${esc(champ.name)}</div><div class="wp">${esc(champ.province)} · ${champ.sunnyDays}天晴好 · ${tempRange(champ)}</div></div><div class="ws"><b>${Math.round(champ.score)}</b><span>NO.1 推荐指数</span></div></div></div>
<div class="body"><div class="tt">本周紧随其后</div>${rest}</div>
<div class="foot"><img class="code" src="../images/minicode.png"><div class="ft"><b>长按识别 · 查看未来15天完整推荐</b><span>晴天才旅行小程序 · 天气数据每日 06:00 更新</span></div></div>
</body></html>`;
}

function main() {
  const dataPath = path.join(ROOT, 'weather.json');
  const payload = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
  const top = score.rankFuture15Days(payload, 5);
  if (top.length < 5) throw new Error('有效城市不足 5 座');
  const dateStr = payload.firstDate || (payload.date || '').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const htmlPath = path.join(OUT_DIR, dateStr + '.html');
  fs.writeFileSync(htmlPath, buildHtml(payload, top, dateStr), 'utf8');
  console.log('已写出 ' + htmlPath);
  console.log('TOP5:', top.map(function (c) { return c.name + ' ' + Math.round(c.score); }).join(' / '));
}

main();
