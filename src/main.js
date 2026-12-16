import './style.css';
import { createIcons, icons } from 'lucide';
import * as pdfjsLib from 'pdfjs-dist';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

document.querySelector('#app').innerHTML = `
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark"><i data-lucide="file-text"></i></div>
        <span>PDF Editor</span>
      </div>
      <div class="document-name"><span id="fileName">Untitled document</span><span class="save-state"><i data-lucide="cloud"></i> Saved</span></div>
      <div class="top-actions">
        <button class="icon-button" id="undoBtn" title="Undo"><i data-lucide="undo-2"></i></button>
        <button class="icon-button" id="redoBtn" title="Redo"><i data-lucide="redo-2"></i></button>
        <span class="divider"></span>
        <button class="share-button"><i data-lucide="share-2"></i> Share</button>
        <button class="download-button" id="downloadBtn"><i data-lucide="download"></i> Download</button>
        <button class="avatar" title="Account">RK</button>
      </div>
    </header>

    <nav class="toolbar">
      <button class="tool active" data-tool="select" title="Select"><i data-lucide="mouse-pointer-2"></i><span>Select</span></button>
      <button class="tool" data-tool="text" title="Add text"><i data-lucide="type"></i><span>Text</span></button>
      <button class="tool" data-tool="replace" title="Replace existing text"><i data-lucide="replace"></i><span>Replace</span></button>
      <button class="tool" data-tool="highlight" title="Highlight"><i data-lucide="highlighter"></i><span>Highlight</span></button>
      <button class="tool" data-tool="draw" title="Draw"><i data-lucide="pen-line"></i><span>Draw</span></button>
      <button class="tool" data-tool="shape" title="Add shape"><i data-lucide="square"></i><span>Shape</span></button>
      <span class="toolbar-divider"></span>
      <button class="tool" id="insertPageBtn" title="Insert page"><i data-lucide="file-plus-2"></i><span>Insert</span></button>
      <button class="tool" id="deletePageBtn" title="Delete page"><i data-lucide="trash-2"></i><span>Delete</span></button>
      <div class="toolbar-spacer"></div>
      <div class="zoom-control">
        <button id="zoomOut" class="icon-button"><i data-lucide="minus"></i></button>
        <span id="zoomLabel">100%</span>
        <button id="zoomIn" class="icon-button"><i data-lucide="plus"></i></button>
      </div>
    </nav>

    <main class="workspace">
      <aside class="sidebar">
        <div class="sidebar-header">
          <span>Pages</span>
          <button class="icon-button" id="sidebarAdd" title="Add PDF"><i data-lucide="plus"></i></button>
        </div>
        <div class="page-list" id="pageList"></div>
      </aside>

      <section class="canvas-area" id="canvasArea">
        <input type="file" id="fileInput" accept="application/pdf" hidden />
        <div class="empty-state" id="emptyState">
          <div class="upload-icon"><i data-lucide="file-up"></i></div>
          <h1>Open a PDF to get started</h1>
          <p>Upload a PDF and edit text, add highlights, shapes, and drawings.</p>
          <button class="upload-button" id="uploadBtn"><i data-lucide="folder-open"></i> Choose PDF</button>
          <div class="privacy"><i data-lucide="lock-keyhole"></i> Your files stay in your browser</div>
        </div>
        <div class="document-stage" id="documentStage" hidden>
          <div class="page-wrap" id="pageWrap">
            <canvas id="pdfCanvas"></canvas>
            <div id="textLayer"></div>
            <canvas id="drawCanvas"></canvas>
            <div id="annotationLayer"></div>
          </div>
        </div>
      </section>
    </main>
  </div>
`;

createIcons({ icons });

const state = {
  pdf: null,
  bytes: null,
  pageCount: 0,
  currentPage: 1,
  scale: 1,
  tool: 'select',
  annotations: [],
  history: [],
  redo: []
};

const els = {
  fileInput: document.querySelector('#fileInput'),
  uploadBtn: document.querySelector('#uploadBtn'),
  sidebarAdd: document.querySelector('#sidebarAdd'),
  emptyState: document.querySelector('#emptyState'),
  documentStage: document.querySelector('#documentStage'),
  pageWrap: document.querySelector('#pageWrap'),
  pdfCanvas: document.querySelector('#pdfCanvas'),
  drawCanvas: document.querySelector('#drawCanvas'),
  textLayer: document.querySelector('#textLayer'),
  annotationLayer: document.querySelector('#annotationLayer'),
  pageList: document.querySelector('#pageList'),
  fileName: document.querySelector('#fileName'),
  zoomLabel: document.querySelector('#zoomLabel')
};

