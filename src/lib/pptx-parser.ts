import JSZip from 'jszip';

export interface PptxSlideImage {
  name: string;
  url: string;
}

export interface PptxSlideData {
  slideNumber: number;
  title: string;
  paragraphs: string[];
  images: PptxSlideImage[];
}

export interface ParsedPptxResult {
  slides: PptxSlideData[];
  cleanup: () => void;
}

const REL_NS =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

function getElementsByLocalName(root: Document | Element, localName: string): Element[] {
  const all = root.getElementsByTagName('*');
  const matched: Element[] = [];
  for (let i = 0; i < all.length; i += 1) {
    const el = all.item(i);
    if (el && (el.localName === localName || el.tagName.endsWith(`:${localName}`))) {
      matched.push(el);
    }
  }
  return matched;
}

function resolveSlideZipPath(target: string): string {
  const clean = target.replace(/\\/g, '/');
  if (clean.startsWith('/')) {
    return clean.slice(1);
  }
  if (clean.startsWith('../')) {
    return `ppt/${clean.slice(3)}`;
  }
  if (clean.startsWith('ppt/')) {
    return clean;
  }
  return `ppt/slides/${clean}`;
}

export async function parsePptxBuffer(
  buffer: ArrayBuffer
): Promise<ParsedPptxResult> {
  const zip = await JSZip.loadAsync(buffer);
  const parser = new DOMParser();
  const createdUrls: string[] = [];

  const slidePaths = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const numA = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const numB = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return numA - numB;
    });

  const slides: PptxSlideData[] = [];

  for (let idx = 0; idx < slidePaths.length; idx += 1) {
    const slidePath = slidePaths[idx];
    const slideNum = Number(slidePath.match(/slide(\d+)\.xml/i)?.[1] ?? idx + 1);
    const xmlStr = await zip.files[slidePath].async('text');
    const doc = parser.parseFromString(xmlStr, 'application/xml');

    let title = '';
    const paragraphs: string[] = [];

    const shapes = getElementsByLocalName(doc, 'sp');
    for (const sp of shapes) {
      const phElements = getElementsByLocalName(sp, 'ph');
      const phType = phElements[0]?.getAttribute('type') || '';
      const isTitleShape =
        phType === 'title' || phType === 'ctrTitle' || phType === 'subTitle';

      const pElements = getElementsByLocalName(sp, 'p');
      const shapeLines: string[] = [];

      for (const p of pElements) {
        const textRuns = getElementsByLocalName(p, 't');
        const line = textRuns
          .map((t) => t.textContent ?? '')
          .join('')
          .trim();
        if (line) {
          shapeLines.push(line);
        }
      }

      if (shapeLines.length === 0) continue;

      if (isTitleShape && !title && (phType === 'title' || phType === 'ctrTitle')) {
        title = shapeLines.join(' ');
      } else {
        paragraphs.push(...shapeLines);
      }
    }

    if (!title && paragraphs.length > 0) {
      title = paragraphs.shift()!;
    }

    // Parse slide relationships for embedded images
    const relsPath = slidePath.replace(
      /ppt\/slides\/(slide\d+\.xml)/i,
      'ppt/slides/_rels/$1.rels'
    );
    const relTargetMap = new Map<string, string>();
    if (zip.files[relsPath]) {
      const relsXml = await zip.files[relsPath].async('text');
      const relsDoc = parser.parseFromString(relsXml, 'application/xml');
      const rels = getElementsByLocalName(relsDoc, 'Relationship');
      for (const rel of rels) {
        const rId = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        const type = rel.getAttribute('Type') || '';
        if (rId && target && type.includes('/image')) {
          relTargetMap.set(rId, resolveSlideZipPath(target));
        }
      }
    }

    const images: PptxSlideImage[] = [];
    const seenImagePaths = new Set<string>();
    const blips = getElementsByLocalName(doc, 'blip');
    for (const blip of blips) {
      const embedId =
        blip.getAttributeNS(REL_NS, 'embed') || blip.getAttribute('r:embed');
      if (!embedId) continue;
      const imgZipPath = relTargetMap.get(embedId);
      if (!imgZipPath || seenImagePaths.has(imgZipPath)) continue;
      const imgEntry = zip.files[imgZipPath];
      if (!imgEntry) continue;

      seenImagePaths.add(imgZipPath);
      const blob = await imgEntry.async('blob');
      const url = URL.createObjectURL(blob);
      createdUrls.push(url);
      images.push({
        name: imgZipPath.split('/').pop() || 'image',
        url,
      });
    }

    slides.push({
      slideNumber: slideNum,
      title: title || `第 ${slideNum} 页`,
      paragraphs,
      images,
    });
  }

  return {
    slides,
    cleanup: () => {
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    },
  };
}
