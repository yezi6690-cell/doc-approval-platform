import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { LocalDiskStorageProvider } from '../src/lib/storage/local';

const prisma = new PrismaClient();
const storage = new LocalDiskStorageProvider();

async function createSampleDocxBuffer(
  title: string,
  collegeName: string,
  handlerName: string
): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`
  );

  zip.file(
    'word/_rels/document.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  zip.file(
    'word/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:rPr><w:rFonts w:ascii="Calibri" w:eastAsia="宋体" w:hAnsi="Calibri"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:color w:val="1E40AF"/><w:sz w:val="36"/><w:szCs w:val="36"/></w:rPr>
  </w:style>
</w:styles>`
  );

  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>${title}</w:t></w:r></w:p>
    <w:p><w:r><w:t>报送单位：${collegeName}</w:t></w:r></w:p>
    <w:p><w:r><w:t>材料经办人：${handlerName}</w:t></w:r></w:p>
    <w:p><w:r><w:t>一、自评工作总体情况</w:t></w:r></w:p>
    <w:p><w:r><w:t>本学期学院围绕本科教育教学核心指标，系统梳理了培养方案修订、课程思政示范建设、实验实践教学条件改善及质量保障闭环机制运行情况，形成本专项自评材料包供学校行政端审核与各学院互学参考。</w:t></w:r></w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="5000" w:type="pct"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:left w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:right w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>
        </w:tblBorders>
        <w:tblCellMar>
          <w:top w:w="108" w:type="dxa"/>
          <w:left w:w="144" w:type="dxa"/>
          <w:bottom w:w="108" w:type="dxa"/>
          <w:right w:w="144" w:type="dxa"/>
        </w:tblCellMar>
      </w:tblPr>
      <w:tr>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>评估模块</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>完成状态</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:rPr><w:b/></w:rPr><w:t>自评得分</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>专业建设与培养方案</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>已完成材料归档</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>96.5</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>师资队伍与教研活动</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>已完成交叉核验</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>94.0</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1800" w:bottom="1440" w:left="1800" w:header="851" w:footer="992" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

