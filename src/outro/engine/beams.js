import * as THREE from 'three';

// A visible beam under a lamp: an additive cone that fades with distance and thins out at its silhouette,
// so it reads as lit haze, not as a solid shape.
export function lightCone({ color = 0xffa45c, height = 2.2, radius = 1.8, intensity = 0.5 } = {}) {
  const geo = new THREE.ConeGeometry(radius, height, 72, 16, true);
  geo.translate(0, -height / 2, 0); // apex at the origin, opening downward
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { uColor: { value: new THREE.Color(color) }, uIntensity: { value: intensity }, uHeight: { value: height }, uTime: { value: 0 } },
    vertexShader: `
      varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;
      void main(){
        vPos = position;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uIntensity; uniform float uHeight; uniform float uTime;
      varying vec3 vPos; varying vec3 vNormal; varying vec3 vView;
      float hash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float noise(vec3 p){
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main(){
        float along = clamp(-vPos.y / uHeight, 0.0, 1.0);
        float fall = pow(1.0 - along, 1.5) * smoothstep(0.0, 0.06, along);
        float edge = pow(abs(dot(normalize(vNormal), normalize(vView))), 2.2);
        float haze = 0.75 + 0.25 * noise(vPos * 2.2 + vec3(0.0, uTime * 0.08, uTime * 0.05));
        gl_FragColor = vec4(uColor * fall * edge * haze * uIntensity, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = 5;
  mesh.userData.tick = (t) => { material.uniforms.uTime.value = t; };
  return mesh;
}
