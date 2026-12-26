"use client";

import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import type { MotionValue } from "motion/react";
import { useEffect, useRef } from "react";
import * as THREE from "three";

export const MAX_PHYSICAL_TIERS = 6;
const TIER_SPACING = 0.5;
const BASE_HEIGHT = 0.55;
const STEEL_COLOR = "#dfe3e1";
const STEEL_PROPS = {
  color: STEEL_COLOR,
  metalness: 0.9,
  roughness: 0.22,
} as const;
const TIER_MESH_COUNT = 4;
const LID_MESH_COUNT = 6;

export interface TiffinSceneProps {
  tierCount: number;
  paused?: boolean;
  finePointer?: boolean;
  reducedMotion?: boolean;
  scrollProgress?: MotionValue<number>;
}

interface TiffinStackProps {
  tierCount: number;
  finePointer: boolean;
  reducedMotion: boolean;
  scrollProgress?: MotionValue<number>;
}

function TiffinStack({ tierCount, finePointer, reducedMotion, scrollProgress }: TiffinStackProps) {
  const { gl, invalidate } = useThree();
  const scrollGroup = useRef<THREE.Group>(null);
  const tiltGroup = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);
  const lidGroup = useRef<THREE.Group>(null);
  const shadowGroup = useRef<THREE.Group>(null);
  const tierRefs = useRef<Array<THREE.Group | null>>([]);
  const tierMaterialRefs = useRef<Array<Array<THREE.MeshStandardMaterial | null>>>(
    Array.from({ length: MAX_PHYSICAL_TIERS }, () =>
      Array<THREE.MeshStandardMaterial | null>(TIER_MESH_COUNT).fill(null),
    ),
  );
  const lidMaterialRefs = useRef<Array<THREE.MeshStandardMaterial | null>>(
    Array<THREE.MeshStandardMaterial | null>(LID_MESH_COUNT).fill(null),
  );
  const pointer = useRef({ x: 0, y: 0 });
  const pointerInside = useRef(false);
  const firstFrame = useRef(true);
  const lidOpacity = useRef(1);

  const clampedCount = Math.min(MAX_PHYSICAL_TIERS, Math.max(0, Math.floor(tierCount)));

  // Tiers present on first render appear immediately; later changes animate.
  const presence = useRef<number[]>(
    Array.from({ length: MAX_PHYSICAL_TIERS }, (_, index) => (index < clampedCount ? 1 : 0)),
  );
  const velocity = useRef<number[]>(Array.from({ length: MAX_PHYSICAL_TIERS }, () => 0));

  useEffect(() => {
    invalidate();
  }, [clampedCount, invalidate]);

  useEffect(() => {
    if (!scrollProgress) return;
    return scrollProgress.on("change", () => invalidate());
  }, [scrollProgress, invalidate]);

  useEffect(() => {
    if (!finePointer || reducedMotion) {
      pointer.current.x = 0;
      pointer.current.y = 0;
      return;
    }

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const rect = gl.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;
      if (!inside) {
        if (pointerInside.current) {
          pointerInside.current = false;
          pointer.current.x = 0;
          pointer.current.y = 0;
          invalidate();
        }
        return;
      }
      pointerInside.current = true;
      pointer.current.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.current.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      invalidate();
    };

    const onPointerLeave = () => {
      pointer.current.x = 0;
      pointer.current.y = 0;
      invalidate();
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [finePointer, reducedMotion, gl, invalidate]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta || 0.016, 0.05);
    let effectiveTiers = 0;
    let tiersTransitioning = false;
    let needsAnotherFrame = false;

    for (let index = 0; index < MAX_PHYSICAL_TIERS; index += 1) {
      const target = index < clampedCount ? 1 : 0;
      let p = presence.current[index];
      let v = velocity.current[index];

      if (target === 1) {
        if (p < 1 || Math.abs(v) > 0.001) {
          // Spring-damped drop: settles in roughly 400ms with one soft bounce.
          v += (1 - p) * 140 * dt;
          v *= Math.exp(-13 * dt);
          p += v * dt;
          if (p > 0.998 && Math.abs(v) < 0.02) {
            p = 1;
            v = 0;
          }
          if (p < 0.999 || Math.abs(v) > 0.02) {
            tiersTransitioning = true;
          }
          needsAnotherFrame = true;
        }
      } else if (p > 0) {
        // Removal: lifts and fades over about 250ms.
        p = THREE.MathUtils.damp(p, 0, 18, dt);
        v = 0;
        if (p < 0.01) {
          p = 0;
        } else {
          tiersTransitioning = true;
          needsAnotherFrame = true;
        }
      }

      p = Math.min(1.08, Math.max(0, p));
      presence.current[index] = p;
      velocity.current[index] = v;
      effectiveTiers += Math.min(1, p);

      const group = tierRefs.current[index];
      if (!group) continue;

      const resting = BASE_HEIGHT + 0.25 + index * TIER_SPACING;
      let y = resting;
      let scale = 1;

      if (target === 1 && p < 1) {
        y = resting + (1 - p) * 1.05;
      } else if (target === 0 && p > 0) {
        y = resting + (1 - p) * 0.55;
        scale = 0.94 + 0.06 * p;
      }

      group.position.y = y;
      group.scale.setScalar(scale);
      group.visible = p > 0.005;

      const materials = tierMaterialRefs.current[index];
      for (const material of materials) {
        if (material) material.opacity = Math.min(1, p);
      }
    }

    const rootGroup = root.current;
    const tilt = tiltGroup.current;
    const scroll = scrollGroup.current;
    const lid = lidGroup.current;
    const shadow = shadowGroup.current;
    if (!rootGroup || !tilt || !scroll || !lid || !shadow) return;

    const totalHeight = BASE_HEIGHT + effectiveTiers * TIER_SPACING + 0.32;
    const targetRootY = -totalHeight / 2;
    const targetScale = THREE.MathUtils.clamp(3.05 / totalHeight, 0.76, 1.28);

    if (firstFrame.current) {
      rootGroup.position.y = targetRootY;
      rootGroup.scale.setScalar(targetScale);
    } else {
      rootGroup.position.y = THREE.MathUtils.damp(rootGroup.position.y, targetRootY, 9, dt);
      const nextScale = THREE.MathUtils.damp(rootGroup.scale.x, targetScale, 9, dt);
      rootGroup.scale.setScalar(nextScale);
    }

    // Keep the contact shadow floor aligned with the bottom of the base.
    shadow.position.y = rootGroup.position.y - 0.012;

    const targetLidY = BASE_HEIGHT + clampedCount * TIER_SPACING + 0.075;
    const nextLidOpacity = tiersTransitioning ? 0 : 1;
    if (firstFrame.current) {
      lidOpacity.current = nextLidOpacity;
    } else {
      lidOpacity.current = THREE.MathUtils.damp(lidOpacity.current, nextLidOpacity, 15, dt);
    }
    lid.position.y = targetLidY + (1 - lidOpacity.current) * 0.08;
    lid.scale.setScalar(0.94 + 0.06 * lidOpacity.current);
    lid.visible = lidOpacity.current > 0.02;
    for (const material of lidMaterialRefs.current) {
      if (material) material.opacity = lidOpacity.current;
    }
    if (Math.abs(lidOpacity.current - nextLidOpacity) > 0.01) needsAnotherFrame = true;

    const scrollValue = scrollProgress?.get() ?? 0;
    const targetScrollRot = scrollProgress ? THREE.MathUtils.lerp(-0.42, 0.55, scrollValue) : 0;
    scroll.rotation.y = reducedMotion
      ? targetScrollRot
      : THREE.MathUtils.damp(scroll.rotation.y, targetScrollRot, 6, dt);
    if (Math.abs(scroll.rotation.y - targetScrollRot) > 0.002) needsAnotherFrame = true;

    // Pointer tilt is clamped to 8 degrees on both axes.
    const maxTilt = THREE.MathUtils.degToRad(8);
    const activePointer = finePointer && !reducedMotion && pointerInside.current;
    const targetTiltX = activePointer
      ? THREE.MathUtils.clamp(-pointer.current.y * 0.12, -maxTilt, maxTilt)
      : 0;
    const targetTiltY = activePointer
      ? THREE.MathUtils.clamp(pointer.current.x * 0.14, -maxTilt, maxTilt)
      : 0;
    tilt.rotation.x = THREE.MathUtils.damp(tilt.rotation.x, targetTiltX, 7, dt);
    tilt.rotation.y = THREE.MathUtils.damp(tilt.rotation.y, targetTiltY, 7, dt);
    if (
      Math.abs(tilt.rotation.x - targetTiltX) > 0.001 ||
      Math.abs(tilt.rotation.y - targetTiltY) > 0.001
    ) {
      needsAnotherFrame = true;
    }

    firstFrame.current = false;

    if (needsAnotherFrame || tiersTransitioning) {
      invalidate();
    }
  });

  return (
    <>
      <group ref={scrollGroup}>
        <group ref={tiltGroup}>
          <group ref={root}>
            {/* Base container */}
            <group>
              <mesh position={[0, 0.275, 0]}>
                <cylinderGeometry args={[1.02, 0.93, 0.55, 72]} />
                <meshStandardMaterial {...STEEL_PROPS} />
              </mesh>
              <mesh position={[0, 0.055, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.95, 0.04, 16, 72]} />
                <meshStandardMaterial {...STEEL_PROPS} />
              </mesh>
              <mesh position={[0, 0.3, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.005, 0.016, 12, 72]} />
                <meshStandardMaterial {...STEEL_PROPS} />
              </mesh>
              <mesh position={[0, BASE_HEIGHT, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.02, 0.055, 20, 80]} />
                <meshStandardMaterial {...STEEL_PROPS} />
              </mesh>
              {/* Open interior, visible when the tiffin is empty */}
              <mesh position={[0, BASE_HEIGHT - 0.035, 0]}>
                <cylinderGeometry args={[0.86, 0.86, 0.02, 64]} />
                <meshStandardMaterial color="#46524c" metalness={0.55} roughness={0.45} />
              </mesh>
              <mesh position={[0, BASE_HEIGHT - 0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.86, 0.025, 12, 64]} />
                <meshStandardMaterial {...STEEL_PROPS} />
              </mesh>
            </group>

            {/* Up to six physical tiers; extra quantities are counted in text */}
            {Array.from({ length: MAX_PHYSICAL_TIERS }, (_, index) => (
              <group
                key={index}
                ref={(node) => {
                  tierRefs.current[index] = node;
                }}
                visible={index < clampedCount}
              >
                <mesh>
                  <cylinderGeometry args={[1.02, 0.96, 0.5, 72]} />
                  <meshStandardMaterial
                    ref={(node) => {
                      tierMaterialRefs.current[index][0] = node;
                    }}
                    {...STEEL_PROPS}
                    transparent
                  />
                </mesh>
                <mesh position={[0, -0.215, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[0.975, 0.03, 16, 72]} />
                  <meshStandardMaterial
                    ref={(node) => {
                      tierMaterialRefs.current[index][1] = node;
                    }}
                    {...STEEL_PROPS}
                    transparent
                  />
                </mesh>
                <mesh position={[0, 0.065, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[1.005, 0.012, 12, 72]} />
                  <meshStandardMaterial
                    ref={(node) => {
                      tierMaterialRefs.current[index][2] = node;
                    }}
                    {...STEEL_PROPS}
                    transparent
                  />
                </mesh>
                <mesh position={[0, 0.225, 0]} rotation={[Math.PI / 2, 0, 0]}>
                  <torusGeometry args={[1.02, 0.055, 20, 80]} />
                  <meshStandardMaterial
                    ref={(node) => {
                      tierMaterialRefs.current[index][3] = node;
                    }}
                    {...STEEL_PROPS}
                    transparent
                  />
                </mesh>
              </group>
            ))}

            {/* Lid and handle */}
            <group ref={lidGroup}>
              <mesh>
                <cylinderGeometry args={[0.98, 1.045, 0.15, 72]} />
                <meshStandardMaterial
                  ref={(node) => {
                    lidMaterialRefs.current[0] = node;
                  }}
                  {...STEEL_PROPS}
                  transparent
                />
              </mesh>
              <mesh position={[0, 0.13, 0]}>
                <cylinderGeometry args={[0.56, 0.94, 0.11, 72]} />
                <meshStandardMaterial
                  ref={(node) => {
                    lidMaterialRefs.current[1] = node;
                  }}
                  {...STEEL_PROPS}
                  transparent
                />
              </mesh>
              <mesh position={[0, 0.085, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[0.965, 0.032, 16, 72]} />
                <meshStandardMaterial
                  ref={(node) => {
                    lidMaterialRefs.current[2] = node;
                  }}
                  {...STEEL_PROPS}
                  transparent
                />
              </mesh>
              <mesh position={[-0.2, 0.215, 0]}>
                <cylinderGeometry args={[0.04, 0.045, 0.07, 24]} />
                <meshStandardMaterial
                  ref={(node) => {
                    lidMaterialRefs.current[3] = node;
                  }}
                  {...STEEL_PROPS}
                  transparent
                />
              </mesh>
              <mesh position={[0.2, 0.215, 0]}>
                <cylinderGeometry args={[0.04, 0.045, 0.07, 24]} />
                <meshStandardMaterial
                  ref={(node) => {
                    lidMaterialRefs.current[4] = node;
                  }}
                  {...STEEL_PROPS}
                  transparent
                />
              </mesh>
              <mesh position={[0, 0.275, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1.25, 0.82, 1]}>
                <torusGeometry args={[0.21, 0.052, 20, 64]} />
                <meshStandardMaterial
                  ref={(node) => {
                    lidMaterialRefs.current[5] = node;
                  }}
                  {...STEEL_PROPS}
                  transparent
                />
              </mesh>
            </group>
          </group>
        </group>
      </group>

      <group ref={shadowGroup}>
        <ContactShadows
          position={[0, 0, 0]}
          opacity={0.34}
          scale={5.4}
          blur={2.3}
          far={4.5}
          resolution={256}
          color="#17211C"
          frames={Infinity}
        />
      </group>
    </>
  );
}

export default function TiffinScene({
  tierCount,
  paused = false,
  finePointer = false,
  reducedMotion = false,
  scrollProgress,
}: TiffinSceneProps) {
  return (
    <Canvas
      frameloop={paused ? "never" : "demand"}
      dpr={[1, 1.5]}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      camera={{ position: [3.5, 1.75, 5.4], fov: 32, near: 0.1, far: 50 }}
      style={{ background: "transparent" }}
      onCreated={({ gl }) => {
        gl.toneMappingExposure = 1.12;
      }}
    >
      <ambientLight intensity={0.25} />
      <directionalLight position={[4, 6, 4]} intensity={2.1} color="#fff7ea" />
      <directionalLight position={[-4, 2, -3]} intensity={0.9} color="#dfe9ff" />

      <Environment resolution={256} frames={1} environmentIntensity={1.1}>
        <Lightformer
          form="rect"
          intensity={4}
          color="#ffffff"
          position={[0, 5, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[10, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={2.6}
          color="#fff1d6"
          position={[-5, 1, -1]}
          rotation={[0, Math.PI / 2, 0]}
          scale={[8, 4, 1]}
        />
        <Lightformer
          form="rect"
          intensity={1.8}
          color="#dce7ff"
          position={[5, 0, 1]}
          rotation={[0, -Math.PI / 2, 0]}
          scale={[8, 4, 1]}
        />
        <Lightformer form="ring" intensity={3.2} color="#ffffff" position={[2.5, 3, 3]} scale={2.2} />
      </Environment>

      <TiffinStack
        tierCount={tierCount}
        finePointer={finePointer}
        reducedMotion={reducedMotion}
        scrollProgress={scrollProgress}
      />

      {finePointer && !reducedMotion && (
        <OrbitControls
          makeDefault
          enableZoom={false}
          enablePan={false}
          enableDamping
          dampingFactor={0.08}
          rotateSpeed={0.55}
          minPolarAngle={Math.PI / 3.4}
          maxPolarAngle={Math.PI / 1.9}
          minAzimuthAngle={-1.15}
          maxAzimuthAngle={1.15}
          target={[0, 0, 0]}
        />
      )}
    </Canvas>
  );
}
