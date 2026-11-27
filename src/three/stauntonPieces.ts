import * as THREE from 'three';
import type { PieceColor, PieceType } from '../types/chess';
import type { ProceduralTextureSet } from './textures';

export interface StauntonAssetLibrary {
  createPieceMesh: (type: PieceType, color: PieceColor) => THREE.Group;
  dispose: () => void;
}

function makeLatheProfile(points: [number, number][], segments = 32): THREE.LatheGeometry {
  const vecs = points.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

function createKnightHeadGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  // Profile facing +Z (right in XY before Y-rotation) -> drawn in X (forward), Y (height)
  shape.moveTo(-0.18, 0);
  shape.lineTo(0.2, 0);
  shape.bezierCurveTo(0.24, 0.14, 0.18, 0.3, 0.14, 0.42); // chest
  shape.lineTo(0.28, 0.46); // jaw underside
  shape.lineTo(0.32, 0.55); // muzzle bottom
  shape.bezierCurveTo(0.34, 0.61, 0.3, 0.66, 0.23, 0.68); // nose tip
  shape.lineTo(0.06, 0.77); // bridge of snout
  shape.lineTo(0.03, 0.89); // ear tip
  shape.lineTo(-0.04, 0.81); // ear back
  shape.bezierCurveTo(-0.22, 0.74, -0.3, 0.48, -0.25, 0.22); // arched mane
  shape.bezierCurveTo(-0.23, 0.1, -0.2, 0.04, -0.18, 0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.17,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.03,
    bevelSegments: 3,
    curveSegments: 14,
  });

  // Center extrusion thickness along Z, then rotate so forward (+X) points along +Z
  geo.translate(0, 0, -0.085);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createCrossFinialGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const w = 0.038;
  const arm = 0.11;
  const top = 0.22;
  const barY = 0.135;

  shape.moveTo(-w, 0);
  shape.lineTo(w, 0);
  shape.lineTo(w, barY - w);
  shape.lineTo(arm, barY - w);
  shape.lineTo(arm, barY + w);
  shape.lineTo(w, barY + w);
  shape.lineTo(w, top);
  shape.lineTo(-w, top);
  shape.lineTo(-w, barY + w);
  shape.lineTo(-arm, barY + w);
  shape.lineTo(-arm, barY - w);
  shape.lineTo(-w, barY - w);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.0275);
  geo.computeVertexNormals();
  return geo;
}

