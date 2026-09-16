import React, { useRef, useState, useEffect, useMemo } from 'react';
import { View, StyleSheet, Text } from 'react-native';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// 🌼 1. 3D Extrude 꽃잎 지오메트리 생성
function createRealisticPetalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.018, 0);
  shape.bezierCurveTo(-0.032, 0.10, -0.042, 0.24, -0.035, 0.36);
  
  shape.bezierCurveTo(-0.028, 0.40, -0.014, 0.42, -0.005, 0.41);
  shape.lineTo(-0.002, 0.395);
  shape.lineTo(0, 0.415);
  shape.lineTo(0.002, 0.395);
  shape.lineTo(0.005, 0.41);
  
  shape.bezierCurveTo(0.014, 0.42, 0.028, 0.40, 0.035, 0.36);
  shape.bezierCurveTo(0.042, 0.24, 0.032, 0.10, 0.018, 0);
  shape.closePath();

  const extrudeSettings = {
    depth: 0.0025,
    bevelEnabled: true,
    bevelSegments: 3,
    steps: 10,
    bevelSize: 0.0012,
    bevelThickness: 0.0012,
  };

  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geo.translate(0, 0, -0.00125); 
  geo.rotateX(Math.PI / 2);     

  const posAttribute = geo.attributes.position;
  const colors = [];
  const white = new THREE.Color('#fcfcfc');
  const pinkTip = new THREE.Color('#e879f9');

  for (let i = 0; i < posAttribute.count; i++) {
    const x = posAttribute.getX(i);
    const y = posAttribute.getY(i);

    const grooveFactor = Math.sin(x * 180) * 0.02;
    const petalColor = white.clone().addScalar(grooveFactor);

    if (y > 0.28) {
      const tipFactor = (y - 0.28) / 0.12;
      petalColor.lerp(pinkTip, Math.min(tipFactor * 0.45, 0.45));
    }

    colors.push(petalColor.r, petalColor.g, petalColor.b);
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

// 🌿 2. 총포(Sepal) 지오메트리
function createSepalGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.025, 0);
  shape.bezierCurveTo(-0.032, 0.06, -0.02, 0.14, 0, 0.18);
  shape.bezierCurveTo(0.02, 0.14, 0.032, 0.06, 0.025, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.003,
    bevelEnabled: true,
    bevelSegments: 2,
    steps: 3,
    bevelSize: 0.001,
    bevelThickness: 0.001,
  });
  
  geo.translate(0, 0, -0.0015);
  geo.rotateX(Math.PI / 2);

  const posAttribute = geo.attributes.position;
  const colors = [];
  
  const baseGreen = new THREE.Color('#385428');  
  const yellowTone = new THREE.Color('#709328'); 
  const redTint    = new THREE.Color('#613123'); 

  for (let i = 0; i < posAttribute.count; i++) {
    const y = posAttribute.getY(i);
    const x = posAttribute.getX(i);
    
    const blendY = THREE.MathUtils.clamp((y + 0.05) / 0.2, 0, 1);
    const subtleNoise = Math.sin(x * 15.0 + y * 20.0) * 0.15;

    let c = baseGreen.clone().lerp(yellowTone, blendY * 0.6 + subtleNoise);
    if (blendY > 0.6) {
      c.lerp(redTint, (blendY - 0.6) * 0.35); 
    }

    colors.push(c.r, c.g, c.b);
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

// ☀️ 3. 수술 돔
function ConvexDomeCenter() {
  const count = 380;
  const goldenAngle = 137.5 * (Math.PI / 180);

  const florets = useMemo(() => {
    const items = [];
    const maxRadius = 0.13;

    for (let i = 0; i < count; i++) {
      const r = maxRadius * Math.sqrt((i + 0.5) / count);
      const theta = i * goldenAngle;

      const x = r * Math.cos(theta);
      const z = r * Math.sin(theta);

      const normR = r / maxRadius;
      const domeCurve = Math.cos(Math.pow(normR, 1.4) * (Math.PI / 2.1));
      const y = 0.005 + domeCurve * 0.05;

      const color = new THREE.Color().lerpColors(
        new THREE.Color('#d97706'),
        new THREE.Color('#f59e0b'),
        normR
      );

      items.push({ 
        x, y, z, color, 
        scale: 0.8 + (1 - normR * 0.2) * 0.25 
      });
    }
    return items;
  }, []);

  return (
    <group position={[0, 0, 0]}>
      <mesh position={[0, 0.015, 0]}>
        <cylinderGeometry args={[0.128, 0.13, 0.03, 32]} />
        <meshStandardMaterial color="#d97706" roughness={0.6} />
      </mesh>

      {florets.map((f, i) => (
        <mesh key={i} position={[f.x, f.y, f.z]} scale={f.scale}>
          <sphereGeometry args={[0.0065, 8, 8]} />
          <meshStandardMaterial color={f.color} roughness={0.45} />
        </mesh>
      ))}
    </group>
  );
}

// 🌼 4. 개별 꽃잎 유닛
function PetalWithSepalUnit({ 
  angle, 
  radius, 
  heightOffset, 
  bloomFactor, 
  basePetalGeo, 
  baseSepalGeo,
  lengthScale,
  widthScale,
  tiltX,
  tiltZ,
  twistY,
  bloomVariance,
  layer,
  petalIndex
}) {
  const petalPivotRef = useRef();
  const sepalPivotRef = useRef();
  const petalMeshRef = useRef();
  const sepalMeshRef = useRef();

  const { localPetalGeo, basePosArray, localSepalGeo, baseSepalPosArray } = useMemo(() => {
    const pGeo = basePetalGeo.clone();
    const sGeo = baseSepalGeo.clone();

    const pPos = pGeo.attributes.position.array.slice();
    const sPos = sGeo.attributes.position.array.slice();

    return {
      localPetalGeo: pGeo,
      basePosArray: pPos,
      localSepalGeo: sGeo,
      baseSepalPosArray: sPos,
    };
  }, [basePetalGeo, baseSepalGeo]);

  useFrame((state) => {
    if (!petalPivotRef.current || !sepalPivotRef.current) return;
    
    const time = state.clock.getElapsedTime();
    const adjustedBloom = THREE.MathUtils.clamp(bloomFactor * bloomVariance, 0, 1);

    const bloomWindWeight = Math.pow(adjustedBloom, 2.0); 

    const phase = petalIndex * 0.73 + angle * 2.5;
    const gust = Math.sin(time * 1.2 + petalIndex * 0.1) * 0.5 + 0.5; 
    
    const swayX = (Math.sin(time * 2.5 + phase) * (0.025 + gust * 0.04)) * bloomWindWeight; 
    const swayZ = (Math.cos(time * 2.0 + phase) * (0.02 + gust * 0.03)) * bloomWindWeight; 

    const closedAngle = -Math.PI * (0.55 + layer * 0.02) + tiltX; 
    const openAngle = 0.02 + tiltX; 
    
    const baseTargetPetalX = THREE.MathUtils.lerp(closedAngle, openAngle, adjustedBloom);
    const targetPetalX = baseTargetPetalX + swayX;
    
    petalPivotRef.current.rotation.x = THREE.MathUtils.lerp(
      petalPivotRef.current.rotation.x,
      targetPetalX,
      0.1
    );
    petalPivotRef.current.rotation.z = THREE.MathUtils.lerp(
      petalPivotRef.current.rotation.z,
      tiltZ + swayZ,
      0.1
    );
    petalPivotRef.current.rotation.y = THREE.MathUtils.lerp(
      petalPivotRef.current.rotation.y,
      twistY * (1 - adjustedBloom * 0.3) + (Math.sin(time * 1.8 + phase) * 0.01) * bloomWindWeight,
      0.1
    );

    const targetSepalX = THREE.MathUtils.lerp(-Math.PI * 0.51, 0.15 + swayX * 0.3, adjustedBloom);
    sepalPivotRef.current.rotation.x = THREE.MathUtils.lerp(
      sepalPivotRef.current.rotation.x,
      targetSepalX,
      0.1
    );

    if (petalMeshRef.current) {
      const posAttr = localPetalGeo.attributes.position;
      const currentArr = posAttr.array;

      const waveSpeed = 2.8;
      const waveFreq = 14.0;
      const waveAmp = 0.011 * bloomWindWeight;

      for (let i = 0; i < posAttr.count; i++) {
        const idx = i * 3;
        const bx = basePosArray[idx];
        const by = basePosArray[idx + 1];
        const bz = basePosArray[idx + 2];

        const flexWeight = Math.pow(THREE.MathUtils.clamp(by / 0.41, 0, 1), 1.6);

        const primaryWave = Math.sin((bx * waveFreq * 0.8 + by * waveFreq) - time * waveSpeed + phase);
        const secondaryWave = Math.cos((bx * waveFreq * 1.5 - by * waveFreq * 0.8) + time * waveSpeed * 1.2 + phase) * 0.5;

        const zFlutter = (primaryWave + secondaryWave) * waveAmp * flexWeight;
        const xFlutter = Math.sin(time * 1.8 + phase + by * 8.0) * (0.0025 * flexWeight) * bloomWindWeight;

        currentArr[idx]     = bx + xFlutter;
        currentArr[idx + 1] = by;
        currentArr[idx + 2] = bz + zFlutter;
      }

      localPetalGeo.computeVertexNormals();
      posAttr.needsUpdate = true;
    }

    if (sepalMeshRef.current) {
      const sepalPosAttr = localSepalGeo.attributes.position;
      const currentSepalArr = sepalPosAttr.array;

      for (let i = 0; i < sepalPosAttr.count; i++) {
        const idx = i * 3;
        const bx = baseSepalPosArray[idx];
        const by = baseSepalPosArray[idx + 1];
        const bz = baseSepalPosArray[idx + 2];

        const flexFactor = Math.pow(THREE.MathUtils.clamp(by / 0.18, 0, 1), 1.5);
        const flutter = Math.sin(time * 3.5 + petalIndex * 0.5 + by * 16.0) * (0.0025 * flexFactor) * bloomWindWeight;

        currentSepalArr[idx]     = bx;
        currentSepalArr[idx + 1] = by;
        currentSepalArr[idx + 2] = bz + flutter;
      }

      localSepalGeo.computeVertexNormals();
      sepalPosAttr.needsUpdate = true;
    }
  });

  return (
    <group rotation={[0, angle, 0]}>
      <group position={[0, 0.01 + heightOffset, radius]}>
        <group ref={petalPivotRef}>
          <group scale={[widthScale, lengthScale, 1]}>
            <mesh ref={petalMeshRef} geometry={localPetalGeo}>
              <meshStandardMaterial
                vertexColors={true}
                roughness={0.35}
                side={THREE.DoubleSide}
                shadowSide={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </group>

        <group position={[0, -0.012, 0.005]}>
          <group ref={sepalPivotRef}>
            <mesh ref={sepalMeshRef} geometry={localSepalGeo}>
              <meshStandardMaterial vertexColors={true} roughness={0.5} side={THREE.DoubleSide} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}

// 🌿 5. 꽃받침통 (Receptacle Cup)
function ReceptacleCup() {
  return (
    <group position={[0, -0.002, 0]}>
      <mesh position={[0, -0.012, 0]}>
        <cylinderGeometry args={[0.150, 0.125, 0.04, 32]} />
        <meshStandardMaterial color="#476935" roughness={0.5} />
      </mesh>

      <mesh position={[0, -0.038, 0]}>
        <cylinderGeometry args={[0.125, 0.05, 0.04, 32]} />
        <meshStandardMaterial color="#385428" roughness={0.55} />
      </mesh>
    </group>
  );
}

// 🌿 6. 메인 통합 데이지 컴포넌트
function PureUBentDaisy({ bendFactor }) {
  const stemMeshRef = useRef();
  const flowerHeadRef = useRef();
  const stemHairsRef = useRef();

  const PETAL_COUNT = 34;
  const STEM_HAIR_COUNT = 1800;

  const petalGeo = useMemo(() => createRealisticPetalGeometry(), []);
  const sepalGeo = useMemo(() => createSepalGeometry(), []);

  const shortHairGeometry = useMemo(() => {
    const geo = new THREE.ConeGeometry(0.0014, 0.015, 4);
    geo.translate(0, 0.0075, 0); 
    return geo;
  }, []);

  const hairData = useMemo(() => {
    return Array.from({ length: STEM_HAIR_COUNT }).map((_, i) => ({
      t: 0.02 + (i / STEM_HAIR_COUNT) * 0.96,
      theta: (i * 2.39996) % (Math.PI * 2),
      lengthScale: 0.6 + Math.sin(i * 13.5) * 0.4,
      tiltJitter: (Math.sin(i * 7.1) * 0.3),
    }));
  }, []);

  const petals = useMemo(() => {
    return Array.from({ length: PETAL_COUNT }).map((_, i) => {
      const layer = i % 3;
      const baseAngle = (i * Math.PI * 2) / PETAL_COUNT;
      const angleJitter = (Math.sin(i * 12.3) * 0.0345);

      return {
        id: i,
        layer,
        angle: baseAngle + angleJitter,
        radius: 0.128 + layer * 0.005 + (Math.cos(i * 3.5) * 0.0023), 
        heightOffset: layer * 0.003,
        lengthScale: 0.90 + Math.abs(Math.sin(i * 7.8)) * 0.2875,
        widthScale: 0.89 + Math.abs(Math.cos(i * 4.2)) * 0.23,
        tiltX: (Math.sin(i * 5.7) * 0.0575),
        tiltZ: (Math.cos(i * 8.3) * 0.069),
        twistY: (Math.sin(i * 3.1) * 0.092),
        bloomVariance: 0.90 + Math.abs(Math.sin(i * 9.1)) * 0.207,
      };
    });
  }, []);

  useFrame((state) => {
    const time = state.clock.getElapsedTime();
    const bend = bendFactor.current;
    
    const upperLength = 0.98; 
    const lowerLength = 0.98; 
    const totalLength = lowerLength + upperLength;
    
    const numPointsUpper = 24; 
    const numPointsLower = 16;
    const points = [];

    const startY = -1.45;

    const windSwayX = Math.sin(time * 1.5) * 0.045 + Math.sin(time * 2.8) * 0.015;
    const windSwayZ = Math.cos(time * 1.2) * 0.03 + Math.cos(time * 2.5) * 0.01;

    for (let i = 0; i <= numPointsLower; i++) {
      const t = (i / numPointsLower) * (lowerLength / totalLength);
      const y = startY + (i / numPointsLower) * lowerLength;

      const stemWindX = windSwayX * Math.pow(t, 1.5);
      const stemWindZ = windSwayZ * Math.pow(t, 1.5);

      const globalWaveX = Math.sin(t * Math.PI * 1.5) * 0.045 + stemWindX; 
      const globalWaveZ = Math.cos(t * Math.PI * 1.2) * 0.025 + stemWindZ;

      points.push(new THREE.Vector3(globalWaveX, y, globalWaveZ));
    }

    for (let i = 1; i <= numPointsUpper; i++) {
      const localT = i / numPointsUpper;
      const globalT = 0.5 + localT * (upperLength / totalLength);
      
      let x = 0, y = 0, z = 0;

      if (bend < 0.001) {
        y = -0.47 + localT * upperLength;
      } else {
        const totalAngle = bend * Math.PI;
        const radius = upperLength / totalAngle;
        const currentAngle = localT * totalAngle;
        z = radius * (1 - Math.cos(currentAngle));
        y = -0.47 + radius * Math.sin(currentAngle);
      }

      const stemWindX = windSwayX * Math.pow(globalT, 1.5);
      const stemWindZ = windSwayZ * Math.pow(globalT, 1.5);

      const globalWaveX = Math.sin(globalT * Math.PI * 1.5) * 0.045 + stemWindX;
      const globalWaveZ = Math.cos(globalT * Math.PI * 1.2) * 0.025 + stemWindZ;

      points.push(new THREE.Vector3(x + globalWaveX, y, z + globalWaveZ));
    }

    const curve = new THREE.CatmullRomCurve3(points);
    const tubeGeo = new THREE.TubeGeometry(curve, 128, 0.032, 16, false);

    const posAttribute = tubeGeo.attributes.position;
    const colors = [];

    const colBaseGreen = new THREE.Color('#385428'); 
    const colYellowish = new THREE.Color('#709328'); 
    const colReddish   = new THREE.Color('#613123'); 

    for (let i = 0; i < posAttribute.count; i++) {
      const px = posAttribute.getX(i);
      const py = posAttribute.getY(i);
      
      const normY = THREE.MathUtils.clamp((py - startY) / totalLength, 0, 1);
      const softNoise = Math.sin(py * 4.0 + px * 6.0) * 0.08;
      const smoothT = THREE.MathUtils.clamp(normY + softNoise, 0, 1);

      let stemColor = colBaseGreen.clone().lerp(colYellowish, smoothT * 0.85);

      const redFactor = Math.sin(py * 2.5 + px * 8.0) * 0.5 + 0.5;
      if (smoothT > 0.4 && redFactor > 0.65) {
        stemColor.lerp(colReddish, (redFactor - 0.65) * 0.35);
      }

      colors.push(stemColor.r, stemColor.g, stemColor.b);
    }

    tubeGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    if (stemMeshRef.current) {
      stemMeshRef.current.geometry.dispose();
      stemMeshRef.current.geometry = tubeGeo;
    }

    if (stemHairsRef.current) {
      const dummy = new THREE.Object3D();
      const stemRadius = 0.031;

      hairData.forEach((hair, i) => {
        const point = curve.getPointAt(hair.t);
        const tangent = curve.getTangentAt(hair.t);

        const up = new THREE.Vector3(0, 1, 0);
        let normal = new THREE.Vector3().crossVectors(tangent, up).normalize();
        if (normal.lengthSq() < 0.001) {
          normal = new THREE.Vector3(1, 0, 0);
        }
        const binormal = new THREE.Vector3().crossVectors(tangent, normal).normalize();

        const radialDir = normal.clone().multiplyScalar(Math.cos(hair.theta))
          .add(binormal.clone().multiplyScalar(Math.sin(hair.theta))).normalize();

        const hairPos = point.clone().add(radialDir.clone().multiplyScalar(stemRadius));
        dummy.position.copy(hairPos);

        const hairNormal = radialDir.clone().add(tangent.clone().multiplyScalar(hair.tiltJitter)).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), hairNormal);
        dummy.quaternion.copy(quat);

        const s = hair.lengthScale;
        dummy.scale.set(s, s, s);

        dummy.updateMatrix();
        stemHairsRef.current.setMatrixAt(i, dummy.matrix);
      });

      stemHairsRef.current.instanceMatrix.needsUpdate = true;
    }

    if (flowerHeadRef.current) {
      const tipPoint = curve.getPointAt(1.0);
      const tipTangent = curve.getTangentAt(1.0);
      const stemOffset = 0.038; 
      const flowerCenter = tipPoint.clone().add(tipTangent.clone().multiplyScalar(stemOffset));
      flowerHeadRef.current.position.copy(flowerCenter);

      const localUp = new THREE.Vector3(0, 1, 0);
      
      // 💡 [수정] 약 38도 상향 시선을 향하도록 Pitch 숙임 수치를 Math.PI * 0.21로 보정
      const forwardTiltFactor = Math.PI * 0.21 - (bend * Math.PI * 0.25);
      
      const targetQuat = new THREE.Quaternion().setFromUnitVectors(
        localUp,
        tipTangent.clone().normalize()
      );

      const tiltQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), forwardTiltFactor);
      targetQuat.multiply(tiltQuat);

      flowerHeadRef.current.quaternion.slerp(targetQuat, 0.1);
    }
  });

  const bloomFactor = bendFactor.current;

  return (
    <group>
      {/* 🌿 줄기 메쉬 */}
      <mesh ref={stemMeshRef}>
        <meshStandardMaterial vertexColors={true} roughness={0.5} />
      </mesh>

      {/* 🌵 줄기 짧은 솜털 */}
      <instancedMesh ref={stemHairsRef} args={[shortHairGeometry, null, STEM_HAIR_COUNT]}>
        <meshStandardMaterial
          color="#f0fdf4"
          transparent={true}
          opacity={0.65}
          roughness={0.2}
        />
      </instancedMesh>

      {/* 🌼 꽃송이 */}
      <group ref={flowerHeadRef}>
        <ConvexDomeCenter />
        <ReceptacleCup />

        {petals.map((p) => (
          <PetalWithSepalUnit
            key={p.id}
            petalIndex={p.id}
            layer={p.layer}
            angle={p.angle}
            radius={p.radius}
            heightOffset={p.heightOffset}
            bloomFactor={bloomFactor}
            basePetalGeo={petalGeo}
            baseSepalGeo={sepalGeo}
            lengthScale={p.lengthScale}
            widthScale={p.widthScale}
            tiltX={p.tiltX}
            tiltZ={p.tiltZ}
            twistY={p.twistY}
            bloomVariance={p.bloomVariance}
          />
        ))}
      </group>
    </group>
  );
}

