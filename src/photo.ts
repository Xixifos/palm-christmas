const MAX_SIDE = 1280;

export async function readImageFile(file: File): Promise<HTMLImageElement> {
  if (!file.type.startsWith('image/')) {
    throw new Error('请选择图片文件');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.readAsDataURL(file);
  });
  const image = new Image();
  image.decoding = 'async';
  const loaded = new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error('这张图片浏览器读不了，请换一张 JPG 或 PNG'));
  });
  image.src = dataUrl;
  await loaded;
  if (image.width < 2 || image.height < 2) throw new Error('这张图片太小了');
  return image;
}

export class SquareCrop {
  readonly side: number;
  zoom = 1;
  private panX = 0;
  private panY = 0;
  private readonly ctx: CanvasRenderingContext2D;

  readonly canvas: HTMLCanvasElement;
  private readonly image: HTMLImageElement;

  constructor(image: HTMLImageElement, canvas: HTMLCanvasElement) {
    this.image = image;
    this.canvas = canvas;
    this.side = Math.max(1, Math.min(MAX_SIDE, Math.max(image.width, image.height)));
    canvas.width = this.side;
    canvas.height = this.side;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('无法创建画布');
    this.ctx = ctx;
    this.draw();
  }

  setZoom(zoom: number) {
    this.zoom = Math.min(3, Math.max(1, zoom));
    this.clamp();
    this.draw();
  }

  panBy(dx: number, dy: number) {
    const width = this.canvas.getBoundingClientRect().width || this.side;
    const scale = this.side / width;
    this.panX += dx * scale;
    this.panY += dy * scale;
    this.clamp();
    this.draw();
  }

  confirm(): HTMLCanvasElement {
    this.draw();
    const copy = document.createElement('canvas');
    copy.width = this.side;
    copy.height = this.side;
    const ctx = copy.getContext('2d');
    if (!ctx) throw new Error('无法保存裁切');
    ctx.drawImage(this.canvas, 0, 0);
    return copy;
  }

  private metrics() {
    const cover = Math.max(this.side / this.image.width, this.side / this.image.height);
    const scale = cover * this.zoom;
    return { dw: this.image.width * scale, dh: this.image.height * scale };
  }

  private clamp() {
    const { dw, dh } = this.metrics();
    const maxX = Math.max(0, (dw - this.side) / 2);
    const maxY = Math.max(0, (dh - this.side) / 2);
    this.panX = Math.min(maxX, Math.max(-maxX, this.panX));
    this.panY = Math.min(maxY, Math.max(-maxY, this.panY));
  }

  private draw() {
    const { dw, dh } = this.metrics();
    const x = (this.side - dw) / 2 + this.panX;
    const y = (this.side - dh) / 2 + this.panY;
    this.ctx.clearRect(0, 0, this.side, this.side);
    this.ctx.imageSmoothingEnabled = true;
    this.ctx.imageSmoothingQuality = 'high';
    this.ctx.drawImage(this.image, x, y, dw, dh);
  }
}
