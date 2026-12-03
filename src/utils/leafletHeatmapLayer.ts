import L from 'leaflet';

export interface HeatPoint {
  lat: number;
  lon: number;
  weight: number; // 0..1
}

export class ThermalHeatmapLayer extends L.Layer {
  private canvas: HTMLCanvasElement | null = null;
  private points: HeatPoint[] = [];
  private radiusPx = 42;

  constructor(points: HeatPoint[] = [], radiusPx = 42) {
    super();
    this.points = points;
    this.radiusPx = radiusPx;
  }

  public setPoints(points: HeatPoint[]): void {
    this.points = points;
    this.redraw();
  }

  public onAdd(map: L.Map): this {
    if (!this.canvas) {
      const canvas = L.DomUtil.create('canvas', 'leaflet-thermal-heatmap-layer') as HTMLCanvasElement;
      canvas.style.position = 'absolute';
      canvas.style.top = '0';
      canvas.style.left = '0';
      canvas.style.pointerEvents = 'none';
      canvas.style.zIndex = '350';
      this.canvas = canvas;
    }

    map.getPanes().overlayPane.appendChild(this.canvas);
    map.on('moveend zoomend resize', this.redraw, this);
    this.redraw();
    return this;
  }

  public onRemove(map: L.Map): this {
    map.off('moveend zoomend resize', this.redraw, this);
    if (this.canvas && this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
    return this;
  }

  public redraw = (): void => {
    const map = this._map;
    const canvas = this.canvas;
    if (!map || !canvas) return;

    const size = map.getSize();
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);

    if (canvas.width !== size.x || canvas.height !== size.y) {
      canvas.width = size.x;
      canvas.height = size.y;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (this.points.length === 0) return;

    // Scale radius slightly with zoom so thermal plume scales realistically
    const zoomScale = Math.max(0.55, Math.min(1.65, Math.pow(1.22, map.getZoom() - 13)));
    const r = Math.round(this.radiusPx * zoomScale);

    // Step 1: Draw grayscale alpha density onto offscreen buffer
    const alphaCanvas = document.createElement('canvas');
    alphaCanvas.width = canvas.width;
    alphaCanvas.height = canvas.height;
    const aCtx = alphaCanvas.getContext('2d');
    if (!aCtx) return;

    for (const pt of this.points) {
      const p = map.latLngToContainerPoint([pt.lat, pt.lon]);
      if (p.x < -r || p.y < -r || p.x > size.x + r || p.y > size.y + r) continue;

      const grad = aCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      const alpha = Math.min(0.95, Math.max(0.18, pt.weight * 0.78));
      grad.addColorStop(0, `rgba(0, 0, 0, ${alpha})`);
      grad.addColorStop(0.5, `rgba(0, 0, 0, ${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      aCtx.fillStyle = grad;
      aCtx.beginPath();
      aCtx.arc(p.x, p.y, r, 0, Math.PI * 2);
      aCtx.fill();
    }

    // Step 2: Colorize alpha density using thermal fire palette (amber -> orange -> red -> crimson)
    const imgData = aCtx.getImageData(0, 0, alphaCanvas.width, alphaCanvas.height);
    const data = imgData.data;

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a === 0) continue;

      const t = a / 255;
      let red = 255;
      let green = 220;
      let blue = 60;

      if (t > 0.72) {
        // Core hot spot: deep crimson/red
        red = 185;
        green = 15;
        blue = 22;
      } else if (t > 0.45) {
        // Active flame front: bright red-orange
        red = 239;
        green = 68;
        blue = 24;
      } else if (t > 0.22) {
        // Radiant heat: amber-orange
        red = 249;
        green = 135;
        blue = 22;
      }

      data[i] = red;
      data[i + 1] = green;
      data[i + 2] = blue;
      data[i + 3] = Math.min(210, Math.round(a * 0.92));
    }

    ctx.putImageData(imgData, 0, 0);
  };
}