// 🕹️ 7. 컨트롤러
function InteractiveObject({ isBent }) {
  const groupRef = useRef();
  const bendProgress = useRef(0);
  const isDragging = useRef(false);
  const previousPointerPosition = useRef({ x: 0, y: 0 });

  const targetQuaternion = useRef(
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.45, 0, 'XYZ'))
  );

  useFrame((_, delta) => {
    const targetBend = isBent ? 0 : 1;
    bendProgress.current = THREE.MathUtils.lerp(bendProgress.current, targetBend, delta * 2.5);

    if (groupRef.current) {
      groupRef.current.quaternion.slerp(targetQuaternion.current, 0.1);
    }
  });

  const handlePointerDown = (e) => {
    isDragging.current = true;
    previousPointerPosition.current = {
      x: e.clientX || e.touches?.[0]?.clientX || 0,
      y: e.clientY || e.touches?.[0]?.clientY || 0,
    };
  };

  const handlePointerMove = (e) => {
    if (!isDragging.current) return;
    const currentX = e.clientX || e.touches?.[0]?.clientX || 0;
    const currentY = e.clientY || e.touches?.[0]?.clientY || 0;
    const deltaX = currentX - previousPointerPosition.current.x;
    const deltaY = currentY - previousPointerPosition.current.y;
    const rotateSpeed = 0.008;
    const deltaRotationQuaternion = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(deltaY * rotateSpeed, deltaX * rotateSpeed, 0, 'XYZ')
    );
    targetQuaternion.current.multiplyQuaternions(deltaRotationQuaternion, targetQuaternion.current);
    previousPointerPosition.current = { x: currentX, y: currentY };
  };

  const handlePointerUp = () => {
    isDragging.current = false;
  };

  return (
    <group
      ref={groupRef}
      position={[0, -0.2, 0]}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerOut={handlePointerUp}
    >
      <PureUBentDaisy bendFactor={bendProgress} />
    </group>
  );
}