export function createStauntonLibrary(textures: ProceduralTextureSet): StauntonAssetLibrary {
  const geometries: THREE.BufferGeometry[] = [];
  const track = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };

  // Materials: varied roughness (>= 0.25 delta between felt base 0.92 and lacquered wood/ivory 0.22)
  const ivoryMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7f1e3,
    map: textures.ivoryPiece,
    roughness: 0.22,
    metalness: 0.02,
    clearcoat: 0.6,
    clearcoatRoughness: 0.16,
    envMapIntensity: 0.9,
  });

  const walnutMat = new THREE.MeshPhysicalMaterial({
    color: 0x5c3621,
    map: textures.walnutPiece,
    roughness: 0.26,
    metalness: 0.04,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    envMapIntensity: 1.0,
  });

  const brassAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd4a853,
    roughness: 0.28,
    metalness: 0.85,
    envMapIntensity: 1.1,
  });

  const feltMat = new THREE.MeshStandardMaterial({
    color: 0x1e4d36,
    roughness: 0.94,
    metalness: 0.0,
  });

  // Shared sub-geometries (all grounded at y = 0)
  const feltPadGeo = track(new THREE.CylinderGeometry(0.32, 0.33, 0.024, 28));
  const wideFeltPadGeo = track(new THREE.CylinderGeometry(0.36, 0.37, 0.024, 28));
  const collarRingGeo = track(new THREE.TorusGeometry(0.16, 0.026, 12, 28));
  collarRingGeo.rotateX(Math.PI / 2);

  // 1. Pawn lathe body (above felt pad y=0.02)
  const pawnBodyGeo = track(
    makeLatheProfile([
      [0.0, 0.02],
      [0.32, 0.02],
      [0.32, 0.08],
      [0.27, 0.14],
      [0.21, 0.18],
      [0.14, 0.38],
      [0.11, 0.56],
      [0.17, 0.6],
      [0.12, 0.64],
      [0.0, 0.64],
    ])
  );
  const pawnHeadGeo = track(new THREE.SphereGeometry(0.155, 24, 18));

  // 2. Rook lathe body + crenellation merlons
  const rookBodyGeo = track(
    makeLatheProfile([
      [0.0, 0.02],
      [0.34, 0.02],
      [0.34, 0.09],
      [0.28, 0.16],
      [0.23, 0.22],
      [0.2, 0.56],
      [0.19, 0.72],
      [0.26, 0.8],
      [0.26, 0.91],
      [0.16, 0.91],
      [0.16, 0.84],
      [0.0, 0.84],
    ])
  );
  const rookMerlonGeo = track(new THREE.BoxGeometry(0.085, 0.1, 0.075));

  // 3. Knight pedestal + sculpted head + ear accent + muzzle ridge
  const knightBaseGeo = track(
    makeLatheProfile([
      [0.0, 0.02],
      [0.35, 0.02],
      [0.35, 0.09],
      [0.29, 0.16],
      [0.24, 0.24],
      [0.22, 0.3],
      [0.0, 0.3],
    ])
  );
  const knightHeadGeo = track(createKnightHeadGeometry());
  const knightEarGeo = track(new THREE.ConeGeometry(0.036, 0.11, 8));
  const knightManeGeo = track(new THREE.BoxGeometry(0.05, 0.42, 0.06));

  // 4. Bishop body + mitre dome + finial orb
  const bishopBodyGeo = track(
    makeLatheProfile([
      [0.0, 0.02],
      [0.34, 0.02],
      [0.34, 0.09],
      [0.28, 0.16],
      [0.21, 0.22],
      [0.14, 0.56],
      [0.12, 0.74],
      [0.19, 0.79],
      [0.14, 0.84],
      [0.0, 0.84],
    ])
  );
  const bishopMitreGeo = track(
    makeLatheProfile([
      [0.0, 0.0],
      [0.14, 0.0],
      [0.16, 0.1],
      [0.13, 0.23],
      [0.06, 0.33],
      [0.0, 0.36],
    ])
  );
  const bishopCleftGeo = track(new THREE.BoxGeometry(0.28, 0.026, 0.08));
  const smallOrbGeo = track(new THREE.SphereGeometry(0.05, 16, 12));

  // 5. Queen body + scalloped crown + 8 coronet pearls + central dome
  const queenBodyGeo = track(
    makeLatheProfile([
      [0.0, 0.02],
      [0.37, 0.02],
      [0.37, 0.1],
      [0.31, 0.18],
      [0.23, 0.25],
      [0.16, 0.65],
      [0.14, 0.92],
      [0.23, 0.99],
      [0.17, 1.05],
      [0.25, 1.2],
      [0.18, 1.2],
      [0.0, 1.13],
    ])
  );
  const queenDomeGeo = track(new THREE.SphereGeometry(0.14, 20, 14));
  const queenBeadGeo = track(new THREE.SphereGeometry(0.036, 10, 8));

  // 6. King body + flared crown + 3D cross finial
  const kingBodyGeo = track(
    makeLatheProfile([
      [0.0, 0.02],
      [0.38, 0.02],
      [0.38, 0.11],
      [0.32, 0.19],
      [0.24, 0.27],
      [0.17, 0.72],
      [0.15, 1.0],
      [0.24, 1.07],
      [0.18, 1.13],
      [0.25, 1.3],
      [0.16, 1.32],
      [0.0, 1.28],
    ])
  );
  const kingCrossGeo = track(createCrossFinialGeometry());

  const createPieceMesh = (type: PieceType, color: PieceColor): THREE.Group => {
    const group = new THREE.Group();
    const mat = color === 'w' ? ivoryMat : walnutMat;
    const isLarge = type === 'q' || type === 'k';

    // Part 1: Grounded green billiard felt pad (y = 0..0.024)
    const felt = new THREE.Mesh(isLarge ? wideFeltPadGeo : feltPadGeo, feltMat);
    felt.position.y = 0.012;
    felt.receiveShadow = true;
    group.add(felt);

    // Part 2+: Piece silhouette + secondary details + accent trim
    if (type === 'p') {
      const body = new THREE.Mesh(pawnBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const collar = new THREE.Mesh(collarRingGeo, mat);
      collar.position.y = 0.6;
      collar.scale.setScalar(0.95);
      collar.castShadow = true;
      group.add(collar);

      const head = new THREE.Mesh(pawnHeadGeo, mat);
      head.position.y = 0.78;
      head.castShadow = true;
      head.receiveShadow = true;
      group.add(head);
    } else if (type === 'r') {
      const body = new THREE.Mesh(rookBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const collar = new THREE.Mesh(collarRingGeo, brassAccentMat);
      collar.position.y = 0.74;
      collar.scale.setScalar(1.3);
      group.add(collar);

      // 6 crenelations around turret rim
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2;
        const merlon = new THREE.Mesh(rookMerlonGeo, mat);
        merlon.position.set(Math.cos(angle) * 0.21, 0.95, Math.sin(angle) * 0.21);
        merlon.rotation.y = -angle;
        merlon.castShadow = true;
        merlon.receiveShadow = true;
        group.add(merlon);
      }
    } else if (type === 'n') {
      const base = new THREE.Mesh(knightBaseGeo, mat);
      base.castShadow = true;
      base.receiveShadow = true;
      group.add(base);

      const collar = new THREE.Mesh(collarRingGeo, brassAccentMat);
      collar.position.y = 0.3;
      collar.scale.setScalar(1.4);
      group.add(collar);

      const head = new THREE.Mesh(knightHeadGeo, mat);
      head.position.y = 0.29;
      head.castShadow = true;
      head.receiveShadow = true;
      group.add(head);

      // Pair of ears + mane ridge for sculptural silhouette
      [-0.052, 0.052].forEach((offsetX) => {
        const ear = new THREE.Mesh(knightEarGeo, mat);
        ear.position.set(offsetX, 1.15, 0.02);
        ear.rotation.x = 0.22;
        ear.castShadow = true;
        group.add(ear);
      });

      const mane = new THREE.Mesh(knightManeGeo, mat);
      mane.position.set(0, 0.72, -0.22);
      mane.rotation.x = -0.18;
      mane.castShadow = true;
      group.add(mane);

      // White pieces face -Z (toward rank 8), Black pieces face +Z (toward rank 1)
      group.rotation.y = color === 'w' ? Math.PI : 0;
    } else if (type === 'b') {
      const body = new THREE.Mesh(bishopBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const collar = new THREE.Mesh(collarRingGeo, brassAccentMat);
      collar.position.y = 0.79;
      collar.scale.setScalar(1.12);
      group.add(collar);

      const mitre = new THREE.Mesh(bishopMitreGeo, mat);
      mitre.position.y = 0.84;
      mitre.castShadow = true;
      mitre.receiveShadow = true;
      group.add(mitre);

      // Classic Staunton bishop mitre diagonal cleft accent
      const cleft = new THREE.Mesh(bishopCleftGeo, brassAccentMat);
      cleft.position.set(0.07, 1.06, 0);
      cleft.rotation.z = -0.68;
      group.add(cleft);

      const orb = new THREE.Mesh(smallOrbGeo, mat);
      orb.position.y = 1.23;
      orb.castShadow = true;
      group.add(orb);
    } else if (type === 'q') {
      const body = new THREE.Mesh(queenBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const collar = new THREE.Mesh(collarRingGeo, brassAccentMat);
      collar.position.y = 0.99;
      collar.scale.setScalar(1.38);
      group.add(collar);

      const dome = new THREE.Mesh(queenDomeGeo, mat);
      dome.position.y = 1.17;
      dome.castShadow = true;
      group.add(dome);

      const topOrb = new THREE.Mesh(smallOrbGeo, brassAccentMat);
      topOrb.position.y = 1.33;
      topOrb.scale.setScalar(0.95);
      topOrb.castShadow = true;
      group.add(topOrb);

      for (let i = 0; i < 8; i++) {
        const angle = (i / 8) * Math.PI * 2;
        const bead = new THREE.Mesh(queenBeadGeo, mat);
        bead.position.set(Math.cos(angle) * 0.22, 1.24, Math.sin(angle) * 0.22);
        bead.castShadow = true;
        group.add(bead);
      }
    } else if (type === 'k') {
      const body = new THREE.Mesh(kingBodyGeo, mat);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      const collar = new THREE.Mesh(collarRingGeo, brassAccentMat);
      collar.position.y = 1.07;
      collar.scale.setScalar(1.45);
      group.add(collar);

      const cross = new THREE.Mesh(kingCrossGeo, brassAccentMat);
      cross.position.y = 1.28;
      cross.castShadow = true;
      group.add(cross);
    }

    return group;
  };

  return {
    createPieceMesh,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      ivoryMat.dispose();
      walnutMat.dispose();
      brassAccentMat.dispose();
      feltMat.dispose();
    },
  };
}