els.uploadBtn.onclick = () => els.fileInput.click();
els.sidebarAdd.onclick = () => els.fileInput.click();

els.fileInput.onchange = async (event) => {
  const file = event.target.files[0];
  if (!file) return;
  els.fileName.textContent = file.name.replace(/\.pdf$/i, '');
  state.bytes = await file.arrayBuffer();
  await openPdf(state.bytes);
};

async function openPdf(bytes) {
  state.pdf = await pdfjsLib.getDocument({ data: bytes.slice(0) }).promise;
  state.pageCount = state.pdf.numPages;
  state.currentPage = 1;
  els.emptyState.hidden = true;
  els.documentStage.hidden = false;
  await renderPage(1);
  await renderThumbnails();
}

async function renderPage(pageNumber) {
  state.currentPage = pageNumber;
  const page = await state.pdf.getPage(pageNumber);
  const baseViewport = page.getViewport({ scale: 1 });
  const desiredWidth = 760 * state.scale;
  const scale = desiredWidth / baseViewport.width;
  const viewport = page.getViewport({ scale });

  els.pdfCanvas.width = viewport.width;
  els.pdfCanvas.height = viewport.height;
  els.drawCanvas.width = viewport.width;
  els.drawCanvas.height = viewport.height;
  els.pageWrap.style.width = `${viewport.width}px`;
  els.pageWrap.style.height = `${viewport.height}px`;
  els.zoomLabel.textContent = `${Math.round(state.scale * 100)}%`;

  await page.render({ canvasContext: els.pdfCanvas.getContext('2d'), viewport }).promise;
  await renderTextLayer(page, viewport);
  els.annotationLayer.innerHTML = '';
  els.pageList.querySelectorAll('.page-thumbnail').forEach((item, index) => {
    item.classList.toggle('active', index + 1 === pageNumber);
  });
  drawExistingAnnotations();
}

async function renderTextLayer(page, viewport) {
  els.textLayer.innerHTML = '';
  const { items, styles } = await page.getTextContent();
  for (const item of items) {
    if (!item.str?.trim() || !item.width) continue;
    const transform = pdfjsLib.Util.transform(viewport.transform, item.transform);
    const fontHeight = Math.hypot(transform[2], transform[3]);
    const span = document.createElement('span');
    span.className = 'pdf-text-item';
    span.textContent = item.str;
    span.style.left = `${transform[4]}px`;
    span.style.top = `${transform[5] - fontHeight}px`;
    span.style.width = `${item.width * viewport.scale}px`;
    span.style.height = `${Math.max(fontHeight, item.height * viewport.scale)}px`;
    span.onclick = (event) => {
      if (state.tool !== 'replace') return;
      event.stopPropagation();
      replacePdfText(page, item, styles[item.fontName], transform, fontHeight, viewport);
    };
    els.textLayer.appendChild(span);
  }
}

