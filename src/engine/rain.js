import * as THREE from 'three';

// Rain running down a pane of glass. Additive, so it only ever adds light: streak heads, their trails and beads.
export function rainGlass(w, h, { color = 0x9fc4ff, density = 70 } = {}) {
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uSize: { value: new THREE.Vector2(w, h) }, uDensity: { value: density } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; uniform vec3 uColor; uniform vec2 uSize; uniform float uDensity; varying vec2 vUv;
      float hash(float n){ return fract(sin(n) * 43758.5453); }
      float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main(){
        vec2 p = vUv * uSize;                      // metres on the glass
        float cols = uDensity;
        float cx = p.x * cols / 2.0;
        float id = floor(cx);
        float fx = fract(cx) - 0.5;
        float speed = 0.25 + hash(id * 1.7) * 0.9;
        float phase = hash(id * 5.3) * 7.0;
        float wob = sin(p.y * 9.0 + id) * 0.12 * hash(id * 9.1);
        float y = fract(p.y * 0.35 + uTime * speed * 0.35 + phase);   // 0 at the head, rising behind it
        float head = smoothstep(0.05, 0.0, y) * smoothstep(0.32, 0.0, abs(fx + wob));
        float trail = smoothstep(0.75, 0.0, y) * smoothstep(0.1, 0.0, abs(fx + wob)) * 0.35;
        float on = step(0.45, hash(id * 3.1));
        vec2 g = floor(p * 55.0);
        float bead = step(0.985, hash2(g)) * 0.5;
        float a = (head * 1.6 + trail) * on + bead;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.userData.tick = (t) => { material.uniforms.uTime.value = t; };
  return mesh;
}

// Falling rain outside: a few hundred thin streaks recycled through a box.
export function rainFall({ count = 500, box = [8, 6, 4], color = 0x8fb2e8 } = {}) {
  const geo = new THREE.PlaneGeometry(0.012, 0.55);
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const seeds = Array.from({ length: count }, () => [Math.random(), Math.random(), Math.random(), 7 + Math.random() * 5]);
  const m = new THREE.Matrix4();
  mesh.userData.tick = (t) => {
    for (let i = 0; i < count; i++) {
      const [sx, sy, sz, v] = seeds[i];
      const y = box[1] - ((sy * box[1] + t * v) % box[1]);
      m.makeTranslation((sx - 0.5) * box[0], y, (sz - 0.5) * box[2]);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
  mesh.frustumCulled = false;
  return mesh;
}
