/* 海洋学习屋 · 原创角色 SVG 资源库
   全部为纯手绘代码绘制，不含任何第三方素材
   命名采用中性称呼，避免与任何既有动画角色关联 */

var CHARS = {
  /* 方方 —— 报词伙伴，黄色方块 */
  fang: (size) => `<svg viewBox="0 0 100 120" style="width:100%;height:auto;display:block">
<path d="M18 22 C18 15 25 12 31 14 C37 16 39 10 46 12 C53 14 56 17 63 15 C70 13 77 12 81 19 C85 26 82 31 86 38 C89 45 85 50 85 56 C85 62 88 68 83 74 C78 80 71 77 65 80 C59 83 54 78 48 81 C42 84 37 79 32 82 C26 85 21 80 20 73 C19 66 22 61 18 54 C14 47 18 41 16 34 C15 28 17 25 18 22 Z" fill="#FFD93B"/>
<circle cx="28" cy="28" r="4.6" fill="#E8B617"/><circle cx="72" cy="26" r="3.6" fill="#E8B617"/>
<circle cx="24" cy="52" r="4" fill="#E8B617"/><circle cx="77" cy="56" r="4.6" fill="#E8B617"/>
<circle cx="35" cy="72" r="3.4" fill="#E8B617"/><circle cx="66" cy="76" r="4" fill="#E8B617"/>
<ellipse cx="38" cy="43" rx="9" ry="10" fill="#FFFFFF"/><ellipse cx="60" cy="43" rx="9" ry="10" fill="#FFFFFF"/>
<circle cx="39" cy="44" r="5" fill="#2C2C2A"/><circle cx="61" cy="44" r="5" fill="#2C2C2A"/>
<circle cx="41" cy="41" r="1.9" fill="#FFFFFF"/><circle cx="63" cy="41" r="1.9" fill="#FFFFFF"/>
<path d="M46 48 q4 3 8 0 q1 7 -4 8 q-5 -1 -4 -8 z" fill="#E8B617"/>
<ellipse cx="27" cy="54" rx="5" ry="3.4" fill="#FF9FC4"/><ellipse cx="73" cy="54" rx="5" ry="3.4" fill="#FF9FC4"/>
<path d="M35 60 q15 12 30 0 q-1 15 -15 15 q-14 0 -15 -15 z" fill="#5A3B22"/>
<path d="M39 61 h22 v6 h-22 z" fill="#FFFFFF"/>
<path d="M45 78 q5 5 10 0 l2 8 h-14 z" fill="#E24B4A"/>
<path d="M32 76 h36 v13 h-36 z" fill="#FFFFFF"/>
<path d="M32 88 h36 v16 h-36 z" fill="#8B5A2B"/>
<path d="M28 102 h18 v8 h-18 z" fill="#2C2C2A"/><path d="M54 102 h18 v8 h-18 z" fill="#2C2C2A"/>
</svg>`,

  /* 星星 —— 错词提醒伙伴，粉色五角星 */
  xing: (size) => `<svg viewBox="0 0 100 120" style="width:100%;height:auto;display:block">
<path d="M50 8 L61 40 L94 42 L68 62 L76 94 L50 76 L24 94 L32 62 L6 42 L39 40 Z" fill="#FF9FC4"/>
<ellipse cx="40" cy="50" rx="6" ry="7" fill="#FFFFFF"/><ellipse cx="60" cy="50" rx="6" ry="7" fill="#FFFFFF"/>
<circle cx="41" cy="51" r="3.4" fill="#2C2C2A"/><circle cx="61" cy="51" r="3.4" fill="#2C2C2A"/>
<path d="M43 62 q7 6 14 0" stroke="#2C2C2A" stroke-width="2.1" fill="none" stroke-linecap="round"/>
<path d="M36 66 L50 78 L64 66 L58 64 L50 71 L42 64 Z" fill="#8BC34A"/>
<path d="M33 76 h34 v16 h-34 z" fill="#8B5A2B"/>
<path d="M28 92 h18 v7 h-18 z" fill="#FFD93B"/><path d="M54 92 h18 v7 h-18 z" fill="#FFD93B"/>
</svg>`,

  /* 墨墨 —— 作文导师，褐黄色长鼻伙伴 */
  mo: (size) => `<svg viewBox="0 0 100 120" style="width:100%;height:auto;display:block">
<path d="M50 6 C69 6 79 21 79 38 C79 55 67 66 50 66 C33 66 21 55 21 38 C21 21 31 6 50 6 Z" fill="#C9B04A"/>
<path d="M38 26 l-5 -9 M50 22 l0 -10 M62 26 l5 -9" stroke="#8B7A2E" stroke-width="2" stroke-linecap="round"/>
<ellipse cx="37" cy="42" rx="10" ry="12" fill="#E3CE84"/>
<ellipse cx="63" cy="42" rx="10" ry="12" fill="#E3CE84"/>
<circle cx="37" cy="40" r="3.4" fill="#2C2C2A"/><circle cx="63" cy="40" r="3.4" fill="#2C2C2A"/>
<path d="M42 46 q8 4 16 0 q3 10 0 16 q-8 4 -16 0 q-3 -6 0 -16 z" fill="#B49C3C"/>
<path d="M44 52 h12 M44 57 h12" stroke="#8B7A2E" stroke-width="1.3"/>
<path d="M37 66 q13 7 26 0" stroke="#2C2C2A" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M46 70 q4 4 8 0 l2 7 h-12 z" fill="#E24B4A"/>
<path d="M33 68 h34 v13 h-34 z" fill="#FFFFFF"/>
<path d="M33 80 h34 v15 h-34 z" fill="#8B5A2B"/>
</svg>`,

  /* 红红 —— 连击奖励，红壳伙伴 */
  hong: (size) => `<svg viewBox="0 0 100 120" style="width:100%;height:auto;display:block">
<path d="M36 30 l4 -12 M64 30 l-4 -12" stroke="#A32D2D" stroke-width="2.4" stroke-linecap="round"/>
<ellipse cx="40" cy="16" rx="6" ry="7" fill="#FFFFFF"/><ellipse cx="60" cy="16" rx="6" ry="7" fill="#FFFFFF"/>
<circle cx="40" cy="16" r="3" fill="#2C2C2A"/><circle cx="60" cy="16" r="3" fill="#2C2C2A"/>
<ellipse cx="50" cy="58" rx="31" ry="24" fill="#E24B4A"/>
<path d="M28 78 q-14 4 -16 12 M72 78 q14 4 16 12" stroke="#A32D2D" stroke-width="3" fill="none" stroke-linecap="round"/>
<path d="M20 46 q-10 -6 -12 2 q-2 8 10 8" fill="#E24B4A"/>
<path d="M40 62 q10 8 20 0" stroke="#A32D2D" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M26 74 h48 v16 h-48 z" fill="#FFFFFF"/>
<path d="M30 74 v16 M38 74 v16 M46 74 v16 M54 74 v16 M62 74 v16 M70 74 v16" stroke="#3BA7E6" stroke-width="3.4"/>
</svg>`,

  /* 团团 —— 错词本伙伴，粉色圆团 */
  tuan: (size) => `<svg viewBox="0 0 100 120" style="width:100%;height:auto;display:block">
<ellipse cx="50" cy="56" rx="33" ry="37" fill="#C9749A"/>
<path d="M22 40 q10 8 12 22 M78 40 q-10 8 -12 22 M30 22 q10 10 20 10" stroke="#A85A7C" stroke-width="2" fill="none"/>
<ellipse cx="40" cy="48" rx="7" ry="8" fill="#FFFFFF"/><ellipse cx="60" cy="48" rx="7" ry="8" fill="#FFFFFF"/>
<circle cx="41" cy="49" r="3.6" fill="#2C2C2A"/><circle cx="61" cy="49" r="3.6" fill="#2C2C2A"/>
<path d="M43 60 q7 6 14 0" stroke="#2C2C2A" stroke-width="2" fill="none" stroke-linecap="round"/>
</svg>`,

  /* 绿绿 —— 每日一题，绿色独眼伙伴 */
  lv: (size) => `<svg viewBox="0 0 100 120" style="width:100%;height:auto;display:block">
<path d="M44 20 q-4 -14 4 -14 M56 20 q4 -14 -4 -14" stroke="#639922" stroke-width="2.2" fill="none" stroke-linecap="round"/>
<path d="M50 18 C68 18 76 34 76 52 C76 74 62 88 50 88 C38 88 24 74 24 52 C24 34 32 18 50 18 Z" fill="#8BC34A"/>
<ellipse cx="50" cy="46" rx="16" ry="17" fill="#FFFFFF"/>
<circle cx="50" cy="46" r="7" fill="#2C2C2A"/>
<circle cx="53" cy="42" r="2.6" fill="#FFFFFF"/>
<path d="M40 70 q10 8 20 0" stroke="#639922" stroke-width="2" fill="none" stroke-linecap="round"/>
<path d="M34 88 h32 v8 h-32 z" fill="#E24B4A"/>
</svg>`,

  /* 海屋 —— 教材词库入口 */
  house: (size) => `<svg viewBox="0 0 120 110" style="width:100%;height:auto;display:block">
<ellipse cx="60" cy="58" rx="50" ry="44" fill="#F5A623"/>
<path d="M14 44 h92 M10 58 h100 M16 72 h88" stroke="#D98C12" stroke-width="2" stroke-dasharray="7 6" stroke-linecap="round"/>
<circle cx="40" cy="32" r="15" fill="#BFE6F7" stroke="#7FC7E8" stroke-width="3"/>
<path d="M32 24 a15 15 0 0 1 13 8" stroke="#FFFFFF" stroke-width="2.5" fill="none" stroke-linecap="round"/>
<path d="M33 39 h14 M40 25 v14" stroke="#7FC7E8" stroke-width="1.8" opacity=".8"/>
<rect x="68" y="44" width="26" height="44" rx="5" fill="#BFE6F7" stroke="#7FC7E8" stroke-width="3"/>
<path d="M68 56 h26" stroke="#7FC7E8" stroke-width="2"/>
<circle cx="89" cy="70" r="2.8" fill="#EF9F27"/>
<ellipse cx="26" cy="80" rx="14" ry="10" fill="#8BC34A"/>
<path d="M26 70 v-11" stroke="#639922" stroke-width="3.5" stroke-linecap="round"/>
<path d="M20 62 q6 -7 12 0" stroke="#639922" stroke-width="3" fill="none" stroke-linecap="round"/>
</svg>`
};

/* 气泡背景装饰 */
function bubbles(n) {
  var pos = [[16, 22, 20], [30, 58, 13], [82, 34, 24], [12, 78, 10], [70, 88, 14]];
  var out = '';
  for (var i = 0; i < Math.min(n, pos.length); i++) {
    out += `<div style="position:absolute;left:${pos[i][0]}%;top:${pos[i][1]}%;width:${pos[i][2]}px;height:${pos[i][2]}px;border-radius:50%;border:1.5px solid rgba(127,199,232,.55);pointer-events:none"></div>`;
  }
  return out;
}
