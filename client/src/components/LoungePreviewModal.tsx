import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { motion } from 'framer-motion';
import { Eye, Sparkles, X } from 'lucide-react';
import { buildCozyLoungeRoom } from '../three/loungeEnvironmentBuilder';
import { useGameStore } from '../store/useGameStore';
import { UNO_THEMES } from '../themes/themes';

export const LoungePreviewModal: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { themeId } = useGameStore();
  const theme = UNO_THEMES[themeId];
  const [angle, setAngle] = useState<'table' | 'wide'>('table');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const angleRef = useRef(angle);
  angleRef.current = angle;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#2a2018');
    scene.fog = new THREE.FogExp2('#2a2018', 0.022);

    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      40
    );
    camera.position.set(0, 4.5, 5.4);
    camera.lookAt(0, 1.1, -1.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    // Warm cinematic lounge lighting
    scene.add(new THREE.AmbientLight('#fff7ed', 0.85));
    scene.add(new THREE.HemisphereLight('#fef3c7', '#2b1d14', 0.65));

    const overhead = new THREE.SpotLight('#fffbeb', 48, 22, Math.PI / 3, 0.55, 1.2);
    overhead.position.set(0, 7.5, 0.2);
    overhead.castShadow = true;
    overhead.shadow.mapSize.set(512, 512);
    scene.add(overhead);

    const warmWallLight = new THREE.PointLight('#fdba74', 5.5, 14);
    warmWallLight.position.set(0, 3.2, -3.8);
    scene.add(warmWallLight);

    const lounge = buildCozyLoungeRoom();
    scene.add(lounge);

    // Reference UNO table in center so proportions can be inspected
    const tableRim = new THREE.Mesh(
      new THREE.CylinderGeometry(2.25, 2.35, 0.2, 48),
      new THREE.MeshStandardMaterial({ color: '#6b3e26', roughness: 0.4 })
    );
    tableRim.position.y = 0.65;
    tableRim.castShadow = true;
    tableRim.receiveShadow = true;
    const tableFelt = new THREE.Mesh(
      new THREE.CylinderGeometry(2.08, 2.08, 0.21, 48),
      new THREE.MeshStandardMaterial({ color: '#115e46', roughness: 0.9 })
    );
    tableFelt.position.y = 0.655;
    tableFelt.receiveShadow = true;
    const pedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.72, 0.65, 20),
      new THREE.MeshStandardMaterial({ color: '#1a1412', roughness: 0.6 })
    );
    pedestal.position.y = 0.28;
    scene.add(tableRim, tableFelt, pedestal);

    const ro = new ResizeObserver(() => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    });
    ro.observe(container);

    let rafId = 0;
    let last = performance.now();
    const loop = (now: number) => {
      rafId = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target =
        angleRef.current === 'wide'
          ? new THREE.Vector3(2.8, 3.6, 5.8)
          : new THREE.Vector3(0, 4.85, 5.5);
      camera.position.lerp(target, Math.min(1, dt * 4));
      camera.lookAt(0, 1.05, -0.8);
      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(rafId);
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-5xl h-[84dvh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden"
        style={{ background: theme.surfacePanel, borderColor: theme.surfaceBorder, color: theme.textPrimary }}
      >
        <div className="px-5 py-3.5 border-b flex items-center justify-between gap-2" style={{ borderColor: theme.surfaceBorder }}>
          <div>
            <h2 className="font-display font-bold text-lg flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-400" />
              Cozy Gaming Lounge — Environment Preview
            </h2>
            <p className="text-xs opacity-70">
              Herringbone wood floor, beige & emerald walls, bookshelves, plants & warm pendant lamps
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setAngle('table')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                angle === 'table' ? 'bg-white text-stone-950' : 'bg-white/10'
              }`}
            >
              <Eye className="w-3.5 h-3.5 inline mr-1" />
              Table View
            </button>
            <button
              onClick={() => setAngle('wide')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap cursor-pointer ${
                angle === 'wide' ? 'bg-white text-stone-950' : 'bg-white/10'
              }`}
            >
              Wide Room View
            </button>
            <button onClick={onClose} className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div ref={containerRef} className="flex-1 min-h-0" />
      </motion.div>
    </div>
  );
};
