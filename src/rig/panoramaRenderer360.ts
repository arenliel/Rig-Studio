import * as THREE from 'three';
import { CUBEMAP_FACE_ORDER, clamp, type CubemapFaceId } from './scene360';

export type CubemapImagesMap = Partial<Record<CubemapFaceId, HTMLImageElement | null>>;

/**
 * Offscreen synchronous Three.js 360° renderer (supports 2:1 Equirectangular & 6-face Cubemap).
 * Uses `preserveDrawingBuffer: true` so the 2D canvas composition & export pipelines can draw
 * the WebGL canvas synchronously via `ctx.drawImage(...)` at preview and export resolutions.
 */
class PanoramaRenderer360 {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | null = null;
  private isSoftwareGl = false;
  private contextLost = false;
  private maxDim = 4096;

  private currentFormat: 'none' | 'equirectangular' | 'cubemap' = 'none';
  private cachedEquiImg: HTMLImageElement | null = null;
  private cachedEquiTexture: THREE.Texture | null = null;
  private cachedCubeImgs: Record<CubemapFaceId, HTMLImageElement | null> = {
    px: null,
    nx: null,
    py: null,
    ny: null,
    pz: null,
    nz: null,
  };
  private cachedCubeTexture: THREE.CubeTexture | null = null;
  private width = 0;
  private height = 0;

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.disposeTextures();
  };

  private ensureInit(): boolean {
    if (this.contextLost) return false;
    if (this.renderer && this.scene && this.camera) return true;
    if (typeof document === 'undefined') return false;

    const canvas = document.createElement('canvas');
    // Detect software GL before instantiating Three's WebGLRenderer if possible, or adjust pixelRatio
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: false,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
    } catch {
      return false;
    }

    try {
      const gl = renderer.getContext();
      const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
      const glRendererName = debugInfo
        ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
        : String(gl.getParameter(gl.RENDERER) || '');
      this.isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(glRendererName);
      const maxRb = Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 2048);
      this.maxDim = Math.max(1024, Math.min(4096, maxRb));
    } catch {
      this.isSoftwareGl = false;
      this.maxDim = 2048;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(1);

    canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 100);
    camera.rotation.order = 'YXZ';

    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    return true;
  }

  private disposeTextures(): void {
    if (this.cachedEquiTexture) {
      this.cachedEquiTexture.dispose();
      this.cachedEquiTexture = null;
    }
    this.cachedEquiImg = null;
    if (this.cachedCubeTexture) {
      this.cachedCubeTexture.dispose();
      this.cachedCubeTexture = null;
    }
    for (const face of CUBEMAP_FACE_ORDER) {
      this.cachedCubeImgs[face] = null;
    }
    if (this.scene) {
      this.scene.background = null;
    }
    this.currentFormat = 'none';
  }

  public isSoftwareRenderer(): boolean {
    return this.isSoftwareGl;
  }

  public renderEquirectangular(params: {
    image: HTMLImageElement;
    outWidth: number;
    outHeight: number;
    yawDeg: number;
    pitchDeg: number;
    rollDeg: number;
    fovDeg: number;
  }): HTMLCanvasElement | null {
    const { image, outWidth, outHeight, yawDeg, pitchDeg, rollDeg, fovDeg } = params;
    if (!image.complete || image.naturalWidth <= 0) return null;
    if (!this.ensureInit() || !this.renderer || !this.scene || !this.camera) return null;

    if (this.currentFormat !== 'equirectangular' || this.cachedEquiImg !== image) {
      this.disposeTextures();
      const tex = new THREE.Texture(image);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.needsUpdate = true;
      this.cachedEquiTexture = tex;
      this.cachedEquiImg = image;
      this.currentFormat = 'equirectangular';
      this.scene.background = tex;
    }

    return this.drawCameraView(outWidth, outHeight, yawDeg, pitchDeg, rollDeg, fovDeg);
  }

  public renderCubemap(params: {
    faces: CubemapImagesMap;
    outWidth: number;
    outHeight: number;
    yawDeg: number;
    pitchDeg: number;
    rollDeg: number;
    fovDeg: number;
  }): HTMLCanvasElement | null {
    const { faces, outWidth, outHeight, yawDeg, pitchDeg, rollDeg, fovDeg } = params;
    const ordered: HTMLImageElement[] = [];
    for (const face of CUBEMAP_FACE_ORDER) {
      const img = faces[face];
      if (!img || !img.complete || img.naturalWidth <= 0) return null;
      ordered.push(img);
    }

    if (!this.ensureInit() || !this.renderer || !this.scene || !this.camera) return null;

    const changed =
      this.currentFormat !== 'cubemap' ||
      CUBEMAP_FACE_ORDER.some((f) => this.cachedCubeImgs[f] !== faces[f]);

    if (changed) {
      this.disposeTextures();
      const cubeTex = new THREE.CubeTexture(ordered);
      cubeTex.colorSpace = THREE.SRGBColorSpace;
      cubeTex.minFilter = THREE.LinearMipmapLinearFilter;
      cubeTex.magFilter = THREE.LinearFilter;
      cubeTex.generateMipmaps = true;
      cubeTex.needsUpdate = true;
      this.cachedCubeTexture = cubeTex;
      for (const face of CUBEMAP_FACE_ORDER) {
        this.cachedCubeImgs[face] = faces[face] ?? null;
      }
      this.currentFormat = 'cubemap';
      this.scene.background = cubeTex;
    }

    return this.drawCameraView(outWidth, outHeight, yawDeg, pitchDeg, rollDeg, fovDeg);
  }

  private drawCameraView(
    outWidth: number,
    outHeight: number,
    yawDeg: number,
    pitchDeg: number,
    rollDeg: number,
    fovDeg: number
  ): HTMLCanvasElement | null {
    if (!this.renderer || !this.scene || !this.camera) return null;

    const scaleDown = this.isSoftwareGl
      ? Math.min(1, 960 / Math.max(outWidth, outHeight))
      : Math.min(1, this.maxDim / Math.max(outWidth, outHeight));
    const rw = Math.max(64, Math.round(outWidth * scaleDown));
    const rh = Math.max(64, Math.round(outHeight * scaleDown));

    if (this.width !== rw || this.height !== rh) {
      this.renderer.setSize(rw, rh, false);
      this.width = rw;
      this.height = rh;
    }

    const safeFov = clamp(fovDeg, 10, 115);
    const safePitch = clamp(pitchDeg, -85, 85);
    const aspect = rw / Math.max(1, rh);
    if (
      Math.abs(this.camera.fov - safeFov) > 1e-4 ||
      Math.abs(this.camera.aspect - aspect) > 1e-4
    ) {
      this.camera.fov = safeFov;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(0, 0, 0);
    this.camera.rotation.set(
      (safePitch * Math.PI) / 180,
      (-yawDeg * Math.PI) / 180,
      (rollDeg * Math.PI) / 180
    );

    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  public dispose(): void {
    this.disposeTextures();
    if (this.renderer) {
      const cv = this.renderer.domElement;
      cv.removeEventListener('webglcontextlost', this.onContextLost);
      cv.removeEventListener('webglcontextrestored', this.onContextRestored);
      this.renderer.dispose();
      this.renderer = null;
    }
    this.scene = null;
    this.camera = null;
    this.width = 0;
    this.height = 0;
  }
}

let sharedPanoramaRenderer: PanoramaRenderer360 | null = null;

export function getSharedPanoramaRenderer360(): PanoramaRenderer360 {
  if (!sharedPanoramaRenderer) {
    sharedPanoramaRenderer = new PanoramaRenderer360();
  }
  return sharedPanoramaRenderer;
}

export function disposeSharedPanoramaRenderer360(): void {
  if (sharedPanoramaRenderer) {
    sharedPanoramaRenderer.dispose();
    sharedPanoramaRenderer = null;
  }
}