function sampleTextColor(x, y, width, height) {
  const ctx = els.pdfCanvas.getContext('2d', { willReadFrequently: true });
  const left = Math.max(0, Math.floor(x));
  const top = Math.max(0, Math.floor(y));
  const right = Math.min(els.pdfCanvas.width, Math.ceil(x + width));
  const bottom = Math.min(els.pdfCanvas.height, Math.ceil(y + height));
  if (right <= left || bottom <= top) {
    return { color: [31, 41, 55], background: [255, 255, 255] };
  }

  const { data } = ctx.getImageData(left, top, right - left, bottom - top);
  const colors = new Map();
  for (let i = 0; i < data.length; i += 4) {
    const key = [data[i], data[i + 1], data[i + 2]].map((channel) => Math.round(channel / 16)).join(',');
    colors.set(key, (colors.get(key) || 0) + 1);
  }
  const background = [...colors.entries()]
    .sort((a, b) => b[1] - a[1])[0]?.[0]
    ?.split(',')
    .map((channel) => Math.min(255, Number(channel) * 16)) || [240, 240, 240];
  const foregrounds = [];
  for (let i = 0; i < data.length; i += 4) {
    const distance = Math.hypot(data[i] - background[0], data[i + 1] - background[1], data[i + 2] - background[2]);
    if (distance >= 45) {
      const key = [data[i], data[i + 1], data[i + 2]].map((channel) => Math.round(channel / 16)).join(',');
      foregrounds.push(key);
    }
  }
  const foregroundCounts = new Map();
  foregrounds.forEach((key) => foregroundCounts.set(key, (foregroundCounts.get(key) || 0) + 1));
  const foreground = [...foregroundCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
    ?.split(',')
    .map((channel) => Math.min(255, Number(channel) * 16));
  return {
    color: foreground || [31, 41, 55],
    background
  };
}

function replacePdfText(page, item, style, transform, fontHeight, viewport) {
  const replacement = window.prompt(`Replace "${item.str}" with:`, item.str);
  if (replacement === null || replacement === item.str) return;

  const x = transform[4];
  const y = transform[5] - fontHeight;
  const width = item.width * viewport.scale;
  const height = Math.max(fontHeight, item.height * viewport.scale);
  const pageWidth = viewport.width / viewport.scale;
  const pdfFont = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null;
  const fontInfo = pdfFont?.cssFontInfo;
  const systemStyle = pdfFont?.systemFontInfo?.style;
  const fontName = `${item.fontName} ${pdfFont?.loadedName || ''} ${pdfFont?.fallbackName || ''}`.toLowerCase();
  const detectedFamily = fontInfo?.fontFamily || pdfFont?.loadedName || style?.fontFamily;
  const family = detectedFamily && !/^(sans-serif|serif|monospace)$/i.test(detectedFamily)
    ? detectedFamily
    : getComputedStyle(document.body).fontFamily;
  const italicAngle = Number(fontInfo?.italicAngle || 0);
  const { color, background } = sampleTextColor(x, y, width, height);
  const annotation = {
    type: 'rewrite',
    page: state.currentPage,
    x: x / viewport.width,
    y: y / viewport.height,
    width: width / viewport.width,
    height: height / viewport.height,
    text: replacement,
    fontSize: fontHeight / viewport.scale,
    fontFamily: family,
    bold: Number(fontInfo?.fontWeight) >= 600 || /bold|black|heavy|demi/i.test(`${fontName} ${systemStyle?.weight || ''}`),
    italic: italicAngle !== 0 || /italic|oblique/i.test(`${fontName} ${systemStyle?.style || ''}`),
    color,
    background,
    pageWidth
  };
  state.annotations.push(annotation);
  els.annotationLayer.innerHTML = '';
  drawExistingAnnotations();
}

async function renderThumbnails() {
  els.pageList.innerHTML = '';
  for (let i = 1; i <= state.pageCount; i++) {
    const item = document.createElement('button');
    item.className = `page-thumbnail ${i === state.currentPage ? 'active' : ''}`;
    item.innerHTML = `<canvas></canvas><span>${i}</span>`;
    item.onclick = () => renderPage(i);
    els.pageList.appendChild(item);
    const canvas = item.querySelector('canvas');
    const page = await state.pdf.getPage(i);
    const viewport = page.getViewport({ scale: 0.15 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  }
}

document.querySelectorAll('.tool[data-tool]').forEach((button) => {
  button.onclick = () => {
    document.querySelectorAll('.tool[data-tool]').forEach((b) => b.classList.remove('active'));
    button.classList.add('active');
    state.tool = button.dataset.tool;
    els.drawCanvas.style.pointerEvents = state.tool === 'draw' ? 'auto' : 'none';
    els.textLayer.querySelectorAll('.pdf-text-item').forEach((item) => {
      item.style.pointerEvents = state.tool === 'replace' ? 'auto' : 'none';
    });
  };
});

document.querySelector('#zoomIn').onclick = () => setZoom(state.scale + 0.1);
document.querySelector('#zoomOut').onclick = () => setZoom(state.scale - 0.1);
function setZoom(next) {
  state.scale = Math.min(1.6, Math.max(0.6, next));
  if (state.pdf) renderPage(state.currentPage);
}

els.pageWrap.onclick = (event) => {
  if (state.tool !== 'text') return;
  if (event.target.closest('.text-annotation')) return;
  const rect = els.pageWrap.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  addTextAnnotation(x, y);
};

els.pageWrap.onpointerdown = (event) => {
  if (state.tool === 'highlight' || state.tool === 'shape') startRect(event);
};

function addTextAnnotation(x, y, savedText) {
  const annotation = {
    type: 'text',
    page: state.currentPage,
    x,
    y,
    canvasWidth: els.pdfCanvas.width,
    canvasHeight: els.pdfCanvas.height,
    text: savedText || 'Type here'
  };
  state.annotations.push(annotation);
  const element = renderTextAnnotation(annotation);
  element.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function renderTextAnnotation(annotation) {
  const el = document.createElement('div');
  el.className = 'text-annotation';
  el.contentEditable = 'true';
  el.spellcheck = false;
  el.style.left = `${annotation.x}px`;
  el.style.top = `${annotation.y}px`;
  el.textContent = annotation.text;
  els.annotationLayer.appendChild(el);
  el.oninput = () => { annotation.text = el.textContent; };
  return el;
}

function startRect(event) {
  const rect = els.pageWrap.getBoundingClientRect();
  const startX = event.clientX - rect.left;
  const startY = event.clientY - rect.top;
  const el = document.createElement('div');
  el.className = state.tool === 'highlight' ? 'highlight-annotation' : 'shape-annotation';
  el.style.left = `${startX}px`;
  el.style.top = `${startY}px`;
  els.annotationLayer.appendChild(el);

  const move = (moveEvent) => {
    const x = moveEvent.clientX - rect.left;
    const y = moveEvent.clientY - rect.top;
    el.style.left = `${Math.min(startX, x)}px`;
    el.style.top = `${Math.min(startY, y)}px`;
    el.style.width = `${Math.abs(x - startX)}px`;
    el.style.height = `${Math.abs(y - startY)}px`;
  };
  const end = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    const finalRect = el.getBoundingClientRect();
    state.annotations.push({
      type: state.tool,
      page: state.currentPage,
      x: finalRect.left - rect.left,
      y: finalRect.top - rect.top,
      width: finalRect.width,
      height: finalRect.height,
      canvasWidth: els.pdfCanvas.width,
      canvasHeight: els.pdfCanvas.height
    });
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', end);
}

let drawing = false;
let currentPath = null;
els.drawCanvas.onpointerdown = (event) => {
  if (state.tool !== 'draw') return;
  drawing = true;
  currentPath = [];
  els.drawCanvas.setPointerCapture(event.pointerId);
};
els.drawCanvas.onpointermove = (event) => {
  if (!drawing) return;
  const rect = els.drawCanvas.getBoundingClientRect();
  currentPath.push({ x: event.clientX - rect.left, y: event.clientY - rect.top });
  const ctx = els.drawCanvas.getContext('2d');
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 1; i < currentPath.length; i++) {
    ctx.moveTo(currentPath[i - 1].x, currentPath[i - 1].y);
    ctx.lineTo(currentPath[i].x, currentPath[i].y);
  }
  ctx.stroke();
};
els.drawCanvas.onpointerup = () => {
  if (!drawing) return;
  drawing = false;
  if (currentPath?.length > 1) {
    state.annotations.push({
      type: 'draw',
      page: state.currentPage,
      points: currentPath,
      canvasWidth: els.drawCanvas.width,
      canvasHeight: els.drawCanvas.height
    });
  }
};

function drawExistingAnnotations() {
  state.annotations.filter((a) => a.page === state.currentPage).forEach((a) => {
    if (a.type === 'text') renderTextAnnotation(a);
    if (a.type === 'rewrite') renderRewriteAnnotation(a);
    if (a.type === 'highlight') {
      const el = document.createElement('div');
      el.className = 'highlight-annotation';
      el.style.cssText = `left:${a.x}px;top:${a.y}px;width:${a.width}px;height:${a.height}px`;
      els.annotationLayer.appendChild(el);
    }
    if (a.type === 'shape') {
      const el = document.createElement('div');
      el.className = 'shape-annotation';
      el.style.cssText = `left:${a.x}px;top:${a.y}px;width:${a.width}px;height:${a.height}px`;
      els.annotationLayer.appendChild(el);
    }
  });
  redrawPaths();
}

function renderRewriteAnnotation(annotation) {
  const el = document.createElement('div');
  el.className = 'replacement-annotation';
  el.contentEditable = 'true';
  el.spellcheck = false;
  el.textContent = annotation.text;
  el.style.left = `${annotation.x * els.pdfCanvas.width}px`;
  el.style.top = `${annotation.y * els.pdfCanvas.height}px`;
  el.style.minWidth = `${annotation.width * els.pdfCanvas.width}px`;
  el.style.minHeight = `${annotation.height * els.pdfCanvas.height}px`;
  el.style.fontSize = `${annotation.fontSize * (els.pdfCanvas.width / annotation.pageWidth)}px`;
  el.style.fontFamily = annotation.fontFamily;
  el.style.fontWeight = annotation.bold ? '700' : '400';
  el.style.fontStyle = annotation.italic ? 'italic' : 'normal';
  el.style.color = `rgb(${annotation.color.join(',')})`;
  el.style.backgroundColor = `rgb(${annotation.background.join(',')})`;
  el.oninput = () => { annotation.text = el.textContent; };
  els.annotationLayer.appendChild(el);
}

function redrawPaths() {
  const ctx = els.drawCanvas.getContext('2d');
  ctx.clearRect(0, 0, els.drawCanvas.width, els.drawCanvas.height);
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  state.annotations.filter((a) => a.page === state.currentPage && a.type === 'draw').forEach((path) => {
    ctx.beginPath();
    for (let i = 1; i < path.points.length; i++) {
      ctx.moveTo(path.points[i - 1].x, path.points[i - 1].y);
      ctx.lineTo(path.points[i].x, path.points[i].y);
    }
    ctx.stroke();
  });
}

document.querySelector('#insertPageBtn').onclick = async () => {
  if (!state.pdf) return;
  const pdfDoc = await PDFDocument.load(state.bytes);
  pdfDoc.insertPage(state.currentPage, [612, 792]);
  state.bytes = await pdfDoc.save();
  await openPdf(state.bytes);
};

document.querySelector('#deletePageBtn').onclick = async () => {
  if (!state.pdf || state.pageCount <= 1) return;
  const pdfDoc = await PDFDocument.load(state.bytes);
  pdfDoc.removePage(state.currentPage - 1);
  state.bytes = await pdfDoc.save();
  await openPdf(state.bytes);
};

async function flattenRewrittenPage(pageIndex, annotations) {
  const sourcePage = await state.pdf.getPage(pageIndex + 1);
  const viewportAtUnitScale = sourcePage.getViewport({ scale: 1 });
  const rasterScale = 2400 / Math.max(viewportAtUnitScale.width, viewportAtUnitScale.height);
  const viewport = sourcePage.getViewport({ scale: rasterScale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  await sourcePage.render({ canvasContext: ctx, viewport }).promise;

  const pageAnnotations = annotations.filter((annotation) => annotation.page === pageIndex + 1);
  for (const annotation of pageAnnotations) {
    if (annotation.type === 'rewrite') {
      const x = annotation.x * canvas.width;
      const y = annotation.y * canvas.height;
      const width = annotation.width * canvas.width;
      const height = annotation.height * canvas.height;
      const padding = Math.max(1, rasterScale);
      ctx.fillStyle = `rgb(${annotation.background.join(',')})`;
      ctx.fillRect(x - padding, y - padding, width + padding * 2, height + padding * 2);

      const fontSize = annotation.fontSize * rasterScale;
      const fontStyle = annotation.italic ? 'italic' : 'normal';
      const fontWeight = annotation.bold ? '700' : '400';
      const fontFamily = annotation.fontFamily.includes(',')
        ? annotation.fontFamily
        : JSON.stringify(annotation.fontFamily);
      ctx.font = `${fontStyle} ${fontWeight} ${fontSize}px ${fontFamily}`;
      await document.fonts.load(ctx.font);
      ctx.fillStyle = `rgb(${annotation.color.join(',')})`;
      ctx.textBaseline = 'top';
      ctx.fillText(annotation.text || '', x, y);
      continue;
    }

    const sourceWidth = annotation.canvasWidth || els.pdfCanvas.width;
    const sourceHeight = annotation.canvasHeight || els.pdfCanvas.height;
    const x = (value) => value / sourceWidth * canvas.width;
    const y = (value) => value / sourceHeight * canvas.height;
    if (annotation.type === 'text') {
      ctx.font = `${14 * rasterScale}px Helvetica, Arial, sans-serif`;
      ctx.fillStyle = '#1f2937';
      ctx.textBaseline = 'top';
      ctx.fillText(annotation.text || '', x(annotation.x), y(annotation.y));
    } else if (annotation.type === 'highlight') {
      ctx.fillStyle = 'rgba(255, 221, 51, 0.48)';
      ctx.fillRect(x(annotation.x), y(annotation.y), x(annotation.width), y(annotation.height));
    } else if (annotation.type === 'shape') {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2 * rasterScale;
      ctx.strokeRect(x(annotation.x), y(annotation.y), x(annotation.width), y(annotation.height));
    } else if (annotation.type === 'draw') {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2 * rasterScale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      annotation.points.forEach((point, index) => {
        if (index === 0) ctx.moveTo(x(point.x), y(point.y));
        else ctx.lineTo(x(point.x), y(point.y));
      });
      ctx.stroke();
    }
  }

  const png = await new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) reject(new Error('Could not rasterize the replaced PDF page.'));
      else blob.arrayBuffer().then(resolve, reject);
    }, 'image/png');
  });
  const flatDoc = await PDFDocument.create();
  const flatPage = flatDoc.addPage([viewportAtUnitScale.width, viewportAtUnitScale.height]);
  const image = await flatDoc.embedPng(new Uint8Array(png));
  flatPage.drawImage(image, {
    x: 0,
    y: 0,
    width: viewportAtUnitScale.width,
    height: viewportAtUnitScale.height
  });
  return flatDoc;
}

