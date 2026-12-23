declare module "three" {
  export const SRGBColorSpace: string
  export const NoColorSpace: string
  export const LoopRepeat: number
export const LoopOnce: number
  export const ACESFilmicToneMapping: number
  export const AgXToneMapping: number
  export const EquirectangularReflectionMapping: number
  export const AdditiveBlending: number
  export const BackSide: number
  export const HalfFloatType: number
  export class WebGLRenderTarget {
    texture: CanvasTexture
    constructor(w: number, h: number, opts?: object)
    dispose(): void
  }
  export class PMREMGenerator {
    constructor(renderer: WebGLRenderer)
    compileEquirectangularShader(): void
    fromEquirectangular(tex: CanvasTexture): WebGLRenderTarget
    fromScene(scene: Scene, sigma?: number, near?: number, far?: number): WebGLRenderTarget
    dispose(): void
  }
  export class TextureLoader {
    loadAsync(url: string): Promise<CanvasTexture>
  }
  export class Box3 {
    min: Vector3
    max: Vector3
    setFromObject(object: Object3D): this
    getSize(target: Vector3): Vector3
  }
  export class AnimationAction {
    enabled: boolean
    paused: boolean
    time: number
    clampWhenFinished: boolean
    getClip(): { duration: number }
    play(): this
    reset(): this
    fadeIn(duration: number): this
    fadeOut(duration: number): this
    setLoop(mode: number, repetitions: number): this
    crossFadeTo(endAction: AnimationAction, duration: number, warp?: boolean): this
    setEffectiveTimeScale(scale: number): this
    setEffectiveWeight(weight: number): this
  }
  export class VectorKeyframeTrack {
    name: string
    times: Float32Array | number[]
    values: Float32Array | number[]
    constructor(name: string, times: Float32Array | number[], values: Float32Array | number[])
  }
  export class AnimationClip {
    name: string
    duration: number
    tracks: VectorKeyframeTrack[]
    clone(): AnimationClip
  }
  export class AnimationMixer {
    constructor(root: Object3D)
    clipAction(clip: object): AnimationAction
    update(deltaSeconds: number): void
  }
  export class Vector2 {
    x: number
    y: number
    constructor(x?: number, y?: number)
    set(x: number, y: number): this
  }
  export class Matrix4 {
    elements: number[]
  }
  export class Vector3 {
    x: number
    y: number
    z: number
    constructor(x?: number, y?: number, z?: number)
    set(x: number, y: number, z: number): this
    copy(v: Vector3): this
    clone(): Vector3
    sub(v: Vector3): this
    add(v: Vector3): this
    normalize(): this
    multiplyScalar(n: number): this
    distanceTo(v: Vector3): number
    lerp(v: Vector3, a: number): this
    setFromMatrixPosition(m: Matrix4): this
    applyMatrix4(m: Matrix4): this
  }
  export class Color {
    r: number
    g: number
    b: number
    constructor(c?: string | number)
    set(c: string | number): this
    setRGB(r: number, g: number, b: number): this
    lerp(color: Color, alpha: number): this
    getHexString(): string
    copy(color: Color): this
    clone(): Color
    multiplyScalar(s: number): this
  }
  export class Object3D {
    position: Vector3
    rotation: { x: number; y: number; z: number; set(x: number, y: number, z: number): void }
    scale: Vector3
    visible: boolean
    children: Object3D[]
    userData: Record<string, unknown>
    parent: Object3D | null
    receiveShadow: boolean
    add(...objects: Object3D[]): this
    remove(...objects: Object3D[]): this
    attach(object: Object3D): this
    getObjectByName(name: string): Object3D | undefined
    clone(): this
    castShadow: boolean
    frustumCulled: boolean
    lookAt(x: number, y: number, z: number): void
    getWorldPosition(target: Vector3): Vector3
    localToWorld(vector: Vector3): Vector3
    traverse(cb: (obj: Object3D) => void): void
    updateMatrix(): void
    updateMatrixWorld(): void
    matrix: object
    matrixWorld: Matrix4
    matrixAutoUpdate: boolean
  }
  export class Scene extends Object3D {
    background: Color | null
    fog: Fog | FogExp2 | null
    environment: CanvasTexture | object | null
    environmentIntensity: number
  }
  export class FogExp2 {
    color: Color
    density: number
    constructor(color: string | number, density: number)
  }
  export class Group extends Object3D {}
  export class Fog {
    color: Color
    near: number
    far: number
    constructor(color: string | number, near: number, far: number)
  }
  export class WebGLRenderer {
    constructor(opts?: { canvas?: HTMLCanvasElement; antialias?: boolean; powerPreference?: string })
    setPixelRatio(n: number): void
    setSize(w: number, h: number, updateStyle?: boolean): void
    render(scene: Scene, camera: Camera): void
    outputColorSpace: string
    toneMapping: number
    toneMappingExposure: number
    domElement: HTMLCanvasElement
    capabilities: { getMaxAnisotropy(): number }
    shadowMap: { enabled: boolean; type: number }
    info: { render: { calls: number } }
  }
  export const PCFShadowMap: number
  export const PCFSoftShadowMap: number
  export const DoubleSide: number
  export const RepeatWrapping: number
  export const NearestFilter: number
  export const RGBAFormat: number
  export class DataTexture {
    constructor(data: Uint8Array, width: number, height: number, format?: number)
    wrapS: number
    wrapT: number
    magFilter: number
    minFilter: number
    generateMipmaps: boolean
    needsUpdate: boolean
  }
  export class Camera extends Object3D {}
  export class PerspectiveCamera extends Camera {
    constructor(fov?: number, aspect?: number, near?: number, far?: number)
    aspect: number
    updateProjectionMatrix(): void
  }
  export class Light extends Object3D {
    intensity: number
    color: Color
  }
  export class HemisphereLight extends Light {
    constructor(sky?: string | number, ground?: string | number, intensity?: number)
  }
  export class DirectionalLight extends Light {
    constructor(color?: string | number, intensity?: number)
    target: Object3D
    castShadow: boolean
    shadow: {
      autoUpdate: boolean
      needsUpdate: boolean
      mapSize: { set(w: number, h: number): void }
      bias: number
      normalBias: number
      radius: number
      camera: {
        near: number
        far: number
        left: number
        right: number
        top: number
        bottom: number
        updateProjectionMatrix(): void
      }
    }
  }
  export class PointLight extends Light {
    constructor(color?: string | number, intensity?: number, distance?: number, decay?: number)
    distance: number
    decay: number
    castShadow: boolean
    shadow: { mapSize: { set(w: number, h: number): void }; bias: number }
  }
  export class SpotLight extends Light {
    constructor(color?: string | number, intensity?: number, distance?: number, angle?: number, penumbra?: number, decay?: number)
    target: Object3D
    distance: number
    angle: number
    penumbra: number
    decay: number
    castShadow: boolean
  }
  export class BufferGeometry {
    translate(x: number, y: number, z: number): this
    rotateX(angle: number): this
    rotateY(angle: number): this
    rotateZ(angle: number): this
    scale(x: number, y: number, z: number): this
    computeVertexNormals(): void
    setIndex(index: number[] | BufferAttribute): void
    setAttribute(name: string, attribute: BufferAttribute): void
    attributes: { position: BufferAttribute; uv: BufferAttribute }
    dispose?(): void
  }
  export class BufferAttribute {
    constructor(array: ArrayLike<number>, itemSize: number)
    count: number
    needsUpdate: boolean
    getX(index: number): number
    getY(index: number): number
    getZ(index: number): number
    setY(index: number, value: number): void
    setXY(index: number, x: number, y: number): void
    setXYZ(index: number, x: number, y: number, z: number): void
  }
  export class Float32BufferAttribute extends BufferAttribute {
    constructor(array: ArrayLike<number>, itemSize: number)
  }
  export class CanvasTexture {
    constructor(canvas: HTMLCanvasElement)
    wrapS: number
    wrapT: number
    mapping: number
    anisotropy: number
    colorSpace: string
    needsUpdate: boolean
    flipY: boolean
    magFilter: number
    minFilter: number
    image: { width?: number; height?: number; close?: () => void } | HTMLCanvasElement | null
    offset: { copy(value: unknown): void }
    repeat: { copy(value: unknown): void }
    dispose(): void
  }
  export class BoxGeometry extends BufferGeometry {
    constructor(w?: number, h?: number, d?: number)
  }
  export class SphereGeometry extends BufferGeometry {
    constructor(
      radius?: number,
      w?: number,
      h?: number,
      phiStart?: number,
      phiLength?: number,
      thetaStart?: number,
      thetaLength?: number,
    )
  }
  export class CapsuleGeometry extends BufferGeometry {
    constructor(radius?: number, length?: number, cap?: number, radial?: number)
  }
  export class CylinderGeometry extends BufferGeometry {
    constructor(rt?: number, rb?: number, h?: number, radial?: number, heightSegments?: number, openEnded?: boolean)
  }
  export class ConeGeometry extends BufferGeometry {
    constructor(radius?: number, height?: number, radial?: number)
  }
  export class PlaneGeometry extends BufferGeometry {
    constructor(w?: number, h?: number, ws?: number, hs?: number)
  }
  export class CircleGeometry extends BufferGeometry {
    constructor(radius?: number, segments?: number)
  }
  export class TorusGeometry extends BufferGeometry {
    constructor(radius?: number, tube?: number, radial?: number, tubular?: number, arc?: number)
  }
  export class OctahedronGeometry extends BufferGeometry {
    constructor(radius?: number, detail?: number)
  }
  export class LatheGeometry extends BufferGeometry {
    constructor(points: Vector2[], segments?: number, phiStart?: number, phiLength?: number)
  }
  export class Shape {
    moveTo(x: number, y: number): this
    lineTo(x: number, y: number): this
    quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): this
    bezierCurveTo(cp1x: number, cp1y: number, cp2x: number, cp2y: number, x: number, y: number): this
    closePath(): this
  }
  export class ExtrudeGeometry extends BufferGeometry {
    constructor(shapes: Shape | Shape[], options?: object)
  }
  export class CatmullRomCurve3 {
    constructor(points?: Vector3[], closed?: boolean, curveType?: string, tension?: number)
    getPoint(t: number, optionalTarget?: Vector3): Vector3
    getPointAt(u: number, optionalTarget?: Vector3): Vector3
    getLength(): number
  }
  export class TubeGeometry extends BufferGeometry {
    constructor(path: CatmullRomCurve3, tubularSegments?: number, radius?: number, radialSegments?: number, closed?: boolean)
  }
  export class Material {
    color: Color
    transparent: boolean
    opacity: number
    depthWrite: boolean
    needsUpdate: boolean
    visible: boolean
    map: CanvasTexture | null
    side: number
    alphaTest: number
    clone(): this
    dispose(): void
    customProgramCacheKey: () => string
    onBeforeCompile: (shader: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }) => void
  }
  export class MeshStandardMaterial extends Material {
    constructor(opts?: object)
    name: string
    roughness: number
    metalness: number
    bumpMap: CanvasTexture | null
    bumpScale: number
    normalMap: CanvasTexture | null
    normalScale: Vector2
    roughnessMap: CanvasTexture | null
    aoMap: CanvasTexture | null
    aoMapIntensity: number
    emissive: Color
    emissiveMap: CanvasTexture | null
    emissiveIntensity: number
    envMapIntensity: number
  }
  export class MeshPhysicalMaterial extends MeshStandardMaterial {
    constructor(opts?: object)
    clearcoat: number
    clearcoatRoughness: number
    sheen: number
    sheenRoughness: number
    sheenColor: Color
    specularIntensity: number
    specularColor: Color
  }
  export class MeshLambertMaterial extends Material {
    constructor(opts?: object)
  }
  export class MeshToonMaterial extends Material {
    constructor(opts?: object)
  }
  export class MeshBasicMaterial extends Material {
    constructor(opts?: object)
  }
  export class ShaderMaterial extends Material {
    constructor(opts?: object)
    uniforms: Record<string, { value: unknown }>
  }
  export class SpriteMaterial extends Material {
    constructor(opts?: object)
    blending: number
  }
  export class Sprite extends Object3D {
    constructor(material?: SpriteMaterial)
    material: SpriteMaterial
  }
  export class PointsMaterial extends Material {
    size: number
    constructor(opts?: object)
  }
  export class Mesh extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material)
    geometry: BufferGeometry
    material: Material
  }
  export class SkinnedMesh extends Mesh {
    skeleton: { bones: { name: string; getWorldPosition(target: Vector3): Vector3 }[] }
    bindMatrix: object
    bind(skeleton: object, bindMatrix?: object): void
  }
  export class InstancedMesh extends Mesh {
    constructor(geometry: BufferGeometry, material: Material, count: number)
    count: number
    setMatrixAt(index: number, matrix: object): void
    computeBoundingSphere(): void
    instanceMatrix: { needsUpdate: boolean }
  }
  export class Points extends Object3D {
    constructor(geometry?: BufferGeometry, material?: Material)
  }
  export class Box3 {
    setFromObject(object: Object3D): this
    getSize(target: Vector3): Vector3
    min: Vector3
    max: Vector3
  }
  export class Raycaster {
    constructor(origin?: Vector3, direction?: Vector3, near?: number, far?: number)
    intersectObject(object: Object3D, recursive?: boolean): { distance: number }[]
    intersectObjects(objects: Object3D[], recursive?: boolean): { distance: number }[]
  }
}