function createSampleXlsxBuffer(collegeName: string): Buffer {
  const wb = XLSX.utils.book_new();
  const sheet1 = XLSX.utils.aoa_to_sheet([
    ['序号', '评估一级指标', '指标明细', '报送学院', '达成情况', '自评得分'],
    [1, '培养方案', '2026版培养方案专家论证覆盖率', collegeName, '100%达标', 98],
    [2, '课程建设', '校级以上一流课程门数', collegeName, '14门（超额）', 96],
    [3, '实践教学', '专业实验开出率', collegeName, '99.2%达标', 95],
    [4, '质量监控', '期中教学检查整改闭环率', collegeName, '100%闭环', 97],
  ]);
  const sheet2 = XLSX.utils.aoa_to_sheet([
    ['实验室名称', '承担课程数', '年度开放机时', '安全检查等级'],
    ['软件工程综合实训室', 18, 4200, '优秀'],
    ['人工智能与大数据平台', 12, 3650, '优秀'],
    ['网络空间安全靶场', 9, 2400, '合格'],
  ]);
  XLSX.utils.book_append_sheet(wb, sheet1, '评估指标汇总表');
  XLSX.utils.book_append_sheet(wb, sheet2, '实验实训条件明细');
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

async function createSamplePptxBuffer(collegeName: string): Promise<Buffer> {
  const zip = new JSZip();

  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
</Types>`
  );

  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/presentation.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rId1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
    <p:sldId id="256" r:id="rId2"/>
    <p:sldId id="257" r:id="rId3"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    'ppt/_rels/presentation.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/theme/theme1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme">
  <a:themeElements>
    <a:clrScheme name="Office">
      <a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1>
      <a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>
      <a:dk2><a:srgbClr val="1E293B"/></a:dk2>
      <a:lt2><a:srgbClr val="F1F5F9"/></a:lt2>
      <a:accent1><a:srgbClr val="1E40AF"/></a:accent1>
      <a:accent2><a:srgbClr val="0F766E"/></a:accent2>
      <a:accent3><a:srgbClr val="B45309"/></a:accent3>
      <a:accent4><a:srgbClr val="4F46E5"/></a:accent4>
      <a:accent5><a:srgbClr val="0284C7"/></a:accent5>
      <a:accent6><a:srgbClr val="16A34A"/></a:accent6>
      <a:hlink><a:srgbClr val="1D4ED8"/></a:hlink>
      <a:folHlink><a:srgbClr val="6D28D9"/></a:folHlink>
    </a:clrScheme>
    <a:fontScheme name="Office">
      <a:majorFont><a:latin typeface="Calibri"/><a:ea typeface="微软雅黑"/><a:cs typeface=""/></a:majorFont>
      <a:minorFont><a:latin typeface="Calibri"/><a:ea typeface="微软雅黑"/><a:cs typeface=""/></a:minorFont>
    </a:fontScheme>
    <a:fmtScheme name="Office">
      <a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst>
      <a:lnStyleLst><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst>
      <a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>
      <a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst>
    </a:fmtScheme>
  </a:themeElements>
</a:theme>`
  );

  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld>
    <p:bg><p:bgRef idx="1001"><a:schemeClr val="lt1"/></p:bgRef></p:bg>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    </p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/>
</Relationships>`
  );

  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" type="blank" preserve="1">
  <p:cSld name="Blank"><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
  </p:spTree></p:cSld>
</p:sldLayout>`
  );

  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  const slideRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  zip.file('ppt/slides/_rels/slide1.xml.rels', slideRelXml);
  zip.file('ppt/slides/_rels/slide2.xml.rels', slideRelXml);

  zip.file(
    'ppt/slides/slide1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="ctrTitle"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="685800" y="685800"/><a:ext cx="10820400" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-CN" sz="2800" b="1"/><a:t>${collegeName} · 本科教学评估汇报</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="3" name="Content 2"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="685800" y="2057400"/><a:ext cx="10820400" cy="3657600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      <p:txBody><a:bodyPr/><a:lstStyle/>
        <a:p><a:r><a:rPr lang="zh-CN" sz="2000"/><a:t>1. 坚持立德树人根本任务，推进“外语+专业”复合型人才培养体系升级。</a:t></a:r></a:p>
        <a:p><a:r><a:rPr lang="zh-CN" sz="2000"/><a:t>2. 近三年省级一流课程与教改项目数量持续增长，学生竞赛获奖覆盖率提升 22%。</a:t></a:r></a:p>
      </p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`
  );

  zip.file(
    'ppt/slides/slide2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <p:cSld><p:spTree>
    <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
    <p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="2" name="Title 1"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="685800" y="685800"/><a:ext cx="10820400" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      <p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="zh-CN" sz="2800" b="1"/><a:t>第二页：问题反思与下阶段整改举措</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:nvSpPr><p:cNvPr id="3" name="Content 2"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="685800" y="2057400"/><a:ext cx="10820400" cy="3657600"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      <p:txBody><a:bodyPr/><a:lstStyle/>
        <a:p><a:r><a:rPr lang="zh-CN" sz="2000"/><a:t>· 进一步加强数字化智慧教学平台在日常课堂的常态化应用。</a:t></a:r></a:p>
        <a:p><a:r><a:rPr lang="zh-CN" sz="2000"/><a:t>· 完善校企联合实践基地考核机制，提升毕业论文与行业实际问题契合度。</a:t></a:r></a:p>
        <a:p><a:r><a:rPr lang="zh-CN" sz="2000"/><a:t>· 按学校评估节点完成全部支撑材料归档与在线抽查复核。</a:t></a:r></a:p>
      </p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`
  );

  return zip.generateAsync({ type: 'nodebuffer' });
}

