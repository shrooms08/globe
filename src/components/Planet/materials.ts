// Lights, planet material, halo and stars: threeSpec and lightRows in design/premium/spec.json.

import * as THREE from "three";
import { theme } from "@/theme";

const { sea, light } = theme.planet;

export function addLights(scene: THREE.Scene, phone: boolean) {
  const directional = (colour: string, intensity: number, x: number, y: number, z: number) => {
    const l = new THREE.DirectionalLight(colour, intensity);
    l.position.set(x, y, z);
    scene.add(l);
  };
  scene.add(new THREE.HemisphereLight(light.sky, light.ground, 0.95));
  directional(light.key, 2.4, 4, 3.5, 3);
  if (phone) return; // the rim then comes from the planet's shader alone
  directional(light.fill, 0.45, -4, -1.5, 2);
  directional(light.back, 1.2, -2.5, 2, -4);
}

export type PlanetUniforms = ReturnType<typeof planetUniforms>;
export const planetUniforms = () => ({
  uRise: { value: 1.25 }, // 0: flat sea, 1.25: all land up
  uFront: { value: new THREE.Vector3(0, 0, 1) }, // where the land starts rising
  uSeaColor: { value: new THREE.Color(sea.sea) },
  uTint: { value: 0 },
  uTintColor: { value: new THREE.Color() },
  uFlash: { value: 0 },
  uRimColor: { value: new THREE.Color(sea.rim) },
  uRimStrength: { value: 0.32 },
});

export function planetMaterial(uniforms: PlanetUniforms): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader =
      "attribute float aTint;\nuniform float uRise, uTint, uFlash;\nuniform vec3 uTintColor, uSeaColor, uFront;\n" +
      sh.vertexShader
        .replace("#include <color_vertex>", `#include <color_vertex>
  float gL = length(position);
  float gH = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
  float gD = (1.0 - dot(position / gL, uFront)) * 0.32 + gH * 0.1;
  float gR = clamp((uRise - gD) / 0.5, 0.0, 1.0);
  gR = 1.0 - pow(1.0 - gR, 3.0);
  vColor.rgb = mix(vColor.rgb, uTintColor, aTint * uTint);
  vColor.rgb = mix(vColor.rgb, vec3(1.0), aTint * uFlash * 0.45);
  vColor.rgb = mix(uSeaColor, vColor.rgb, gR);`)
        .replace("#include <begin_vertex>", "vec3 transformed = position / gL * mix(1.0, gL, gR);");
    sh.fragmentShader =
      "uniform vec3 uRimColor;\nuniform float uRimStrength;\n" +
      sh.fragmentShader.replace("#include <dithering_fragment>", `#include <dithering_fragment>
  float gFr = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
  gl_FragColor.rgb += uRimColor * pow(gFr, 3.0) * uRimStrength;`);
  };
  return m;
}

export function makeHalo() {
  const strength = { value: 1 };
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(1, 64, 48),
    new THREE.ShaderMaterial({
      uniforms: { c: { value: new THREE.Color(sea.atmosphere) }, s: strength },
      vertexShader: "varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
      fragmentShader: "uniform vec3 c; uniform float s; varying vec3 vN; varying vec3 vV; void main(){ float d = -dot(vN, vV); float a = pow(clamp(d/0.42, 0.0, 1.0), 1.6) * 0.5 * s; gl_FragColor = vec4(c*a*a, a*a); }",
      // Squared and premultiplied: how the spec's three version blends this, where newer ones draw a dark ring.
      transparent: true, premultipliedAlpha: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.BackSide,
    }),
  );
  mesh.scale.setScalar(1.12);
  return { mesh, strength };
}

/** Points fixed to the camera. 20% are bright and, on desktop, twinkle. */
export function makeStars(phone: boolean, pixelRatio: number) {
  const N = phone ? 40 : 70;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const position = new Float32Array(N * 3);
  const aSize = new Float32Array(N);
  const aPhase = new Float32Array(N);
  const aBright = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    position.set([(random() * 2 - 1) * 1.7, (random() * 2 - 1) * 1.1, -30], i * 3);
    const bright = i < Math.round(N * 0.2);
    aSize[i] = bright ? 3 : 1.8;
    aBright[i] = bright ? 0.9 : 0.55;
    aPhase[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  for (const [name, a] of Object.entries({ aSize, aPhase, aBright })) geometry.setAttribute(name, new THREE.BufferAttribute(a, 1));
  const uniforms = { uTime: { value: 0 }, uTw: { value: 0 }, uDpr: { value: pixelRatio }, uColor: { value: new THREE.Color(theme.background.star) } };
  const points = new THREE.Points(geometry, new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: "attribute float aSize; attribute float aPhase; attribute float aBright; uniform float uTime; uniform float uTw; uniform float uDpr; varying float vA; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*mv; float tw = 0.5 + 0.5*sin(uTime*(1.2 + aPhase*1.6) + aPhase*6.283); vA = aBright * (1.0 - uTw*0.4*tw*step(0.8, aBright)); gl_PointSize = aSize*uDpr; }",
    fragmentShader: "uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, d); gl_FragColor = vec4(uColor, a*vA); }",
  }));
  points.frustumCulled = false;
  return { points, uniforms };
}