declare module "three/examples/jsm/utils/BufferGeometryUtils.js" {
  import type { BufferGeometry } from "three"
  export function mergeGeometries(geometries: BufferGeometry[], useGroups?: boolean): BufferGeometry | null
}

declare module "three/examples/jsm/postprocessing/EffectComposer.js" {
  import type { WebGLRenderer, WebGLRenderTarget } from "three"
  export class EffectComposer {
    constructor(renderer: WebGLRenderer, renderTarget?: WebGLRenderTarget)
    addPass(pass: object): void
    setPixelRatio(n: number): void
    setSize(w: number, h: number): void
    render(): void
  }
}

declare module "three/examples/jsm/postprocessing/RenderPass.js" {
  import type { Camera, Scene } from "three"
  export class RenderPass {
    constructor(scene: Scene, camera: Camera)
  }
}

declare module "three/examples/jsm/postprocessing/UnrealBloomPass.js" {
  import type { Vector2 } from "three"
  export class UnrealBloomPass {
    constructor(resolution: Vector2, strength: number, radius: number, threshold: number)
    enabled: boolean
    strength: number
    radius: number
    threshold: number
  }
}

declare module "three/examples/jsm/postprocessing/OutputPass.js" {
  export class OutputPass {
    constructor()
  }
}

declare module "three/examples/jsm/postprocessing/GTAOPass.js" {
  import type { Camera, Scene } from "three"
  export class GTAOPass {
    static OUTPUT: { Default: number; Diffuse: number; Depth: number; Normal: number; AO: number; Denoise: number }
    constructor(scene: Scene, camera: Camera, width?: number, height?: number, parameters?: object, aoParameters?: object, pdParameters?: object)
    enabled: boolean
    output: number
    blendIntensity: number
    updateGtaoMaterial(parameters: object): void
    setSize(width: number, height: number): void
  }
}

declare module "three/examples/jsm/postprocessing/ShaderPass.js" {
  export class ShaderPass {
    constructor(shader: object)
    enabled: boolean
    uniforms: Record<string, { value: unknown }>
  }
}

declare module "three/examples/jsm/loaders/GLTFLoader.js" {
  import type { AnimationClip, Group } from "three"
  export class GLTFLoader {
    loadAsync(url: string): Promise<{ scene: Group; animations: AnimationClip[] }>
  }
}

declare module "three/examples/jsm/loaders/RGBELoader.js" {
  import type { CanvasTexture } from "three"
  export class RGBELoader {
    loadAsync(url: string): Promise<CanvasTexture>
  }
}

declare module "three/examples/jsm/utils/SkeletonUtils.js" {
  import type { Object3D } from "three"
  export function clone<T extends Object3D>(source: T): T
}
