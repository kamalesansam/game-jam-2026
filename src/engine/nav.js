import * as THREE from 'three';
import { init, NavMeshQuery } from 'recast-navigation';
import { threeToSoloNavMesh } from '@recast-navigation/three';

// Finding a way round the furniture is done by Recast Navigation (the navmesh library used across the games industry),
// through its browser build. The walkable floor is worked out once from the room's solid boxes.
let ready = null;
export const initNav = () => (ready ||= init());

export function makeNav(data, { radius = 0.32 } = {}) {
  const [W, , D] = data.size;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2));
  const solids = data.colliders.map((c) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(c.half[0] * 2, c.half[1] * 2, c.half[2] * 2));
    m.position.fromArray(c.pos); m.rotation.y = c.rotY || 0;
    return m;
  });
  for (const m of [floor, ...solids]) m.updateMatrixWorld(true);
  const cs = 0.08;
  const { success, navMesh } = threeToSoloNavMesh([floor, ...solids], {
    cs, ch: 0.1, walkableRadius: Math.ceil(radius / cs), walkableHeight: 17, walkableClimb: 1, walkableSlopeAngle: 30, minRegionArea: 8,
  });
  if (!success) return null;
  const query = new NavMeshQuery(navMesh);
  return {
    navMesh, query,
    // the way from a to b as a list of [x, z] points to walk through, or null if there is none
    path(a, b) {
      const r = query.computePath({ x: a[0], y: 0, z: a[1] }, { x: b[0], y: 0, z: b[1] }, { halfExtents: { x: 0.6, y: 1, z: 0.6 } });
      if (!r.success || !r.path || r.path.length < 2) return null;
      const pts = r.path.slice(1).map((p) => [p.x, p.z]);
      const end = pts[pts.length - 1];
      if (Math.hypot(end[0] - b[0], end[1] - b[1]) > 0.5) return null;   // the mesh could not reach it
      pts[pts.length - 1] = [b[0], b[1]];   // finish on the exact spot, not the nearest corner of the mesh
      return pts;
    },
  };
}
