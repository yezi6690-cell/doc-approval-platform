import fs from 'node:fs';

export interface ResolvedPdfFont {
  path: string;
  family?: string;
}

const FONT_CANDIDATES: ResolvedPdfFont[] = [
  // Windows standalone TTF fonts (highest reliability with pdfkit)
  { path: 'C:\\Windows\\Fonts\\simhei.ttf' },
  { path: 'C:\\Windows\\Fonts\\simkai.ttf' },
  { path: 'C:\\Windows\\Fonts\\simfang.ttf' },
  { path: 'C:\\Windows\\Fonts\\msyh.ttc', family: 'MicrosoftYaHei' },
  { path: 'C:\\Windows\\Fonts\\simsun.ttc', family: 'SimSun' },
  // Linux CJK fonts (Debian/Ubuntu 容器常用字体，优先匹配 WenQuanYi & Noto CJK SC)
  {
    path: '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
    family: 'WenQuanYiZenHei',
  },
  {
    path: '/usr/share/fonts/truetype/wqy/wqy-microhei.ttc',
    family: 'WenQuanYiMicroHei',
  },
  {
    path: '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
    family: 'NotoSansCJKsc-Regular',
  },
  {
    path: '/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc',
    family: 'NotoSansCJKsc-Regular',
  },
  { path: '/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf' },
  // macOS CJK fonts
  { path: '/System/Library/Fonts/STHeiti Light.ttc', family: 'STHeitiTC-Light' },
  { path: '/System/Library/Fonts/PingFang.ttc', family: 'PingFangSC-Regular' },
];

export function resolveCjkPdfFont(): ResolvedPdfFont | null {
  const envPath = process.env.PDF_FONT_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    const envFamily = process.env.PDF_FONT_FAMILY?.trim() || undefined;
    return { path: envPath, family: envFamily };
  }

  for (const candidate of FONT_CANDIDATES) {
    if (fs.existsSync(candidate.path)) {
      return candidate;
    }
  }

  return null;
}
