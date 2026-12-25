import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { Eye, Sparkles, X } from 'lucide-react';
import {
  createHumanCharacterInstance,
  HUMAN_CHARACTERS,
  HumanAnimState,
  HumanCharacterInstance,
  playHumanAnim,
  updateHumanCharacter,
} from '../three/rpmCharacterLoader';
import { useGameStore } from '../store/useGameStore';
import { UNO_THEMES } from '../themes/themes';

const SHOWCASE_ANIMS: { id: HumanAnimState; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'happy', label: 'Happy / Smile' },
  { id: 'laugh', label: 'Laughing' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'frustrated', label: 'Disappointed' },
  { id: 'win', label: 'Celebrate' },
];

export const CharacterShowcasePreview: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { themeId } = useGameStore();
  const theme = UNO_THEMES[themeId];
  const [viewMode, setViewMode] = useState<'front' | 'three-quarter'>('front');
  const [animState, setAnimState] = useState<HumanAnimState>('idle');
  const [loadedCount, setLoadedCount] = useState(0);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const viewModeRef = useRef(viewMode);
  viewModeRef.current = viewMode;
  const instancesRef = useRef<HumanCharacterInstance[]>([]);

  useEffect(() => {
    const container = canvasRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0f172a');

    const camera = new THREE.PerspectiveCamera(
      36,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      30
    );
    camera.position.set(0, 1.35, 5.4);
    camera.lookAt(0, 0.95, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // Identical 3-point studio lighting for all 4 characters
    scene.add(new THREE.AmbientLight('#ffffff', 0.85));
    const key = new THREE.DirectionalLight('#fffbeb', 1.65);
    key.position.set(2.5, 5, 4);
    key.castShadow = true;
    scene.add(key);

    const rim = new THREE.DirectionalLight('#bae6fd', 0.7);
    rim.position.set(-3, 3, -3);
    scene.add(rim);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(6, 48),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.85 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    scene.add(floor);

    let cancelled = false;
    const xPositions = [-2.1, -0.7, 0.7, 2.1];

    Promise.all(
      HUMAN_CHARACTERS.map((ch, idx) =>
        createHumanCharacterInstance(ch.id, { seated: false, seed: idx }).then((inst) => {
          if (cancelled) return;
          inst.root.position.set(xPositions[idx], 0, 0);
          scene.add(inst.root);
          instancesRef.current.push(inst);
          setLoadedCount((c) => c + 1);
        })
      )
    );

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let last = performance.now();
    const start = last;
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = (now - start) / 1000;

      const targetCam =
        viewModeRef.current === 'three-quarter'
          ? new THREE.Vector3(3.1, 1.55, 4.5)
          : new THREE.Vector3(0, 1.32, 5.3);
      camera.position.lerp(targetCam, Math.min(1, dt * 5));
      camera.lookAt(0, 0.92, 0);

      for (const inst of instancesRef.current) {
        updateHumanCharacter(inst, dt, elapsed, false);
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      instancesRef.current = [];
      renderer.dispose();
    };
  }, []);

  const handleAnimChange = (next: HumanAnimState) => {
    setAnimState(next);
    const dur = next === 'idle' || next === 'win' ? 0 : 2.2;
    for (const inst of instancesRef.current) {
      playHumanAnim(inst, next, dur);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-5xl h-[86dvh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder, color: theme.textPrimary }}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2" style={{ borderColor: theme.surfaceBorder }}>
          <div>
            <h2 className="font-display font-bold text-lg sm:text-xl flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-400" />
              4-Character Quality Showcase
            </h2>
            <p className="text-xs opacity-70">
              Maya, Alex, Leo & Zoe — Stylized Human 3D Models ({loadedCount}/4 loaded)
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setViewMode('front')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === 'front' ? 'bg-white text-stone-950' : 'bg-white/10'
              }`}
            >
              <Eye className="w-3.5 h-3.5 inline mr-1" />
              Front View
            </button>
            <button
              onClick={() => setViewMode('three-quarter')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                viewMode === 'three-quarter' ? 'bg-white text-stone-950' : 'bg-white/10'
              }`}
            >
              3/4 View
            </button>
            <button onClick={onClose} className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 3D Showcase Canvas */}
        <div className="relative flex-1 min-h-0">
          <div ref={canvasRef} className="w-full h-full" />
          <div className="absolute bottom-3 left-0 right-0 flex justify-around px-8 pointer-events-none">
            {HUMAN_CHARACTERS.map((ch) => (
              <div key={ch.id} className="px-3 py-1 rounded-full bg-black/65 border border-white/15 text-xs font-bold">
                {ch.name}
              </div>
            ))}
          </div>
        </div>

        {/* Animation Bar */}
        <div className="px-5 py-3 border-t flex flex-wrap items-center justify-center gap-2" style={{ borderColor: theme.surfaceBorder }}>
          {SHOWCASE_ANIMS.map((a) => (
            <button
              key={a.id}
              onClick={() => handleAnimChange(a.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                animState === a.id ? 'bg-amber-400 text-stone-950' : 'bg-white/10 hover:bg-white/20'
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
      </motion.div>
    </div>
  );
};