// 📱 8. 메인 앱
export default function App() {
  const [isBent, setIsBent] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        setIsBent((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  return (
    <View style={styles.container}>
      <View style={styles.textContainer} pointerEvents="none">
        <Text style={styles.title}>
          {isBent
            ? '🍃 오므라든 봉오리 데이지'
            : '☀️ 위쪽(38°)을 향하는 만개 데이지'}
        </Text>
        <Text style={styles.subtitle}>⌨️ [스페이스바]: 개화 ↔ 봉오리 토글</Text>
        <Text style={styles.subtitle}>🖱️ [드래그]: 360도 자유 시점 조율</Text>
      </View>

      <Canvas camera={{ position: [0, 0, 3.8], fov: 45 }} style={styles.canvas}>
        <ambientLight intensity={1.1} color="#f0f9ff" />
        <directionalLight position={[6, 10, 6]} intensity={2.2} color="#fef3c7" castShadow />
        <directionalLight position={[-4, -2, -4]} intensity={0.6} color="#bae6fd" />
        <pointLight position={[0, 1.5, 2]} intensity={0.8} color="#ffffff" />

        <InteractiveObject isBent={isBent} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#e0f2fe',
  },
  textContainer: {
    position: 'absolute',
    top: 60,
    width: '100%',
    alignItems: 'center',
    zIndex: 10,
  },
  title: {
    color: '#0f172a',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
  },
  subtitle: {
    color: '#334155',
    fontSize: 14,
    marginTop: 4,
  },
  canvas: {
    flex: 1,
  },
});
