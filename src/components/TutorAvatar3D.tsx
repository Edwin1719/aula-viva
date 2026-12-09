import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import { createStreamSource, VRMLipSync } from "three-vrm-lip-sync";
import type {
  LipSyncAudio,
  TutorAvatarState,
  TutorPersona,
} from "../types/tutor";

interface TutorAvatar3DProps {
  persona: TutorPersona;
  avatarState: TutorAvatarState;
  lipSyncAudio: LipSyncAudio | null;
  fallbackLevel: number;
  className?: string;
}

type LoadStatus = "loading" | "ready" | "error";

const DEFAULT_MODEL_URL = "/avatars/elena.vrm";

function damp(current: number, target: number, lambda: number, dt: number) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function applyClothTint(materials: THREE.Material[], accent: string) {
  const tint = new THREE.Color(accent).multiplyScalar(0.5);
  for (const material of materials) {
    const cloth = material as THREE.Material & { color?: THREE.Color };
    cloth.color?.copy(tint);
  }
}

export default function TutorAvatar3D({
  persona,
  avatarState,
  lipSyncAudio,
  fallbackLevel,
  className,
}: TutorAvatar3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const vrmRef = useRef<VRM | null>(null);
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const clothMaterialsRef = useRef<THREE.Material[]>([]);
  const accentRef = useRef(persona.accentColor);
  const stateRef = useRef<TutorAvatarState>(avatarState);
  const lipSyncAudioRef = useRef<LipSyncAudio | null>(lipSyncAudio);
  const fallbackLevelRef = useRef(fallbackLevel);
  const lipSyncRef = useRef<VRMLipSync | null>(null);
  const lipSyncStartingRef = useRef(false);
  const lipSyncGenerationRef = useRef(0);
  const [status, setStatus] = useState<LoadStatus>("loading");
  const [progress, setProgress] = useState(0);

  const modelUrl = persona.avatarModelUrl ?? DEFAULT_MODEL_URL;

  useEffect(() => {
    stateRef.current = avatarState;
  }, [avatarState]);

  useEffect(() => {
    accentRef.current = persona.accentColor;
    rimLightRef.current?.color.set(persona.accentColor);
    applyClothTint(clothMaterialsRef.current, persona.accentColor);
  }, [persona.accentColor]);

  useEffect(() => {
    fallbackLevelRef.current = fallbackLevel;
  }, [fallbackLevel]);

  const startLipSync = useCallback(async () => {
    if (
      lipSyncRef.current ||
      lipSyncStartingRef.current ||
      !vrmRef.current ||
      !lipSyncAudioRef.current
    ) {
      return;
    }

    const generation = lipSyncGenerationRef.current;
    lipSyncStartingRef.current = true;
    let lipSync: VRMLipSync | null = null;

    try {
      const audio = lipSyncAudioRef.current;
      lipSync = await VRMLipSync.create(vrmRef.current, {
        audioContext: audio.audioContext,
        gain: 1.3,
        smoothness: 0.045,
      });

      if (generation !== lipSyncGenerationRef.current) {
        lipSync.dispose();
        return;
      }

      const source = createStreamSource(audio.audioContext, audio.stream, {
        stopTracks: false,
      });
      await lipSync.attach(source, { audible: false });

      if (generation !== lipSyncGenerationRef.current) {
        lipSync.dispose();
        return;
      }

      lipSync.reset();
      lipSyncRef.current = lipSync;
    } catch (error) {
      lipSync?.dispose();
      console.warn("Lip-sync 3D no disponible:", error);
    } finally {
      lipSyncStartingRef.current = false;
    }
  }, []);

  useEffect(() => {
    lipSyncAudioRef.current = lipSyncAudio;
    if (lipSyncAudio) {
      void startLipSync();
    }
  }, [lipSyncAudio, startLipSync]);

  useEffect(() => {
    const container = containerRef.current;
    const mount = mountRef.current;
    if (!container || !mount) return;

    setStatus("loading");
    setProgress(0);

    let cancelled = false;
    let frameId = 0;
    let vrm: VRM | null = null;
    let renderer: THREE.WebGLRenderer;

    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: true,
        powerPreference: "high-performance",
      });
    } catch {
      setStatus("error");
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.85;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.opacity = "0";
    renderer.domElement.style.transition = "opacity 500ms ease";
    renderer.domElement.setAttribute("aria-hidden", "true");
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 20);

    const composer = new EffectComposer(renderer);
    composer.setPixelRatio(renderer.getPixelRatio());
    const renderPass = new RenderPass(scene, camera);
    const gtaoPass = new GTAOPass(scene, camera, 1, 1);
    gtaoPass.output = GTAOPass.OUTPUT.Default;
    gtaoPass.blendIntensity = 0.85;
    gtaoPass.updateGtaoMaterial({
      radius: 0.11,
      distanceExponent: 1.2,
      thickness: 1.2,
      scale: 1,
      samples: 16,
    });
    const outputPass = new OutputPass();
    composer.addPass(renderPass);
    composer.addPass(gtaoPass);
    composer.addPass(outputPass);

    // Soft studio IBL for skin, hair and fabric specular response.
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnvironment = new RoomEnvironment();
    const envRenderTarget = pmrem.fromScene(roomEnvironment, 0.04);
    scene.environment = envRenderTarget.texture;
    scene.environmentIntensity = 0.3;
    roomEnvironment.dispose();
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0xf8fafc, 0x020617, 0.15));
    scene.add(new THREE.AmbientLight(0xffffff, 0.02));

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 2.2);
    keyLight.position.set(1.15, 1.9, 2.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 6;
    keyLight.shadow.camera.left = -1;
    keyLight.shadow.camera.right = 1;
    keyLight.shadow.camera.top = 1.2;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.02;
    keyLight.target.position.set(0, 1.35, 0);
    scene.add(keyLight);
    scene.add(keyLight.target);

    const hairLight = new THREE.DirectionalLight(0xffffff, 1.1);
    hairLight.position.set(1.5, 1.8, -1.6);
    scene.add(hairLight);

    const fillLight = new THREE.DirectionalLight(0xbfdbfe, 0.45);
    fillLight.position.set(-1.9, 1.15, 1.4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(accentRef.current, 2.4);
    rimLight.position.set(-1.2, 1.75, -1.5);
    scene.add(rimLight);
    rimLightRef.current = rimLight;

    const gazeTarget = new THREE.Object3D();
    gazeTarget.position.set(0, 1.36, 2);
    scene.add(gazeTarget);

    let headHeight = 1.42;

    const frameCamera = () => {
      const targetY = headHeight - 0.05;
      const frameHeight = 0.58;
      const distance =
        frameHeight / 2 / Math.tan((camera.fov * Math.PI) / 360);
      camera.position.set(0, targetY + 0.02, distance);
      camera.lookAt(0, targetY - 0.01, 0);
    };

    const resize = () => {
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      composer.setSize(width, height);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      frameCamera();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));
    loader.load(
      modelUrl,
      (gltf) => {
        if (cancelled) {
          VRMUtils.deepDispose(gltf.scene);
          return;
        }

        const loadedVrm = gltf.userData.vrm as VRM | undefined;
        if (!loadedVrm) {
          VRMUtils.deepDispose(gltf.scene);
          setStatus("error");
          return;
        }

        // three-vrm's performance helpers: merge skeletons/morphs and drop
        // vertices that are not skinned by any bone.
        VRMUtils.removeUnnecessaryVertices(gltf.scene);
        VRMUtils.combineSkeletons(gltf.scene);
        VRMUtils.combineMorphs(loadedVrm);
        VRMUtils.rotateVRM0(loadedVrm);

        loadedVrm.scene.traverse((object) => {
          object.frustumCulled = false;
        });

        scene.add(loadedVrm.scene);
        vrm = loadedVrm;
        vrmRef.current = loadedVrm;

        const clothMaterials: THREE.Material[] = [];
        loadedVrm.scene.traverse((object) => {
          const mesh = object as THREE.Mesh;
          if (!mesh.isMesh) return;

          mesh.castShadow = true;
          mesh.receiveShadow = true;

          const materials = Array.isArray(mesh.material)
            ? mesh.material
            : [mesh.material];
          for (const material of materials) {
            if (!material) continue;

            if (material.name === "Tops_01_CLOTH") {
              clothMaterials.push(material);
            }

            const pbr = material as THREE.MeshStandardMaterial;
            if ("envMapIntensity" in pbr) {
              pbr.envMapIntensity = 1.0;
            }
            if ("roughness" in pbr) {
              if (material.name.endsWith("_head")) {
                pbr.roughness = 0.62;
                pbr.metalness = 0;
              } else if (material.name.endsWith("_body")) {
                pbr.roughness = 0.78;
                pbr.metalness = 0;
              } else if (material.name.includes("glasses")) {
                pbr.roughness = 0.22;
                pbr.metalness = 0.05;
              }
            }
            material.needsUpdate = true;
          }
        });
        clothMaterialsRef.current = clothMaterials;
        applyClothTint(clothMaterials, accentRef.current);

        if (loadedVrm.lookAt) {
          loadedVrm.lookAt.target = gazeTarget;
        }

        loadedVrm.scene.updateMatrixWorld(true);
        const headBone =
          loadedVrm.humanoid?.getNormalizedBoneNode("head") ?? null;
        if (headBone) {
          const headWorld = new THREE.Vector3();
          headBone.getWorldPosition(headWorld);
          headHeight = headWorld.y;
        }
        gazeTarget.position.set(0, headHeight, 2);
        frameCamera();

        // A relaxed A-pose reads better than a full T-pose in a head-and-
        // shoulders frame. Values are relative to the normalized rest pose.
        const leftUpperArm =
          loadedVrm.humanoid?.getNormalizedBoneNode("leftUpperArm") ?? null;
        const rightUpperArm =
          loadedVrm.humanoid?.getNormalizedBoneNode("rightUpperArm") ?? null;
        const isVrm0 = loadedVrm.meta.metaVersion === "0";
        const armAngle = 1.45;
        if (leftUpperArm) {
          leftUpperArm.rotation.z = isVrm0 ? armAngle : -armAngle;
        }
        if (rightUpperArm) {
          rightUpperArm.rotation.z = isVrm0 ? -armAngle : armAngle;
        }

        renderer.domElement.style.opacity = "1";
        setStatus("ready");
        void startLipSync();
      },
      (event) => {
        if (event.total > 0) {
          setProgress(Math.min(1, event.loaded / event.total));
        }
      },
      (error) => {
        if (cancelled) return;
        console.error("No se pudo cargar el avatar 3D:", error);
        setStatus("error");
      }
    );

    const timer = new THREE.Timer();
    let blinkStart = -1;
    let nextBlinkAt = 1.8 + Math.random() * 2.2;
    const smooth = {
      blink: 0,
      happy: 0.08,
      relaxed: 0.06,
    };

    const animate = () => {
      frameId = window.requestAnimationFrame(animate);
      timer.update();
      const dt = Math.min(timer.getDelta(), 0.05);
      const t = timer.getElapsed();
      const activeVrm = vrm;

      if (!activeVrm) {
        composer.render(dt);
        return;
      }

      const state = stateRef.current;
      const lipSync = lipSyncRef.current;
      const volume = lipSync?.engine.volume ?? fallbackLevelRef.current;
      const speaking = state === "speaking" && volume > 0.01;
      const energy = speaking ? Math.min(1, volume) : 0;

      if (t >= nextBlinkAt) {
        blinkStart = t;
        nextBlinkAt =
          t + (Math.random() < 0.18 ? 0.32 : 2.2 + Math.random() * 3.4);
      }
      const blinkPhase =
        blinkStart >= 0 ? (t - blinkStart) / 0.16 : Number.POSITIVE_INFINITY;
      const blinkTarget =
        blinkPhase >= 0 && blinkPhase <= 1
          ? Math.sin(blinkPhase * Math.PI)
          : 0;
      smooth.blink = damp(smooth.blink, blinkTarget, 36, dt);

      const happyTarget =
        state === "listening"
          ? 0.24
          : state === "speaking"
            ? 0.14
            : state === "observing"
              ? 0.16
              : 0.08;
      const relaxedTarget = state === "thinking" ? 0.2 : 0.06;
      smooth.happy = damp(smooth.happy, happyTarget, 3.2, dt);
      smooth.relaxed = damp(smooth.relaxed, relaxedTarget, 3.2, dt);

      const expressions = activeVrm.expressionManager;
      if (expressions) {
        expressions.setValue("blink", smooth.blink);
        expressions.setValue("happy", smooth.happy);
        expressions.setValue("relaxed", smooth.relaxed);
        if (!lipSync) {
          expressions.setValue("aa", speaking ? Math.min(1, volume * 1.6) : 0);
        }
      }

      const neck = activeVrm.humanoid?.getNormalizedBoneNode("neck") ?? null;
      if (neck) {
        const listeningNod =
          state === "listening" ? Math.max(0, Math.sin(t * 1.35)) * 0.032 : 0;
        const speakingNod =
          state === "speaking"
            ? Math.sin(t * 7.4) * 0.012 * (0.25 + energy)
            : 0;
        neck.rotation.y = Math.sin(t * 0.55) * 0.035;
        neck.rotation.z = Math.sin(t * 0.42) * 0.016;
        neck.rotation.x = listeningNod + speakingNod;
      }

      const spine =
        activeVrm.humanoid?.getNormalizedBoneNode("spine") ?? null;
      if (spine) {
        spine.rotation.x = Math.sin(t * 0.9) * 0.012;
      }

      const gazeX = state === "thinking" ? 0.32 : 0;
      const gazeY = state === "thinking" ? headHeight + 0.16 : headHeight - 0.04;
      const gazeLambda = 4;
      gazeTarget.position.x = damp(
        gazeTarget.position.x,
        gazeX,
        gazeLambda,
        dt
      );
      gazeTarget.position.y = damp(
        gazeTarget.position.y,
        gazeY,
        gazeLambda,
        dt
      );

      // VRMLipSync writes only aa/ih/ou/ee/oh; three-vrm applies them here.
      lipSync?.update();
      activeVrm.update(dt);
      composer.render(dt);
    };

    animate();

    return () => {
      cancelled = true;
      lipSyncGenerationRef.current += 1;
      lipSyncStartingRef.current = false;
      lipSyncRef.current?.dispose();
      lipSyncRef.current = null;
      window.cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      if (vrm) {
        scene.remove(vrm.scene);
        VRMUtils.deepDispose(vrm.scene);
        vrm = null;
      }
      vrmRef.current = null;
      rimLightRef.current = null;
      clothMaterialsRef.current = [];
      gtaoPass.dispose();
      outputPass.dispose();
      composer.dispose();
      envRenderTarget.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [modelUrl, startLipSync]);

  const poster =
    status !== "ready" ? (
      <div className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950">
        <div
          className="pointer-events-none absolute inset-0 opacity-50"
          style={{
            background: `radial-gradient(circle at 50% 30%, ${persona.accentColor}33 0%, transparent 65%)`,
          }}
        />
        {status === "loading" ? (
          <div className="relative z-10 flex flex-col items-center gap-2 rounded-lg border border-slate-700/70 bg-slate-950/80 px-3 py-2 backdrop-blur-sm">
            <span className="text-[11px] font-medium text-slate-200">
              Preparando avatar 3D
            </span>
            <div className="h-1 w-28 overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-sky-400 transition-[width] duration-200"
                style={{ width: `${Math.max(8, progress * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="relative z-10 rounded-lg border border-slate-700/70 bg-slate-950/80 px-3 py-2 text-[11px] text-slate-300 backdrop-blur-sm">
            Vista 3D no disponible
          </div>
        )}
      </div>
    ) : null;

  return (
    <div
      ref={containerRef}
      className={`relative h-full w-full overflow-hidden ${className ?? ""}`}
    >
      <div ref={mountRef} className="absolute inset-0" />
      {poster}
    </div>
  );
}