function createSamplePdfBuffer(heading: string, lines: string[]): Buffer {
  const escapePdfStr = (str: string) =>
    str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  const streamOps = [
    'BT',
    '/F1 16 Tf',
    '56 760 Td',
    `(${escapePdfStr(heading)}) Tj`,
    '/F1 11 Tf',
    '0 -28 Td',
    ...lines.flatMap((line) => [`(${escapePdfStr(line)}) Tj`, '0 -20 Td']),
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(streamOps, 'utf8')} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
  ];

  const header = '%PDF-1.4\n';
  let body = '';
  const offsets: number[] = [0];
  let currentOffset = Buffer.byteLength(header, 'utf8');

  for (const obj of objects) {
    offsets.push(currentOffset);
    body += obj;
    currentOffset += Buffer.byteLength(obj, 'utf8');
  }

  const xrefStart = currentOffset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(header + body + xref + trailer, 'utf8');
}

async function main() {
  // 清理旧版 Office 预览缓存并重置数据库记录，保证使用最新排版规则重新生成
  const uploadRoot = path.resolve(process.cwd(), 'uploads');
  await fs.rm(path.join(uploadRoot, '_previews'), { recursive: true, force: true }).catch(() => undefined);
  await fs.rm(path.join(uploadRoot, '.preview-cache'), { recursive: true, force: true }).catch(() => undefined);
  await prisma.submissionFile.updateMany({ data: { previewPdfPath: null } });

  const passwordHash = await bcrypt.hash('123456', 10);

  const users = [
    {
      username: 'admin',
      displayName: '行政统筹王老师',
      role: 'ADMIN',
      isActive: true,
    },
    {
      username: 'cs_college',
      displayName: '计算机科学与技术学院',
      role: 'COLLEGE',
      isActive: true,
    },
    {
      username: 'fl_college',
      displayName: '外国语学院',
      role: 'COLLEGE',
      isActive: true,
    },
    {
      username: 'em_college',
      displayName: '经济管理学院',
      role: 'COLLEGE',
      isActive: true,
    },
    {
      username: 'dean_zhang',
      displayName: '张院长',
      role: 'SENIOR',
      isActive: true,
    },
    {
      username: 'dean_li',
      displayName: '李副院长',
      role: 'SENIOR',
      isActive: true,
    },
  ];

  const userMap = new Map<string, { id: string; displayName: string }>();
  for (const user of users) {
    const saved = await prisma.user.upsert({
      where: { username: user.username },
      update: {
        displayName: user.displayName,
        role: user.role,
        isActive: user.isActive,
        passwordHash,
      },
      create: {
        username: user.username,
        displayName: user.displayName,
        role: user.role,
        isActive: user.isActive,
        passwordHash,
      },
    });
    userMap.set(user.username, { id: saved.id, displayName: saved.displayName });
  }

  const defaultCategories = [
    { name: '教学评估材料', sortOrder: 1 },
    { name: '科研项目申报', sortOrder: 2 },
    { name: '党政年度总结', sortOrder: 3 },
    { name: '日常行政报备', sortOrder: 4 },
  ];

  const categoryMap = new Map<string, string>();
  for (const cat of defaultCategories) {
    let existing = await prisma.category.findFirst({
      where: {
        name: cat.name,
        parentId: null,
      },
    });

    if (!existing) {
      existing = await prisma.category.create({
        data: {
          name: cat.name,
          parentId: null,
          sortOrder: cat.sortOrder,
        },
      });
    }
    categoryMap.set(cat.name, existing.id);
  }

  const teachingCatId = categoryMap.get('教学评估材料')!;
  const researchCatId = categoryMap.get('科研项目申报')!;

  // 为“教学评估材料”增加一个二级示例子目录（幂等）
  const subCatName = '本科审核评估自评';
  let teachingSubCat = await prisma.category.findFirst({
    where: { name: subCatName, parentId: teachingCatId },
  });
  if (!teachingSubCat) {
    teachingSubCat = await prisma.category.create({
      data: {
        name: subCatName,
        parentId: teachingCatId,
        sortOrder: 1,
      },
    });
  }

  // 专项收集任务 1（部分学院已交、经管学院未交）
  const task1Title = '2026年度本科教育教学审核评估自评材料收集';
  let task1 = await prisma.collectionTask.findFirst({
    where: { title: task1Title },
  });
  if (!task1) {
    const deadline1 = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    task1 = await prisma.collectionTask.create({
      data: {
        title: task1Title,
        description:
          '请各学院整理报送自评报告正文（Word）、核心教学评估指标汇总表（Excel）及签章确认件（PDF），提交后将自动归档至“本科审核评估自评”目录。',
        categoryId: teachingSubCat.id,
        deadline: deadline1,
        status: 'OPEN',
      },
    });
  }

  // 专项收集任务 2（待申报示例任务）
  const task2Title = '2026年秋季科研项目申报摸底汇总';
  let task2 = await prisma.collectionTask.findFirst({
    where: { title: task2Title },
  });
  if (!task2) {
    const deadline2 = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
    task2 = await prisma.collectionTask.create({
      data: {
        title: task2Title,
        description:
          '请各学院科研秘书摸底统计本院拟申报省部级以上课题清单及团队支撑说明，打包上传至本专项任务。',
        categoryId: researchCatId,
        deadline: deadline2,
        status: 'OPEN',
      },
    });
  }

  const adminUser = userMap.get('admin')!;
  const csUser = userMap.get('cs_college')!;
  const flUser = userMap.get('fl_college')!;
  const emUser = userMap.get('em_college')!;
  const deanZhang = userMap.get('dean_zhang')!;
  const deanLi = userMap.get('dean_li')!;
  const dailyCatId = categoryMap.get('日常行政报备')!;

  // 示例材料包 1：计算机学院针对 Task 1 已提交（含 docx + xlsx + pdf，待行政审批）
  const existingCsSub = await prisma.submission.findFirst({
    where: { taskId: task1.id, collegeUserId: csUser.id },
  });

  if (!existingCsSub) {
    const docxBuf = await createSampleDocxBuffer(
      '计算机科学与技术学院本科教学自评报告（2026）',
      csUser.displayName,
      '陈明远'
    );
    const xlsxBuf = createSampleXlsxBuffer(csUser.displayName);
    const pdfBuf = createSamplePdfBuffer(
      '2026 Undergraduate Teaching Assessment Summary (CS College)',
      [
        'College: School of Computer Science and Technology',
        'Handler: Mingyuan Chen',
        'Status: Submitted for Administrative Review',
        'Key Metrics: Curriculum Coverage 100%, Lab Open Rate 99.2%',
        'Note: Full Chinese narrative and tables are included in the Word and Excel files.',
      ]
    );

    const savedDocx = await storage.saveFile({
      originalName: '计算机学院_本科教学自评报告.docx',
      data: docxBuf,
    });
    const savedXlsx = await storage.saveFile({
      originalName: '教学评估核心指标汇总表.xlsx',
      data: xlsxBuf,
    });
    const savedPdf = await storage.saveFile({
      originalName: '学院自评签章确认页.pdf',
      data: pdfBuf,
    });

    await prisma.submission.create({
      data: {
        title: '计算机学院 2026 年本科教育教学审核评估自评材料包',
        description:
          '包含自评报告正文（Word）、核心评估指标表（Excel）及学院签章确认扫描件（PDF）。',
        handlerName: '陈明远',
        collegeUserId: csUser.id,
        categoryId: teachingSubCat.id,
        taskId: task1.id,
        status: 'PENDING_ADMIN',
        isLocked: false,
        currentVersion: 1,
        files: {
          create: [
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '计算机学院_本科教学自评报告.docx',
              ext: '.docx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              sizeBytes: savedDocx.sizeBytes,
              storagePath: savedDocx.storagePath,
              uploadedByHandler: '陈明远',
            },
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '教学评估核心指标汇总表.xlsx',
              ext: '.xlsx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              sizeBytes: savedXlsx.sizeBytes,
              storagePath: savedXlsx.storagePath,
              uploadedByHandler: '陈明远',
            },
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '学院自评签章确认页.pdf',
              ext: '.pdf',
              mimeType: 'application/pdf',
              sizeBytes: savedPdf.sizeBytes,
              storagePath: savedPdf.storagePath,
              uploadedByHandler: '陈明远',
            },
          ],
        },
        approvalLogs: {
          create: {
            operatorId: csUser.id,
            action: 'SUBMIT',
            comment: '经办人 陈明远 提交专项收集任务材料包（共 3 个文件）',
            version: 1,
          },
        },
      },
    });
  }

  // 示例材料包 2：外国语学院针对 Task 1 已提交并审批通过锁定（含 pptx + pdf）
  const existingFlSub = await prisma.submission.findFirst({
    where: { taskId: task1.id, collegeUserId: flUser.id },
  });

  if (!existingFlSub) {
    const pptxBuf = await createSamplePptxBuffer(flUser.displayName);
    const pdfBuf = createSamplePdfBuffer(
      '2026 Teaching Assessment Brief (Foreign Languages College)',
      [
        'College: School of Foreign Languages',
        'Handler: Linlin Zhao',
        'Status: Approved and Locked by Administration',
        'Includes 2-slide PPTX presentation deck for online preview.',
      ]
    );

    const savedPptx = await storage.saveFile({
      originalName: '外国语学院_教学评估汇报PPT.pptx',
      data: pptxBuf,
    });
    const savedPdf = await storage.saveFile({
      originalName: '外国语学院_评估确认函.pdf',
      data: pdfBuf,
    });

    await prisma.submission.create({
      data: {
        title: '外国语学院 2026 年本科教育教学审核评估汇报材料',
        description: '含评估专题汇报幻灯片（PPTX）与学院确认函（PDF），已行政审批通过。',
        handlerName: '赵琳琳',
        collegeUserId: flUser.id,
        categoryId: teachingSubCat.id,
        taskId: task1.id,
        status: 'ADMIN_APPROVED',
        isLocked: true,
        currentVersion: 1,
        files: {
          create: [
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '外国语学院_教学评估汇报PPT.pptx',
              ext: '.pptx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.presentationml.presentation',
              sizeBytes: savedPptx.sizeBytes,
              storagePath: savedPptx.storagePath,
              uploadedByHandler: '赵琳琳',
            },
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '外国语学院_评估确认函.pdf',
              ext: '.pdf',
              mimeType: 'application/pdf',
              sizeBytes: savedPdf.sizeBytes,
              storagePath: savedPdf.storagePath,
              uploadedByHandler: '赵琳琳',
            },
          ],
        },
        approvalLogs: {
          create: [
            {
              operatorId: flUser.id,
              action: 'SUBMIT',
              comment: '经办人 赵琳琳 提交材料包（共 2 个文件）',
              version: 1,
            },
            {
              operatorId: adminUser.id,
              action: 'ADMIN_APPROVE',
              comment: '材料规范齐全，行政初审通过并锁定。',
              version: 1,
            },
          ],
        },
      },
    });
  }

  // 示例材料包 3（第三阶段）：已呈送两位院长阅览（张院长已阅并留批示，李副院长待阅）
  const viewDemoTitle = '计算机学院 2026 年省级科研重点实验室申报推荐材料';
  let viewDemoSub = await prisma.submission.findFirst({
    where: { title: viewDemoTitle, collegeUserId: csUser.id },
  });
  if (!viewDemoSub) {
    const docxBuf = await createSampleDocxBuffer(
      viewDemoTitle,
      csUser.displayName,
      '周志强'
    );
    const pdfBuf = createSamplePdfBuffer(
      '2026 Provincial Key Lab Application Brief (CS College)',
      [
        'College: School of Computer Science and Technology',
        'Handler: Zhiqiang Zhou',
        'Admin Review: Approved and pushed for Senior VIEW',
        'Dean Zhang: Read with remark; Vice Dean Li: Pending view.',
      ]
    );

    const savedDocx = await storage.saveFile({
      originalName: '省级重点实验室申报书正文.docx',
      data: docxBuf,
    });
    const savedPdf = await storage.saveFile({
      originalName: '学术委员会推荐意见扫描件.pdf',
      data: pdfBuf,
    });

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    viewDemoSub = await prisma.submission.create({
      data: {
        title: viewDemoTitle,
        description: '经行政初审把关通过，呈送院领导阅览知悉，支持直接导出流转单。',
        handlerName: '周志强',
        collegeUserId: csUser.id,
        categoryId: researchCatId,
        status: 'SENT_FOR_VIEW',
        isLocked: true,
        currentVersion: 1,
        files: {
          create: [
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '省级重点实验室申报书正文.docx',
              ext: '.docx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              sizeBytes: savedDocx.sizeBytes,
              storagePath: savedDocx.storagePath,
              uploadedByHandler: '周志强',
            },
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '学术委员会推荐意见扫描件.pdf',
              ext: '.pdf',
              mimeType: 'application/pdf',
              sizeBytes: savedPdf.sizeBytes,
              storagePath: savedPdf.storagePath,
              uploadedByHandler: '周志强',
            },
          ],
        },
        approvalLogs: {
          create: [
            {
              operatorId: csUser.id,
              action: 'SUBMIT',
              comment: '经办人 周志强 提交材料包（共 2 个文件）',
              version: 1,
            },
            {
              operatorId: adminUser.id,
              action: 'ADMIN_PUSH_VIEW',
              comment: '团队依托基础扎实，材料合规，呈请院领导阅览知悉。（呈送院领导阅览（张院长、李副院长））',
              version: 1,
            },
            {
              operatorId: deanZhang.id,
              action: 'SENIOR_VIEW_READ',
              comment: '张院长 已在线打开阅览材料包',
              version: 1,
              createdAt: oneHourAgo,
            },
            {
              operatorId: deanZhang.id,
              action: 'SENIOR_VIEW_COMMENT',
              comment: '张院长 批示：材料详实规范，予以肯定。',
              version: 1,
              createdAt: oneHourAgo,
            },
          ],
        },
        leaderAssignments: {
          create: [
            {
              seniorUserId: deanZhang.id,
              round: 1,
              isActive: true,
              mode: 'VIEW',
              isRead: true,
              readAt: oneHourAgo,
              decision: 'PENDING',
              comment: '材料详实规范，予以肯定。',
              decidedAt: oneHourAgo,
            },
            {
              seniorUserId: deanLi.id,
              round: 1,
              isActive: true,
              mode: 'VIEW',
              isRead: false,
              decision: 'PENDING',
            },
          ],
        },
      },
    });
  }

  // 示例材料包 4（第三阶段）：呈请两位院长多人会签
  const signDemoTitle = '经济管理学院 2026 年数字经济新专业建设方案与预算';
  let signDemoSub = await prisma.submission.findFirst({
    where: { title: signDemoTitle, collegeUserId: emUser.id },
  });
  if (!signDemoSub) {
    const docxBuf = await createSampleDocxBuffer(
      signDemoTitle,
      emUser.displayName,
      '孙文静'
    );
    const xlsxBuf = createSampleXlsxBuffer(emUser.displayName);

    const savedDocx = await storage.saveFile({
      originalName: '数字经济新专业建设可行性方案.docx',
      data: docxBuf,
    });
    const savedXlsx = await storage.saveFile({
      originalName: '新专业建设经费预算测算表.xlsx',
      data: xlsxBuf,
    });

    signDemoSub = await prisma.submission.create({
      data: {
        title: signDemoTitle,
        description: '涉及跨学科师资调配与专项建设经费，需两位院领导会签批准。',
        handlerName: '孙文静',
        collegeUserId: emUser.id,
        categoryId: dailyCatId,
        status: 'SENT_FOR_SIGN',
        isLocked: true,
        currentVersion: 1,
        files: {
          create: [
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '数字经济新专业建设可行性方案.docx',
              ext: '.docx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              sizeBytes: savedDocx.sizeBytes,
              storagePath: savedDocx.storagePath,
              uploadedByHandler: '孙文静',
            },
            {
              logicalFileKey: randomUUID(),
              version: 1,
              isLatest: true,
              originalName: '新专业建设经费预算测算表.xlsx',
              ext: '.xlsx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              sizeBytes: savedXlsx.sizeBytes,
              storagePath: savedXlsx.storagePath,
              uploadedByHandler: '孙文静',
            },
          ],
        },
        approvalLogs: {
          create: [
            {
              operatorId: emUser.id,
              action: 'SUBMIT',
              comment: '经办人 孙文静 提交材料包（共 2 个文件）',
              version: 1,
            },
            {
              operatorId: adminUser.id,
              action: 'ADMIN_PUSH_SIGN',
              comment: '已核对预算科目与专业论证材料，呈请院领导多人会签。（呈请院领导多人会签（张院长、李副院长））',
              version: 1,
            },
          ],
        },
        leaderAssignments: {
          create: [
            {
              seniorUserId: deanZhang.id,
              round: 1,
              isActive: true,
              mode: 'SIGN',
              signType: 'COUNTERSIGN',
              isRead: false,
              decision: 'PENDING',
            },
            {
              seniorUserId: deanLi.id,
              round: 1,
              isActive: true,
              mode: 'SIGN',
              signType: 'COUNTERSIGN',
              isRead: false,
              decision: 'PENDING',
            },
          ],
        },
      },
    });
  }

  // 示例站内通知（幂等）：为尚未提交 Task 1 的经济管理学院生成 1 条未读催交通知，为各学院生成 Task 2 新任务通知，为领导生成待阅待签批通知
  const seedNotifications = [
    {
      userId: emUser.id,
      type: 'TASK_REMINDER',
      title: `【催交提醒】请尽快提交：${task1.title}`,
      content:
        '贵学院尚未提交“2026年度本科教育教学审核评估自评材料收集”，请经办老师尽快登录并打包上传材料。',
      linkUrl: `/college/upload?taskId=${task1.id}`,
    },
    {
      userId: csUser.id,
      type: 'TASK_PUBLISHED',
      title: `新专项收集任务：${task2.title}`,
      content: '行政老师发布了新的科研申报摸底收集任务，请点击前往查看要求并按期上报。',
      linkUrl: `/college/upload?taskId=${task2.id}`,
    },
    {
      userId: flUser.id,
      type: 'TASK_PUBLISHED',
      title: `新专项收集任务：${task2.title}`,
      content: '行政老师发布了新的科研申报摸底收集任务，请点击前往查看要求并按期上报。',
      linkUrl: `/college/upload?taskId=${task2.id}`,
    },
    {
      userId: emUser.id,
      type: 'TASK_PUBLISHED',
      title: `新专项收集任务：${task2.title}`,
      content: '行政老师发布了新的科研申报摸底收集任务，请点击前往查看要求并按期上报。',
      linkUrl: `/college/upload?taskId=${task2.id}`,
    },
    {
      userId: deanLi.id,
      type: 'SENIOR_VIEW',
      title: `【呈送待阅】${csUser.displayName}：${viewDemoTitle}`,
      content: '行政初审已通过，点开在线阅览即自动记录已阅。',
      linkUrl: `/senior/submissions/${viewDemoSub.id}`,
    },
    {
      userId: deanZhang.id,
      type: 'SENIOR_SIGN',
      title: `【待您签批·多人会签】${emUser.displayName}：${signDemoTitle}`,
      content: '已核对预算科目与专业论证材料，请进入阅批台审阅并执行同意或退回操作。',
      linkUrl: `/senior/submissions/${signDemoSub.id}`,
    },
    {
      userId: deanLi.id,
      type: 'SENIOR_SIGN',
      title: `【待您签批·多人会签】${emUser.displayName}：${signDemoTitle}`,
      content: '已核对预算科目与专业论证材料，请进入阅批台审阅并执行同意或退回操作。',
      linkUrl: `/senior/submissions/${signDemoSub.id}`,
    },
  ];

  for (const notif of seedNotifications) {
    const exists = await prisma.notification.findFirst({
      where: { userId: notif.userId, title: notif.title },
      select: { id: true },
    });
    if (!exists) {
      await prisma.notification.create({ data: notif });
    }
  }

  console.log(
    'Phase 3 seed completed: 6 users, 5 categories, 2 collection tasks, 4 sample submissions (incl. SENT_FOR_VIEW & SENT_FOR_SIGN), and notifications initialized.'
  );
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