document.querySelector('#downloadBtn').onclick = async () => {
  if (!state.pdf) {
    els.fileInput.click();
    return;
  }
  const sourceDoc = await PDFDocument.load(state.bytes);
  const pdfDoc = await PDFDocument.create();
  const rewrittenPages = new Set(
    state.annotations.filter((annotation) => annotation.type === 'rewrite').map((annotation) => annotation.page)
  );
  for (let pageIndex = 0; pageIndex < sourceDoc.getPageCount(); pageIndex++) {
    if (rewrittenPages.has(pageIndex + 1)) {
      const flatDoc = await flattenRewrittenPage(pageIndex, state.annotations);
      const [page] = await pdfDoc.copyPages(flatDoc, [0]);
      pdfDoc.addPage(page);
    } else {
      const [page] = await pdfDoc.copyPages(sourceDoc, [pageIndex]);
      pdfDoc.addPage(page);
    }
  }
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);

  for (const annotation of state.annotations) {
    if (annotation.page > pdfDoc.getPageCount()) continue;
    if (rewrittenPages.has(annotation.page)) continue;
    const page = pdfDoc.getPage(annotation.page - 1);
    const { width, height } = page.getSize();
    const canvasWidth = annotation.canvasWidth || els.pdfCanvas.width;
    const canvasHeight = annotation.canvasHeight || els.pdfCanvas.height;
    const sx = width / canvasWidth;
    const sy = height / canvasHeight;

    if (annotation.type === 'text') {
      page.drawText(annotation.text || '', {
        x: annotation.x * sx,
        y: height - annotation.y * sy - 14,
        size: 14,
        font: helvetica,
        color: rgb(0.12, 0.16, 0.22)
      });
    } else if (annotation.type === 'highlight') {
      page.drawRectangle({
        x: annotation.x * sx,
        y: height - (annotation.y + annotation.height) * sy,
        width: annotation.width * sx,
        height: annotation.height * sy,
        color: rgb(1, 0.91, 0.23),
        opacity: 0.45
      });
    } else if (annotation.type === 'shape') {
      page.drawRectangle({
        x: annotation.x * sx,
        y: height - (annotation.y + annotation.height) * sy,
        width: annotation.width * sx,
        height: annotation.height * sy,
        borderColor: rgb(0.94, 0.27, 0.27),
        borderWidth: 2
      });
    } else if (annotation.type === 'draw') {
      for (let i = 1; i < annotation.points.length; i++) {
        const p1 = annotation.points[i - 1];
        const p2 = annotation.points[i];
        page.drawLine({
          start: { x: p1.x * sx, y: height - p1.y * sy },
          end: { x: p2.x * sx, y: height - p2.y * sy },
          thickness: 2,
          color: rgb(0.94, 0.27, 0.27)
        });
      }
    }
  }

  const output = await pdfDoc.save();
  const blob = new Blob([output], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${els.fileName.textContent || 'edited-document'}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
};
