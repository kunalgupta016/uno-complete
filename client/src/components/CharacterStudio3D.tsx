import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { RotateCw, Sparkles, X } from 'lucide-react';
import { CharacterConfig, CharacterModelId } from '@uno/shared';
import {
  createHumanCharacterInstance,
  HUMAN_CHARACTERS,
  HumanAnimState,
  HumanCharacterInstance,
  normalizeHumanId,
  playHumanAnim,
  updateHumanCharacter,
} from '../three/rpmCharacterLoader';
import { useGameStore } from '../store/useGameStore';
import { UNO_THEMES } from '../themes/themes';

const PREVIEW_ANIMS: { id: HumanAnimState; label: string }[] = [
  { id: 'idle', label: 'Idle' },
  { id: 'happy', label: 'Smile' },
  { id: 'laugh', label: 'Laugh' },
  { id: 'surprised', label: 'Surprised' },
  { id: 'frustrated', label: 'Disappointed' },
  { id: 'win', label: 'Celebrate' },
];

export const CharacterStudio3D: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { character, setCharacter, themeId, playerName, setProfile, playerAvatar } = useGameStore();
  const theme = UNO_THEMES[themeId];
  const [selectedModel, setSelectedModel] = useState<CharacterModelId>(
    normalizeHumanId(character.modelId)
  );
  const [previewAnim, setPreviewAnim] = useState<HumanAnimState>('idle');
  const [nameInput, setNameInput] = useState(playerName);
  const [loading, setLoading] = useState(true);

  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const instRef = useRef<HumanCharacterInstance | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const rotYRef = useRef(0.25);
  const isDraggingRef = useRef(false);
  const lastXRef = useRef(0);

  useEffect(() => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      36,
      wrap.clientWidth / Math.max(1, wrap.clientHeight),
      0.1,
      20
    );
    camera.position.set(0, 1.25, 2.7);
    camera.lookAt(0, 0.92, 0);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(wrap.clientWidth, wrap.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    wrap.appendChild(renderer.domElement);

    scene.add(new THREE.AmbientLight('#ffffff', 0.9));
    const keyLight = new THREE.DirectionalLight('#fffbeb', 1.6);
    keyLight.position.set(2, 4, 3);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight('#bae6fd', 0.6);
    fillLight.position.set(-2, 2, -2);
    scene.add(fillLight);

    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.72, 0.1, 32),
      new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.3 })
    );
    pedestal.position.y = -0.05;
    scene.add(pedestal);

    let rafId = 0;
    let last = performance.now();
    const start = last;
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (instRef.current) {
        if (!isDraggingRef.current) {
          rotYRef.current += dt * 0.3;
        }
        instRef.current.root.rotation.y = rotYRef.current;
        updateHumanCharacter(instRef.current, dt, (now - start) / 1000, false);
      }
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      if (renderer.domElement.parentNode === wrap) {
        wrap.removeChild(renderer.domElement);
      }
      renderer.dispose();
      sceneRef.current = null;
      instRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    let cancelled = false;
    setLoading(true);

    if (instRef.current) {
      scene.remove(instRef.current.root);
      instRef.current = null;
    }

    createHumanCharacterInstance(selectedModel, { seated: false, seed: 0 }).then((inst) => {
      if (cancelled || !sceneRef.current) return;
      inst.root.rotation.y = rotYRef.current;
      sceneRef.current.add(inst.root);
      instRef.current = inst;
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [selectedModel]);

  const handlePreviewAnim = (anim: HumanAnimState) => {
    setPreviewAnim(anim);
    if (instRef.current) {
      const dur = anim === 'idle' || anim === 'win' ? 0 : 2.0;
      playHumanAnim(instRef.current, anim, dur);
    }
  };

  const handleSave = () => {
    const info = HUMAN_CHARACTERS.find((m) => m.id === selectedModel) ?? HUMAN_CHARACTERS[0];
    const nextChar: CharacterConfig = {
      ...character,
      modelId: selectedModel,
      outfitColor: info.accentHex,
    };
    setProfile(nameInput.trim() || 'Player 1', playerAvatar);
    setCharacter(nextChar);
    onClose();
  };

  const activeInfo = HUMAN_CHARACTERS.find((m) => m.id === selectedModel) ?? HUMAN_CHARACTERS[0];

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <motion.div
        initial={{ scale: 0.94, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-3xl p-5 sm:p-6 border shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-5"
        style={{
          background: theme.surfacePanel,
          borderColor: theme.surfaceBorder,
          color: theme.textPrimary,
        }}
      >
        <div
          className="md:col-span-5 flex flex-col items-center justify-between rounded-2xl bg-black/35 border p-3 relative"
          style={{ borderColor: theme.surfaceBorder }}
        >
          <div className="w-full flex items-center justify-between text-xs opacity-75 px-1">
            <span className="font-bold uppercase tracking-wider">3D Preview</span>
            <span className="flex items-center gap-1">
              <RotateCw className="w-3 h-3" /> Drag to rotate
            </span>
          </div>

          {loading && (
            <div className="absolute inset-0 flex items-center justify-center text-xs font-bold opacity-75 pointer-events-none">
              Loading Human Avatar…
            </div>
          )}

          <div
            ref={canvasWrapRef}
            onPointerDown={(e) => {
              isDraggingRef.current = true;
              lastXRef.current = e.clientX;
            }}
            onPointerMove={(e) => {
              if (!isDraggingRef.current) return;
              rotYRef.current += (e.clientX - lastXRef.current) * 0.015;
              lastXRef.current = e.clientX;
            }}
            onPointerUp={() => (isDraggingRef.current = false)}
            onPointerLeave={() => (isDraggingRef.current = false)}
            className="w-full h-64 sm:h-72 cursor-grab active:cursor-grabbing touch-none"
          />

          <input
            type="text"
            maxLength={18}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Player Name"
            className="w-full px-3.5 py-2 rounded-xl bg-black/35 border text-sm font-bold text-center outline-none"
            style={{ borderColor: theme.surfaceBorder }}
          />
        </div>

        <div className="md:col-span-7 flex flex-col justify-between space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display font-bold text-xl">Choose Your Character</h2>
              <p className="text-xs opacity-70">Stylized Human 3D Avatars</p>
            </div>
            <button onClick={onClose} className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {HUMAN_CHARACTERS.map((m) => {
              const selected = selectedModel === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => setSelectedModel(m.id)}
                  className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                    selected ? 'ring-2 ring-amber-400 bg-white/15' : 'bg-white/5 opacity-80 hover:opacity-100'
                  }`}
                  style={{ borderColor: theme.surfaceBorder }}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-display font-bold text-sm">{m.name}</span>
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: m.accentHex }}
                    />
                  </div>
                  <div className="text-[11px] font-semibold opacity-90">{m.title}</div>
                  <div className="text-[10px] opacity-65 mt-0.5">{m.personality}</div>
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider opacity-70 mb-1.5">
              Expressions & Animations ({activeInfo.name})
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PREVIEW_ANIMS.map((a) => (
                <button
                  key={a.id}
                  onClick={() => handlePreviewAnim(a.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    previewAnim === a.id ? 'bg-white text-stone-950' : 'bg-white/10 hover:bg-white/20'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={handleSave}
            className="w-full py-3 rounded-2xl font-display font-extrabold text-sm text-stone-950 flex items-center justify-center gap-2 shadow-lg cursor-pointer"
            style={{ backgroundColor: theme.tableAccent }}
          >
            <Sparkles className="w-4 h-4" />
            Save Character
          </button>
        </div>
      </motion.div>
    </div>
  );
};
